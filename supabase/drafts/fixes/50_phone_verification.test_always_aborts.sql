-- 50_phone_verification.test_always_aborts.sql: ALWAYS-ABORTING TEST for draft 50 (phone verification: keyed hash + last 4, consent and rate-limit ledgers).
-- ALWAYS-ABORTING TEST. One DO block: temporary fixtures (auth.users rows, the real sign-up trigger chain creates public.users), applies the draft DDL then its rollback,
-- tests as SET LOCAL ROLE anon/authenticated/service_role with simulated JWT claims, then RAISEs EXCEPTION so EVERYTHING is rolled back (nothing applied, nothing persisted).
-- Results come back in the error text ('RESULT' + one PASS/FAIL line per check). Fixture emails end in @example.invalid. Run read-only table-count baseline (163 tables) AFTER.
do $outer$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); ud uuid := gen_random_uuid(); ue uuid := gen_random_uuid();
  ur uuid := gen_random_uuid(); ux uuid := gen_random_uuid();
  h1 text := repeat('a', 64); h2 text := repeat('b', 64); h3 text := repeat('c', 64); h4 text := repeat('d', 64);
  priv0 text; priv1 text; cols0 bigint; n bigint; tx text;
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
      res := 'ERR:' || st || ':' || case when msg ilike '%row-level security%' then 'rls' when msg ilike '%permission denied%' then 'perm' when msg ilike '%does not exist%' then 'missing' else left(msg,60) end;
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
    (ua,'zz50-a@example.invalid','{"first_name":"Ann","last_name":"Zzfix"}'), (ub,'zz50-b@example.invalid','{"first_name":"Bob","last_name":"Zzfix"}'), (uc,'zz50-c@example.invalid','{"first_name":"Cy","last_name":"Zzfix"}'),
    (ud,'zz50-d@example.invalid','{"first_name":"Di","last_name":"Zzfix"}'), (ue,'zz50-e@example.invalid','{"first_name":"Ed","last_name":"Zzfix"}'),
    (ur,'zz50-restricted@example.invalid','{"first_name":"Rae","last_name":"Zzfix"}'), (ux,'zz50-deleted@example.invalid','{"first_name":"Xan","last_name":"Zzfix"}');
  update public.users set account_restricted = true where id = ur;
  update public.users set is_deleted = true where id = ux;
  perform set_config('request.jwt.claims', '', true);
  select md5(coalesce(string_agg(grantee || '.' || column_name || '.' || privilege_type, ',' order by grantee, column_name, privilege_type), '')) into priv0
    from information_schema.column_privileges where table_schema = 'public' and table_name = 'users';
  select count(*) into cols0 from information_schema.columns where table_schema = 'public' and table_name = 'users';
  out := out || (case when to_regclass('private.phone_verifications') is null then 'PASS ' else 'FAIL ' end) || 'B BASELINE: draft not applied yet (no private.phone_verifications)' || E'\n';

  -- ===== DDL =====
-- 50_phone_verification.sql  (DRAFT, NOT APPLIED. Local build only; needs Elon's go + aborting test + baseline before any prod apply.)
-- Phone number check: stores ONLY a keyed hash (HMAC computed in the Edge Function with a server secret) and the last 4 digits.
-- The raw number is never written to the database. The public badge is users.verification->'phone' = {verified, verifiedAt} (no hash, no last 4).
-- Also creates the consent ledger (shared with draft 51 selfie check) and the rate-limit ledger.
-- Needs: schema private (exists), public.users(id, account_restricted, is_deleted, verification), auth.users. Adds NO column to public.users and changes NO grant on it.
-- Writes happen only through SECURITY DEFINER functions: svc_* = service_role only (Edge Functions), *_my_* = signed-in user, own row only.

-- 1) Consent ledger (what the user agreed to, which wording version, when). No IP address, no device data.
create table if not exists private.verification_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('phone_sms', 'selfie_biometric')),
  copy_version text not null check (length(copy_version) between 1 and 40),
  accepted_at timestamptz not null default now(),
  unique (user_id, kind, copy_version)
);

-- 2) Verified phone (one number per account, one account per number).
create table if not exists private.phone_verifications (
  user_id uuid primary key references auth.users(id) on delete cascade,
  phone_hash text not null unique check (phone_hash ~ '^[0-9a-f]{64}$'),
  phone_last4 text not null check (phone_last4 ~ '^[0-9]{4}$'),
  verified_at timestamptz not null default now()
);

-- 3) Attempt ledger for rate limits and the daily spend/toll-fraud circuit breaker. Prune after 7 days (private.prune_verification_attempts).
create table if not exists private.verification_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('phone_send', 'phone_check_fail', 'phone_check_ok', 'identity_session')),
  phone_hash text,
  created_at timestamptz not null default now()
);
create index if not exists verification_attempts_user_kind_idx on private.verification_attempts (user_id, kind, created_at desc);
create index if not exists verification_attempts_phone_idx on private.verification_attempts (phone_hash, kind, created_at desc) where phone_hash is not null;
create index if not exists verification_attempts_kind_idx on private.verification_attempts (kind, created_at desc);

alter table private.verification_consents enable row level security;
alter table private.phone_verifications enable row level security;
alter table private.verification_attempts enable row level security;
revoke all on table private.verification_consents, private.phone_verifications, private.verification_attempts from public, anon, authenticated;
revoke all on sequence private.verification_attempts_id_seq from public, anon, authenticated;

create or replace function private.prune_verification_attempts() returns bigint
language plpgsql security definer set search_path = '' as $$
declare n bigint;
begin
  delete from private.verification_attempts where created_at < now() - interval '7 days';
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.prune_verification_attempts() from public, anon, authenticated;

-- 4) Signed-in user: record consent to a specific wording version.
create or replace function public.record_my_verification_consent(p_kind text, p_version text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_kind not in ('phone_sms', 'selfie_biometric') then raise exception 'unknown consent kind' using errcode = '22023'; end if;
  if p_version is null or length(p_version) not between 1 and 40 then raise exception 'bad version' using errcode = '22023'; end if;
  if not exists (select 1 from public.users u where u.id = uid and not coalesce(u.is_deleted, false) and not coalesce(u.account_restricted, false)) then
    raise exception 'account not available' using errcode = '42501';
  end if;
  insert into private.verification_consents (user_id, kind, copy_version) values (uid, p_kind, p_version)
  on conflict (user_id, kind, copy_version) do nothing;
  return true;
end $$;
revoke all on function public.record_my_verification_consent(text, text) from public, anon;
grant execute on function public.record_my_verification_consent(text, text) to authenticated;

-- 5) Edge Function (service role): may we send a code to this number hash for this user?
create or replace function public.svc_phone_start(p_user uuid, p_phone_hash text, p_copy_version text, p_global_daily_cap integer default 300)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u record; n integer;
begin
  if p_user is null or p_phone_hash is null or p_phone_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('phone_start:' || p_user::text, 0));
  select coalesce(x.account_restricted, false) as r, coalesce(x.is_deleted, false) as d into u from public.users x where x.id = p_user;
  if not found or u.r or u.d then return jsonb_build_object('ok', false, 'reason', 'not_allowed'); end if;
  if not exists (select 1 from private.verification_consents c where c.user_id = p_user and c.kind = 'phone_sms' and c.copy_version = p_copy_version) then
    return jsonb_build_object('ok', false, 'reason', 'consent_required');
  end if;
  if exists (select 1 from private.phone_verifications v where v.user_id = p_user and v.phone_hash = p_phone_hash) then
    return jsonb_build_object('ok', false, 'reason', 'already_verified');
  end if;
  -- Held by another account (including one inside its 30-day restore window). Same generic answer to the client as 'invalid'.
  if exists (select 1 from private.phone_verifications v where v.phone_hash = p_phone_hash and v.user_id <> p_user) then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;
  select count(*) into n from private.verification_attempts a where a.user_id = p_user and a.kind = 'phone_send' and a.created_at > now() - interval '1 hour';
  if n >= 3 then return jsonb_build_object('ok', false, 'reason', 'rate_limited'); end if;
  select count(*) into n from private.verification_attempts a where a.user_id = p_user and a.kind = 'phone_send' and a.created_at > now() - interval '24 hours';
  if n >= 6 then return jsonb_build_object('ok', false, 'reason', 'rate_limited'); end if;
  select count(*) into n from private.verification_attempts a where a.phone_hash = p_phone_hash and a.kind = 'phone_send' and a.created_at > now() - interval '24 hours';
  if n >= 5 then return jsonb_build_object('ok', false, 'reason', 'rate_limited'); end if;
  -- Circuit breaker against SMS pumping / runaway spend: total sends in 24h across all users.
  select count(*) into n from private.verification_attempts a where a.kind = 'phone_send' and a.created_at > now() - interval '24 hours';
  if n >= greatest(coalesce(p_global_daily_cap, 300), 1) then return jsonb_build_object('ok', false, 'reason', 'capacity'); end if;
  insert into private.verification_attempts (user_id, kind, phone_hash) values (p_user, 'phone_send', p_phone_hash);
  return jsonb_build_object('ok', true);
end $$;

-- 6) Edge Function (service role): is this user locked out of entering codes (5 wrong codes in the last hour)?
create or replace function public.svc_phone_check_allowed(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  select count(*) into n from private.verification_attempts a where a.user_id = p_user and a.kind = 'phone_check_fail' and a.created_at > now() - interval '1 hour';
  if n >= 5 then return jsonb_build_object('ok', false, 'reason', 'locked'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- 7) Edge Function (service role): record the provider's answer. On success: keyed hash + last 4 saved, public badge set.
create or replace function public.svc_phone_record_check(p_user uuid, p_phone_hash text, p_last4 text, p_ok boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or p_phone_hash is null or p_phone_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if not coalesce(p_ok, false) then
    insert into private.verification_attempts (user_id, kind, phone_hash) values (p_user, 'phone_check_fail', p_phone_hash);
    return jsonb_build_object('ok', false, 'reason', 'incorrect');
  end if;
  if p_last4 is null or p_last4 !~ '^[0-9]{4}$' then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  if not exists (select 1 from public.users x where x.id = p_user and not coalesce(x.is_deleted, false) and not coalesce(x.account_restricted, false)) then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  begin
    insert into private.phone_verifications (user_id, phone_hash, phone_last4) values (p_user, p_phone_hash, p_last4)
    on conflict (user_id) do update set phone_hash = excluded.phone_hash, phone_last4 = excluded.phone_last4, verified_at = now();
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end;
  insert into private.verification_attempts (user_id, kind, phone_hash) values (p_user, 'phone_check_ok', p_phone_hash);
  update public.users set verification = jsonb_set(coalesce(verification, '{}'::jsonb), '{phone}', jsonb_build_object('verified', true, 'verifiedAt', now())) where id = p_user;
  return jsonb_build_object('ok', true);
end $$;

-- 8) Signed-in user: my own phone check state (last 4 only) and removal.
create or replace function public.get_my_phone_verification() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('verified', true, 'last4', v.phone_last4, 'verifiedAt', v.verified_at) from private.phone_verifications v where v.user_id = (select auth.uid())),
    jsonb_build_object('verified', false));
$$;

create or replace function public.remove_my_phone_verification() returns boolean
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  delete from private.phone_verifications where user_id = uid;
  update public.users set verification = coalesce(verification, '{}'::jsonb) - 'phone' where id = uid;
  return true;
end $$;

revoke all on function public.svc_phone_start(uuid, text, text, integer), public.svc_phone_check_allowed(uuid), public.svc_phone_record_check(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.svc_phone_start(uuid, text, text, integer), public.svc_phone_check_allowed(uuid), public.svc_phone_record_check(uuid, text, text, boolean) to service_role;
revoke all on function public.get_my_phone_verification(), public.remove_my_phone_verification() from public, anon;
grant execute on function public.get_my_phone_verification(), public.remove_my_phone_verification() to authenticated;

  -- ===== checks =====
  out := out || pg_temp.t('A anon cannot call svc_phone_start', 'ERR:perm', null, 'anon', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')::text$q$, ua, h1)) || E'\n';
  out := out || pg_temp.t('A a signed-in user cannot call svc_phone_start (service role only)', 'ERR:perm', ua, 'authenticated', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')::text$q$, ua::text, h1)) || E'\n';
  out := out || pg_temp.t('A a signed-in user cannot call svc_phone_record_check (cannot self-verify)', 'ERR:perm', ua, 'authenticated', 'q', format($q$select public.svc_phone_record_check(%L, %L, '1234', true)::text$q$, ua::text, h1)) || E'\n';
  out := out || pg_temp.t('A a signed-in user cannot call svc_phone_check_allowed', 'ERR:perm', ua, 'authenticated', 'q', format($q$select public.svc_phone_check_allowed(%L)::text$q$, ua::text)) || E'\n';
  out := out || pg_temp.t('A a signed-in user cannot read private.phone_verifications', 'ERR:perm', ua, 'authenticated', 'q', $q$select count(*)::text from private.phone_verifications$q$) || E'\n';
  out := out || pg_temp.t('A a signed-in user cannot read the consent ledger', 'ERR:perm', ua, 'authenticated', 'q', $q$select count(*)::text from private.verification_consents$q$) || E'\n';
  out := out || pg_temp.t('A anon cannot record consent', 'ERR:perm', null, 'anon', 'q', $q$select public.record_my_verification_consent('phone_sms','v1')::text$q$) || E'\n';
  out := out || pg_temp.t('A anon cannot call prune', 'ERR:perm', null, 'anon', 'q', $q$select private.prune_verification_attempts()::text$q$) || E'\n';
  out := out || pg_temp.t('A signed-in user cannot call prune', 'ERR:perm', ua, 'authenticated', 'q', $q$select private.prune_verification_attempts()::text$q$) || E'\n';
  out := out || pg_temp.t('A no consent yet: start is refused', 'consent_required', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')->>'reason'$q$, ua::text, h1)) || E'\n';
  out := out || pg_temp.t('A consent with an unknown kind is refused', 'ERR:unknown consent kind', ua, 'authenticated', 'q', $q$select public.record_my_verification_consent('face_scan','v1')::text$q$) || E'\n';
  out := out || pg_temp.t('A user A records phone consent', 'true', ua, 'authenticated', 'q', $q$select public.record_my_verification_consent('phone_sms','v1')::text$q$) || E'\n';
  out := out || pg_temp.t('A recording the same consent twice is harmless', 'true', ua, 'authenticated', 'q', $q$select public.record_my_verification_consent('phone_sms','v1')::text$q$) || E'\n';
  out := out || (case when (select count(*) from private.verification_consents where user_id = ua) = 1 then 'PASS ' else 'FAIL ' end) || 'A exactly one consent row for A' || E'\n';
  out := out || pg_temp.t('A a restricted account cannot record consent', 'ERR:account not available', ur, 'authenticated', 'q', $q$select public.record_my_verification_consent('phone_sms','v1')::text$q$) || E'\n';
  out := out || pg_temp.t('A a malformed hash is refused', 'invalid', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, 'not-a-hash', 'v1')->>'reason'$q$, ua::text)) || E'\n';
  out := out || pg_temp.t('A consent for a different wording version does not count', 'consent_required', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v2')->>'reason'$q$, ua::text, h1)) || E'\n';
  out := out || pg_temp.t('A send 1 of 3 allowed in an hour', 'true', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')->>'ok'$q$, ua::text, h1)) || E'\n';
  out := out || pg_temp.t('A send 2 of 3 allowed in an hour', 'true', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')->>'ok'$q$, ua::text, h1)) || E'\n';
  out := out || pg_temp.t('A send 3 of 3 allowed in an hour', 'true', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')->>'ok'$q$, ua::text, h1)) || E'\n';
  out := out || pg_temp.t('A the 4th send within an hour is rate limited (per user)', 'rate_limited', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')->>'reason'$q$, ua::text, h1)) || E'\n';
  insert into private.verification_consents (user_id, kind, copy_version) values (ub, 'phone_sms', 'v1'), (uc, 'phone_sms', 'v1'), (ud, 'phone_sms', 'v1'), (ue, 'phone_sms', 'v1'), (ur, 'phone_sms', 'v1'), (ux, 'phone_sms', 'v1');
  out := out || pg_temp.t('A user B, same number: send 4 of 5 for that number allowed', 'true', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')->>'ok'$q$, ub::text, h1)) || E'\n';
  out := out || pg_temp.t('A user B, same number: send 5 of 5 allowed', 'true', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')->>'ok'$q$, ub::text, h1)) || E'\n';
  out := out || pg_temp.t('A the 6th send to one number in 24h is rate limited (per number, across users)', 'rate_limited', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')->>'reason'$q$, ub::text, h1)) || E'\n';
  out := out || pg_temp.t('A a restricted account cannot start', 'not_allowed', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')->>'reason'$q$, ur::text, h2)) || E'\n';
  out := out || pg_temp.t('A a soft-deleted account cannot start', 'not_allowed', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')->>'reason'$q$, ux::text, h2)) || E'\n';
  out := out || pg_temp.t('A circuit breaker: with a daily cap of 1 and sends already logged, new sends are refused', 'capacity', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1', 1)->>'reason'$q$, uc::text, h2)) || E'\n';
  out := out || pg_temp.t('A wrong code is recorded and refused', 'incorrect', null, 'service_role', 'q', format($q$select public.svc_phone_record_check(%L, %L, '1234', false)->>'reason'$q$, ud::text, h3)) || E'\n';
  out := out || pg_temp.t('A before 5 wrong codes the user may keep trying', 'true', null, 'service_role', 'q', format($q$select public.svc_phone_check_allowed(%L)->>'ok'$q$, ud::text)) || E'\n';
  for i in 1..4 loop perform public.svc_phone_record_check(ud, h3, '1234', false); end loop;
  out := out || pg_temp.t('A after 5 wrong codes in an hour the user is locked out', 'locked', null, 'service_role', 'q', format($q$select public.svc_phone_check_allowed(%L)->>'reason'$q$, ud::text)) || E'\n';
  out := out || pg_temp.t('A a malformed last 4 is refused on success', 'invalid', null, 'service_role', 'q', format($q$select public.svc_phone_record_check(%L, %L, '12', true)->>'reason'$q$, ua::text, h4)) || E'\n';
  out := out || pg_temp.t('A success for a restricted account is refused', 'not_allowed', null, 'service_role', 'q', format($q$select public.svc_phone_record_check(%L, %L, '1234', true)->>'reason'$q$, ur::text, h4)) || E'\n';
  out := out || pg_temp.t('A correct code: user A verified', 'true', null, 'service_role', 'q', format($q$select public.svc_phone_record_check(%L, %L, '4321', true)->>'ok'$q$, ua::text, h4)) || E'\n';
  out := out || (case when (select verification->'phone'->>'verified' from public.users where id = ua) = 'true' then 'PASS ' else 'FAIL ' end) || 'A the public badge is set: verification->''phone''->>''verified'' = true' || E'\n';
  out := out || (case when (select position('4321' in verification::text) + position(h4 in verification::text) from public.users where id = ua) = 0 then 'PASS ' else 'FAIL ' end) || 'A the public jsonb holds neither the hash nor the last 4 nor a number' || E'\n';
  out := out || (case when (select count(*) from private.phone_verifications where user_id = ua and phone_hash = h4 and phone_last4 = '4321') = 1 and (select count(*) from information_schema.columns where table_schema = 'private' and table_name = 'phone_verifications') = 4 then 'PASS ' else 'FAIL ' end) || 'A the stored row has the hash and the last 4 only (4 columns: user, hash, last4, verified_at)' || E'\n';
  out := out || pg_temp.t('A user A sees their own last 4 and nothing else sensitive', '4321', ua, 'authenticated', 'q', $q$select public.get_my_phone_verification()->>'last4'$q$) || E'\n';
  out := out || pg_temp.t('A user B does not see A''s phone state (own state only)', 'false', ub, 'authenticated', 'q', $q$select public.get_my_phone_verification()->>'verified'$q$) || E'\n';
  out := out || pg_temp.t('A anon cannot read phone state', 'ERR:perm', null, 'anon', 'q', $q$select public.get_my_phone_verification()::text$q$) || E'\n';
  out := out || pg_temp.t('A same number on a second account: refused as unavailable (record)', 'unavailable', null, 'service_role', 'q', format($q$select public.svc_phone_record_check(%L, %L, '4321', true)->>'reason'$q$, ub::text, h4)) || E'\n';
  out := out || pg_temp.t('A same number on a second account: refused as unavailable (start)', 'unavailable', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')->>'reason'$q$, uc::text, h4)) || E'\n';
  out := out || pg_temp.t('A the owner asking again gets already_verified', 'already_verified', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')->>'reason'$q$, ua::text, h4)) || E'\n';
  update public.users set is_deleted = true where id = ua;
  out := out || (case when (select count(*) from private.phone_verifications where user_id = ua) = 1 then 'PASS ' else 'FAIL ' end) || 'A soft delete keeps the phone record (30-day restore) ' || E'\n';
  out := out || pg_temp.t('A while A is in the 30-day window the number is still held', 'unavailable', null, 'service_role', 'q', format($q$select public.svc_phone_start(%L, %L, 'v1')->>'reason'$q$, uc::text, h4)) || E'\n';
  update public.users set is_deleted = false where id = ua;
  out := out || pg_temp.t('A after restore the badge state is intact', 'true', ua, 'authenticated', 'q', $q$select public.get_my_phone_verification()->>'verified'$q$) || E'\n';
  out := out || pg_temp.t('A user removes their phone check', 'true', ua, 'authenticated', 'q', $q$select public.remove_my_phone_verification()::text$q$) || E'\n';
  out := out || (case when (select count(*) from private.phone_verifications where user_id = ua) = 0 and not ((select verification from public.users where id = ua) ? 'phone') then 'PASS ' else 'FAIL ' end) || 'A after removal: row gone and badge key gone' || E'\n';
  out := out || pg_temp.t('A after removal the freed number can be verified by someone else', 'true', null, 'service_role', 'q', format($q$select public.svc_phone_record_check(%L, %L, '4321', true)->>'ok'$q$, ub::text, h4)) || E'\n';
  out := out || pg_temp.t('A changing number replaces the old hash (one row per user)', 'true', null, 'service_role', 'q', format($q$select public.svc_phone_record_check(%L, %L, '9999', true)->>'ok'$q$, ub::text, h1)) || E'\n';
  out := out || (case when (select count(*) from private.phone_verifications where user_id = ub and phone_last4 = '9999') = 1 and (select count(*) from private.phone_verifications where user_id = ub) = 1 then 'PASS ' else 'FAIL ' end) || 'A one row for B with the new last 4' || E'\n';
  select count(*) into n from private.verification_attempts; perform private.prune_verification_attempts();
  out := out || (case when (select count(*) from private.verification_attempts) = n then 'PASS ' else 'FAIL ' end) || 'A prune keeps rows younger than 7 days' || E'\n';
  update private.verification_attempts set created_at = now() - interval '8 days' where user_id = ub;
  perform private.prune_verification_attempts();
  out := out || (case when (select count(*) from private.verification_attempts where user_id = ub) = 0 then 'PASS ' else 'FAIL ' end) || 'A prune removes rows older than 7 days' || E'\n';
  select md5(coalesce(string_agg(grantee || '.' || column_name || '.' || privilege_type, ',' order by grantee, column_name, privilege_type), '')) into priv1 from information_schema.column_privileges where table_schema = 'public' and table_name = 'users';
  out := out || (case when priv0 = priv1 and (select count(*) from information_schema.columns where table_schema='public' and table_name='users') = cols0 then 'PASS ' else 'FAIL ' end) || 'A the draft changed no privilege on public.users (and added no column)' || E'\n';
  out := out || pg_temp.t('A a signed-in user still cannot write verification or phone flags directly', 'ERR:perm', ua, 'authenticated', 'd', $q$update public.users set verification = '{"phone":{"verified":true}}' where id = (select auth.uid())$q$) || E'\n';
  delete from auth.users where id = ub;
  out := out || (case when (select count(*) from private.phone_verifications where user_id = ub) + (select count(*) from private.verification_consents where user_id = ub) + (select count(*) from private.verification_attempts where user_id = ub) = 0 then 'PASS ' else 'FAIL ' end) || 'A hard delete (purge) removes the hash, consent and attempts for that user' || E'\n';

  -- ===== ROLLBACK =====
-- Rollback for 50_phone_verification.sql (DRAFT). Drops the functions and the three private tables.
-- WARNING: this deletes consent records, verified-phone hashes and the attempt ledger. It does NOT clear users.verification->'phone' (flags already set stay; clear them with the last statement if wanted).
-- Draft 51 depends on private.verification_consents and private.verification_attempts: roll 51 back FIRST.
drop function if exists public.get_my_phone_verification();
drop function if exists public.remove_my_phone_verification();
drop function if exists public.svc_phone_record_check(uuid, text, text, boolean);
drop function if exists public.svc_phone_check_allowed(uuid);
drop function if exists public.svc_phone_start(uuid, text, text, integer);
drop function if exists public.record_my_verification_consent(text, text);
drop function if exists private.prune_verification_attempts();
drop table if exists private.verification_attempts;
drop table if exists private.phone_verifications;
drop table if exists private.verification_consents;
update public.users set verification = verification - 'phone' where verification ? 'phone';

  out := out || (case when to_regclass('private.phone_verifications') is null and to_regclass('private.verification_consents') is null and to_regclass('private.verification_attempts') is null then 'PASS ' else 'FAIL ' end) || 'R after rollback: tables gone' || E'\n';
  out := out || (case when to_regprocedure('public.svc_phone_start(uuid,text,text,integer)') is null and to_regprocedure('public.get_my_phone_verification()') is null and to_regprocedure('public.record_my_verification_consent(text,text)') is null and to_regprocedure('private.prune_verification_attempts()') is null then 'PASS ' else 'FAIL ' end) || 'R after rollback: functions gone' || E'\n';
  out := out || (case when (select count(*) from public.users where verification ? 'phone') = 0 then 'PASS ' else 'FAIL ' end) || 'R after rollback: no users.verification has a phone key' || E'\n';

  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
