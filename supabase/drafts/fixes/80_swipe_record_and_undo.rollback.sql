-- Rollback for draft 80. Removes the two RPCs; the app falls back to the direct INSERT (and Undo reports "not available").
BEGIN;
DROP FUNCTION IF EXISTS public.undo_last_swipe();
DROP FUNCTION IF EXISTS public.record_swipe(uuid, text);
COMMIT;
