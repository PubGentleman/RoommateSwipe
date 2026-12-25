-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho),
-- although it is not recorded in supabase_migrations.schema_migrations. The "LOCAL DRAFT ONLY" wording
-- below is historical. Do NOT re-run it against production. See supabase/migrations/README.md.
-- Migration: 20261224220000_admin_phase1_tickets_controls_listings.sql
-- STATUS: LOCAL DRAFT ONLY — DO NOT APPLY TO PRODUCTION WITHOUT EXPLICIT APPROVAL.
-- Rollback: supabase/migrations/rollbacks/20261224220000_admin_phase1_tickets_controls_listings.rollback.sql
--
-- Phase 1 upgrades for Rhome /admin console:
--   1. Scoped RBAC on public.admin_users: super_admin | moderator | support | read_only
--      + super_admin-only Team & Roles RPCs with last-super_admin & self-demote guards.
--   2. Security hardening (Brainstorm catch on 109_admin_support_tables.sql & 20261201163819):
--      moves RLS policies on reports, app_config, notifications_log, photo_moderation off
--      public.users.role = 'admin' onto public.admin_users; drops direct client writes to app_config.
--   3. Unified feature flags table (public.app_feature_flags) + audited RPCs + legacy app_config seed.
--      Note: app_pricing_catalog (Stripe web + iOS ASC/RevenueCat tier picker, active lineup only —
--      NO legacy day-pass or expiring-credit SKUs) is deferred to Phase 2.
--   4. Lightweight support ticket queue (support_tickets, support_ticket_notes, support_ticket_replies)
--      with idempotent backfill from matches (is_support_thread = true) and contact_messages.
--   5. Listings, groups, host invites & photo moderation RPCs (strict privacy: zero street addresses,
--      lat/lng, commute data, unit_number, preferred_tenant_gender, or host-restricted renter fields).
--   6. User search by name (full_name / first_name+last_name / optional display_name), email, exact UUID,
--      and normalized phone (auth.users.phone + optional private.phone_verifications.phone_last4),
--      masked phone in lists, admin_get_user_detail, audited admin_reveal_user_phone, sidecar
--      admin_user_meta (beta_tag / founder_note), safety counts (never blocker identities), and
--      compliance queue (NO archive download URLs).
--   7. System health 24h heartbeat, upgraded admin_metrics (keeps all 13 existing fields), dynamic
--      prefix/exact filtering on admin_audit_list.
--
-- Schema notes verified against repo migrations:
--   * public.users has NO phone column. Only auth.users.phone exists as a raw phone column
--     (private.phone_verifications from draft 50 stores HMAC-SHA256 hash + phone_last4 only by design).
--   * public.reports uses reported_id + reported_type (001_schema.sql + 086_enhanced_reporting.sql).
--   * public.listings deposit columns (deposit_mode, security_deposit) live in draft 186 and may not
--     exist yet; RPCs detect them dynamically via information_schema.columns.
--   * public.host_invites / public.host_group_invites CHECK status IN ('pending','accepted','declined','expired')
--     (no 'cancelled'); canceling sets status = 'expired', responded_at = now().
--   * All admin RPCs are SECURITY DEFINER with SET search_path = public, call require_admin_role() first,
--     revoke EXECUTE from public/anon, grant EXECUTE to authenticated only, and audit writes.

-- ============================================================================
-- 1. SCOPED RBAC ON public.admin_users + TEAM & ROLES RPCs
-- ============================================================================

alter table public.admin_users
  add column if not exists note text,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists updated_by uuid;

-- Drop old CHECK constraint before migrating existing 'admin' rows to 'super_admin'.
alter table public.admin_users drop constraint if exists admin_users_role_check;
update public.admin_users set role = 'super_admin' where role = 'admin';
alter table public.admin_users add constraint admin_users_role_check
  check (role in ('super_admin', 'moderator', 'support', 'read_only'));

alter table public.admin_users alter column role set default 'read_only';
alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;

-- Drop any unexpected client policies and preserve explicit deny-all for Supabase Advisor hygiene.
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'admin_users' loop
    execute format('drop policy if exists %I on public.admin_users', p.policyname);
  end loop;
end $$;
create policy "admin_users_no_client_access" on public.admin_users
  for all to anon, authenticated using (false) with check (false);

-- Shared RBAC gate helper. Enforces auth, active membership in public.admin_users,
-- allowed role set, MFA when enrolled (aal2), and optional 15-min recent sign-in.
create or replace function public.require_admin_role(
  p_allowed_roles text[],
  p_require_reauth boolean default false
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text;
begin
  if v_uid is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select a.role into v_role from public.admin_users a where a.user_id = v_uid;
  if v_role is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- Defensive normalization during transition only (no policy grants 'admin').
  if v_role = 'admin' then v_role := 'super_admin'; end if;
  if p_allowed_roles is null or not (v_role = any(p_allowed_roles)) then
    raise exception 'insufficient_role' using errcode = '42501';
  end if;
  if exists (select 1 from auth.mfa_factors f where f.user_id = v_uid and f.status = 'verified')
     and coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
  if p_require_reauth and not public._admin_auth_recent((select auth.jwt()) -> 'amr', 900, now()) then
    raise exception 'reauth_required' using errcode = '42501';
  end if;
  return v_role;
end $$;

revoke all on function public.require_admin_role(text[], boolean) from public, anon, authenticated;

-- Keep legacy _admin_gate compatible: reads allow all 4 roles; writes default to super_admin only.
create or replace function public._admin_gate(p_write boolean default false) returns text
language plpgsql security definer set search_path = public as $$
begin
  if p_write then
    return public.require_admin_role(array['super_admin'], true);
  end if;
  return public.require_admin_role(array['super_admin', 'moderator', 'support', 'read_only'], false);
end $$;

revoke all on function public._admin_gate(boolean) from public, anon, authenticated;

-- Reconcile is_platform_admin(): master admin (super_admin) only.
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid()) and a.role in ('super_admin', 'admin')
  )
$$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

-- Tiny read-only schema check helper (used for optional draft 186 / draft 16 columns).
create or replace function public._admin_has_column(p_schema text, p_table text, p_column text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from information_schema.columns c
    where c.table_schema = p_schema and c.table_name = p_table and c.column_name = p_column
  )
$$;
revoke all on function public._admin_has_column(text, text, text) from public, anon, authenticated;

-- Helper: mask a phone number down to last 4 digits (e.g. ***-***-1234).
create or replace function public._admin_mask_phone(p_phone text) returns text
language sql immutable set search_path = public as $$
  select case
    when p_phone is null or length(regexp_replace(p_phone, '\D', '', 'g')) < 4 then null
    else '***-***-' || right(regexp_replace(p_phone, '\D', '', 'g'), 4)
  end
$$;
revoke all on function public._admin_mask_phone(text) from public, anon, authenticated;

-- Helper: normalize digits, stripping leading US country code '1' when 11 digits.
create or replace function public._admin_norm_phone(p_phone text) returns text
language plpgsql immutable set search_path = public as $$
declare v_d text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g');
begin
  if length(v_d) = 11 and left(v_d, 1) = '1' then
    v_d := substr(v_d, 2);
  end if;
  return nullif(v_d, '');
end $$;
revoke all on function public._admin_norm_phone(text) from public, anon, authenticated;

-- Upgraded admin_whoami: surfaces normalized role, mfa_enrolled, aal, recent_signin, name, email.
create or replace function public.admin_whoami() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text;
  v_mfa boolean;
  v_email text;
  v_name text;
begin
  if v_uid is null then return jsonb_build_object('role', null); end if;
  select a.role into v_role from public.admin_users a where a.user_id = v_uid;
  if v_role is null then return jsonb_build_object('role', null); end if;
  if v_role = 'admin' then v_role := 'super_admin'; end if;
  v_mfa := exists (select 1 from auth.mfa_factors f where f.user_id = v_uid and f.status = 'verified');
  select au.email into v_email from auth.users au where au.id = v_uid;
  select coalesce(nullif(btrim(u.full_name), ''), nullif(btrim(concat_ws(' ', u.first_name, u.last_name)), ''))
    into v_name from public.users u where u.id = v_uid;
  return jsonb_build_object(
    'role', v_role,
    'mfa_enrolled', v_mfa,
    'aal', coalesce((select auth.jwt()) ->> 'aal', 'aal1'),
    'recent_signin', public._admin_auth_recent((select auth.jwt()) -> 'amr', 900, now()),
    'email', v_email,
    'display_name', v_name
  );
end $$;

-- Team & Roles RPCs (STRICTLY super_admin ONLY)
create or replace function public.admin_list_team() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_rows jsonb;
  v_super_count integer;
begin
  perform public.require_admin_role(array['super_admin'], false);
  select count(*)::integer into v_super_count from public.admin_users where role in ('super_admin', 'admin');
  select coalesce(jsonb_agg(to_jsonb(t) order by
    case t.role when 'super_admin' then 1 when 'moderator' then 2 when 'support' then 3 else 4 end,
    t.added_at asc), '[]'::jsonb) into v_rows
  from (
    select a.user_id,
           case when a.role = 'admin' then 'super_admin' else a.role end as role,
           a.added_at, a.added_by, a.note, a.updated_at, a.updated_by,
           au.email, au.email_confirmed_at,
           coalesce(nullif(btrim(u.full_name), ''), nullif(btrim(concat_ws(' ', u.first_name, u.last_name)), '')) as display_name,
           exists (select 1 from auth.mfa_factors f where f.user_id = a.user_id and f.status = 'verified') as mfa_enrolled
      from public.admin_users a
      left join auth.users au on au.id = a.user_id
      left join public.users u on u.id = a.user_id
  ) t;
  perform public._admin_audit('team.view', 'admin_users', null, null, null, null,
    jsonb_build_object('count', jsonb_array_length(v_rows)));
  return jsonb_build_object('rows', v_rows, 'super_admin_count', v_super_count);
end $$;

create or replace function public.admin_lookup_user_for_role(p_email text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_row jsonb;
begin
  perform public.require_admin_role(array['super_admin'], false);
  if v_email = '' or position('@' in v_email) = 0 then
    raise exception 'bad_value' using errcode = '22023';
  end if;
  select jsonb_build_object(
           'user_id', au.id,
           'email', au.email,
           'display_name', coalesce(nullif(btrim(u.full_name), ''), nullif(btrim(concat_ws(' ', u.first_name, u.last_name)), '')),
           'email_confirmed_at', au.email_confirmed_at,
           'existing_role', case when a.role = 'admin' then 'super_admin' else a.role end,
           'mfa_enrolled', exists (select 1 from auth.mfa_factors f where f.user_id = au.id and f.status = 'verified')
         ) into v_row
    from auth.users au
    left join public.users u on u.id = au.id
    left join public.admin_users a on a.user_id = au.id
   where lower(au.email) = v_email
   limit 1;
  perform public._admin_audit('team.lookup', 'auth.users', null, null, null, null,
    jsonb_build_object('found', v_row is not null));
  if v_row is null then
    return jsonb_build_object('found', false, 'user', null);
  end if;
  return jsonb_build_object('found', true, 'user', v_row);
end $$;

create or replace function public.admin_upsert_team_role(
  p_user_id uuid, p_role text, p_reason text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_old_role text;
  v_super_count integer;
begin
  perform public.require_admin_role(array['super_admin'], true);
  if p_user_id is null then raise exception 'bad_value' using errcode = '22023'; end if;
  if p_role is null or p_role not in ('super_admin', 'moderator', 'support', 'read_only') then
    raise exception 'bad_value' using errcode = '22023';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select role into v_old_role from public.admin_users where user_id = p_user_id for update;
  if v_old_role = 'admin' then v_old_role := 'super_admin'; end if;

  -- HARD GUARD: cannot self-demote or remove the last active super_admin.
  if p_user_id = v_uid and p_role <> 'super_admin' then
    raise exception 'cannot_self_demote' using errcode = '42501';
  end if;
  if v_old_role = 'super_admin' and p_role <> 'super_admin' then
    select count(*)::integer into v_super_count from public.admin_users where role in ('super_admin', 'admin');
    if v_super_count <= 1 then
      raise exception 'last_super_admin' using errcode = '42501';
    end if;
  end if;

  if v_old_role is null then
    insert into public.admin_users (user_id, role, added_at, added_by, note, updated_at, updated_by)
    values (p_user_id, p_role, now(), v_uid::text, left(v_reason, 500), now(), v_uid);
  else
    update public.admin_users
       set role = p_role, note = left(v_reason, 500), updated_at = now(), updated_by = v_uid
     where user_id = p_user_id;
  end if;

  perform public._admin_audit(
    case when v_old_role is null then 'team.grant' else 'team.change_role' end,
    'admin_users', p_user_id::text, v_reason,
    jsonb_build_object('role', v_old_role),
    jsonb_build_object('role', p_role)
  );
  return jsonb_build_object('user_id', p_user_id, 'old_role', v_old_role, 'role', p_role);
end $$;

create or replace function public.admin_revoke_team_role(
  p_user_id uuid, p_reason text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_old_role text;
  v_super_count integer;
begin
  perform public.require_admin_role(array['super_admin'], true);
  if p_user_id is null then raise exception 'bad_value' using errcode = '22023'; end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'reason_required' using errcode = '22023';
  end if;

  select role into v_old_role from public.admin_users where user_id = p_user_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_old_role = 'admin' then v_old_role := 'super_admin'; end if;

  -- HARD GUARD: cannot revoke self or remove the last active super_admin.
  if p_user_id = v_uid then
    raise exception 'cannot_self_demote' using errcode = '42501';
  end if;
  if v_old_role = 'super_admin' then
    select count(*)::integer into v_super_count from public.admin_users where role in ('super_admin', 'admin');
    if v_super_count <= 1 then
      raise exception 'last_super_admin' using errcode = '42501';
    end if;
  end if;

  delete from public.admin_users where user_id = p_user_id;

  perform public._admin_audit(
    'team.revoke', 'admin_users', p_user_id::text, v_reason,
    jsonb_build_object('role', v_old_role),
    jsonb_build_object('role', null)
  );
  return jsonb_build_object('user_id', p_user_id, 'revoked_role', v_old_role);
end $$;

-- ============================================================================
-- 2. RLS HARDENING (Brainstorm catch on 109_admin_support_tables.sql & 20261201163819)
--    Re-lock reports, app_config, notifications_log, photo_moderation onto public.admin_users.
--    Drop direct client writes to app_config.
-- ============================================================================

drop policy if exists "Admins can manage reports" on public.reports;
drop policy if exists "Admins can view all reports" on public.reports;
drop policy if exists "Admins can update reports" on public.reports;
drop policy if exists "Admins can read reports" on public.reports;
drop policy if exists "Moderators can update reports" on public.reports;
drop policy if exists "Users can create reports" on public.reports;

create policy "Users can create reports" on public.reports
  for insert to authenticated with check (reporter_id = (select auth.uid()));
create schema if not exists private;
create or replace function private.has_admin_role(p_uid uuid, p_roles text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.admin_users a
    where a.user_id = p_uid
      and (case when a.role = 'admin' then 'super_admin' else a.role end) = any(p_roles)
  )
$$;
revoke all on function private.has_admin_role(uuid, text[]) from public, anon;
grant execute on function private.has_admin_role(uuid, text[]) to authenticated;

create policy "Admins can read reports" on public.reports
  for select to authenticated using (
    private.has_admin_role((select auth.uid()), array['super_admin', 'moderator', 'support', 'read_only'])
  );
create policy "Moderators can update reports" on public.reports
  for update to authenticated using (
    private.has_admin_role((select auth.uid()), array['super_admin', 'moderator'])
  ) with check (
    private.has_admin_role((select auth.uid()), array['super_admin', 'moderator'])
  );

drop policy if exists "Admins can manage app_config" on public.app_config;
drop policy if exists "Authenticated users can read app_config" on public.app_config;
-- Direct client writes to app_config are completely dropped; use admin_set_feature_flag RPC.
create policy "Authenticated users can read app_config" on public.app_config
  for select to authenticated using (auth.role() = 'authenticated');
revoke insert, update, delete on public.app_config from anon, authenticated;

drop policy if exists "Admins can manage notifications_log" on public.notifications_log;
drop policy if exists "Admins can read notifications_log" on public.notifications_log;
drop policy if exists "Super admins can write notifications_log" on public.notifications_log;
create policy "Admins can read notifications_log" on public.notifications_log
  for select to authenticated using (
    private.has_admin_role((select auth.uid()), array['super_admin', 'moderator', 'support', 'read_only'])
  );
create policy "Super admins can write notifications_log" on public.notifications_log
  for all to authenticated using (
    private.has_admin_role((select auth.uid()), array['super_admin'])
  ) with check (
    private.has_admin_role((select auth.uid()), array['super_admin'])
  );

drop policy if exists "Admins can manage photo_moderation" on public.photo_moderation;
drop policy if exists "Admins can read photo_moderation" on public.photo_moderation;
drop policy if exists "Moderators can update photo_moderation" on public.photo_moderation;
create policy "Admins can read photo_moderation" on public.photo_moderation
  for select to authenticated using (
    private.has_admin_role((select auth.uid()), array['super_admin', 'moderator', 'support', 'read_only'])
  );
create policy "Moderators can update photo_moderation" on public.photo_moderation
  for update to authenticated using (
    private.has_admin_role((select auth.uid()), array['super_admin', 'moderator'])
  ) with check (
    private.has_admin_role((select auth.uid()), array['super_admin', 'moderator'])
  );

-- ============================================================================
-- 3. UNIFIED FEATURE FLAGS (public.app_feature_flags)
--    NOTE: app_pricing_catalog (Stripe web + iOS ASC/RevenueCat tier picker,
--    active lineup only — NO day-pass / expiring-credit SKUs) is Phase 2.
-- ============================================================================

create table if not exists public.app_feature_flags (
  key text primary key,
  category text not null check (category in ('kill_switch', 'monetization', 'beta_rule', 'ui_banner')),
  value_type text not null check (value_type in ('boolean', 'integer', 'text', 'json')),
  value jsonb not null,
  label text not null,
  description text not null default '',
  high_risk boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.app_feature_flags enable row level security;
revoke all on public.app_feature_flags from anon, authenticated;

-- Seed idempotently (migrates legacy app_config 5 keys when present).
insert into public.app_feature_flags (key, category, value_type, value, label, description, high_risk)
values
  ('groups_enabled', 'kill_switch', 'boolean', 'true'::jsonb, 'Roommate groups', 'Allow creating and joining roommate groups.', false),
  ('super_interests_enabled', 'kill_switch', 'boolean', 'true'::jsonb, 'Super Interests', 'Allow sending Super Interests in discovery.', false),
  ('matching_enabled', 'kill_switch', 'boolean', 'true'::jsonb, 'Matching & swiping', 'Master switch for renter and host matching.', true),
  ('support_chat_enabled', 'kill_switch', 'boolean', 'true'::jsonb, 'In-app support chat', 'Allow users to open in-app support threads.', false),
  ('maintenance_mode', 'kill_switch', 'boolean', 'false'::jsonb, 'Maintenance mode', 'Shows maintenance notice and pauses non-admin activity.', true),
  ('signups_enabled', 'kill_switch', 'boolean', 'true'::jsonb, 'New signups', 'Allow new accounts to register on web and iOS.', true),
  ('messaging_enabled', 'kill_switch', 'boolean', 'true'::jsonb, 'Direct messaging', 'Allow sending messages in matched threads.', true),
  ('pi_ai_enabled', 'kill_switch', 'boolean', 'true'::jsonb, 'Pi AI assistant', 'Enable Pi matching assistant and AI helpers.', false),
  ('listing_publishing_enabled', 'kill_switch', 'boolean', 'true'::jsonb, 'Listing publishing', 'Allow hosts to publish new listings.', false),
  ('invite_only_beta', 'beta_rule', 'boolean', 'false'::jsonb, 'Invite-only beta', 'Require a beta invite code for new signups.', false),
  ('paywall_enabled', 'monetization', 'boolean', 'false'::jsonb, 'Subscription paywall', 'Keep OFF for free beta. Turns on Plus/Elite paywall gates.', true),
  ('paid_boosts_enabled', 'monetization', 'boolean', 'false'::jsonb, 'Paid listing boosts', 'Keep OFF for free beta. Turns on host boost checkout.', true),
  ('paid_addons_enabled', 'monetization', 'boolean', 'false'::jsonb, 'Paid add-on packs', 'Keep OFF for free beta. Turns on paid Super Interest packs.', true),
  ('nyc_only_beta', 'beta_rule', 'boolean', 'true'::jsonb, 'NYC-only beta', 'Restrict discovery and publishing to NYC beta area.', false),
  ('min_age', 'beta_rule', 'integer', '18'::jsonb, 'Minimum age', 'Legal floor: must stay >= 18.', true),
  ('ny_deposit_cap_enforced', 'beta_rule', 'boolean', 'true'::jsonb, 'NY 1-month deposit cap', 'Enforce NY HSTPA 1-month security deposit cap.', true),
  ('max_group_size', 'beta_rule', 'integer', '4'::jsonb, 'Max group size', 'Allowed range: 2 to 12 members per group.', false),
  ('announcement_banner', 'ui_banner', 'text', '""'::jsonb, 'Announcement banner', 'Optional top banner shown to users (max 280 chars).', false)
on conflict (key) do nothing;

-- Preserve any live overrides already stored in legacy app_config for its 5 keys.
update public.app_feature_flags f
   set value = to_jsonb(c.value), updated_at = coalesce(c.updated_at, now())
  from public.app_config c
 where f.key = c.key
   and c.key in ('groups_enabled', 'super_interests_enabled', 'matching_enabled', 'support_chat_enabled', 'maintenance_mode');

-- Sync live app_config.renter_paywall_enabled into paywall_enabled (false in beta).
update public.app_feature_flags f
   set value = to_jsonb(c.value), updated_at = coalesce(c.updated_at, now())
  from public.app_config c
 where f.key = 'paywall_enabled' and c.key = 'renter_paywall_enabled';

create or replace function public.admin_list_feature_flags() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_rows jsonb;
begin
  perform public.require_admin_role(array['super_admin', 'read_only'], false);
  select coalesce(jsonb_agg(to_jsonb(t) order by
    case t.category when 'kill_switch' then 1 when 'monetization' then 2 when 'beta_rule' then 3 else 4 end,
    t.key), '[]'::jsonb) into v_rows
  from (
    select f.key, f.category, f.value_type, f.value, f.label, f.description, f.high_risk,
           f.updated_at, f.updated_by,
           (select au.email from auth.users au where au.id = f.updated_by) as updated_by_email
      from public.app_feature_flags f
  ) t;
  return jsonb_build_object('rows', v_rows);
end $$;

create or replace function public.admin_set_feature_flag(
  p_key text, p_value jsonb, p_reason text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_row public.app_feature_flags%rowtype;
  v_after public.app_feature_flags%rowtype;
  v_int integer;
  v_txt text;
begin
  perform public.require_admin_role(array['super_admin'], true);
  if p_key is null or p_value is null then raise exception 'bad_value' using errcode = '22023'; end if;
  if v_reason is null or char_length(v_reason) < 3 then raise exception 'reason_required' using errcode = '22023'; end if;

  select * into v_row from public.app_feature_flags where key = p_key for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  if v_row.value_type = 'boolean' then
    if jsonb_typeof(p_value) <> 'boolean' then raise exception 'bad_value' using errcode = '22023'; end if;
  elsif v_row.value_type = 'integer' then
    if jsonb_typeof(p_value) <> 'number' then raise exception 'bad_value' using errcode = '22023'; end if;
    v_int := (p_value #>> '{}')::integer;
    if p_key = 'min_age' and v_int < 18 then raise exception 'bad_value' using errcode = '22023'; end if;
    if p_key = 'max_group_size' and (v_int < 2 or v_int > 12) then raise exception 'bad_value' using errcode = '22023'; end if;
    p_value := to_jsonb(v_int);
  elsif v_row.value_type = 'text' then
    if jsonb_typeof(p_value) <> 'string' then raise exception 'bad_value' using errcode = '22023'; end if;
    v_txt := p_value #>> '{}';
    if p_key = 'announcement_banner' and char_length(v_txt) > 280 then raise exception 'bad_value' using errcode = '22023'; end if;
  end if;

  update public.app_feature_flags
     set value = p_value, updated_at = now(), updated_by = v_uid
   where key = p_key
   returning * into v_after;

  -- Mirror legacy 5 boolean keys + live renter_paywall_enabled into public.app_config for Edge Functions & DB triggers.
  if p_key in ('groups_enabled', 'super_interests_enabled', 'matching_enabled', 'support_chat_enabled', 'maintenance_mode')
     and jsonb_typeof(p_value) = 'boolean' then
    insert into public.app_config (key, value, updated_at, updated_by)
    values (p_key, (p_value)::boolean, now(), v_uid)
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = v_uid;
  elsif p_key = 'paywall_enabled' and jsonb_typeof(p_value) = 'boolean' then
    insert into public.app_config (key, value, updated_at, updated_by)
    values ('renter_paywall_enabled', (p_value)::boolean, now(), v_uid)
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = v_uid;
  end if;

  perform public._admin_audit(
    'flag.update', 'feature_flag', p_key, v_reason,
    jsonb_build_object('value', v_row.value),
    jsonb_build_object('value', v_after.value),
    jsonb_build_object('high_risk', v_row.high_risk, 'category', v_row.category)
  );
  return to_jsonb(v_after);
end $$;

-- Public read-only helper for safe client flag checks (no audit log, no admin_users exposure).
create or replace function public.get_public_app_flags() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(f.key, f.value), '{}'::jsonb)
  from public.app_feature_flags f
$$;

-- ============================================================================
-- 4. LIGHTWEIGHT SUPPORT TICKET QUEUE
-- ============================================================================

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number bigserial unique not null,
  source text not null check (source in ('in_app_chat', 'contact_form')),
  source_id uuid not null,
  user_id uuid references public.users(id) on delete set null,
  related_report_id uuid references public.reports(id) on delete set null,
  category text not null default 'general' check (category in ('bug', 'account', 'safety', 'billing', 'general')),
  priority text not null default 'normal' check (priority in ('normal', 'urgent')),
  status text not null default 'open' check (status in ('open', 'waiting', 'resolved')),
  subject text,
  contact_email text,
  contact_name text,
  page_url text,
  platform text,
  app_version text,
  device_summary text,
  last_reply_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, source_id)
);

create index if not exists idx_support_tickets_status_created on public.support_tickets (status, created_at desc);
create index if not exists idx_support_tickets_priority on public.support_tickets (priority, status);
create index if not exists idx_support_tickets_user on public.support_tickets (user_id) where user_id is not null;

create table if not exists public.support_ticket_notes (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists idx_support_ticket_notes_ticket on public.support_ticket_notes (ticket_id, created_at asc);

create table if not exists public.support_ticket_replies (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  delivery_status text not null check (delivery_status in ('sent_in_app', 'pending_email')),
  created_at timestamptz not null default now()
);
create index if not exists idx_support_ticket_replies_ticket on public.support_ticket_replies (ticket_id, created_at asc);

alter table public.support_tickets enable row level security;
alter table public.support_ticket_notes enable row level security;
alter table public.support_ticket_replies enable row level security;
revoke all on public.support_tickets, public.support_ticket_notes, public.support_ticket_replies from anon, authenticated;

-- Idempotent backfill from existing in-app support threads (matches.is_support_thread = true).
insert into public.support_tickets (source, source_id, user_id, category, priority, status, subject, created_at, resolved_at)
select 'in_app_chat', m.id,
       case when m.user_id_1 = '00000000-0000-0000-0000-000000000001'::uuid then m.user_id_2 else m.user_id_1 end,
       'general', 'normal',
       case when m.support_status in ('closed', 'archived') then 'resolved' else 'open' end,
       'In-app support chat',
       coalesce(m.created_at, now()),
       m.closed_at
  from public.matches m
 where m.is_support_thread is true
on conflict (source, source_id) do nothing;

-- Idempotent backfill from contact_messages.
insert into public.support_tickets (source, source_id, user_id, category, priority, status, subject, contact_email, contact_name, created_at, resolved_at)
select 'contact_form', c.id,
       (select u.id from public.users u where lower(u.email) = lower(c.email) limit 1),
       case
         when lower(c.subject) like '%bug%' then 'bug'
         when lower(c.subject) like '%support%' then 'account'
         else 'general'
       end,
       'normal',
       case when c.handled_at is not null then 'resolved' else 'open' end,
       c.subject, c.email, c.name,
       coalesce(c.created_at, now()),
       c.handled_at
  from public.contact_messages c
 where coalesce(c.status, '') <> 'spam'
on conflict (source, source_id) do nothing;

create or replace function public.admin_list_support_tickets(
  p_status text default 'open',
  p_category text default 'all',
  p_priority text default 'all',
  p_search text default null,
  p_limit integer default 25,
  p_offset integer default 0
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_q text := nullif(lower(btrim(coalesce(p_search, ''))), '');
  v_total bigint;
  v_rows jsonb;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support', 'read_only'], false);
  if p_status not in ('all', 'open', 'waiting', 'resolved') then raise exception 'bad_filter' using errcode = '22023'; end if;
  if p_category not in ('all', 'bug', 'account', 'safety', 'billing', 'general') then raise exception 'bad_filter' using errcode = '22023'; end if;
  if p_priority not in ('all', 'normal', 'urgent') then raise exception 'bad_filter' using errcode = '22023'; end if;

  select count(*) into v_total
    from public.support_tickets t
    left join public.users u on u.id = t.user_id
   where (p_status = 'all' or t.status = p_status)
     and (p_category = 'all' or t.category = p_category)
     and (p_priority = 'all' or t.priority = p_priority)
     and (v_q is null or position(v_q in lower(
       coalesce(t.subject, '') || ' ' || coalesce(t.contact_email, '') || ' ' || coalesce(t.contact_name, '') || ' ' ||
       coalesce(u.full_name, '') || ' ' || coalesce(u.email, '') || ' ' || '#' || t.ticket_number::text
     )) > 0);

  select coalesce(jsonb_agg(to_jsonb(r) order by case r.priority when 'urgent' then 1 else 2 end, r.created_at asc), '[]'::jsonb)
    into v_rows
    from (
      select t.id, t.ticket_number, t.source, t.source_id, t.user_id, t.related_report_id,
             t.category, t.priority, t.status, t.subject, t.contact_email, t.contact_name,
             t.platform, t.last_reply_at, t.resolved_at, t.created_at,
             extract(epoch from (now() - t.created_at)) / 3600.0 as age_hours,
             coalesce(nullif(btrim(u.full_name), ''), t.contact_name) as user_name,
             coalesce(u.email, t.contact_email) as user_email,
             (select count(*) from public.support_ticket_notes n where n.ticket_id = t.id) as note_count,
             (select count(*) from public.support_ticket_replies rep where rep.ticket_id = t.id) as reply_count
        from public.support_tickets t
        left join public.users u on u.id = t.user_id
       where (p_status = 'all' or t.status = p_status)
         and (p_category = 'all' or t.category = p_category)
         and (p_priority = 'all' or t.priority = p_priority)
         and (v_q is null or position(v_q in lower(
           coalesce(t.subject, '') || ' ' || coalesce(t.contact_email, '') || ' ' || coalesce(t.contact_name, '') || ' ' ||
           coalesce(u.full_name, '') || ' ' || coalesce(u.email, '') || ' ' || '#' || t.ticket_number::text
         )) > 0)
       order by case t.priority when 'urgent' then 1 else 2 end, t.created_at asc
       limit v_limit offset v_offset
    ) r;

  perform public._admin_audit('ticket.list', 'support_tickets', null, null, null, null,
    jsonb_build_object('status', p_status, 'category', p_category, 'returned', jsonb_array_length(v_rows)));
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'limit', v_limit, 'offset', v_offset);
end $$;

create or replace function public.admin_get_support_ticket(p_ticket_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_t record;
  v_user jsonb;
  v_source_body text;
  v_messages jsonb := '[]'::jsonb;
  v_notes jsonb;
  v_replies jsonb;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support', 'read_only'], false);
  select * into v_t from public.support_tickets where id = p_ticket_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  if v_t.user_id is not null then
    select jsonb_build_object(
      'id', u.id, 'full_name', u.full_name, 'email', u.email, 'role', u.role,
      'status', u.status, 'account_restricted', u.account_restricted,
      'is_deleted', u.is_deleted, 'created_at', u.created_at,
      'email_confirmed_at', au.email_confirmed_at
    ) into v_user
      from public.users u
      left join auth.users au on au.id = u.id
     where u.id = v_t.user_id;
  end if;

  if v_t.source = 'contact_form' then
    select c.message into v_source_body from public.contact_messages c where c.id = v_t.source_id;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'sender_id', m.sender_id, 'content', m.content, 'created_at', m.created_at,
      'is_support', m.sender_id = '00000000-0000-0000-0000-000000000001'::uuid
    ) order by m.created_at asc), '[]'::jsonb) into v_messages
      from public.messages m where m.match_id = v_t.source_id;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id, 'body', n.body, 'created_at', n.created_at, 'author_id', n.author_id,
    'author_email', (select au.email from auth.users au where au.id = n.author_id)
  ) order by n.created_at asc), '[]'::jsonb) into v_notes
    from public.support_ticket_notes n where n.ticket_id = p_ticket_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'body', r.body, 'delivery_status', r.delivery_status, 'created_at', r.created_at,
    'author_id', r.author_id,
    'author_email', (select au.email from auth.users au where au.id = r.author_id)
  ) order by r.created_at asc), '[]'::jsonb) into v_replies
    from public.support_ticket_replies r where r.ticket_id = p_ticket_id;

  perform public._admin_audit('ticket.view', 'support_tickets', p_ticket_id::text, null, null, null, null);
  return jsonb_build_object(
    'ticket', to_jsonb(v_t) || jsonb_build_object('age_hours', extract(epoch from (now() - v_t.created_at)) / 3600.0),
    'user', v_user,
    'source_message', v_source_body,
    'thread_messages', v_messages,
    'notes', v_notes,
    'replies', v_replies
  );
end $$;

create or replace function public.admin_update_support_ticket(
  p_ticket_id uuid,
  p_status text default null,
  p_priority text default null,
  p_category text default null,
  p_user_id uuid default null,
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_before public.support_tickets%rowtype;
  v_after public.support_tickets%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support'], false);
  select * into v_before from public.support_tickets where id = p_ticket_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  if p_status is not null and p_status not in ('open', 'waiting', 'resolved') then raise exception 'bad_status' using errcode = '22023'; end if;
  if p_priority is not null and p_priority not in ('normal', 'urgent') then raise exception 'bad_value' using errcode = '22023'; end if;
  if p_category is not null and p_category not in ('bug', 'account', 'safety', 'billing', 'general') then raise exception 'bad_value' using errcode = '22023'; end if;
  if p_status = 'resolved' and (v_reason is null or char_length(v_reason) < 3) then
    raise exception 'reason_required' using errcode = '22023';
  end if;

  update public.support_tickets
     set status = coalesce(p_status, status),
         priority = coalesce(p_priority, priority),
         category = coalesce(p_category, category),
         user_id = coalesce(p_user_id, user_id),
         resolved_at = case
           when p_status = 'resolved' then now()
           when p_status in ('open', 'waiting') then null
           else resolved_at
         end,
         updated_at = now()
   where id = p_ticket_id
   returning * into v_after;

  -- Sync back to source record.
  if p_status is not null then
    if v_after.source = 'in_app_chat' then
      update public.matches
         set support_status = case when p_status = 'resolved' then 'closed' else 'open' end,
             closed_at = case when p_status = 'resolved' then now() else null end,
             closed_by = case when p_status = 'resolved' then v_uid else null end
       where id = v_after.source_id;
    elsif v_after.source = 'contact_form' then
      update public.contact_messages
         set handled_at = case when p_status = 'resolved' then now() else null end,
             handled_by = case when p_status = 'resolved' then v_uid else null end
       where id = v_after.source_id;
    end if;
  end if;

  perform public._admin_audit('ticket.update', 'support_tickets', p_ticket_id::text, v_reason,
    jsonb_build_object('status', v_before.status, 'priority', v_before.priority, 'category', v_before.category, 'user_id', v_before.user_id),
    jsonb_build_object('status', v_after.status, 'priority', v_after.priority, 'category', v_after.category, 'user_id', v_after.user_id));
  return to_jsonb(v_after);
end $$;

create or replace function public.admin_add_ticket_note(p_ticket_id uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_row public.support_ticket_notes%rowtype;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support'], false);
  if v_body is null or char_length(v_body) > 2000 then raise exception 'bad_value' using errcode = '22023'; end if;
  if not exists (select 1 from public.support_tickets where id = p_ticket_id) then raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into public.support_ticket_notes (ticket_id, author_id, body) values (p_ticket_id, v_uid, v_body) returning * into v_row;
  perform public._admin_audit('ticket.note', 'support_tickets', p_ticket_id::text, null, null, jsonb_build_object('note_id', v_row.id));
  return to_jsonb(v_row);
end $$;

-- Honest delivery status:
--   in_app_chat  -> inserts into public.messages as Rhome Support -> 'sent_in_app'
--   contact_form -> queues in support_ticket_replies with delivery_status = 'pending_email'
--                   (NO fake email-sent status; awaits approved Resend relay Edge Function).
create or replace function public.admin_reply_support_ticket(p_ticket_id uuid, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
  v_t public.support_tickets%rowtype;
  v_delivery text;
  v_row public.support_ticket_replies%rowtype;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support'], false);
  if v_body is null or char_length(v_body) > 4000 then raise exception 'bad_value' using errcode = '22023'; end if;
  select * into v_t from public.support_tickets where id = p_ticket_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  if v_t.source = 'in_app_chat' then
    v_delivery := 'sent_in_app';
    insert into public.messages (match_id, sender_id, content)
    values (v_t.source_id, '00000000-0000-0000-0000-000000000001'::uuid, v_body);
  else
    v_delivery := 'pending_email';
  end if;

  insert into public.support_ticket_replies (ticket_id, author_id, body, delivery_status)
  values (p_ticket_id, v_uid, v_body, v_delivery) returning * into v_row;

  update public.support_tickets set status = 'waiting', last_reply_at = now(), updated_at = now() where id = p_ticket_id;
  perform public._admin_audit('ticket.reply', 'support_tickets', p_ticket_id::text, null, null,
    jsonb_build_object('reply_id', v_row.id, 'delivery_status', v_delivery));
  return to_jsonb(v_row);
end $$;

create or replace function public.admin_bulk_handle_waitlist(p_ids uuid[], p_handled boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_count integer;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support'], false);
  if p_ids is null or array_length(p_ids, 1) is null or array_length(p_ids, 1) > 200 then
    raise exception 'bad_value' using errcode = '22023';
  end if;
  update public.beta_waitlist
     set handled_at = case when coalesce(p_handled, true) then now() else null end,
         handled_by = case when coalesce(p_handled, true) then v_uid else null end
   where id = any(p_ids);
  get diagnostics v_count = row_count;
  perform public._admin_audit('inbox.bulk_waitlist', 'beta_waitlist', null, null, null,
    jsonb_build_object('handled', coalesce(p_handled, true), 'updated', v_count));
  return jsonb_build_object('updated', v_count);
end $$;

-- ============================================================================
-- 5. LISTINGS, GROUPS, INVITES, PHOTO MODERATION & REPORT RBAC
--    Strict privacy: NEVER select address, coordinates, unit_number,
--    transit_info, commute data, preferred_tenant_gender, or protected renter fields.
-- ============================================================================

create or replace function public.admin_list_listings(
  p_search text default null,
  p_filter text default 'all',
  p_limit integer default 25,
  p_offset integer default 0
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_q text := nullif(lower(btrim(coalesce(p_search, ''))), '');
  v_has_dep boolean := public._admin_has_column('public', 'listings', 'security_deposit');
  v_sql text;
  v_total bigint;
  v_rows jsonb;
  v_dep_expr text;
  v_over_expr text;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support', 'read_only'], false);
  if p_filter not in ('all', 'active', 'paused', 'unpublished', 'deposit_over_cap', 'reported') then
    raise exception 'bad_filter' using errcode = '22023';
  end if;

  v_dep_expr := case when v_has_dep then 'l.security_deposit' else 'null::integer' end;
  v_over_expr := case when v_has_dep then '(l.security_deposit is not null and l.rent is not null and l.security_deposit > l.rent)' else 'false' end;

  v_sql := format($fmt$
    select count(*)::bigint
      from public.listings l
      left join public.users u on u.id = l.host_id
     where ($1 is null or position($1 in lower(coalesce(l.title, '') || ' ' || coalesce(l.city, '') || ' ' || coalesce(l.neighborhood, '') || ' ' || coalesce(u.full_name, ''))) > 0)
       and (
         $2 = 'all'
         or ($2 = 'active' and coalesce(l.is_active, false) is true and coalesce(l.is_paused, false) is false)
         or ($2 = 'paused' and coalesce(l.is_paused, false) is true)
         or ($2 = 'unpublished' and coalesce(l.is_active, false) is false)
         or ($2 = 'deposit_over_cap' and %s)
         or ($2 = 'reported' and exists (select 1 from public.reports r where r.reported_type = 'listing' and r.reported_id = l.id and r.status = 'pending'))
       )
  $fmt$, v_over_expr);
  execute v_sql into v_total using v_q, p_filter;

  v_sql := format($fmt$
    select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
      from (
        select l.id, l.host_id, u.full_name as host_name, l.title, l.rent,
               %s as security_deposit,
               %s as deposit_over_cap,
               l.bedrooms, l.bathrooms, l.city, l.state, l.neighborhood, l.room_type,
               coalesce(l.is_active, false) as is_active,
               coalesce(l.is_paused, false) as is_paused,
               coalesce(l.is_rented, false) as is_rented,
               coalesce(l.auto_hidden, false) as auto_hidden,
               l.created_at,
               (select count(*) from public.reports r where r.reported_type = 'listing' and r.reported_id = l.id) as report_count,
               (select count(*) from public.reports r where r.reported_type = 'listing' and r.reported_id = l.id and r.status = 'pending') as pending_reports
          from public.listings l
          left join public.users u on u.id = l.host_id
         where ($1 is null or position($1 in lower(coalesce(l.title, '') || ' ' || coalesce(l.city, '') || ' ' || coalesce(l.neighborhood, '') || ' ' || coalesce(u.full_name, ''))) > 0)
           and (
             $2 = 'all'
             or ($2 = 'active' and coalesce(l.is_active, false) is true and coalesce(l.is_paused, false) is false)
             or ($2 = 'paused' and coalesce(l.is_paused, false) is true)
             or ($2 = 'unpublished' and coalesce(l.is_active, false) is false)
             or ($2 = 'deposit_over_cap' and %s)
             or ($2 = 'reported' and exists (select 1 from public.reports r where r.reported_type = 'listing' and r.reported_id = l.id and r.status = 'pending'))
           )
         order by l.created_at desc
         limit $3 offset $4
      ) t
  $fmt$, v_dep_expr, v_over_expr, v_over_expr);
  execute v_sql into v_rows using v_q, p_filter, v_limit, v_offset;

  perform public._admin_audit('listing.list', 'listings', null, null, null, null,
    jsonb_build_object('filter', p_filter, 'search', v_q, 'returned', jsonb_array_length(v_rows)));
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'limit', v_limit, 'offset', v_offset, 'deposit_column_present', v_has_dep);
end $$;

create or replace function public.admin_set_listing_status(
  p_listing_id uuid, p_action text, p_reason text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  b record;
  a record;
begin
  perform public.require_admin_role(array['super_admin', 'moderator'], false);
  if p_action is null or p_action not in ('pause', 'unpublish', 'restore') then raise exception 'bad_value' using errcode = '22023'; end if;
  if v_reason is null or char_length(v_reason) < 3 then raise exception 'reason_required' using errcode = '22023'; end if;

  select id, is_active, is_paused into b from public.listings where id = p_listing_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  update public.listings
     set is_paused = case when p_action = 'pause' then true when p_action = 'restore' then false else is_paused end,
         is_active = case when p_action = 'unpublish' then false when p_action = 'restore' then true else is_active end,
         updated_at = now()
   where id = p_listing_id
   returning id, is_active, is_paused into a;

  perform public._admin_audit('listing.' || p_action, 'listing', p_listing_id::text, v_reason,
    jsonb_build_object('is_active', b.is_active, 'is_paused', b.is_paused),
    jsonb_build_object('is_active', a.is_active, 'is_paused', a.is_paused));
  return jsonb_build_object('id', a.id, 'is_active', a.is_active, 'is_paused', a.is_paused);
end $$;

create or replace function public.admin_set_group_moderation(
  p_group_id uuid, p_action text, p_reason text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  b record;
  a record;
begin
  perform public.require_admin_role(array['super_admin', 'moderator'], false);
  if p_action is null or p_action not in ('archive', 'unarchive', 'hide', 'show') then raise exception 'bad_value' using errcode = '22023'; end if;
  if v_reason is null or char_length(v_reason) < 3 then raise exception 'reason_required' using errcode = '22023'; end if;

  select id, is_archived, is_discoverable into b from public.groups where id = p_group_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  update public.groups
     set is_archived = case when p_action = 'archive' then true when p_action = 'unarchive' then false else is_archived end,
         is_discoverable = case when p_action = 'hide' then false when p_action = 'show' then true else is_discoverable end
   where id = p_group_id
   returning id, is_archived, is_discoverable into a;

  perform public._admin_audit('group.' || p_action, 'group', p_group_id::text, v_reason,
    jsonb_build_object('is_archived', b.is_archived, 'is_discoverable', b.is_discoverable),
    jsonb_build_object('is_archived', a.is_archived, 'is_discoverable', a.is_discoverable));
  return jsonb_build_object('id', a.id, 'is_archived', a.is_archived, 'is_discoverable', a.is_discoverable);
end $$;

-- Note: host_invites / host_group_invites CHECK status IN ('pending','accepted','declined','expired') (no 'cancelled').
create or replace function public.admin_cancel_host_invite(
  p_kind text, p_invite_id uuid, p_reason text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_before text;
begin
  perform public.require_admin_role(array['super_admin', 'moderator'], false);
  if p_kind not in ('renter', 'group') then raise exception 'bad_kind' using errcode = '22023'; end if;
  if v_reason is null or char_length(v_reason) < 3 then raise exception 'reason_required' using errcode = '22023'; end if;

  if p_kind = 'renter' then
    select status into v_before from public.host_invites where id = p_invite_id for update;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    update public.host_invites set status = 'expired', responded_at = now() where id = p_invite_id;
  else
    select status into v_before from public.host_group_invites where id = p_invite_id for update;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    update public.host_group_invites set status = 'expired', responded_at = now() where id = p_invite_id;
  end if;

  perform public._admin_audit('invite.cancel', 'host_' || p_kind || '_invite', p_invite_id::text, v_reason,
    jsonb_build_object('status', v_before), jsonb_build_object('status', 'expired'));
  return jsonb_build_object('id', p_invite_id, 'kind', p_kind, 'status', 'expired');
end $$;

create or replace function public.admin_list_photo_moderation(
  p_status text default 'pending', p_limit integer default 25, p_offset integer default 0
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_rows jsonb;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support', 'read_only'], false);
  if p_status not in ('all', 'pending', 'approved', 'rejected') then raise exception 'bad_filter' using errcode = '22023'; end if;

  select count(*) into v_total from public.photo_moderation pm where p_status = 'all' or pm.status = p_status;
  select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb) into v_rows from (
    select pm.id, pm.user_id, u.full_name as user_name, pm.photo_url, pm.status,
           pm.rejection_reason, pm.reviewed_by, pm.created_at, pm.reviewed_at
      from public.photo_moderation pm
      left join public.users u on u.id = pm.user_id
     where p_status = 'all' or pm.status = p_status
     order by pm.created_at desc limit v_limit offset v_offset
  ) t;
  perform public._admin_audit('photo.list', 'photo_moderation', null, null, null, null,
    jsonb_build_object('status', p_status, 'returned', jsonb_array_length(v_rows)));
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'limit', v_limit, 'offset', v_offset);
end $$;

create or replace function public.admin_review_photo_moderation(
  p_id uuid, p_decision text, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  b record;
  a record;
begin
  perform public.require_admin_role(array['super_admin', 'moderator'], false);
  if p_decision not in ('approved', 'rejected') then raise exception 'bad_status' using errcode = '22023'; end if;
  if p_decision = 'rejected' and (v_reason is null or char_length(v_reason) < 3) then
    raise exception 'reason_required' using errcode = '22023';
  end if;

  select status, rejection_reason into b from public.photo_moderation where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  update public.photo_moderation
     set status = p_decision,
         rejection_reason = case when p_decision = 'rejected' then left(v_reason, 500) else null end,
         reviewed_by = v_uid,
         reviewed_at = now()
   where id = p_id
   returning id, status, rejection_reason, reviewed_at into a;

  perform public._admin_audit('photo.' || p_decision, 'photo_moderation', p_id::text, v_reason,
    jsonb_build_object('status', b.status, 'rejection_reason', b.rejection_reason),
    jsonb_build_object('status', a.status, 'rejection_reason', a.rejection_reason));
  return to_jsonb(a);
end $$;

-- Update admin_list_reports with repeat-offender & block-graph counts (NEVER blocker identities).
create or replace function public.admin_list_reports(
  p_status text default 'pending', p_limit integer default 25, p_offset integer default 0
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_rows jsonb;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support', 'read_only'], false);
  if p_status is null or p_status not in ('all', 'pending', 'reviewed', 'resolved', 'dismissed') then
    raise exception 'bad_filter' using errcode = '22023';
  end if;
  select count(*) into v_total from public.reports r where p_status = 'all' or r.status = p_status;
  select coalesce(jsonb_agg(to_jsonb(t) order by t.sev desc, t.created_at desc), '[]'::jsonb) into v_rows from (
    select r.id, r.created_at, r.reported_type, r.reported_id, r.reason, r.details, r.status, r.severity,
           coalesce(array_length(r.evidence_paths, 1), 0) as evidence_count,
           r.resolution_note, r.resolved_at,
           r.reporter_id, (select u.full_name from public.users u where u.id = r.reporter_id) as reporter_name,
           case
             when r.reported_type = 'user' then (select u.full_name from public.users u where u.id = r.reported_id)
             when r.reported_type = 'listing' then (select l.title from public.listings l where l.id = r.reported_id)
             when r.reported_type = 'group' then (select g.name from public.groups g where g.id = r.reported_id)
           end as reported_name,
           case when r.reported_type = 'user' then
             (select count(distinct bu.blocker_id) from public.blocked_users bu
               where bu.blocked_id = r.reported_id and bu.created_at >= now() - interval '30 days')
             else 0 end as blocked_by_count_30d,
           (select count(*) from public.reports r2 where r2.reported_id = r.reported_id and r2.reported_type = r.reported_type) as prior_reports_count,
           case when r.reported_type = 'user' then
             (select count(*) from public.admin_audit_log al where al.target_type = 'user' and al.target_id = r.reported_id::text and al.action = 'user.restrict')
             else 0 end as prior_restrictions_count,
           case r.severity when 'critical' then 4 when 'high' then 3 when 'medium' then 2 else 1 end as sev
      from public.reports r
     where p_status = 'all' or r.status = p_status
     order by case r.severity when 'critical' then 4 when 'high' then 3 when 'medium' then 2 else 1 end desc, r.created_at desc
     limit v_limit offset v_offset) t;
  perform public._admin_audit('report.view', 'report', null, null, null, null,
    jsonb_build_object('status', p_status, 'limit', v_limit, 'offset', v_offset, 'returned', jsonb_array_length(v_rows)));
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'limit', v_limit, 'offset', v_offset);
end $$;

-- Update admin_resolve_report: super_admin | moderator only.
create or replace function public.admin_resolve_report(p_report_id uuid, p_status text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  b record;
  a record;
begin
  perform public.require_admin_role(array['super_admin', 'moderator'], false);
  if p_status is null or p_status not in ('reviewed', 'resolved', 'dismissed') then
    raise exception 'bad_status' using errcode = '22023';
  end if;
  if p_status in ('resolved', 'dismissed') and (v_note is null or char_length(v_note) < 3) then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  select status, resolution_note into b from public.reports where id = p_report_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.reports
     set status = p_status,
         resolution_note = coalesce(left(v_note, 1000), resolution_note),
         moderator_id = v_uid,
         resolved_at = case when p_status in ('resolved', 'dismissed') then now() else null end
   where id = p_report_id
   returning id, status, resolution_note, resolved_at into a;
  perform public._admin_audit('report.' || p_status, 'report', p_report_id::text, v_note,
    jsonb_build_object('status', b.status, 'resolution_note', b.resolution_note),
    jsonb_build_object('status', a.status, 'resolution_note', a.resolution_note));
  return jsonb_build_object('id', a.id, 'status', a.status, 'resolved_at', a.resolved_at);
end $$;

-- ============================================================================
-- 6. USER SEARCH (NAME, EMAIL, NORMALIZED PHONE), META, DETAIL, REVEAL PHONE & COMPLIANCE
-- ============================================================================

create table if not exists public.admin_user_meta (
  user_id uuid primary key references public.users(id) on delete cascade,
  beta_tag text check (beta_tag is null or char_length(beta_tag) <= 40),
  founder_note text check (founder_note is null or char_length(founder_note) <= 1000),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
alter table public.admin_user_meta enable row level security;
revoke all on public.admin_user_meta from anon, authenticated;

create or replace function public.admin_set_user_meta(
  p_user_id uuid, p_beta_tag text default null, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_tag text := nullif(btrim(coalesce(p_beta_tag, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_before jsonb;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support'], false);
  if p_user_id is null or not exists (select 1 from public.users where id = p_user_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_tag is not null and char_length(v_tag) > 40 then raise exception 'bad_value' using errcode = '22023'; end if;
  if v_note is not null and char_length(v_note) > 1000 then raise exception 'bad_value' using errcode = '22023'; end if;

  select jsonb_build_object('beta_tag', m.beta_tag, 'founder_note', m.founder_note)
    into v_before from public.admin_user_meta m where m.user_id = p_user_id;

  insert into public.admin_user_meta (user_id, beta_tag, founder_note, updated_by, updated_at)
  values (p_user_id, v_tag, v_note, v_uid, now())
  on conflict (user_id) do update
    set beta_tag = excluded.beta_tag, founder_note = excluded.founder_note,
        updated_by = v_uid, updated_at = now();

  perform public._admin_audit('user.meta', 'user', p_user_id::text, v_tag, v_before,
    jsonb_build_object('beta_tag', v_tag, 'founder_note', v_note));
  return jsonb_build_object('user_id', p_user_id, 'beta_tag', v_tag, 'founder_note', v_note);
end $$;

-- Search users by name (full_name, first_name+last_name, optional display_name),
-- email (public.users.email / auth.users.email), exact UUID, or normalized phone
-- (auth.users.phone + optional private.phone_verifications.phone_last4).
-- Phones are ALWAYS masked in list results! Minimum 4 digits for phone matching.
drop function if exists public.admin_search_users(text, integer, integer);
create or replace function public.admin_search_users(
  p_query text default null,
  p_limit integer default 25,
  p_offset integer default 0,
  p_filter text default 'all'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_q text := nullif(lower(btrim(coalesce(p_query, ''))), '');
  v_id uuid;
  v_digits text := public._admin_norm_phone(v_q);
  v_phone_query boolean := (v_q is not null and v_q ~ '^[0-9+()\-.\s]+$' and length(coalesce(v_digits, '')) >= 4);
  v_has_display_name boolean := public._admin_has_column('public', 'users', 'display_name');
  v_has_pv boolean := (to_regclass('private.phone_verifications') is not null);
  v_disp_expr text;
  v_pv_select text;
  v_pv_match text;
  v_sql text;
  v_total bigint;
  v_rows jsonb;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support', 'read_only'], false);
  if p_filter not in ('all', 'hosts', 'renters', 'restricted', 'deleted_30d', 'unverified') then
    raise exception 'bad_filter' using errcode = '22023';
  end if;
  if v_q ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_id := v_q::uuid; end if;

  v_disp_expr := case when v_has_display_name then 'coalesce(u.display_name, '''')' else '''''' end;
  v_pv_select := case when v_has_pv then '(select pv.phone_last4 from private.phone_verifications pv where pv.user_id = u.id limit 1)' else 'null::text' end;
  v_pv_match := case when v_has_pv then 'or (length($3) = 4 and exists (select 1 from private.phone_verifications pv where pv.user_id = u.id and pv.phone_last4 = $3))' else '' end;

  v_sql := format($fmt$
    select count(*)::bigint
      from public.users u
      left join auth.users au on au.id = u.id
     where (
       $1 is null
       or u.id = $2
       or (not $4 and position($1 in lower(
            coalesce(u.full_name, '') || ' ' || coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, '') || ' ' ||
            %s || ' ' || coalesce(u.email, '') || ' ' || coalesce(au.email, '')
          )) > 0)
       or ($4 and (
            position($3 in coalesce(public._admin_norm_phone(au.phone), '')) > 0
            %s
          ))
     )
       and (
         $5 = 'all'
         or ($5 = 'hosts' and u.role = 'host')
         or ($5 = 'renters' and u.role = 'renter')
         or ($5 = 'restricted' and (u.account_restricted is true or u.status in ('suspended', 'banned')))
         or ($5 = 'deleted_30d' and u.is_deleted is true)
         or ($5 = 'unverified' and au.email_confirmed_at is null)
       )
  $fmt$, v_disp_expr, v_pv_match);
  execute v_sql into v_total using v_q, v_id, v_digits, v_phone_query, p_filter;

  v_sql := format($fmt$
    select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb)
      from (
        select u.id, u.full_name, coalesce(u.email, au.email) as email, u.role, u.status,
               u.account_restricted, u.restricted_reason,
               u.identity_verified, u.selfie_verified, u.license_verified, u.license_verification_status,
               u.background_check_status, u.premium_until, u.is_deleted, u.deleted_at,
               case when u.deleted_at is not null then u.deleted_at + interval '30 days' else null end as recover_until,
               u.created_at, au.email_confirmed_at,
               (nullif(btrim(coalesce(au.phone, '')), '') is not null) as has_raw_phone,
               %s as phone_verified_last4,
               coalesce(
                 public._admin_mask_phone(au.phone),
                 case when %s is not null then '***-***-' || %s else null end
               ) as phone_masked,
               coalesce(s.plan, 'free') as plan, s.status as plan_status,
               (select count(*) from public.group_members gm where gm.user_id = u.id and gm.status = 'active') as group_count,
               (select count(*) from public.reports r where r.reported_id = u.id) as report_count,
               (select count(distinct bu.blocker_id) from public.blocked_users bu
                 where bu.blocked_id = u.id and bu.created_at >= now() - interval '30 days') as blocked_by_count_30d,
               (select count(*) from public.admin_audit_log al
                 where al.target_type = 'user' and al.target_id = u.id::text and al.action = 'user.restrict') as prior_restrictions_count,
               m.beta_tag, m.founder_note,
               (select case when a.role = 'admin' then 'super_admin' else a.role end from public.admin_users a where a.user_id = u.id) as admin_role,
               exists (select 1 from public.admin_users a where a.user_id = u.id) as is_admin
          from public.users u
          left join auth.users au on au.id = u.id
          left join public.admin_user_meta m on m.user_id = u.id
          left join lateral (select x.plan, x.status from public.subscriptions x where x.user_id = u.id order by x.updated_at desc nulls last limit 1) s on true
         where (
           $1 is null
           or u.id = $2
           or (not $4 and position($1 in lower(
                coalesce(u.full_name, '') || ' ' || coalesce(u.first_name, '') || ' ' || coalesce(u.last_name, '') || ' ' ||
                %s || ' ' || coalesce(u.email, '') || ' ' || coalesce(au.email, '')
              )) > 0)
           or ($4 and (
                position($3 in coalesce(public._admin_norm_phone(au.phone), '')) > 0
                %s
              ))
         )
           and (
             $5 = 'all'
             or ($5 = 'hosts' and u.role = 'host')
             or ($5 = 'renters' and u.role = 'renter')
             or ($5 = 'restricted' and (u.account_restricted is true or u.status in ('suspended', 'banned')))
             or ($5 = 'deleted_30d' and u.is_deleted is true)
             or ($5 = 'unverified' and au.email_confirmed_at is null)
           )
         order by u.created_at desc
         limit $6 offset $7
      ) t
  $fmt$, v_pv_select, v_pv_select, v_pv_select, v_disp_expr, v_pv_match);
  execute v_sql into v_rows using v_q, v_id, v_digits, v_phone_query, p_filter, v_limit, v_offset;

  perform public._admin_audit('user.search', 'user', null, null, null, null,
    jsonb_build_object('filter', p_filter, 'is_phone_query', v_phone_query, 'limit', v_limit, 'offset', v_offset, 'returned', jsonb_array_length(v_rows)));
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'limit', v_limit, 'offset', v_offset);
end $$;

-- Detail drawer RPC: masked phone only (raw phone requires audited admin_reveal_user_phone).
-- Privacy: NEVER exposes age, birthday, birthdate, occupation, what_i_do, gender, zodiac_sign,
-- street addresses, commute locations, or private chat dumps.
create or replace function public.admin_get_user_detail(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_has_pv boolean := (to_regclass('private.phone_verifications') is not null);
  v_pv_last4 text;
  v_row jsonb;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support', 'read_only'], false);
  if v_has_pv then
    execute 'select phone_last4 from private.phone_verifications where user_id = $1 limit 1' into v_pv_last4 using p_user_id;
  end if;

  select jsonb_build_object(
    'id', u.id, 'full_name', u.full_name, 'email', coalesce(u.email, au.email),
    'role', u.role, 'status', u.status,
    'account_restricted', u.account_restricted, 'restricted_reason', u.restricted_reason,
    'identity_verified', u.identity_verified, 'selfie_verified', u.selfie_verified,
    'license_verified', u.license_verified, 'license_verification_status', u.license_verification_status,
    'background_check_status', u.background_check_status,
    'is_deleted', u.is_deleted, 'deleted_at', u.deleted_at,
    'recover_until', case when u.deleted_at is not null then u.deleted_at + interval '30 days' else null end,
    'created_at', u.created_at, 'last_seen_at', u.last_seen_at,
    'email_confirmed_at', au.email_confirmed_at,
    'last_sign_in_at', au.last_sign_in_at,
    'has_raw_phone', (nullif(btrim(coalesce(au.phone, '')), '') is not null),
    'phone_verified_last4', v_pv_last4,
    'phone_masked', coalesce(
      public._admin_mask_phone(au.phone),
      case when v_pv_last4 is not null then '***-***-' || v_pv_last4 else null end
    ),
    'beta_tag', m.beta_tag, 'founder_note', m.founder_note,
    'blocked_by_count_30d', (select count(distinct bu.blocker_id) from public.blocked_users bu where bu.blocked_id = u.id and bu.created_at >= now() - interval '30 days'),
    'prior_reports_count', (select count(*) from public.reports r where r.reported_id = u.id),
    'prior_restrictions_count', (select count(*) from public.admin_audit_log al where al.target_type = 'user' and al.target_id = u.id::text and al.action = 'user.restrict'),
    'listing_count', (select count(*) from public.listings l where l.host_id = u.id),
    'group_count', (select count(*) from public.group_members gm where gm.user_id = u.id and gm.status = 'active'),
    'admin_role', (select case when a.role = 'admin' then 'super_admin' else a.role end from public.admin_users a where a.user_id = u.id),
    'is_admin', exists (select 1 from public.admin_users a where a.user_id = u.id)
  ) into v_row
    from public.users u
    left join auth.users au on au.id = u.id
    left join public.admin_user_meta m on m.user_id = u.id
   where u.id = p_user_id;

  if v_row is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public._admin_audit('user.view', 'user', p_user_id::text, null, null, null, null);
  return v_row;
end $$;

-- Audited raw phone reveal (NEVER available to read_only; requires reason >= 3 chars).
create or replace function public.admin_reveal_user_phone(p_user_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_phone text;
  v_has_pv boolean := (to_regclass('private.phone_verifications') is not null);
  v_pv_last4 text;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support'], false);
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  select nullif(btrim(au.phone), '') into v_phone from auth.users au where au.id = p_user_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_has_pv then
    execute 'select phone_last4 from private.phone_verifications where user_id = $1 limit 1' into v_pv_last4 using p_user_id;
  end if;
  perform public._admin_audit('user.reveal_phone', 'user', p_user_id::text, v_reason, null,
    jsonb_build_object('has_raw_phone', v_phone is not null));
  return jsonb_build_object(
    'user_id', p_user_id,
    'phone', v_phone,
    'phone_last4', v_pv_last4,
    'phone_source', case when v_phone is not null then 'auth.users.phone' else null end
  );
end $$;

-- Restrict / restore: super_admin | moderator (cannot target any admin_users row).
create or replace function public.admin_restrict_user(p_user_id uuid, p_restricted boolean, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  b record;
  a record;
begin
  perform public.require_admin_role(array['super_admin', 'moderator'], false);
  if p_restricted is null then raise exception 'bad_value' using errcode = '22023'; end if;
  if p_restricted and (v_reason is null or char_length(v_reason) < 3) then raise exception 'reason_required' using errcode = '22023'; end if;
  if exists (select 1 from public.admin_users x where x.user_id = p_user_id) then raise exception 'cannot_target_admin' using errcode = '42501'; end if;
  select account_restricted, restricted_reason, status into b from public.users where id = p_user_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.users set account_restricted = p_restricted,
         restricted_reason = case when p_restricted then left(v_reason, 100) else null end
   where id = p_user_id returning account_restricted, restricted_reason, status into a;
  perform public._admin_audit(case when p_restricted then 'user.restrict' else 'user.restore' end, 'user', p_user_id::text, v_reason,
    jsonb_build_object('account_restricted', b.account_restricted, 'restricted_reason', b.restricted_reason, 'status', b.status),
    jsonb_build_object('account_restricted', a.account_restricted, 'restricted_reason', a.restricted_reason, 'status', a.status));
  return jsonb_build_object('id', p_user_id, 'account_restricted', a.account_restricted, 'restricted_reason', a.restricted_reason, 'status', a.status);
end $$;

-- Permanent ban is strictly super_admin only; suspend/restore allowed for super_admin | moderator.
create or replace function public.admin_set_user_status(p_user_id uuid, p_status text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_before text;
  v_after text;
begin
  if p_status = 'banned' then
    perform public.require_admin_role(array['super_admin'], true);
  else
    perform public.require_admin_role(array['super_admin', 'moderator'], false);
  end if;
  if p_status is null or p_status not in ('active', 'suspended', 'banned') then raise exception 'bad_status' using errcode = '22023'; end if;
  if p_status <> 'active' and (v_reason is null or char_length(v_reason) < 3) then raise exception 'reason_required' using errcode = '22023'; end if;
  if exists (select 1 from public.admin_users x where x.user_id = p_user_id) then raise exception 'cannot_target_admin' using errcode = '42501'; end if;
  select status into v_before from public.users where id = p_user_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  update public.users set status = p_status where id = p_user_id returning status into v_after;
  perform public._admin_audit('user.set_status', 'user', p_user_id::text, v_reason,
    jsonb_build_object('status', v_before), jsonb_build_object('status', v_after));
  return jsonb_build_object('id', p_user_id, 'status', v_after);
end $$;

-- Update inbox RPCs to allow support & moderator roles cleanly.
create or replace function public.admin_set_inbox_handled(p_kind text, p_id uuid, p_handled boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := (select auth.uid());
  v_before timestamptz;
  v_after timestamptz;
  v_found boolean;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support'], false);
  if p_kind not in ('contact', 'waitlist') then raise exception 'bad_kind' using errcode = '22023'; end if;
  if p_handled is null then raise exception 'bad_value' using errcode = '22023'; end if;
  if p_kind = 'contact' then
    select handled_at into v_before from public.contact_messages where id = p_id for update;
    v_found := found;
    if v_found then
      update public.contact_messages set handled_at = case when p_handled then now() else null end,
             handled_by = case when p_handled then v_uid else null end where id = p_id returning handled_at into v_after;
    end if;
  else
    select handled_at into v_before from public.beta_waitlist where id = p_id for update;
    v_found := found;
    if v_found then
      update public.beta_waitlist set handled_at = case when p_handled then now() else null end,
             handled_by = case when p_handled then v_uid else null end where id = p_id returning handled_at into v_after;
    end if;
  end if;
  if not v_found then raise exception 'not_found' using errcode = 'P0002'; end if;
  perform public._admin_audit(case when p_handled then 'inbox.mark_handled' else 'inbox.mark_unhandled' end, p_kind, p_id::text, null,
    jsonb_build_object('handled_at', v_before), jsonb_build_object('handled_at', v_after));
  return jsonb_build_object('id', p_id, 'handled_at', v_after);
end $$;

-- Compliance queue (metadata only — NO archive_path / NO archive download URLs!).
create or replace function public.admin_list_compliance_queue() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_exports jsonb;
  v_deletions jsonb;
  v_has_exports boolean := (to_regclass('public.data_export_requests') is not null);
begin
  perform public.require_admin_role(array['super_admin', 'read_only'], false);

  if v_has_exports then
    select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]'::jsonb) into v_exports from (
      select e.id, e.user_id, e.status, e.error_message, e.omissions,
             e.created_at, e.completed_at, e.expires_at
        from public.data_export_requests e
       where e.status in ('pending', 'partial', 'failed')
       order by e.created_at desc limit 50
    ) t;
  else
    v_exports := '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(to_jsonb(t) order by t.recover_until asc nulls last), '[]'::jsonb) into v_deletions from (
    select u.id as user_id, u.full_name, u.deleted_at,
           u.deleted_at + interval '30 days' as recover_until,
           greatest(0, extract(epoch from ((u.deleted_at + interval '30 days') - now())) / 86400.0) as days_remaining
      from public.users u
     where u.is_deleted is true
     order by u.deleted_at asc nulls last limit 50
  ) t;

  return jsonb_build_object(
    'export_issues', v_exports,
    'pending_deletions', v_deletions,
    'exports_table_present', v_has_exports
  );
end $$;

-- ============================================================================
-- 7. SYSTEM HEALTH, UPGRADED METRICS & DYNAMIC AUDIT FILTERS
-- ============================================================================

create or replace function public.admin_system_health() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_last_purge timestamptz := null;
  v_cron jsonb := '[]'::jsonb;
  v_failed_exports bigint := 0;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support', 'read_only'], false);

  if to_regclass('public.data_export_requests') is not null then
    select count(*) into v_failed_exports
      from public.data_export_requests
     where status in ('failed', 'partial') and created_at >= now() - interval '24 hours';
  end if;

  -- Guard safely in case cron.job_run_details is unavailable or restricted in search_path.
  begin
    if to_regclass('cron.job_run_details') is not null and to_regclass('cron.job') is not null then
      select max(d.end_time) into v_last_purge
        from cron.job_run_details d
        join cron.job j on j.jobid = d.jobid
       where j.jobname ilike '%purge%' and d.status = 'succeeded';
      select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) into v_cron from (
        select distinct on (j.jobname) j.jobname, d.status, d.end_time
          from cron.job j
          left join cron.job_run_details d on d.jobid = j.jobid
         order by j.jobname, d.end_time desc nulls last
         limit 20
      ) c;
    end if;
  exception when others then
    v_last_purge := null;
    v_cron := '[]'::jsonb;
  end;

  return jsonb_build_object(
    'computed_at', now(),
    'stuck_unconfirmed_signups_gt_1h', (
      select count(*) from auth.users
       where email_confirmed_at is null and created_at < now() - interval '1 hour'
    ),
    'failed_exports_24h', v_failed_exports,
    'pending_reports_gt_48h', (
      select count(*) from public.reports
       where status = 'pending' and created_at < now() - interval '48 hours'
    ),
    'open_tickets_gt_48h', (
      select count(*) from public.support_tickets
       where status in ('open', 'waiting') and created_at < now() - interval '48 hours'
    ),
    'pending_email_replies', (
      select count(*) from public.support_ticket_replies where delivery_status = 'pending_email'
    ),
    'last_purge_run_at', v_last_purge,
    'cron_jobs_status', v_cron
  );
end $$;

-- Upgraded admin_metrics: preserves ALL 13 existing fields + Phase 1 overview metrics.
create or replace function public.admin_metrics() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_day_start timestamptz := date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York';
  v_has_dep boolean := public._admin_has_column('public', 'listings', 'security_deposit');
  v_flagged_dep bigint := 0;
  v_waitlist_by_source jsonb;
begin
  perform public.require_admin_role(array['super_admin', 'moderator', 'support', 'read_only'], false);
  if v_has_dep then
    execute 'select count(*) from public.listings where security_deposit is not null and rent is not null and security_deposit > rent' into v_flagged_dep;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('source', coalesce(nullif(btrim(w.source), ''), 'direct'), 'count', c) order by c desc), '[]'::jsonb)
    into v_waitlist_by_source
    from (select w.source, count(*) as c from public.beta_waitlist w group by w.source order by c desc limit 10) w(source, c);

  return jsonb_build_object(
    'computed_at', now(),
    'today_starts_at', v_day_start,
    'signups_today', (select count(*) from auth.users where created_at >= v_day_start),
    'signups_7d', (select count(*) from auth.users where created_at >= now() - interval '7 days'),
    'signups_30d', (select count(*) from auth.users where created_at >= now() - interval '30 days'),
    'signups_total', (select count(*) from auth.users),
    'verified_renters_identity', (select count(*) from public.users where role = 'renter' and identity_verified is true and coalesce(is_deleted, false) = false),
    'verified_renters_full', (select count(*) from public.users where role = 'renter' and identity_verified is true and selfie_verified is true and coalesce(is_deleted, false) = false),
    'groups_created', (select count(*) from public.groups),
    'matches', (select count(*) from public.matches where status = 'matched'),
    'waitlist_total', (select count(*) from public.beta_waitlist),
    'waitlist_open', (select count(*) from public.beta_waitlist where handled_at is null),
    'contact_open', (select count(*) from public.contact_messages where handled_at is null and status <> 'spam'),
    'contact_total', (select count(*) from public.contact_messages),
    'restricted_users', (select count(*) from public.users where account_restricted is true),
    'pending_reports', (select count(*) from public.reports where status = 'pending'),
    'open_tickets', (select count(*) from public.support_tickets where status in ('open', 'waiting')),
    'urgent_tickets', (select count(*) from public.support_tickets where status in ('open', 'waiting') and priority = 'urgent'),
    'flagged_deposit_listings', v_flagged_dep,
    'active_listings', (select count(*) from public.listings where coalesce(is_active, false) is true and coalesce(is_paused, false) is false),
    'paused_listings', (select count(*) from public.listings where coalesce(is_paused, false) is true),
    'active_users_7d', (select count(*) from public.users where last_seen_at >= now() - interval '7 days' and coalesce(is_deleted, false) = false),
    'pending_photo_moderation', (select count(*) from public.photo_moderation where status = 'pending'),
    'waitlist_by_source', v_waitlist_by_source
  );
end $$;

-- Upgraded admin_audit_list: dynamic exact or prefix filter (e.g. 'flag.*', 'ticket.*', 'team.*').
-- Restricted to super_admin & read_only only.
create or replace function public.admin_audit_list(
  p_limit integer default 50, p_offset integer default 0, p_action text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_act text := nullif(btrim(coalesce(p_action, '')), '');
  v_prefix text := case when v_act is not null and right(v_act, 1) = '*' then left(v_act, length(v_act) - 1) else null end;
  v_total bigint;
  v_rows jsonb;
begin
  perform public.require_admin_role(array['super_admin', 'read_only'], false);
  select count(*) into v_total from public.admin_audit_log l
   where v_act is null
      or (v_prefix is not null and left(l.action, length(v_prefix)) = v_prefix)
      or (v_prefix is null and l.action = v_act);
  select coalesce(jsonb_agg(to_jsonb(t) order by t.id desc), '[]'::jsonb) into v_rows from (
    select l.id, l.created_at, l.actor_id, (select au.email from auth.users au where au.id = l.actor_id) as actor_email,
           l.actor_role, l.action, l.target_type, l.target_id, l.reason, l.before_state, l.after_state, l.meta
      from public.admin_audit_log l
     where v_act is null
        or (v_prefix is not null and left(l.action, length(v_prefix)) = v_prefix)
        or (v_prefix is null and l.action = v_act)
     order by l.id desc limit v_limit offset v_offset) t;
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'limit', v_limit, 'offset', v_offset);
end $$;

-- ============================================================================
-- 8. FUNCTION GRANTS (REVOKE public/anon; GRANT authenticated ONLY)
-- ============================================================================

do $$
declare f text;
begin
  foreach f in array array[
    'public.admin_whoami()',
    'public.admin_list_team()',
    'public.admin_lookup_user_for_role(text)',
    'public.admin_upsert_team_role(uuid,text,text)',
    'public.admin_revoke_team_role(uuid,text)',
    'public.admin_list_feature_flags()',
    'public.admin_set_feature_flag(text,jsonb,text)',
    'public.admin_list_support_tickets(text,text,text,text,integer,integer)',
    'public.admin_get_support_ticket(uuid)',
    'public.admin_update_support_ticket(uuid,text,text,text,uuid,text)',
    'public.admin_add_ticket_note(uuid,text)',
    'public.admin_reply_support_ticket(uuid,text)',
    'public.admin_bulk_handle_waitlist(uuid[],boolean)',
    'public.admin_list_listings(text,text,integer,integer)',
    'public.admin_set_listing_status(uuid,text,text)',
    'public.admin_set_group_moderation(uuid,text,text)',
    'public.admin_cancel_host_invite(text,uuid,text)',
    'public.admin_list_photo_moderation(text,integer,integer)',
    'public.admin_review_photo_moderation(uuid,text,text)',
    'public.admin_list_reports(text,integer,integer)',
    'public.admin_resolve_report(uuid,text,text)',
    'public.admin_set_user_meta(uuid,text,text)',
    'public.admin_search_users(text,integer,integer,text)',
    'public.admin_get_user_detail(uuid)',
    'public.admin_reveal_user_phone(uuid,text)',
    'public.admin_restrict_user(uuid,boolean,text)',
    'public.admin_set_user_status(uuid,text,text)',
    'public.admin_set_inbox_handled(text,uuid,boolean)',
    'public.admin_list_compliance_queue()',
    'public.admin_system_health()',
    'public.admin_metrics()',
    'public.admin_audit_list(integer,integer,text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

revoke all on function public.get_public_app_flags() from public;
grant execute on function public.get_public_app_flags() to anon, authenticated;
