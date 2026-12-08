-- 89_gender_privacy_users_and_roommate_preference.test_always_aborts.sql
-- ALWAYS-ABORTING TEST for draft 89 (draft 37 + roommate preference columns). ONE DO block: fixtures through the real sign-up trigger chain, baseline leak checks,
-- applies the draft DDL, re-checks, applies the rollback, checks the old state, then RAISEs EXCEPTION so EVERYTHING is rolled back (nothing persists).
-- Runs as SET LOCAL ROLE anon / authenticated / service_role with simulated request.jwt.claims.
do $outer$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); uh uuid := gen_random_uuid();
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
      res := 'ERR:' || st || ':' || case when msg ilike '%permission denied%' then 'perm' when msg ilike '%row-level security%' then 'rls' else left(msg,60) end;
    end;
    if expected like 'ERR:%' then
      return (case when res like 'ERR:%:' || substr(expected,5) then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160) || ' (want ' || expected || ')';
    else
      return (case when res = expected then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res,160) || ' (want ' || expected || ')';
    end if;
  end $f$;

  insert into auth.users (id, email, raw_user_meta_data) values
    (ua,'zz89-a@example.invalid','{"first_name":"Ann","last_name":"Zza","role":"renter"}'),
    (ub,'zz89-b@example.invalid','{"first_name":"Bob","last_name":"Zzb","role":"renter"}'),
    (uc,'zz89-c@example.invalid','{"first_name":"Cat","last_name":"Zzc","role":"renter"}'),
    (uh,'zz89-h@example.invalid','{"first_name":"Hal","last_name":"Zzh","role":"host"}');
  update public.users set gender = 'woman', role = 'renter', onboarding_step = 'complete' where id = ua;
  update public.users set gender = 'man',   role = 'renter', onboarding_step = 'complete' where id = ub;
  update public.users set gender = 'woman', role = 'renter', onboarding_step = 'complete' where id = uc;
  update public.users set role = 'host' where id = uh;
  insert into public.profiles (user_id) values (ua) on conflict do nothing;
  insert into public.profiles (user_id) values (ub) on conflict do nothing;
  insert into public.profiles (user_id) values (uc) on conflict do nothing;
  update public.profiles set household_gender_preference = 'female_only', gender_filter_opt_in = true where user_id = ua;
  update public.profiles set household_gender_preference = 'any', gender_filter_opt_in = false where user_id = ub;
  perform set_config('request.jwt.claims', '', true);

  -- ===== BASELINE (before the draft) =====
  out := out || pg_temp.t('B0 BASELINE leak: another renter CAN read ua users.gender today', 'woman', ub, 'authenticated', 'q', format($q$select gender from public.users where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('B1 BASELINE leak: a host CAN read ua roommate preference today', 'female_only', uh, 'authenticated', 'q', format($q$select household_gender_preference from public.profiles where user_id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('B2 BASELINE leak: a host CAN read ua gender_filter_opt_in today', 'true', uh, 'authenticated', 'q', format($q$select gender_filter_opt_in::text from public.profiles where user_id = %L$q$, ua)) || E'\n';

  -- ===== DDL (draft 89) =====
revoke select (gender) on public.users from anon, authenticated;
revoke select (household_gender_preference, gender_filter_opt_in) on public.profiles from anon, authenticated;

  -- users.gender
  out := out || pg_temp.t('G1 another renter cannot read ua users.gender', 'ERR:perm', ub, 'authenticated', 'q', format($q$select gender from public.users where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('G2 a host cannot read ua users.gender', 'ERR:perm', uh, 'authenticated', 'q', format($q$select gender from public.users where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('G3 where gender = ... (inference) refused', 'ERR:perm', ub, 'authenticated', 'q', $q$select count(*)::text from public.users where gender = 'woman'$q$) || E'\n';
  out := out || pg_temp.t('G4 embedded profiles->users join cannot reach gender', 'ERR:perm', ub, 'authenticated', 'q', $q$select count(*)::text from public.profiles p join public.users u on u.id = p.user_id where u.gender = 'woman'$q$) || E'\n';
  out := out || pg_temp.t('G5 anon cannot read gender', 'ERR:perm', null, 'anon', 'q', format($q$select gender from public.users where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('G6 own gender via get_my_user()', 'woman', ua, 'authenticated', 'q', $q$select gender from public.get_my_user()$q$) || E'\n';
  out := out || pg_temp.t('G7 get_my_user returns only the caller row', '1', ub, 'authenticated', 'q', $q$select count(*)::text from public.get_my_user()$q$) || E'\n';
  out := out || pg_temp.t('G8 setting own gender still works', '1', ua, 'authenticated', 'd', format($q$update public.users set gender = 'prefer_not_to_say' where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('G8b clearing own gender still works', '1', ua, 'authenticated', 'd', format($q$update public.users set gender = null where id = %L$q$, ua)) || E'\n';
  update public.users set gender = 'woman' where id = ua;
  out := out || pg_temp.t('G9 cannot set another user gender (RLS, 0 rows)', '0', ub, 'authenticated', 'd', format($q$update public.users set gender = 'man' where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('G10 service_role (Edge Functions) still reads gender', 'woman', null, 'service_role', 'q', format($q$select gender from public.users where id = %L$q$, ua)) || E'\n';

  -- roommate preference columns
  out := out || pg_temp.t('P1 a host cannot read ua household_gender_preference', 'ERR:perm', uh, 'authenticated', 'q', format($q$select household_gender_preference from public.profiles where user_id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('P2 another renter cannot read ua household_gender_preference', 'ERR:perm', ub, 'authenticated', 'q', format($q$select household_gender_preference from public.profiles where user_id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('P3 a host cannot read ua gender_filter_opt_in', 'ERR:perm', uh, 'authenticated', 'q', format($q$select gender_filter_opt_in from public.profiles where user_id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('P4 another renter cannot read ua gender_filter_opt_in', 'ERR:perm', ub, 'authenticated', 'q', format($q$select gender_filter_opt_in from public.profiles where user_id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('P5 not even your own preference via the table (own value comes from get_my_profile)', 'ERR:perm', ua, 'authenticated', 'q', format($q$select household_gender_preference from public.profiles where user_id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('P6 inference: where household_gender_preference = ... refused', 'ERR:perm', uh, 'authenticated', 'q', $q$select count(*)::text from public.profiles where household_gender_preference = 'female_only'$q$) || E'\n';
  out := out || pg_temp.t('P7 inference: order by gender_filter_opt_in refused', 'ERR:perm', uh, 'authenticated', 'q', $q$select count(*)::text from (select user_id from public.profiles order by gender_filter_opt_in) s$q$) || E'\n';
  out := out || pg_temp.t('P8 embedded users->profiles(...) join returning the preference refused', 'ERR:perm', uh, 'authenticated', 'q', format($q$select p.household_gender_preference from public.users u join public.profiles p on p.user_id = u.id where u.id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('P9 select * on profiles refused (already true before: other private columns)', 'ERR:perm', uh, 'authenticated', 'q', format($q$select count(*)::text from (select * from public.profiles where user_id = %L) s$q$, ua)) || E'\n';
  out := out || pg_temp.t('P10 anon cannot read the preference', 'ERR:perm', null, 'anon', 'q', format($q$select household_gender_preference from public.profiles where user_id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('P11 own preference via get_my_profile()', 'female_only/true', ua, 'authenticated', 'q', $q$select household_gender_preference || '/' || gender_filter_opt_in::text from public.get_my_profile()$q$) || E'\n';
  out := out || pg_temp.t('P12 get_my_profile returns only the caller row', '1', ub, 'authenticated', 'q', $q$select count(*)::text from public.get_my_profile()$q$) || E'\n';
  out := out || pg_temp.t('P13 setting own preference + opt-in still works', '1', ua, 'authenticated', 'd', format($q$update public.profiles set household_gender_preference = 'same_gender', gender_filter_opt_in = true where user_id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('P13b ...and get_my_profile shows it', 'same_gender', ua, 'authenticated', 'q', $q$select household_gender_preference from public.get_my_profile()$q$) || E'\n';
  out := out || pg_temp.t('P14 cannot set another user preference (RLS, 0 rows)', '0', ub, 'authenticated', 'd', format($q$update public.profiles set household_gender_preference = 'any' where user_id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('P15 UPDATE ... RETURNING household_gender_preference from a client refused (documented side effect)', 'ERR:perm', ua, 'authenticated', 'q', format($q$with u as (update public.profiles set household_gender_preference = 'any' where user_id = %L returning household_gender_preference) select count(*)::text from u$q$, ua)) || E'\n';
  out := out || pg_temp.t('P16 UPDATE ... RETURNING user_id (app save path) still works', '1', ua, 'authenticated', 'q', format($q$with u as (update public.profiles set household_gender_preference = 'female_only' where user_id = %L returning user_id) select count(*)::text from u$q$, ua)) || E'\n';
  out := out || pg_temp.t('P17 service_role still reads preference + opt-in', 'female_only/true', null, 'service_role', 'q', format($q$select household_gender_preference || '/' || gender_filter_opt_in::text from public.profiles where user_id = %L$q$, ua)) || E'\n';

  -- other public columns still readable (deck, host browse)
  out := out || pg_temp.t('D1 other users public columns readable (users + embedded lifestyle profiles)', '2', uh, 'authenticated', 'q', format($q$select count(*)::text from (select u.id, u.display_name, u.avatar_url, p.budget_max, p.sleep_schedule, p.cleanliness from public.users u left join public.profiles p on p.user_id = u.id where u.id in (%L, %L)) s$q$, ua, ub)) || E'\n';

  -- server-side roommate filter (draft 52, SECURITY DEFINER) still reads the columns as owner and applies both sides
  out := out || pg_temp.t('F1 reciprocal: ub (man, no pref) does NOT get ua (woman, opted in female_only)', '', ub, 'authenticated', 'q', format($q$select coalesce(string_agg(x::text, ','), '') from public.filter_roommate_candidates(array[%1$L]::uuid[]) x$q$, ua, ub, uc)) || E'\n';
  out := out || pg_temp.t('F2 viewer side: ua (opted in female_only) does NOT get ub (man)', '', ua, 'authenticated', 'q', format($q$select coalesce(string_agg(x::text, ','), '') from public.filter_roommate_candidates(array[%2$L]::uuid[]) x$q$, ua, ub, uc)) || E'\n';
  out := out || pg_temp.t('F3 viewer side: ua gets uc (woman)', '1', ua, 'authenticated', 'q', format($q$select count(*)::text from public.filter_roommate_candidates(array[%3$L]::uuid[]) x$q$, ua, ub, uc)) || E'\n';
  out := out || pg_temp.t('F4 reciprocal: uc (woman, no pref) gets ua (opted in female_only)', '1', uc, 'authenticated', 'q', format($q$select count(*)::text from public.filter_roommate_candidates(array[%1$L]::uuid[]) x$q$, ua, ub, uc)) || E'\n';
  out := out || pg_temp.t('F5 chip override any for this request: ua gets ub', '1', ua, 'authenticated', 'q', format($q$select count(*)::text from public.filter_roommate_candidates(array[%2$L]::uuid[], null, 'any') x$q$, ua, ub, uc)) || E'\n';
  out := out || pg_temp.t('F6 anon cannot call the filter', 'ERR:perm', null, 'anon', 'q', format($q$select count(*)::text from public.filter_roommate_candidates(array[%1$L]::uuid[]) x$q$, ua, ub, uc)) || E'\n';

  -- ===== ROLLBACK =====
grant select (gender) on public.users to authenticated;
grant select (household_gender_preference, gender_filter_opt_in) on public.profiles to authenticated;
  out := out || pg_temp.t('R1 AFTER ROLLBACK: signed-in users can read gender again', 'woman', ub, 'authenticated', 'q', format($q$select gender from public.users where id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('R2 AFTER ROLLBACK: signed-in users can read the preference again', 'female_only', uh, 'authenticated', 'q', format($q$select household_gender_preference from public.profiles where user_id = %L$q$, ua)) || E'\n';
  out := out || pg_temp.t('R3 AFTER ROLLBACK: anon still cannot', 'ERR:perm', null, 'anon', 'q', format($q$select household_gender_preference from public.profiles where user_id = %L$q$, ua)) || E'\n';

  raise exception 'RESULT_89%', E'\n' || out;
end
$outer$;
