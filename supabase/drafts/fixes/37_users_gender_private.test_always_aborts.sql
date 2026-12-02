-- 37_users_gender_private.test_always_aborts.sql
-- ALWAYS-ABORTING TEST for draft 37 (users.gender private). Runs inside ONE DO block: temporary fixtures (auth.users via the real sign-up trigger chain), applies the draft DDL then its rollback,
-- tests as SET LOCAL ROLE anon/authenticated/service_role with simulated JWT claims, then RAISEs EXCEPTION so EVERYTHING is rolled back (nothing applied, nothing persisted).
-- Results come back in the error text ('RESULT' + one PASS/FAIL line per check). Needs drafts 15-18 applied (they are).
-- Baseline-count check plan (run AFTER, read-only): all 161 tables equal the latest counts snapshot in fixes/applied/.

do $outer$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); tx text;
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
      res := coalesce(res, 'NULL');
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
    (ua,'zz37-a@example.invalid','{"first_name":"Ann","last_name":"Zza"}'), (ub,'zz37-b@example.invalid','{"first_name":"Bob","last_name":"Zzb"}'), (uc,'zz37-c@example.invalid','{"first_name":"Cat","last_name":"Zzc"}');
  update public.users set gender = 'woman' where id = ua;
  update public.users set gender = 'man' where id = ub;
  insert into public.profiles (user_id, budget_max, sleep_schedule, cleanliness) values (ua, 1500, 'early', 4) on conflict do nothing;
  perform set_config('request.jwt.claims', '', true);
  out := out || pg_temp.t('B0 BASELINE: another signed-in user CAN read ua gender today (the leak)', 'woman', ub, 'authenticated', 'q', format($q$select gender from public.users where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('B1 BASELINE: anon cannot read gender', 'ERR:perm', null, 'anon', 'q', format($q$select gender from public.users where id = %L$q$, ua)) || E'\n';

  -- ===== DDL =====
revoke select (gender) on public.users from anon, authenticated;

  out := out || pg_temp.t('A1 another signed-in user cannot read ua gender', 'ERR:perm', ub, 'authenticated', 'q', format($q$select gender from public.users where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('A2 not even your own gender via the table (own value comes from the RPC)', 'ERR:perm', ua, 'authenticated', 'q', format($q$select gender from public.users where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('A3 no filter inference: where gender = ... fails', 'ERR:perm', ub, 'authenticated', 'q', $q$select count(*)::text from public.users where gender = 'woman'$q$) || E'\n';
  out := out || pg_temp.t('A4 no existence inference: gender is not null fails', 'ERR:perm', ub, 'authenticated', 'q', $q$select count(*)::text from public.users where gender is not null$q$) || E'\n';
  out := out || pg_temp.t('A5 embedded/joined select (PostgREST embed = SQL join) cannot reach gender', 'ERR:perm', ub, 'authenticated', 'q', $q$select count(*)::text from public.profiles p join public.users u on u.id = p.user_id where u.gender = 'woman'$q$) || E'\n';
  out := out || pg_temp.t('A5b joined select that returns gender fails', 'ERR:perm', ub, 'authenticated', 'q', format($q$select u.gender from public.profiles p join public.users u on u.id = p.user_id where u.id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('A6 select * on users still fails (private columns already blocked it)', 'ERR:perm', ub, 'authenticated', 'q', format($q$select count(*)::text from (select * from public.users where id = %L) s$q$, ua)) || E'\n';
  out := out || pg_temp.t('A7 anon still cannot read gender', 'ERR:perm', null, 'anon', 'q', format($q$select gender from public.users where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('A8 public columns still readable for other users (name, photo, age, occupation, bio)', '1', ub, 'authenticated', 'q', format($q$select count(*)::text from (select id, display_name, avatar_url, age, occupation, bio from public.users where id = %L) s$q$, ua)) || E'\n';
  out := out || pg_temp.t('A9 ua reads OWN gender through get_my_user()', 'woman', ua, 'authenticated', 'q', $q$select gender from public.get_my_user()$q$) || E'\n';
  out := out || pg_temp.t('A10 ub gets ONLY their own row and value (man), not ua', 'man', ub, 'authenticated', 'q', $q$select gender from public.get_my_user()$q$) || E'\n';
  out := out || pg_temp.t('A10b get_my_user returns exactly one row (own)', '1', ub, 'authenticated', 'q', $q$select count(*)::text from public.get_my_user()$q$) || E'\n';
  out := out || pg_temp.t('A11 a user who skipped gender gets NULL (nothing inferred or defaulted)', 'NULL', uc, 'authenticated', 'q', $q$select gender from public.get_my_user()$q$) || E'\n';
  out := out || pg_temp.t('A12 anon cannot call get_my_user', 'ERR:perm', null, 'anon', 'q', $q$select gender from public.get_my_user()$q$) || E'\n';
  out := out || pg_temp.t('A13 setting your own gender still works (UPDATE privilege kept)', '1', ua, 'authenticated', 'd', format($q$update public.users set gender = 'prefer_not_to_say' where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('A13b ...and the RPC shows the new value', 'prefer_not_to_say', ua, 'authenticated', 'q', $q$select gender from public.get_my_user()$q$) || E'\n';
  out := out || pg_temp.t('A14 clearing it (null) still works', '1', ua, 'authenticated', 'd', format($q$update public.users set gender = null where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('A14b ...and the RPC shows NULL', 'NULL', ua, 'authenticated', 'q', $q$select gender from public.get_my_user()$q$) || E'\n';
  out := out || pg_temp.t('A15 you cannot set another user gender (RLS)', '0', ub, 'authenticated', 'd', format($q$update public.users set gender = 'man' where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('A16 UPDATE ... RETURNING gender from a client fails (documented side effect)', 'ERR:perm', ub, 'authenticated', 'q', format($q$with u as (update public.users set gender = 'man' where id = %L returning gender) select count(*)::text from u$q$, ub)) || E'\n';
  out := out || pg_temp.t('A17 service_role (Edge Functions: pi-auto-assemble, pi-host-matchmaker) still reads gender', 'man', null, 'service_role', 'q', format($q$select gender from public.users where id = %L$q$, ub)) || E'\n';
  out := out || pg_temp.t('A18 service_role matching read: filter on gender still works', '1', null, 'service_role', 'q', format($q$select count(*)::text from public.users where gender = 'man' and id in (%L, %L, %L)$q$, ua, ub, uc)) || E'\n';
  out := out || pg_temp.t('A19 matching inputs still readable by a signed-in user (profiles lifestyle columns)', '1', ub, 'authenticated', 'q', format($q$select count(*)::text from (select user_id, budget_max, sleep_schedule, cleanliness, interests from public.profiles where user_id = %L) s$q$, ua)) || E'\n';

  -- ===== DDL =====
grant select (gender) on public.users to authenticated;

  out := out || pg_temp.t('R1 AFTER ROLLBACK: signed-in users can read gender again (previous state)', 'man', ua, 'authenticated', 'q', format($q$select gender from public.users where id = %L$q$, ub)) || E'\n';
  out := out || pg_temp.t('R2 AFTER ROLLBACK: anon still cannot', 'ERR:perm', null, 'anon', 'q', format($q$select gender from public.users where id = %L$q$, ub)) || E'\n';

  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
