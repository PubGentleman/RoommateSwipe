# Step 2 / draft 08 AFTER: APPLIED as migration `step2_08_admin_reports_queue`
- admin_list_reports(text,int,int) and admin_resolve_report(uuid,text,text): SECURITY DEFINER, search_path='', anon EXECUTE false, authenticated true (admin gate inside).
- Tested in an always-aborted block: anon = permission denied; a signed-in NON-admin user = `forbidden` for both list and resolve. admin_audit_log still 0 rows, reports 0 rows (nothing written).
- Unverified: the admin path (needs the one admin login, MFA/re-auth) and the Reports tab in the web admin console (needs the web deploy).
