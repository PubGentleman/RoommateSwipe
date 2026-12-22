-- bugfix-batch-1222 01: let group admins unpin messages.
-- public.pinned_messages has SELECT and INSERT policies but no DELETE policy, so unpinMessage()'s DELETE
-- matched no rows (no error) and the pin stayed. Only active group admins can unpin (the UI only offers Unpin to admins).
-- Uses public.is_group_admin (security definer) so the check does not depend on group_members RLS.
BEGIN;
DROP POLICY IF EXISTS "Admins can unpin messages" ON public.pinned_messages;
CREATE POLICY "Admins can unpin messages"
  ON public.pinned_messages FOR DELETE
  TO authenticated
  USING (public.is_group_admin(group_id));
COMMIT;
