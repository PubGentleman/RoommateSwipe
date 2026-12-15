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
