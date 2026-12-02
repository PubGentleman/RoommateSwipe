-- Rollback for 08: drops the two report RPCs. The audit rows they wrote stay (the audit log is append-only by design).
drop function if exists public.admin_resolve_report(uuid, text, text);
drop function if exists public.admin_list_reports(text, integer, integer);
