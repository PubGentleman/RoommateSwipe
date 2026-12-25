-- Rollback: 20261224230000_tighten_report_evidence_storage_rls.rollback.sql
-- STATUS: LOCAL DRAFT ONLY — DO NOT RUN WITHOUT EXPLICIT APPROVAL.
-- Restores the prior live step-14 policy (private.is_staff OR own folder).
-- NEVER restores the wide-open 086_enhanced_reporting.sql policy ("USING (bucket_id = 'report-evidence')").

drop policy if exists "report_evidence_staff_or_owner_select" on storage.objects;
create policy "report_evidence_staff_or_owner_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'report-evidence'
    and (
      private.is_staff((select auth.uid()))
      or (storage.foldername(name))[1] = (select auth.uid())::text
    )
  );
