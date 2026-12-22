-- Rollback bugfix-batch-1222 01: removes the DELETE policy (back to: nobody can unpin from the client).
BEGIN;
DROP POLICY IF EXISTS "Admins can unpin messages" ON public.pinned_messages;
COMMIT;
