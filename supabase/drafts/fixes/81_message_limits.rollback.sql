-- Rollback for draft 81.
BEGIN;
DROP TRIGGER IF EXISTS messages_rate_limit ON public.messages;
DROP TRIGGER IF EXISTS group_messages_rate_limit ON public.group_messages;
DROP FUNCTION IF EXISTS private.message_rate_limit();
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_content_length, DROP CONSTRAINT IF EXISTS messages_text_not_blank;
ALTER TABLE public.group_messages DROP CONSTRAINT IF EXISTS group_messages_content_length, DROP CONSTRAINT IF EXISTS group_messages_text_not_blank;
DROP INDEX IF EXISTS public.idx_messages_sender_created;
DROP INDEX IF EXISTS public.idx_group_messages_sender_created;
COMMIT;
