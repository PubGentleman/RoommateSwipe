-- Rollback for draft 94: removes the two group_likes triggers and their functions. Notifications already sent stay.
BEGIN;
DROP TRIGGER IF EXISTS group_likes_notify ON public.group_likes;
DROP TRIGGER IF EXISTS group_likes_guard ON public.group_likes;
DROP FUNCTION IF EXISTS private.group_likes_notify();
DROP FUNCTION IF EXISTS private.group_likes_guard();
COMMIT;
