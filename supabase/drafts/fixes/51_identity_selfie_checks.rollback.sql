-- Rollback for 51_identity_selfie_checks.sql (DRAFT). Drops the functions and the ledger table. Flags already set on users (identity_verified, selfie_verified, verification) are NOT changed.
drop function if exists public.get_my_identity_check();
drop function if exists public.svc_identity_mark_redaction(text, text);
drop function if exists public.svc_identity_result(text, text, boolean, boolean, text);
drop function if exists public.svc_identity_session_created(uuid, text, boolean, text, integer);
drop table if exists private.identity_checks;
