-- Rollback for 20261231270000_message_push_triggers.sql (CTO-248).
drop trigger if exists message_push_after_insert on public.messages;
drop trigger if exists group_message_push_after_insert on public.group_messages;
drop function if exists private.enqueue_message_push();
drop function if exists public.message_push_claim_recipients(text, uuid, uuid, uuid[]);
drop function if exists public.message_push_hook_secret_matches(text);
drop table if exists private.message_push_throttle;
drop table if exists private.message_push_config;
-- Then redeploy the previous send-push-notification (version 27) if the CTO-248 version was deployed.
