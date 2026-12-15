-- Rollback for 50_phone_verification.sql (DRAFT). Drops the functions and the three private tables.
-- WARNING: this deletes consent records, verified-phone hashes and the attempt ledger. It does NOT clear users.verification->'phone' (flags already set stay; clear them with the last statement if wanted).
-- Draft 51 depends on private.verification_consents and private.verification_attempts: roll 51 back FIRST.
drop function if exists public.get_my_phone_verification();
drop function if exists public.remove_my_phone_verification();
drop function if exists public.svc_phone_record_check(uuid, text, text, boolean);
drop function if exists public.svc_phone_check_allowed(uuid);
drop function if exists public.svc_phone_start(uuid, text, text, integer);
drop function if exists public.record_my_verification_consent(text, text);
drop function if exists private.prune_verification_attempts();
drop table if exists private.verification_attempts;
drop table if exists private.phone_verifications;
drop table if exists private.verification_consents;
update public.users set verification = verification - 'phone' where verification ? 'phone';
