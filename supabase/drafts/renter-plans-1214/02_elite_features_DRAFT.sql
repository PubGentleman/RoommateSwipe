-- DRAFT ONLY. NOT APPLIED. NOT DEPLOYED. Apply only with Errol's go-ahead, AFTER 01_renter_paywall_DRAFT.sql.
-- renter-plans-1214 / 02: server side of the Elite features (Errol, Dec 15 2026 12:10 AM ET: build them before launch).
--
-- Applying this file changes NOTHING while the switch (public.app_config 'renter_paywall_enabled') is OFF:
--   * every function below treats OFF as "everyone allowed / nothing to do" and every policy / trigger passes through;
--   * undo_last_swipe keeps its exact current behavior (the original function is kept, renamed, and called unchanged).
--
-- a) Priority placement   public.roommate_priority_ids(uuid[]) -> Elite candidates (the app and pi-rerank-deck move them up)
-- b) Monthly free boost   public.renter_elite_boost_grants (one row per Elite renter per New York month, PK = idempotent),
--                         private.grant_elite_monthly_boosts() (pg_cron, 1st of the month), public.get_my_elite_boost(),
--                         public.claim_my_elite_boost() -> activates the existing 24h 'quick' profile boost through
--                         public.apply_paid_profile_boost (same boosts table, same extend-don't-cut rule, idempotent by key)
-- c) See who liked you    RESTRICTIVE select policy on interest_cards: while ON, a renter who is not on Elite cannot read
--                         roommate likes / passes sent TO them (unless already matched); public.my_hidden_like_count() for the teaser
-- d) Undo                 public.undo_last_swipe() now requires Elite while ON (wraps the unchanged original)
-- e) Read receipts        while ON, marking a message read keeps messages.read / read_at unchanged when the SENDER is a renter
--                         who is not on Elite; the reader's own read position goes to public.direct_chat_reads (only they can
--                         read it) and public.my_direct_unread_counts(uuid[]) counts unread with it. So a free / Plus sender
--                         cannot get read status from the API, and the reader's unread badges still clear.
-- Who counts as a renter: private.is_renter() from 01 (role renter, or a host with roommate_profile_visible = true, draft 191).
-- Errors: SQLSTATE P0001 with marker 'rhome_renter_elite_required' (or 'rhome_elite_boost_used') in message and hint.

begin;

-- Elite (or not gated): the switch is OFF, staff / non-renter accounts, or an Elite renter.
create or replace function private.renter_elite_ok(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not private.renter_paywall_on() or private.renter_tier(p_uid) in ('exempt', 'elite');
$$;

create or replace function private.assert_renter_elite(p_uid uuid, p_feature text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if private.renter_elite_ok(p_uid) then return; end if;
  raise exception 'rhome_renter_elite_required: % is part of Rhome Elite.', p_feature
    using errcode = 'P0001', hint = 'rhome_renter_elite_required';
end $$;

-- a) Priority placement --------------------------------------------------------------------------------------------------
-- Which of these candidates are on Elite. Empty while OFF. At most 300 ids per call. Reveals only "gets priority".
create or replace function public.roommate_priority_ids(p_candidate_ids uuid[])
returns setof uuid language sql stable security definer set search_path = '' as $$
  select c.id
    from unnest(coalesce(p_candidate_ids, '{}'::uuid[])) with ordinality as c(id, n)
   where private.renter_paywall_on() and c.n <= 300 and private.renter_tier(c.id) = 'elite';
$$;

-- b) Monthly free profile boost (Elite) ------------------------------------------------------------------------------------
create or replace function private.ny_month_start(p_at timestamptz default now())
returns date language sql stable set search_path = '' as $$
  select date_trunc('month', p_at at time zone 'America/New_York')::date;
$$;

create table if not exists public.renter_elite_boost_grants (
  user_id uuid not null references public.users(id) on delete cascade,
  period date not null,                       -- first day of the New York month
  granted_at timestamptz not null default now(),
  claimed_at timestamptz,
  boost_expires_at timestamptz,
  primary key (user_id, period)
);
alter table public.renter_elite_boost_grants enable row level security;
drop policy if exists renter_elite_boost_grants_own on public.renter_elite_boost_grants;
create policy renter_elite_boost_grants_own on public.renter_elite_boost_grants
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.renter_elite_boost_grants from anon, authenticated;
grant select on public.renter_elite_boost_grants to authenticated;

-- Monthly grant (pg_cron, 1st of the month). Idempotent: one row per renter per month; returns rows added. 0 while OFF.
create or replace function private.grant_elite_monthly_boosts()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if not private.renter_paywall_on() then return 0; end if;
  insert into public.renter_elite_boost_grants (user_id, period)
  select s.user_id, private.ny_month_start()
    from public.subscriptions s
   where lower(coalesce(s.plan, '')) in ('elite', 'renter_elite') and private.renter_tier(s.user_id) = 'elite'
  on conflict (user_id, period) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.get_my_elite_boost()
returns jsonb language sql stable security definer set search_path = '' as $$
  with me as (select (select auth.uid()) as uid, private.ny_month_start() as period)
  select jsonb_build_object(
    'eligible', private.renter_paywall_on() and private.renter_tier(me.uid) = 'elite',
    'period', me.period,
    'claimed_at', g.claimed_at,
    'boost_expires_at', g.boost_expires_at,
    'next_period', (me.period + interval '1 month')::date)
  from me left join public.renter_elite_boost_grants g on g.user_id = me.uid and g.period = me.period;
$$;

create or replace function public.claim_my_elite_boost()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); v_period date := private.ny_month_start(); g public.renter_elite_boost_grants;
  v_status text; v_exp timestamptz;
begin
  if v_uid is null then raise exception 'Please sign in.' using errcode = '42501'; end if;
  if not private.renter_paywall_on() or private.renter_tier(v_uid) <> 'elite' then
    raise exception 'rhome_renter_elite_required: The free monthly boost is part of Rhome Elite.'
      using errcode = 'P0001', hint = 'rhome_renter_elite_required';
  end if;
  perform pg_advisory_xact_lock(hashtext('eliteboost:' || v_uid::text));
  insert into public.renter_elite_boost_grants (user_id, period) values (v_uid, v_period) on conflict (user_id, period) do nothing;
  select * into g from public.renter_elite_boost_grants x where x.user_id = v_uid and x.period = v_period for update;
  if g.claimed_at is not null then
    raise exception 'rhome_elite_boost_used: You already used this month''s free boost. The next one is ready on %.',
      to_char((v_period + interval '1 month')::date, 'FMMonth FMDD')
      using errcode = 'P0001', hint = 'rhome_elite_boost_used';
  end if;
  -- The existing profile boost path: 24h 'quick' boost, extends a live boost instead of cutting it, idempotent by this key.
  v_status := public.apply_paid_profile_boost(v_uid, 'quick', 24, now(), 0, 'elite_monthly:' || v_uid::text || ':' || to_char(v_period, 'YYYY-MM'));
  select max(b.expires_at) into v_exp from public.boosts b where b.user_id = v_uid and b.is_active;
  update public.renter_elite_boost_grants set claimed_at = now(), boost_expires_at = v_exp where user_id = v_uid and period = v_period;
  return jsonb_build_object('status', v_status, 'expires_at', v_exp, 'period', v_period);
end $$;

-- c) See who liked you ----------------------------------------------------------------------------------------------------
-- The caller's own visibility only (no argument, so nobody can probe someone else's plan).
create or replace function private.my_likes_visible()
returns boolean language sql stable security definer set search_path = '' as $$
  select private.renter_elite_ok((select auth.uid()));
$$;

drop policy if exists renter_paywall_hide_likes on public.interest_cards;
create policy renter_paywall_hide_likes on public.interest_cards as restrictive for select to authenticated
  using (
    recipient_id is distinct from (select auth.uid())
    or sender_id = (select auth.uid())
    or listing_id is not null                                  -- "I'm Interested" on a listing: host contact, always visible
    or action = 'super_interest'                               -- Super Interests are meant to be seen
    or (select private.my_likes_visible())
    or exists (select 1 from public.matches m
                where m.status = 'matched'
                  and ((m.user_id_1 = interest_cards.sender_id and m.user_id_2 = interest_cards.recipient_id)
                    or (m.user_id_2 = interest_cards.sender_id and m.user_id_1 = interest_cards.recipient_id)))
  );

-- Count only (the "N people liked you" teaser on the locked screen). Never names.
create or replace function public.my_hidden_like_count()
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.interest_cards ic
   where ic.recipient_id = (select auth.uid()) and ic.listing_id is null and ic.action = 'like'
     and not exists (select 1 from public.matches m
                      where m.status = 'matched'
                        and ((m.user_id_1 = ic.sender_id and m.user_id_2 = ic.recipient_id)
                          or (m.user_id_2 = ic.sender_id and m.user_id_1 = ic.recipient_id)));
$$;

-- d) Undo (Elite) ---------------------------------------------------------------------------------------------------------
-- The original keeps its body and lives on as private.undo_last_swipe_base(); the public RPC checks Elite, then calls it.
do $$
begin
  if to_regprocedure('private.undo_last_swipe_base()') is null then
    alter function public.undo_last_swipe() set schema private;
    alter function private.undo_last_swipe() rename to undo_last_swipe_base;
  end if;
end $$;
revoke all on function private.undo_last_swipe_base() from public, anon, authenticated;

create or replace function public.undo_last_swipe()
returns public.interest_cards language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_renter_elite(auth.uid(), 'Undo');
  return private.undo_last_swipe_base();
end $$;
revoke all on function public.undo_last_swipe() from public, anon;
grant execute on function public.undo_last_swipe() to authenticated;

-- e) Read receipts (Elite) ------------------------------------------------------------------------------------------------
create table if not exists public.direct_chat_reads (
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  read_through timestamptz not null,           -- every message from the other side created at or before this is read
  updated_at timestamptz not null default now(),
  primary key (match_id, user_id)
);
alter table public.direct_chat_reads enable row level security;
drop policy if exists direct_chat_reads_own on public.direct_chat_reads;
create policy direct_chat_reads_own on public.direct_chat_reads for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.direct_chat_reads from anon, authenticated;
grant select on public.direct_chat_reads to authenticated;

create or replace function private.renter_paywall_read_receipts()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_reader uuid;
begin
  if not private.renter_paywall_on() then return new; end if;
  if not ((coalesce(new.read, false) and not coalesce(old.read, false)) or new.read_at is distinct from old.read_at) then return new; end if;
  if private.renter_elite_ok(old.sender_id) then return new; end if;          -- sender on Elite, staff, host...: receipts as today
  select case when m.user_id_1 = old.sender_id then m.user_id_2 else m.user_id_1 end into v_reader
    from public.matches m where m.id = old.match_id;
  v_reader := coalesce((select auth.uid()), v_reader);
  if v_reader is null or v_reader = old.sender_id then return new; end if;
  insert into public.direct_chat_reads as r (match_id, user_id, read_through)
  values (old.match_id, v_reader, old.created_at)
  on conflict (match_id, user_id) do update set read_through = greatest(r.read_through, excluded.read_through), updated_at = now();
  new.read := old.read;
  new.read_at := old.read_at;
  if row(new.*) is not distinct from row(old.*) then return null; end if;    -- nothing else changed: no write, no realtime event
  return new;
end $$;
drop trigger if exists renter_paywall_receipts on public.messages;
create trigger renter_paywall_receipts before update of read, read_at on public.messages
  for each row execute function private.renter_paywall_read_receipts();

-- Unread 1:1 messages per match for the caller (badges). Same result as the old "read = false" count while OFF.
create or replace function public.my_direct_unread_counts(p_match_ids uuid[])
returns table (match_id uuid, unread integer) language sql stable security definer set search_path = '' as $$
  select m.match_id, count(*)::integer
    from public.messages m
    join public.matches mt on mt.id = m.match_id and (select auth.uid()) in (mt.user_id_1, mt.user_id_2)
    left join public.direct_chat_reads r on r.match_id = m.match_id and r.user_id = (select auth.uid())
   where m.match_id = any (coalesce(p_match_ids[1:500], '{}'::uuid[]))
     and m.sender_id is distinct from (select auth.uid())
     and coalesce(m.read, false) = false
     and (r.read_through is null or m.created_at > r.read_through)
   group by m.match_id;
$$;

-- Grants -------------------------------------------------------------------------------------------------------------------
revoke all on function public.roommate_priority_ids(uuid[]), public.get_my_elite_boost(), public.claim_my_elite_boost(),
  public.my_hidden_like_count(), public.my_direct_unread_counts(uuid[]) from public, anon;
grant execute on function public.roommate_priority_ids(uuid[]), public.get_my_elite_boost(), public.claim_my_elite_boost(),
  public.my_hidden_like_count(), public.my_direct_unread_counts(uuid[]) to authenticated;
revoke all on function private.renter_elite_ok(uuid), private.assert_renter_elite(uuid, text), private.ny_month_start(timestamptz),
  private.grant_elite_monthly_boosts(), private.renter_paywall_read_receipts() from public, anon, authenticated;
-- The policy runs as the reader, so they may call this one (it only answers for themselves).
revoke all on function private.my_likes_visible() from public, anon;
grant execute on function private.my_likes_visible() to authenticated;

-- Monthly grant job (only where pg_cron exists, as on the live project). Harmless while OFF (returns 0).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'grant-elite-monthly-boosts';
    perform cron.schedule('grant-elite-monthly-boosts', '10 5 1 * *', 'select private.grant_elite_monthly_boosts()');
  end if;
end $$;

commit;
