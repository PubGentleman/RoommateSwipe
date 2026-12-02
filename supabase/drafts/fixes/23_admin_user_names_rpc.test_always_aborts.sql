-- 23_admin_user_names_rpc.test_always_aborts.sql
-- ALWAYS-ABORTING TEST for draft 23 (admin_user_names RPC). Runs inside ONE DO block: temporary fixtures (auth.users via the real sign-up trigger chain), applies the draft DDL(s) 23 then its rollback, tests as
-- SET LOCAL ROLE anon/authenticated/service_role with simulated JWT claims, applies the ROLLBACK and re-checks, then RAISEs EXCEPTION so EVERYTHING is rolled back
-- (nothing applied, nothing persisted). Results come back in the error text ('RESULT' + one PASS/FAIL line per check). Needs drafts 16-18 applied (they are).
-- Baseline-count check plan (run AFTER, read-only): all 161 tables equal fixes/applied/step5-baseline.json (or the latest step8 snapshot), plus catalog checks listed in step9 plan.

do $outer$
declare
  us uuid := gen_random_uuid(); un uuid := gen_random_uuid(); ut uuid := gen_random_uuid(); ids uuid[];
  out text := '';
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
    (us,'zz23-staff@example.invalid','{"full_name":"Sue Zzstaff","first_name":"Sue","last_name":"Zzstaff"}'), (un,'zz23-n@example.invalid','{"full_name":"Nat Zznormal","first_name":"Nat","last_name":"Zznormal"}'),
    (ut,'zz23-t@example.invalid','{"full_name":"Tara Zztarget","first_name":"Tara","last_name":"Zztarget"}');
  insert into public.admin_users (user_id) values (us);
  out := out || pg_temp.t('B0 BASELINE: the function does not exist yet', 'ERR:missing', us, 'authenticated', 'q', $q$select public.admin_user_names(array[gen_random_uuid()])::text$q$) || E'\n';

  -- ===== DDL =====

create or replace function public.admin_user_names(p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare v_rows jsonb;
begin
  perform public._admin_gate(false);
  if p_ids is null or cardinality(p_ids) > 200 then raise exception 'bad_request' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'full_name', u.full_name, 'email', u.email, 'avatar_url', u.avatar_url)), '[]'::jsonb)
    into v_rows from public.users u where u.id = any (p_ids);
  perform public._admin_audit('user.names', 'user', null, null, null, null, jsonb_build_object('count', cardinality(p_ids)));
  return v_rows;
end
$function$;
revoke all on function public.admin_user_names(uuid[]) from public, anon;
grant execute on function public.admin_user_names(uuid[]) to authenticated;

  out := out || pg_temp.t('A1 staff gets the full name', 'Tara Zztarget', us, 'authenticated', 'q', format($q$select (public.admin_user_names(array[%L::uuid]))->0->>'full_name'$q$, ut)) || E'\n';
  out := out || pg_temp.t('A2 staff also gets email', 'zz23-t@example.invalid', us, 'authenticated', 'q', format($q$select (public.admin_user_names(array[%L::uuid]))->0->>'email'$q$, ut)) || E'\n';
  out := out || pg_temp.t('A3 a normal signed-in user is refused', 'ERR:forbidden', un, 'authenticated', 'q', format($q$select public.admin_user_names(array[%L::uuid])::text$q$, ut)) || E'\n';
  out := out || pg_temp.t('A4 anon cannot execute it', 'ERR:perm', null, 'anon', 'q', format($q$select public.admin_user_names(array[%L::uuid])::text$q$, ut)) || E'\n';
  out := out || pg_temp.t('A5 service_role without an admin row is refused (gate needs a user)', 'ERR:forbidden', null, 'service_role', 'q', format($q$select public.admin_user_names(array[%L::uuid])::text$q$, ut)) || E'\n';
  out := out || pg_temp.t('A6 more than 200 ids is refused', 'ERR:bad_request', us, 'authenticated', 'q', $q$select public.admin_user_names((select array_agg(gen_random_uuid()) from generate_series(1,201)))::text$q$) || E'\n';
  out := out || pg_temp.t('A7 NULL ids refused', 'ERR:bad_request', us, 'authenticated', 'q', $q$select public.admin_user_names(null)::text$q$) || E'\n';
  out := out || pg_temp.t('A8 unknown id returns an empty array', '[]', us, 'authenticated', 'q', $q$select public.admin_user_names(array[gen_random_uuid()])::text$q$) || E'\n';
  -- ===== ROLLBACK =====
drop function if exists public.admin_user_names(uuid[]);

  out := out || pg_temp.t('R1 after rollback the function is gone', 'ERR:missing', us, 'authenticated', 'q', format($q$select public.admin_user_names(array[%L::uuid])::text$q$, ut)) || E'\n';

  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
