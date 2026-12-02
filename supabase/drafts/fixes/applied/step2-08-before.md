# Step 2 / draft 08 BEFORE (admin report RPCs), Wed Dec 2, 2026 ET. Authorized pt263u.
Live before (read-only): admin_list_reports / admin_resolve_report do not exist. Helpers exist with the signatures the draft calls: _admin_gate(boolean), _admin_audit(text,text,text,text,jsonb,jsonb,jsonb). reports columns used by the draft all exist (id, reporter_id, reported_id, reported_type, reason, details, status, created_at, evidence_paths, severity, resolved_at, resolution_note, moderator_id); status check = pending/reviewed/resolved/dismissed; reports has 0 rows and no triggers; users.full_name exists. Draft fits. New functions only; anon gets no EXECUTE; non-admins hit _admin_gate and get 'forbidden'.
## Exact rollback
```sql
drop function if exists public.admin_resolve_report(uuid, text, text);
drop function if exists public.admin_list_reports(text, integer, integer);
```
