-- 51_identity_selfie_checks.test_always_aborts.sql: ALWAYS-ABORTING TEST for draft 51 (ID + selfie-match ledger and result handling). Needs draft 50 applied (this test applies 50 inline first).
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

  -- ===== draft 50 (prerequisite, inlined) =====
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

  out := out || (case when to_regclass('private.identity_checks') is null then 'PASS ' else 'FAIL ' end) || 'B BASELINE: draft 51 not applied yet' || E'\n';

  -- ===== DDL (draft 51) =====
-- 51_identity_selfie_checks.sql  (DRAFT, NOT APPLIED. Local build only. Needs draft 50 applied first.)
-- ID + selfie-match check through Stripe Identity (vendor holds the images; we store NO image, NO face template, NO ID number, NO name/DOB from the ID).
-- A ledger row per Stripe session lets the webhook find the user from OUR record (not from request metadata), caps how many sessions a user can open,
-- remembers which sessions have been told to redact, and sets the existing flags users.identity_verified / users.selfie_verified (service role only).
-- Badges: identity_verified => "ID verified (identity only)"; selfie_verified => "Selfie matched to ID". Neither changes matching or ranking.
-- Adds NO column to public.users and changes NO grant on it.

create table if not exists private.identity_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'stripe_identity' check (provider = 'stripe_identity'),
  session_id text not null unique check (session_id ~ '^vs_[A-Za-z0-9_]{6,100}$'),
  selfie_required boolean not null default true,
  status text not null default 'created' check (status in ('created', 'processing', 'verified', 'requires_input', 'canceled')),
  document_ok boolean,
  selfie_ok boolean,
  last_error_code text check (last_error_code is null or last_error_code ~ '^[a-z0-9_]{1,60}$'),
  redaction_status text not null default 'none' check (redaction_status in ('none', 'requested', 'redacted')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists identity_checks_user_idx on private.identity_checks (user_id, created_at desc);
alter table private.identity_checks enable row level security;
revoke all on table private.identity_checks from public, anon, authenticated;

-- Edge Function (service role), before returning a Stripe session to the user.
create or replace function public.svc_identity_session_created(p_user uuid, p_session_id text, p_selfie_required boolean, p_copy_version text, p_global_daily_cap integer default 200)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u record; n integer;
begin
  if p_user is null or p_session_id is null or p_session_id !~ '^vs_[A-Za-z0-9_]{6,100}$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('identity_session:' || p_user::text, 0));
  select coalesce(x.account_restricted, false) as r, coalesce(x.is_deleted, false) as d, coalesce(x.identity_verified, false) as idv, coalesce(x.selfie_verified, false) as sv
    into u from public.users x where x.id = p_user;
  if not found or u.r or u.d then return jsonb_build_object('ok', false, 'reason', 'not_allowed'); end if;
  if u.idv and (u.sv or not coalesce(p_selfie_required, true)) then return jsonb_build_object('ok', false, 'reason', 'already_verified'); end if;
  if coalesce(p_selfie_required, true) and not exists (
       select 1 from private.verification_consents c where c.user_id = p_user and c.kind = 'selfie_biometric' and c.copy_version = p_copy_version) then
    return jsonb_build_object('ok', false, 'reason', 'consent_required');
  end if;
  select count(*) into n from private.verification_attempts a where a.user_id = p_user and a.kind = 'identity_session' and a.created_at > now() - interval '24 hours';
  if n >= 5 then return jsonb_build_object('ok', false, 'reason', 'rate_limited'); end if;
  select count(*) into n from private.verification_attempts a where a.kind = 'identity_session' and a.created_at > now() - interval '24 hours';
  if n >= greatest(coalesce(p_global_daily_cap, 200), 1) then return jsonb_build_object('ok', false, 'reason', 'capacity'); end if;
  insert into private.identity_checks (user_id, session_id, selfie_required) values (p_user, p_session_id, coalesce(p_selfie_required, true));
  insert into private.verification_attempts (user_id, kind) values (p_user, 'identity_session');
  return jsonb_build_object('ok', true);
end $$;

-- Edge Function (service role), from the signed Stripe webhook after it read the VerificationReport.
-- Sets flags only for a session we created, only on 'verified', and never downgrades a verified session.
create or replace function public.svc_identity_result(p_session_id text, p_status text, p_document_ok boolean, p_selfie_ok boolean, p_error_code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r private.identity_checks%rowtype; sel boolean; doc boolean;
begin
  if p_status not in ('processing', 'verified', 'requires_input', 'canceled') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_status');
  end if;
  select * into r from private.identity_checks where session_id = p_session_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'unknown_session'); end if;
  if r.status = 'verified' then
    return jsonb_build_object('ok', true, 'user_id', r.user_id, 'status', 'verified', 'unchanged', true);
  end if;
  doc := coalesce(p_document_ok, false);
  sel := coalesce(p_selfie_ok, false);
  if p_status = 'verified' and (not doc or (r.selfie_required and not sel)) then
    -- Provider said verified but the report does not back up every check we require: do not award anything.
    update private.identity_checks set status = 'requires_input', document_ok = doc, selfie_ok = sel, last_error_code = 'report_mismatch', completed_at = now() where id = r.id;
    return jsonb_build_object('ok', false, 'reason', 'report_mismatch', 'user_id', r.user_id);
  end if;
  update private.identity_checks
     set status = p_status, document_ok = p_document_ok, selfie_ok = p_selfie_ok,
         last_error_code = case when p_status = 'verified' then null else coalesce(left(lower(p_error_code), 60), last_error_code) end,
         completed_at = case when p_status in ('verified', 'requires_input', 'canceled') then now() else completed_at end
   where id = r.id;
  if p_status = 'verified' then
    update public.users
       set identity_verified = true, identity_verified_at = now(),
           selfie_verified = case when sel then true else coalesce(selfie_verified, false) end,
           selfie_verified_at = case when sel then now() else selfie_verified_at end,
           verification = coalesce(verification, '{}'::jsonb)
             || jsonb_build_object('government_id', jsonb_build_object('verified', true, 'verifiedAt', now(), 'provider', 'stripe_identity'))
             || case when sel then jsonb_build_object('selfie', jsonb_build_object('verified', true, 'verifiedAt', now(), 'method', 'id_match')) else '{}'::jsonb end
     where id = r.user_id;
  end if;
  return jsonb_build_object('ok', true, 'user_id', r.user_id, 'status', p_status);
end $$;

create or replace function public.svc_identity_mark_redaction(p_session_id text, p_state text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_state not in ('requested', 'redacted') then raise exception 'bad state' using errcode = '22023'; end if;
  update private.identity_checks set redaction_status = p_state where session_id = p_session_id and redaction_status <> 'redacted';
  return found;
end $$;

-- Signed-in user: my latest check (status words only; no vendor ids, no images).
create or replace function public.get_my_identity_check() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('status', c.status, 'selfieRequired', c.selfie_required, 'selfieMatched', coalesce(c.selfie_ok, false), 'errorCode', c.last_error_code, 'completedAt', c.completed_at)
       from private.identity_checks c where c.user_id = (select auth.uid()) order by c.created_at desc limit 1),
    jsonb_build_object('status', 'none'));
$$;

revoke all on function public.svc_identity_session_created(uuid, text, boolean, text, integer), public.svc_identity_result(text, text, boolean, boolean, text), public.svc_identity_mark_redaction(text, text) from public, anon, authenticated;
grant execute on function public.svc_identity_session_created(uuid, text, boolean, text, integer), public.svc_identity_result(text, text, boolean, boolean, text), public.svc_identity_mark_redaction(text, text) to service_role;
revoke all on function public.get_my_identity_check() from public, anon;
grant execute on function public.get_my_identity_check() to authenticated;

  -- ===== checks =====
  out := out || pg_temp.t('A anon cannot call svc_identity_session_created', 'ERR:perm', null, 'anon', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_a1', true, 'v1')::text$q$, ua::text)) || E'\n';
  out := out || pg_temp.t('A a signed-in user cannot call svc_identity_session_created', 'ERR:perm', ua, 'authenticated', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_a1', true, 'v1')::text$q$, ua::text)) || E'\n';
  out := out || pg_temp.t('A a signed-in user cannot call svc_identity_result (cannot self-verify)', 'ERR:perm', ua, 'authenticated', 'q', $q$select public.svc_identity_result('vs_zz51_a1', 'verified', true, true)::text$q$) || E'\n';
  out := out || pg_temp.t('A a signed-in user cannot call svc_identity_mark_redaction', 'ERR:perm', ua, 'authenticated', 'q', $q$select public.svc_identity_mark_redaction('vs_zz51_a1', 'requested')::text$q$) || E'\n';
  out := out || pg_temp.t('A a signed-in user cannot read private.identity_checks', 'ERR:perm', ua, 'authenticated', 'q', $q$select count(*)::text from private.identity_checks$q$) || E'\n';
  out := out || pg_temp.t('A selfie required but no biometric consent: refused', 'consent_required', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_a1', true, 'v1')->>'reason'$q$, ua::text)) || E'\n';
  out := out || pg_temp.t('A user A records biometric consent v1', 'true', ua, 'authenticated', 'q', $q$select public.record_my_verification_consent('selfie_biometric','v1')::text$q$) || E'\n';
  out := out || pg_temp.t('A consent for another wording version does not count', 'consent_required', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_a1', true, 'v2')->>'reason'$q$, ua::text)) || E'\n';
  out := out || pg_temp.t('A bad session id refused', 'invalid', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'not_a_session', true, 'v1')->>'reason'$q$, ua::text)) || E'\n';
  out := out || pg_temp.t('A restricted account refused', 'not_allowed', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_r1', true, 'v1')->>'reason'$q$, ur::text)) || E'\n';
  out := out || pg_temp.t('A soft-deleted account refused', 'not_allowed', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_x1', true, 'v1')->>'reason'$q$, ux::text)) || E'\n';
  out := out || pg_temp.t('A with consent: session recorded', 'true', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_a1', true, 'v1')->>'ok'$q$, ua::text)) || E'\n';
  out := out || pg_temp.t('A result for an unknown session does nothing', 'unknown_session', null, 'service_role', 'q', $q$select public.svc_identity_result('vs_zz51_nope', 'verified', true, true)->>'reason'$q$) || E'\n';
  out := out || pg_temp.t('A invalid status refused', 'invalid_status', null, 'service_role', 'q', $q$select public.svc_identity_result('vs_zz51_a1', 'approved', true, true)->>'reason'$q$) || E'\n';
  out := out || pg_temp.t('A processing is recorded and awards nothing', 'true', null, 'service_role', 'q', $q$select public.svc_identity_result('vs_zz51_a1', 'processing', null, null)->>'ok'$q$) || E'\n';
  out := out || (case when (select identity_verified or selfie_verified from public.users where id = ua) = false then 'PASS ' else 'FAIL ' end) || 'A still no badges after processing' || E'\n';
  out := out || pg_temp.t('A requires_input (face mismatch) is recorded and awards nothing', 'true', null, 'service_role', 'q', $q$select public.svc_identity_result('vs_zz51_a1', 'requires_input', true, false, 'selfie_face_mismatch')->>'ok'$q$) || E'\n';
  out := out || pg_temp.t('A user sees a status word and error code only', 'requires_input/selfie_face_mismatch', ua, 'authenticated', 'q', $q$select (public.get_my_identity_check()->>'status') || '/' || (public.get_my_identity_check()->>'errorCode')$q$) || E'\n';
  out := out || pg_temp.t('A get_my_identity_check shows no vendor session id', 'false', ua, 'authenticated', 'q', $q$select (public.get_my_identity_check()::text like '%vs\_zz51%')::text$q$) || E'\n';
  out := out || pg_temp.t('A verified but selfie not matched while selfie is required: nothing awarded', 'report_mismatch', null, 'service_role', 'q', $q$select public.svc_identity_result('vs_zz51_a1', 'verified', true, false)->>'reason'$q$) || E'\n';
  out := out || (case when (select identity_verified or selfie_verified from public.users where id = ua) = false then 'PASS ' else 'FAIL ' end) || 'A still no badges after a mismatching report' || E'\n';
  out := out || pg_temp.t('A retry with a correct report: verified', 'true', null, 'service_role', 'q', $q$select public.svc_identity_result('vs_zz51_a1', 'verified', true, true)->>'ok'$q$) || E'\n';
  out := out || (case when (select identity_verified and selfie_verified and identity_verified_at is not null and selfie_verified_at is not null from public.users where id = ua) then 'PASS ' else 'FAIL ' end) || 'A flags set: identity_verified, selfie_verified' || E'\n';
  out := out || (case when (select verification->'government_id'->>'verified' = 'true' and verification->'selfie'->>'verified' = 'true' and position('vs_' in verification::text) = 0 from public.users where id = ua) then 'PASS ' else 'FAIL ' end) || 'A public jsonb has government_id.verified and selfie.verified but no session id, name or DOB' || E'\n';
  out := out || pg_temp.t('A a late requires_input event never downgrades a verified session', 'true', null, 'service_role', 'q', $q$select (public.svc_identity_result('vs_zz51_a1', 'requires_input', false, false, 'x')->>'unchanged')$q$) || E'\n';
  out := out || (case when (select identity_verified and selfie_verified from public.users where id = ua) then 'PASS ' else 'FAIL ' end) || 'A badges still set after the late event' || E'\n';
  out := out || pg_temp.t('A already fully verified: new session refused', 'already_verified', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_a2', true, 'v1')->>'reason'$q$, ua::text)) || E'\n';
  out := out || pg_temp.t('A ID-only session needs no biometric consent', 'true', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_c1', false, 'v1')->>'ok'$q$, uc::text)) || E'\n';
  out := out || pg_temp.t('A ID-only verified: identity set, selfie NOT set', 'true', null, 'service_role', 'q', $q$select public.svc_identity_result('vs_zz51_c1', 'verified', true, null)->>'ok'$q$) || E'\n';
  out := out || (case when (select identity_verified and not selfie_verified and not (verification ? 'selfie') from public.users where id = uc) then 'PASS ' else 'FAIL ' end) || 'A badge says only what was checked: identity yes, selfie no' || E'\n';
  insert into private.verification_consents (user_id, kind, copy_version) values (ud, 'selfie_biometric', 'v1'), (ue, 'selfie_biometric', 'v1');
  out := out || pg_temp.t('A user D session 1 of 5 allowed in 24h', 'true', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_d1', true, 'v1')->>'ok'$q$, ud::text)) || E'\n';
  out := out || pg_temp.t('A user D session 2 of 5 allowed in 24h', 'true', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_d2', true, 'v1')->>'ok'$q$, ud::text)) || E'\n';
  out := out || pg_temp.t('A user D session 3 of 5 allowed in 24h', 'true', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_d3', true, 'v1')->>'ok'$q$, ud::text)) || E'\n';
  out := out || pg_temp.t('A user D session 4 of 5 allowed in 24h', 'true', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_d4', true, 'v1')->>'ok'$q$, ud::text)) || E'\n';
  out := out || pg_temp.t('A user D session 5 of 5 allowed in 24h', 'true', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_d5', true, 'v1')->>'ok'$q$, ud::text)) || E'\n';
  out := out || pg_temp.t('A the 6th session in 24h is refused (cost and abuse cap)', 'rate_limited', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_d6', true, 'v1')->>'reason'$q$, ud::text)) || E'\n';
  out := out || pg_temp.t('A global daily cap (set to 1) stops new sessions', 'capacity', null, 'service_role', 'q', format($q$select public.svc_identity_session_created(%L, 'vs_zz51_e1', true, 'v1', 1)->>'reason'$q$, ue::text)) || E'\n';
  out := out || pg_temp.t('A redaction: requested', 'true', null, 'service_role', 'q', $q$select public.svc_identity_mark_redaction('vs_zz51_a1', 'requested')::text$q$) || E'\n';
  out := out || pg_temp.t('A redaction: redacted', 'true', null, 'service_role', 'q', $q$select public.svc_identity_mark_redaction('vs_zz51_a1', 'redacted')::text$q$) || E'\n';
  out := out || pg_temp.t('A redaction never goes backwards', 'false', null, 'service_role', 'q', $q$select public.svc_identity_mark_redaction('vs_zz51_a1', 'requested')::text$q$) || E'\n';
  out := out || pg_temp.t('A bad redaction state refused', 'ERR:bad state', null, 'service_role', 'q', $q$select public.svc_identity_mark_redaction('vs_zz51_a1', 'deleted')::text$q$) || E'\n';
  select md5(coalesce(string_agg(grantee || '.' || column_name || '.' || privilege_type, ',' order by grantee, column_name, privilege_type), '')) into priv1 from information_schema.column_privileges where table_schema = 'public' and table_name = 'users';
  out := out || (case when priv0 = priv1 and (select count(*) from information_schema.columns where table_schema='public' and table_name='users') = cols0 then 'PASS ' else 'FAIL ' end) || 'A the draft changed no privilege on public.users and added no column' || E'\n';
  delete from auth.users where id = ua;
  out := out || (case when (select count(*) from private.identity_checks where user_id = ua) = 0 then 'PASS ' else 'FAIL ' end) || 'A hard delete (purge) removes the identity ledger rows for that user' || E'\n';

  -- ===== ROLLBACK (draft 51 only) =====
-- Rollback for 51_identity_selfie_checks.sql (DRAFT). Drops the functions and the ledger table. Flags already set on users (identity_verified, selfie_verified, verification) are NOT changed.
drop function if exists public.get_my_identity_check();
drop function if exists public.svc_identity_mark_redaction(text, text);
drop function if exists public.svc_identity_result(text, text, boolean, boolean, text);
drop function if exists public.svc_identity_session_created(uuid, text, boolean, text, integer);
drop table if exists private.identity_checks;

  out := out || (case when to_regclass('private.identity_checks') is null and to_regprocedure('public.svc_identity_result(text,text,boolean,boolean,text)') is null and to_regprocedure('public.get_my_identity_check()') is null then 'PASS ' else 'FAIL ' end) || 'R after rollback: ledger and functions gone' || E'\n';
  out := out || (case when to_regclass('private.phone_verifications') is not null then 'PASS ' else 'FAIL ' end) || 'R draft 50 objects untouched by rolling back 51' || E'\n';

  raise exception 'RESULT%', E'\n' || out;
end
$outer$;
