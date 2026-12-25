-- 202_response_rate_server_job.sql  (DRAFT - smart-v2 Phase A #1, Dec 25 2026. NOT applied to production.)
--
-- Problem: public.users.response_rate was added by legacy migration 039 with DEFAULT 100 and nothing ever
-- recomputes it, so every account sits at a flat 100. The deck's responsiveness blend
-- (supabase/functions/_shared/matching/deck.ts) therefore treats every candidate as perfectly responsive,
-- and new / inactive accounts look like the best responders.
--
-- Fix:
--   1. Drop the DEFAULT 100 so new accounts start as NULL (= "no data yet"). deck.ts maps NULL to its
--      neutral 0.5 prior.
--   2. Add nullable latency columns (avg + median first-reply minutes) written only by the server job.
--   3. public.compute_user_response_rates(window_days) recomputes every user's rolling response rate from
--      real 1:1 messages. SECURITY DEFINER, fixed search_path, executable by service_role only.
--   4. Schedule it every 6 hours with pg_cron (installed in prod, 1.6.4), idempotently.
--   5. Run it once so existing flat-100 rows become real values (or NULL).
--
-- Definition (per user U, rolling window_days, default 30):
--   * 1:1 threads = public.matches rows where U is user_id_1 or user_id_2; support threads are excluded
--     (is_support_thread or match_type = 'support').
--   * A message counts only if it is not soft-deleted, has a sender who is one of the two participants,
--     and is not a system message (message_type = 'system').
--   * A thread is INBOUND for U when the first counted message was sent by the other participant.
--   * Eligible inbound threads: that first message was sent within the last window_days AND at least
--     24 hours ago (grace window: nobody is penalised before having a day to reply).
--   * Responded = U sent a counted message in that thread after the inbound first message.
--   * response_rate = round(100 * responded / eligible, 2), 0..100. NULL when eligible = 0.
--   * avg / median first-reply latency (minutes) over the eligible threads U did reply to; NULL if none.
--   Idempotent: re-running gives the same result and only writes rows whose values changed.
--
-- Rollback: 202_response_rate_server_job.rollback.sql

-- 1. Cold-start fix: new users get NULL instead of a misleading 100.
alter table public.users alter column response_rate drop default;

-- 2. Server-written latency columns (nullable).
alter table public.users add column if not exists avg_response_time_minutes numeric(10,2);
alter table public.users add column if not exists median_response_time_minutes numeric(10,2);
alter table public.users add column if not exists response_rate_updated_at timestamptz;

comment on column public.users.response_rate is
  'Rolling 30-day reply rate (0-100) to inbound 1:1 conversations, computed by compute_user_response_rates(). NULL = no eligible inbound conversations yet.';
comment on column public.users.avg_response_time_minutes is
  'Average minutes to first reply in eligible inbound 1:1 conversations (server job only).';
comment on column public.users.median_response_time_minutes is
  'Median minutes to first reply in eligible inbound 1:1 conversations (server job only).';

-- Keep the new columns server-only for writes, like response_rate (locked trust column).
revoke insert (avg_response_time_minutes, median_response_time_minutes, response_rate_updated_at),
       update (avg_response_time_minutes, median_response_time_minutes, response_rate_updated_at)
  on public.users from anon, authenticated;

-- 3. The computation.
create or replace function public.compute_user_response_rates(window_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_days      integer := greatest(1, least(coalesce(window_days, 30), 365));
  v_now       timestamptz := now();
  v_grace     interval := interval '24 hours';
  v_changed   integer := 0;
  v_with_data integer := 0;
  v_null      integer := 0;
begin
  with threads as (
    select m.id, m.user_id_1, m.user_id_2
      from public.matches m
     where coalesce(m.is_support_thread, false) = false
       and coalesce(m.match_type, '') <> 'support'
       and m.user_id_1 is not null
       and m.user_id_2 is not null
       and m.user_id_1 <> m.user_id_2
  ),
  counted as (
    select msg.match_id, msg.sender_id, msg.created_at, msg.id
      from public.messages msg
      join threads t on t.id = msg.match_id
     where msg.deleted_at is null
       and msg.sender_id is not null
       and msg.sender_id in (t.user_id_1, t.user_id_2)
       and coalesce(msg.message_type, 'text') <> 'system'
  ),
  first_msg as (
    select distinct on (c.match_id) c.match_id, c.sender_id as initiator_id, c.created_at as started_at, c.id as first_id
      from counted c
     order by c.match_id, c.created_at, c.id
  ),
  inbound as (
    select f.match_id,
           case when t.user_id_1 = f.initiator_id then t.user_id_2 else t.user_id_1 end as responder_id,
           f.started_at, f.first_id
      from first_msg f
      join threads t on t.id = f.match_id
     where f.started_at >= v_now - make_interval(days => v_days)
       and f.started_at <= v_now - v_grace
  ),
  replied as (
    select i.responder_id,
           i.match_id,
           (select min(c.created_at)
              from counted c
             where c.match_id = i.match_id
               and c.sender_id = i.responder_id
               and (c.created_at, c.id) > (i.started_at, i.first_id)) as replied_at,
           i.started_at
      from inbound i
  ),
  per_user as (
    select r.responder_id as user_id,
           round(100.0 * count(*) filter (where r.replied_at is not null) / count(*), 2) as rate,
           round(avg(extract(epoch from (r.replied_at - r.started_at)) / 60.0)
                 filter (where r.replied_at is not null), 2) as avg_min,
           round((percentile_cont(0.5) within group
                 (order by (extract(epoch from (r.replied_at - r.started_at)) / 60.0)::double precision)
                 filter (where r.replied_at is not null))::numeric, 2) as median_min
      from replied r
     group by r.responder_id
  ),
  target as (
    select u.id,
           p.rate,
           p.avg_min,
           p.median_min
      from public.users u
      left join per_user p on p.user_id = u.id
  )
  update public.users u
     set response_rate = t.rate,
         avg_response_time_minutes = t.avg_min,
         median_response_time_minutes = t.median_min,
         response_rate_updated_at = v_now
    from target t
   where u.id = t.id
     and (u.response_rate is distinct from t.rate
          or u.avg_response_time_minutes is distinct from t.avg_min
          or u.median_response_time_minutes is distinct from t.median_min);

  get diagnostics v_changed = row_count;

  select count(*) filter (where response_rate is not null),
         count(*) filter (where response_rate is null)
    into v_with_data, v_null
    from public.users;

  return jsonb_build_object(
    'window_days', v_days,
    'ran_at', v_now,
    'rows_changed', v_changed,
    'users_with_rate', v_with_data,
    'users_without_data', v_null
  );
end;
$$;

comment on function public.compute_user_response_rates(integer) is
  'smart-v2: recomputes users.response_rate (0-100) and first-reply latency from real inbound 1:1 messages over window_days. NULL when a user has no eligible inbound conversations. service_role / pg_cron only.';

revoke all on function public.compute_user_response_rates(integer) from public, anon, authenticated;
grant execute on function public.compute_user_response_rates(integer) to service_role;

-- 4. Schedule every 6 hours (minute 23 to avoid the top of the hour). Idempotent.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'compute-user-response-rates') then
      perform cron.unschedule('compute-user-response-rates');
    end if;
    perform cron.schedule('compute-user-response-rates', '23 */6 * * *',
                          $c$select public.compute_user_response_rates(30)$c$);
  else
    raise notice 'pg_cron is not installed: schedule compute_user_response_rates(30) from a scheduled Edge Function instead.';
  end if;
end $$;

-- 5. First run: replaces the flat 100 default with real values or NULL.
select public.compute_user_response_rates(30);
