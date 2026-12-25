-- Rollback: 20261224220000_admin_phase1_tickets_controls_listings.rollback.sql
-- STATUS: LOCAL DRAFT ONLY — DO NOT RUN WITHOUT EXPLICIT APPROVAL.
-- Safely reverses Phase 1 tables, RPCs, and RBAC changes back to the 20261202030000/030100 baseline.

-- 1. Drop Phase 1 RPCs
drop function if exists public.admin_list_team();
drop function if exists public.admin_lookup_user_for_role(text);
drop function if exists public.admin_upsert_team_role(uuid, text, text);
drop function if exists public.admin_revoke_team_role(uuid, text);
drop function if exists public.admin_list_feature_flags();
drop function if exists public.admin_set_feature_flag(text, jsonb, text);
drop function if exists public.get_public_app_flags();
drop function if exists public.admin_list_support_tickets(text, text, text, text, integer, integer);
drop function if exists public.admin_get_support_ticket(uuid);
drop function if exists public.admin_update_support_ticket(uuid, text, text, text, uuid, text);
drop function if exists public.admin_add_ticket_note(uuid, text);
drop function if exists public.admin_reply_support_ticket(uuid, text);
drop function if exists public.admin_bulk_handle_waitlist(uuid[], boolean);
drop function if exists public.admin_list_listings(text, text, integer, integer);
drop function if exists public.admin_set_listing_status(uuid, text, text);
drop function if exists public.admin_set_group_moderation(uuid, text, text);
drop function if exists public.admin_cancel_host_invite(text, uuid, text);
drop function if exists public.admin_list_photo_moderation(text, integer, integer);
drop function if exists public.admin_review_photo_moderation(uuid, text, text);
drop function if exists public.admin_set_user_meta(uuid, text, text);
drop function if exists public.admin_search_users(text, integer, integer, text);
drop function if exists public.admin_get_user_detail(uuid);
drop function if exists public.admin_reveal_user_phone(uuid, text);
drop function if exists public.admin_list_compliance_queue();
drop function if exists public.admin_system_health();
drop function if exists public.require_admin_role(text[], boolean);
drop function if exists public._admin_has_column(text, text, text);
drop function if exists public._admin_mask_phone(text);
drop function if exists public._admin_norm_phone(text);

-- 2. Drop Phase 1 tables
drop table if exists public.admin_user_meta;
drop table if exists public.support_ticket_replies;
drop table if exists public.support_ticket_notes;
drop table if exists public.support_tickets;
drop table if exists public.app_feature_flags;

-- 3. Revert public.admin_users RBAC constraint ('super_admin' -> 'admin').
-- Note: if any moderator/support rows were granted, DELETE (revoke) them before tightening CHECK (revoking is safer than downgrading).
delete from public.admin_users where role in ('moderator', 'support');
alter table public.admin_users drop constraint if exists admin_users_role_check;
update public.admin_users set role = 'admin' where role = 'super_admin';
alter table public.admin_users add constraint admin_users_role_check
  check (role in ('read_only', 'admin'));
alter table public.admin_users drop column if exists note;
alter table public.admin_users drop column if exists updated_at;
alter table public.admin_users drop column if exists updated_by;

-- 4. Restore 20261202030000 baseline helpers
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
revoke all on function public._admin_gate(boolean) from public, anon, authenticated;

create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()) and a.role = 'admin')
$$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

-- 5. Restore baseline admin_whoami, admin_search_users(text,int,int), admin_metrics, admin_audit_list.
-- (Re-apply 20261202030100_admin_rpcs.sql and drafts/fixes/08_admin_reports_queue.sql if full revert is needed.)
create or replace function public.admin_whoami() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_role text; v_mfa boolean;
begin
  if v_uid is null then return jsonb_build_object('role', null); end if;
  select a.role into v_role from public.admin_users a where a.user_id = v_uid;
  if v_role is null then return jsonb_build_object('role', null); end if;
  v_mfa := exists (select 1 from auth.mfa_factors f where f.user_id = v_uid and f.status = 'verified');
  return jsonb_build_object('role', v_role, 'mfa_enrolled', v_mfa,
    'aal', coalesce((select auth.jwt()) ->> 'aal', 'aal1'),
    'recent_signin', public._admin_auth_recent((select auth.jwt()) -> 'amr', 900, now()));
end $$;
revoke all on function public.admin_whoami() from public, anon;
grant execute on function public.admin_whoami() to authenticated;

-- 6. Revert RLS policy names on reports, app_config, notifications_log, photo_moderation
-- NOTE: We intentionally keep RLS gated on public.admin_users (NEVER re-open to public.users.role = 'admin'!).
drop policy if exists "Moderators can update reports" on public.reports;
drop policy if exists "Moderators can update photo_moderation" on public.photo_moderation;
drop policy if exists "Super admins can write notifications_log" on public.notifications_log;
create policy "Super admins can write notifications_log" on public.notifications_log
  for all to authenticated using (
    private.has_admin_role((select auth.uid()), array['super_admin'])
  ) with check (
    private.has_admin_role((select auth.uid()), array['super_admin'])
  );
