-- 20_service_writes_skip_restricted.test_always_aborts.sql
-- Runs draft 20 INSIDE one DO block with temporary fixtures (auth.users via the real sign-up trigger chain, one paused user flagged like submit_my_birthday does,
-- one staff row), tests as SET LOCAL ROLE service_role/authenticated with simulated JWT claims, then RAISEs EXCEPTION so EVERYTHING is rolled back.
-- Needs drafts 17 and 18 applied (private.is_restricted / private.is_staff). Results come back in the error text.
-- Baseline-count check plan (run AFTER, read-only): count(*) of all 161 public/auth/storage tables equals fixes/applied/step5-baseline.json (allow only real
-- sign-ups that arrived meanwhile); 0 triggers named restricted_service_guard and no function restricted_service_write_guard in the catalog.

do $outer$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); ur uuid := gen_random_uuid(); uad uuid := gen_random_uuid();
  pg1 uuid; out text := '';
begin
  create or replace function pg_temp.t(label text, expected text, who uuid, role_ text, kind text, stmt text) returns text
  language plpgsql as $f$
  declare n bigint; res text; st text; msg text; tx text;
  begin
    begin
      perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub', who, 'role', role_)::text end, true);
      execute 'set local role ' || role_;
      if kind = 'q' then execute stmt into tx; res := tx;
      else execute stmt; get diagnostics n = row_count; res := n::text; end if;
      execute 'reset role';
    exception when others then
      get stacked diagnostics st = returned_sqlstate, msg = message_text;
      execute 'reset role';
      res := 'ERR:' || st || ':' || case when msg ilike '%row-level security%' then 'rls' when msg ilike '%permission denied%' then 'perm' when msg ilike '%only for renter%' then 'renteronly' when msg ilike '%does not exist%' then 'missing' else left(msg,60) end;
    end;
    if expected = 'ERR' then
      return (case when res like 'ERR:%' then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160);
    elsif expected like 'ERR:%' then
      return (case when res like 'ERR:%:' || substr(expected,5) then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160) || ' (want ' || expected || ')';
    elsif expected like '~%' then
      return (case when res like substr(expected,2) then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160) || ' (want like ' || substr(expected,2) || ')';
    else
      return (case when res = expected then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160) || ' (want ' || expected || ')';
    end if;
  end $f$;
  insert into auth.users (id, email, raw_user_meta_data) values
    (ua,'zz20-a@example.invalid','{"first_name":"Ann","last_name":"Zza"}'), (ub,'zz20-b@example.invalid','{"first_name":"Bob","last_name":"Zzb"}'),
    (ur,'zz20-r@example.invalid','{"first_name":"Rae","last_name":"Zzr"}'), (uad,'zz20-ad@example.invalid','{"first_name":"Ada","last_name":"Zzad"}');
  insert into public.admin_users (user_id) values (uad);
  update public.users set account_restricted = true, restricted_reason = 'under_18' where id = ur;
  insert into public.pi_auto_groups default values returning id into pg1;

  -- ===== BASELINE: the holes on today's schema (service role can target a paused account) =====
  out := out || pg_temp.t('B0 BASELINE: service_role can insert a notification for the paused user (the hole)', '1', null, 'service_role', 'd', format($q$insert into public.notifications (user_id, type, title) values (%L, 'activity_nudge', 'x')$q$, ur)) || E'\n';
  out := out || pg_temp.t('B1 BASELINE: service_role can store a match score involving the paused user (the hole)', '1', null, 'service_role', 'd', format($q$insert into public.match_scores (user_id, target_id) values (%L, %L)$q$, ua, ur)) || E'\n';
  out := out || pg_temp.t('B2 BASELINE: service_role can put the paused user into an auto group (the hole)', '1', null, 'service_role', 'd', format($q$insert into public.pi_auto_group_members (group_id, user_id) values (%L, %L)$q$, pg1, ur)) || E'\n';
  delete from public.notifications where user_id = ur; delete from public.match_scores where target_id = ur; delete from public.pi_auto_group_members where user_id = ur;

  -- ===== DDL under test: draft 20 =====
-- 20_service_writes_skip_restricted.sql
-- STATUS: DRAFT v1. NOT APPLIED. Written Dec 2 2026 (ET). Needs review + explicit approval before apply. Applied name when approved: step8_20_service_writes_skip_restricted.
-- Requires drafts 17 and 18 (applied): uses private.is_restricted / private.is_staff.
-- WHY (Elon residual 3): draft 17's write guard (restricted_write_guard) returns early when there is no JWT user (service role, SQL editor, sign-up trigger), so a
--   service-role Edge Function can still create rows that TARGET a paused (restricted) account. The code side is fixed in the Edge Functions (supabase/functions/_shared/
--   restricted.ts, local, not deployed); this file is the database BACKSTOP so a function that is missed, or a new one, cannot reach a paused account.
-- WHAT: one BEFORE INSERT trigger function, attached to 4 tables the service-role functions write for other users:
--     public.notifications          (user_id)               -> the row is DROPPED silently (trigger returns NULL; AFTER triggers/webhooks never fire, so no push either),
--                                                              except account-notice types (type like 'account\_%' or 'data\_export%' or 'legal\_%'), which still go through.
--     public.pi_auto_group_members  (user_id)               -> RAISES 42501 'This action is not available.' (fail loud: a half-assembled auto group must not look complete).
--     public.match_scores           (user_id, target_id)    -> DROPPED silently (a score involving a paused account is never stored).
--     public.ai_group_suggestions   (suggested_to_user_id)  -> DROPPED silently.
--   Staff callers (private.is_staff(auth.uid())) are exempt. Everyone else, including service_role and the SQL editor, is covered (that is the point).
-- NOT IN THIS FILE (stay in code): filtering paused people out of reads (candidate pools, suggestions); that is what the Edge Function changes do.
-- RISKS: (1) a notifications row meant for a paused user vanishes: intended; nothing in the app reads them (paused users only see the paused screen).
--   (2) pi_auto_group_members raise: pi-auto-assemble already excludes paused renters in code; the raise is a backstop and would abort that insert.
--   (3) cost: one primary-key lookup per inserted row on each of these tables (notifications is the busiest; current volume ~100 rows).
--   (4) 'profile_incomplete' notifications (98 rows today) come from some existing writer; paused users will simply stop receiving them.
-- Does NOT change existing rows, policies, grants, or other triggers. Rollback: 20_service_writes_skip_restricted.rollback.sql.

create or replace function public.restricted_service_write_guard()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  me uuid := auth.uid();
  j jsonb := to_jsonb(new);
  col text;
  v uuid;
begin
  if me is not null and private.is_staff(me) then
    return new;
  end if;
  -- account notices (deletion/export/legal) may still reach a paused account
  if tg_table_name = 'notifications' and coalesce(j ->> 'type', '') ~ '^(account_|data_export|legal_)' then
    return new;
  end if;
  foreach col in array tg_argv loop
    v := nullif(j ->> col, '')::uuid;
    if v is not null and private.is_restricted(v) then
      if tg_table_name = 'pi_auto_group_members' then
        raise exception 'This action is not available.' using errcode = '42501';
      end if;
      return null;   -- drop the row, no error, no AFTER triggers
    end if;
  end loop;
  return new;
end
$function$;

revoke all on function public.restricted_service_write_guard() from public, anon, authenticated;

drop trigger if exists restricted_service_guard on public.notifications;
create trigger restricted_service_guard before insert on public.notifications
  for each row execute function public.restricted_service_write_guard('user_id');

drop trigger if exists restricted_service_guard on public.pi_auto_group_members;
create trigger restricted_service_guard before insert on public.pi_auto_group_members
  for each row execute function public.restricted_service_write_guard('user_id');

drop trigger if exists restricted_service_guard on public.match_scores;
create trigger restricted_service_guard before insert on public.match_scores
  for each row execute function public.restricted_service_write_guard('user_id', 'target_id');

drop trigger if exists restricted_service_guard on public.ai_group_suggestions;
create trigger restricted_service_guard before insert on public.ai_group_suggestions
  for each row execute function public.restricted_service_write_guard('suggested_to_user_id');

  out := out || pg_temp.t('A1 service_role notification for the paused user is dropped (0 rows, no error)', '0', null, 'service_role', 'd', format($q$insert into public.notifications (user_id, type, title) values (%L, 'activity_nudge', 'x')$q$, ur)) || E'\n';
  out := out || pg_temp.t('A2 ...and nothing was stored', '0', null, 'service_role', 'q', format($q$select count(*)::text from public.notifications where user_id = %L$q$, ur)) || E'\n';
  out := out || pg_temp.t('A3 service_role notification for a normal user still works', '1', null, 'service_role', 'd', format($q$insert into public.notifications (user_id, type, title) values (%L, 'activity_nudge', 'x')$q$, ua)) || E'\n';
  out := out || pg_temp.t('A4 an account notice (type account_deleted) can still reach the paused user', '1', null, 'service_role', 'd', format($q$insert into public.notifications (user_id, type, title) values (%L, 'account_deleted', 'x')$q$, ur)) || E'\n';
  out := out || pg_temp.t('A5 data_export notice can still reach the paused user', '1', null, 'service_role', 'd', format($q$insert into public.notifications (user_id, type, title) values (%L, 'data_export_ready', 'x')$q$, ur)) || E'\n';
  out := out || pg_temp.t('A6 staff (JWT sub = admin) can notify the paused user', '1', uad, 'service_role', 'd', format($q$insert into public.notifications (user_id, type, title) values (%L, 'activity_nudge', 'x')$q$, ur)) || E'\n';
  out := out || pg_temp.t('A7 match score involving the paused user (as target) is dropped', '0', null, 'service_role', 'd', format($q$insert into public.match_scores (user_id, target_id) values (%L, %L)$q$, ua, ur)) || E'\n';
  out := out || pg_temp.t('A8 match score involving the paused user (as user) is dropped', '0', null, 'service_role', 'd', format($q$insert into public.match_scores (user_id, target_id) values (%L, %L)$q$, ur, ua)) || E'\n';
  out := out || pg_temp.t('A9 match score between two normal users still works', '1', null, 'service_role', 'd', format($q$insert into public.match_scores (user_id, target_id) values (%L, %L)$q$, ua, ub)) || E'\n';
  out := out || pg_temp.t('A10 pi_auto_group_members for the paused user FAILS loudly (42501)', 'ERR:This action is not available.%', null, 'service_role', 'd', format($q$insert into public.pi_auto_group_members (group_id, user_id) values (%L, %L)$q$, pg1, ur)) || E'\n';
  out := out || pg_temp.t('A11 pi_auto_group_members for a normal user still works', '1', null, 'service_role', 'd', format($q$insert into public.pi_auto_group_members (group_id, user_id) values (%L, %L)$q$, pg1, ua)) || E'\n';
  out := out || pg_temp.t('A12 ai_group_suggestions to the paused user is dropped', '0', null, 'service_role', 'd', format($q$insert into public.ai_group_suggestions (suggested_to_user_id, suggested_member_ids, avg_compatibility) values (%L, array[%L]::uuid[], 80)$q$, ur, ua)) || E'\n';
  out := out || pg_temp.t('A13 ai_group_suggestions to a normal user still works', '1', null, 'service_role', 'd', format($q$insert into public.ai_group_suggestions (suggested_to_user_id, suggested_member_ids, avg_compatibility) values (%L, array[%L]::uuid[], 80)$q$, ua, ub)) || E'\n';
  out := out || pg_temp.t('A14 the trigger function is not callable by clients (no EXECUTE for authenticated)', 'ERR:perm', ua, 'authenticated', 'q', $q$select public.restricted_service_write_guard()::text$q$) || E'\n';
  out := out || pg_temp.t('A15 a normal signed-in user inserting a notification for a normal user: unchanged (RLS decides, not this trigger)', '~%', ua, 'authenticated', 'd', format($q$insert into public.notifications (user_id, type, title) values (%L, 'x', 'x')$q$, ub)) || E'\n';
  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
