-- Rollback for CTO-247 marketing email opt-outs.
-- Warning: this deletes recorded opt-outs and their HMAC key. Preserve them according to policy before rolling back a live deployment.
-- pgcrypto and the private schema are left in place because other objects may use them.
begin;
drop function if exists public.is_marketing_email_opted_out(text);
drop function if exists public.invite_optout(text);
drop function if exists private.marketing_email_hmac(text);
drop function if exists private.marketing_email_normalize(text);
drop table if exists private.marketing_email_optout_throttle;
drop table if exists public.marketing_email_optouts;
drop table if exists private.marketing_email_optout_key;
commit;
