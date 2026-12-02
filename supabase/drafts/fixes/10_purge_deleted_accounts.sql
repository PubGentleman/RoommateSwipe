-- 10_purge_deleted_accounts.sql  (DRAFT - not applied)
-- Feature: delete-account 30-day purge. delete-account (deployed) soft-deletes (users.is_deleted + deleted_at) and promises a 30-day
-- recovery window; nothing ever removes the data afterwards. This adds the two database halves of the purge job; the Edge Function
-- `purge-deleted-accounts` (fixes/functions/) calls them and deletes the auth user + storage files.
--
-- WHY A HELPER: users.id -> auth.users is ON DELETE CASCADE and ~56 tables cascade from users, but 6 tables reference auth.users and
-- 11 reference users with NO ACTION (e.g. listings, bookings, reports.reporter_id, group_invites, group_shortlist, photo_moderation,
-- notifications_log, promotions). A plain delete of the auth user fails for anyone who owns one of those rows. The helper walks the
-- live foreign keys (so it keeps working when tables change): nullable column -> set NULL (keeps the other party's records),
-- NOT NULL column -> delete the row.
-- Retention decisions (financial records, reports about other users, background-check records) need Legal/counsel before this runs for real:
-- see "RETENTION" below. Until then the Edge Function runs in dry-run mode by default.
--
-- Adds:
--   public.accounts_due_for_purge(p_limit int)   -> users deleted > 30 days ago, with no live paid subscription (service_role only)
--   public.purge_prepare_user(p_user_id uuid)    -> re-checks eligibility, clears NO ACTION references, returns counts (service_role only)
-- Additive/idempotent. Risk: MEDIUM (it deletes data when called; nothing calls it until the job is scheduled).
--
-- RETENTION (open questions for counsel; not decided here): host_transactions / credit_transactions / top_up_purchases (cascade today),
-- license_records, background_checks, reports filed about this person, Stripe customer record (not touched by this job).

create or replace function public.accounts_due_for_purge(p_limit integer default 20)
returns table (user_id uuid, deleted_at timestamptz)
language sql security definer set search_path = '' stable as $$
  select u.id, u.deleted_at
    from public.users u
   where u.is_deleted = true
     and u.deleted_at is not null
     and u.deleted_at < now() - interval '30 days'
     and not exists (
       select 1 from public.subscriptions s
        where s.user_id = u.id and s.status in ('active', 'trialing', 'past_due') and s.plan not in ('basic')
     )
   order by u.deleted_at
   limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;

create or replace function public.purge_prepare_user(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users;
  c record;
  v_sql text;
  v_deleted bigint;
  v_nulled bigint;
  v_report jsonb := '{}'::jsonb;
  v_tbl text;
begin
  select * into u from public.users where id = p_user_id;
  if u.id is null then raise exception 'user not found' using errcode = 'P0002'; end if;
  if u.is_deleted is distinct from true or u.deleted_at is null or u.deleted_at >= now() - interval '30 days' then
    raise exception 'not eligible: account is not past the 30-day recovery window' using errcode = '22023';
  end if;
  if exists (select 1 from public.subscriptions s where s.user_id = p_user_id and s.status in ('active','trialing','past_due') and s.plan not in ('basic')) then
    raise exception 'not eligible: live paid subscription' using errcode = '22023';
  end if;

  for c in
    select con.conrelid::regclass::text as tbl, a.attname as col, a.attnotnull as notnull
      from pg_constraint con
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = con.conkey[1]
     where con.contype = 'f' and con.confdeltype = 'a'            -- NO ACTION only; CASCADE / SET NULL handle themselves
       and con.confrelid in ('public.users'::regclass, 'auth.users'::regclass)
       and array_length(con.conkey, 1) = 1
  loop
    v_tbl := c.tbl;
    if c.notnull then
      v_sql := format('delete from %s where %I = $1', c.tbl, c.col);
      execute v_sql using p_user_id;
      get diagnostics v_deleted = row_count;
      if v_deleted > 0 then v_report := v_report || jsonb_build_object(v_tbl || '.' || c.col, 'deleted:' || v_deleted); end if;
    else
      v_sql := format('update %s set %I = null where %I = $1', c.tbl, c.col, c.col);
      execute v_sql using p_user_id;
      get diagnostics v_nulled = row_count;
      if v_nulled > 0 then v_report := v_report || jsonb_build_object(v_tbl || '.' || c.col, 'nulled:' || v_nulled); end if;
    end if;
  end loop;
  return jsonb_build_object('user_id', p_user_id, 'cleared', v_report);
end $$;

revoke all on function public.accounts_due_for_purge(integer) from public, anon, authenticated;
revoke all on function public.purge_prepare_user(uuid) from public, anon, authenticated;
grant execute on function public.accounts_due_for_purge(integer) to service_role;
grant execute on function public.purge_prepare_user(uuid) to service_role;
