-- Admin dashboard, part 1: who is an admin, the append-only audit log, and the shared gate helpers.
-- Admins are keyed by auth user id (never by email text). RLS is on with no policies and no client grants:
-- only the DB owner (SQL via Supabase) can add or remove an admin; there is no in-app way to grant admin.
-- Rollback: /home/box/shared/roommateswipe/admin-dashboard-backup/rollback.sql

create table if not exists public.admin_users (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  role      text not null default 'read_only' check (role in ('read_only', 'admin')),
  added_at  timestamptz not null default now(),
  added_by  text
);
alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;

create table if not exists public.admin_audit_log (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  actor_id     uuid not null,
  actor_role   text not null,
  action       text not null,
  target_type  text,
  target_id    text,
  reason       text,
  before_state jsonb,
  after_state  jsonb,
  meta         jsonb
);
create index if not exists admin_audit_log_created_idx on public.admin_audit_log (created_at desc);
create index if not exists admin_audit_log_action_idx on public.admin_audit_log (action, created_at desc);
alter table public.admin_audit_log enable row level security;
revoke all on public.admin_audit_log from anon, authenticated;

-- Append-only: no UPDATE / DELETE / TRUNCATE by anyone, including admin functions. (A DB owner who really needs to
-- purge rows, e.g. test data, must disable these triggers explicitly.)
create or replace function public._admin_audit_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'admin_audit_log is append-only' using errcode = '42501';
end $$;
drop trigger if exists admin_audit_log_no_update on public.admin_audit_log;
create trigger admin_audit_log_no_update before update or delete on public.admin_audit_log
  for each row execute function public._admin_audit_immutable();
drop trigger if exists admin_audit_log_no_truncate on public.admin_audit_log;
create trigger admin_audit_log_no_truncate before truncate on public.admin_audit_log
  for each statement execute function public._admin_audit_immutable();

-- Handled flags for the inbox (additive).
alter table public.contact_messages add column if not exists handled_at timestamptz, add column if not exists handled_by uuid;
alter table public.beta_waitlist   add column if not exists handled_at timestamptz, add column if not exists handled_by uuid;

-- Pure helper: was the user authenticated (any method) within max_age seconds of `at`?  JWT `amr` entries carry the
-- time each method was used and are preserved across token refreshes, so this is the real sign-in time (not `iat`).
create or replace function public._admin_auth_recent(p_amr jsonb, p_max_age integer, p_at timestamptz)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce((
    select max((e ->> 'timestamp')::bigint)
      from jsonb_array_elements(case when jsonb_typeof(p_amr) = 'array' then p_amr else '[]'::jsonb end) e
     where (e ->> 'timestamp') ~ '^[0-9]{1,12}$'
  ), 0) >= extract(epoch from p_at)::bigint - p_max_age
$$;

-- The gate every admin RPC calls first. Returns the caller's admin role.
--   not an admin (or signed out)       -> 'forbidden'          (42501)
--   write by a read_only admin         -> 'read_only_admin'    (42501)
--   MFA enrolled but session is aal1   -> 'mfa_required'       (42501)
--   write with sign-in older than 15m  -> 'reauth_required'    (42501)
create or replace function public._admin_gate(p_write boolean default false) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text;
begin
  if v_uid is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select a.role into v_role from public.admin_users a where a.user_id = v_uid;
  if v_role is null then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_write and v_role <> 'admin' then raise exception 'read_only_admin' using errcode = '42501'; end if;
  if exists (select 1 from auth.mfa_factors f where f.user_id = v_uid and f.status = 'verified')
     and coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  if p_write and not public._admin_auth_recent((select auth.jwt()) -> 'amr', 900, now()) then
    raise exception 'reauth_required' using errcode = '42501';
  end if;
  return v_role;
end $$;

create or replace function public._admin_audit(
  p_action text, p_target_type text default null, p_target_id text default null, p_reason text default null,
  p_before jsonb default null, p_after jsonb default null, p_meta jsonb default null
) returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  insert into public.admin_audit_log (actor_id, actor_role, action, target_type, target_id, reason, before_state, after_state, meta)
  values (v_uid, coalesce((select a.role from public.admin_users a where a.user_id = v_uid), 'unknown'),
          p_action, p_target_type, p_target_id, left(p_reason, 500), p_before, p_after, p_meta);
end $$;

create or replace function public._admin_csv_cell(p_val text) returns text
language sql immutable set search_path = '' as $$
  -- quote everything, double the quotes, and defuse spreadsheet formulas
  select '"' || replace(case when p_val ~ '^[=+@\t\r-]' then '''' || p_val else coalesce(p_val, '') end, '"', '""') || '"'
$$;

-- Reconcile the old role check: admin now means "has a row in admin_users with role admin".
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()) and a.role = 'admin')
$$;

revoke all on function public._admin_audit_immutable() from public, anon, authenticated;
revoke all on function public._admin_gate(boolean) from public, anon, authenticated;
revoke all on function public._admin_audit(text, text, text, text, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public._admin_auth_recent(jsonb, integer, timestamptz) from public, anon, authenticated;
revoke all on function public._admin_csv_cell(text) from public, anon, authenticated;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;
