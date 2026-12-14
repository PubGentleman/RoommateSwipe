-- Rollback for draft 181. Drops only what 181 added. The consent columns are dropped last; export them first if any rows were written
-- (they are the record of who accepted which terms version and when).
BEGIN;
drop trigger if exists trg_host_cold_message on public.messages;
drop trigger if exists trg_host_cold_message on public.group_messages;
drop function if exists public.enforce_host_cold_message();
drop function if exists public.host_live_listing_count(uuid);
drop function if exists public.is_acting_host(uuid);
drop function if exists public.set_pi_chat_learning(boolean);
drop function if exists public.record_terms_acceptance(text, boolean);
drop trigger if exists trg_guard_consent_columns on public.users;
drop function if exists public._guard_consent_columns();
alter table public.users
  drop column if exists pi_chat_learning_opt_in_at,
  drop column if exists pi_chat_learning_opt_in,
  drop column if exists terms_version,
  drop column if exists terms_accepted_at;
COMMIT;
