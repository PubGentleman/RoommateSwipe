-- 196_verification_badges_read.test_always_aborts.sql: ALWAYS-ABORTING TEST for draft 196 (verification badge read).
-- Run AFTER drafts 50 and 51 in the same transaction/session (the runner applies 50, 51, 196 first).
-- One DO block: fixtures, checks as anon / authenticated, then RAISE EXCEPTION so EVERYTHING is rolled back.
-- Results come back in the error text ('RESULT' + one PASS/FAIL line per check). Fixture emails end in @example.invalid.
do $outer$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); ur uuid := gen_random_uuid(); ud uuid := gen_random_uuid();
  out text := '';
  res text;
  n int;
begin
  insert into auth.users (id, email) values (ua, 'a-196@example.invalid'), (ub, 'b-196@example.invalid'), (uc, 'c-196@example.invalid'), (ur, 'r-196@example.invalid'), (ud, 'd-196@example.invalid');
  -- ua: phone verified through the server path (service role)
  perform set_config('request.jwt.claims', '', true);
  perform public.svc_phone_record_check(ua, repeat('a', 64), '1234', true);
  -- ub: ID verified (server column)
  update public.users set identity_verified = true where id = ub;
  -- uc: tries to fake badges by writing the legacy jsonb itself (client-set values must not count)
  update public.users set verification = '{"phone":{"verified":true},"government_id":{"verified":true},"selfie":{"verified":true}}'::jsonb where id = uc;
  update public.users set account_restricted = true where id = ur;
  update public.users set identity_verified = true, is_deleted = true where id = ud;

  -- authenticated viewer
  perform set_config('request.jwt.claims', json_build_object('sub', uc, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select phone_verified::text || ',' || id_verified::text || ',' || selfie_verified::text into res from public.get_verification_badges(array[ua]) ;
  out := out || (case when res = 'true,false,false' then 'PASS ' else 'FAIL ' end) || 'phone verified from private ledger -> ' || coalesce(res, 'NULL') || E'\n';
  select phone_verified::text || ',' || id_verified::text into res from public.get_verification_badges(array[ub]);
  out := out || (case when res = 'false,true' then 'PASS ' else 'FAIL ' end) || 'ID verified from locked column -> ' || coalesce(res, 'NULL') || E'\n';
  select phone_verified::text || ',' || id_verified::text || ',' || selfie_verified::text into res from public.get_verification_badges(array[uc]);
  out := out || (case when res = 'false,false,false' then 'PASS ' else 'FAIL ' end) || 'client-set verification jsonb never counts -> ' || coalesce(res, 'NULL') || E'\n';
  select count(*) into n from public.get_verification_badges(array[ua, ub, uc, ur, ud]);
  out := out || (case when n = 3 then 'PASS ' else 'FAIL ' end) || 'restricted and deleted accounts are not returned -> ' || n || E'\n';
  begin
    update public.users set identity_verified = true where id = uc;
    res := 'updated';
  exception when others then res := 'denied';
  end;
  out := out || (case when res = 'denied' then 'PASS ' else 'FAIL ' end) || 'authenticated cannot set own identity_verified -> ' || res || E'\n';
  begin
    perform count(*) from private.phone_verifications;
    res := 'read';
  exception when others then res := 'denied';
  end;
  out := out || (case when res = 'denied' then 'PASS ' else 'FAIL ' end) || 'authenticated cannot read the phone ledger directly -> ' || res || E'\n';
  begin
    perform count(*) from public.get_verification_badges(array_fill(ua, array[201]));
    res := 'ok';
  exception when others then res := 'refused';
  end;
  out := out || (case when res = 'refused' then 'PASS ' else 'FAIL ' end) || 'more than 200 ids refused -> ' || res || E'\n';
  reset role;

  -- anon
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  begin
    perform count(*) from public.get_verification_badges(array[ua]);
    res := 'ok';
  exception when others then res := 'denied';
  end;
  reset role;
  out := out || (case when res = 'denied' then 'PASS ' else 'FAIL ' end) || 'anon cannot execute -> ' || res || E'\n';

  -- rollback removes the function
  -- (executed by the runner after this test; see runner)
  raise exception 'RESULT%', E'\n' || out;
end $outer$;
