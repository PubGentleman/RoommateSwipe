-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho),
-- although it is not recorded in supabase_migrations.schema_migrations. The "LOCAL DRAFT ONLY" wording
-- below is historical. Do NOT re-run it against production. See supabase/migrations/README.md.
-- Migration: 20261224230000_tighten_report_evidence_storage_rls.sql
-- STATUS: LOCAL DRAFT ONLY — DO NOT APPLY TO PRODUCTION WITHOUT EXPLICIT APPROVAL.
-- Rollback: supabase/migrations/rollbacks/20261224230000_tighten_report_evidence_storage_rls.rollback.sql
--
-- Scope: storage.objects policies for the private 'report-evidence' bucket ONLY.
-- (Note: 'listing-photos' list-all policy is intentionally left untouched here — separate scope.)
--
-- Live state verified on lnjupgvvsbdooomvdjho (read-only, Dec 24, 2026):
--   * report_evidence_owner_insert (INSERT, authenticated):
--       bucket_id = 'report-evidence' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
--     Matches services/moderationService.ts upload path: <reporterId>/<timestamp>-<rand>.jpg
--     and live path shape: <folder:36ch>/ev.png (1 file). Kept UNCHANGED so reporter uploads never break.
--   * report_evidence_staff_or_owner_select (SELECT, authenticated):
--       bucket_id = 'report-evidence' AND (private.is_staff((SELECT auth.uid())) OR (storage.foldername(name))[1] = (SELECT auth.uid())::text)
--     Note: 086_enhanced_reporting.sql's wide-open "Admins can view report evidence" was already replaced
--     in live step 14. However, private.is_staff() matches ANY row in public.admin_users — including
--     newly introduced 'support' and 'read_only' roles!
--   * No UPDATE or DELETE client policies exist (evidence stays immutable; account purge uses service role).
--
-- Fix:
--   * Ensure private.has_admin_role(uuid, text[]) exists (SECURITY DEFINER, SET search_path = '') so the
--     policy checks public.admin_users safely despite REVOKE ALL on public.admin_users.
--   * Tighten report_evidence_staff_or_owner_select so SELECT allows ONLY:
--       - super_admin or moderator (via private.has_admin_role), OR
--       - the authenticated uploader's own <uid>/... folder.
--     ('support' and 'read_only' staff CANNOT read private report evidence.)
--   * Defensively drop legacy 086 policy names if ever present.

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

-- Defensive cleanup if legacy 086 wide-open names exist anywhere
drop policy if exists "Admins can view report evidence" on storage.objects;
drop policy if exists "Users can upload report evidence" on storage.objects;

-- Recreate owner insert explicitly idempotent (unchanged semantics — reporter uploads keep working)
drop policy if exists "report_evidence_owner_insert" on storage.objects;
create policy "report_evidence_owner_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'report-evidence'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Tighten SELECT to super_admin / moderator + own uploader folder (blocks support & read_only)
drop policy if exists "report_evidence_staff_or_owner_select" on storage.objects;
create policy "report_evidence_staff_or_owner_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'report-evidence'
    and (
      private.has_admin_role((select auth.uid()), array['super_admin', 'moderator'])
      or (storage.foldername(name))[1] = (select auth.uid())::text
    )
  );
