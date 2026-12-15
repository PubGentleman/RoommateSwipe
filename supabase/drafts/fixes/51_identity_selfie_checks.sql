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
