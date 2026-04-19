-- Harden RLS on group_shortlist_votes (and the parent group_shortlist SELECT
-- policy) so votes are only readable / writable by joined members of the
-- owning preformed_group. The original 107 policies allowed any authenticated
-- user to read every vote and to write votes against any group's shortlist
-- items as long as they used their own user_id.

-- Helper: is the current user a joined member (or lead) of the group that
-- owns the given shortlist item?
CREATE OR REPLACE FUNCTION public.is_shortlist_item_member(p_shortlist_item_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.group_shortlist gs
    JOIN public.preformed_groups pg ON pg.id = gs.preformed_group_id
    WHERE gs.id = p_shortlist_item_id
      AND (
        pg.group_lead_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.preformed_group_members pgm
          WHERE pgm.preformed_group_id = pg.id
            AND pgm.user_id = auth.uid()
            AND pgm.status = 'joined'
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_shortlist_item_member(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_shortlist_item_member(UUID) TO authenticated;

-- Replace the open SELECT on group_shortlist with a member-gated one so vote
-- counts and shortlist contents stop leaking across groups.
DROP POLICY IF EXISTS shortlist_select ON public.group_shortlist;
CREATE POLICY shortlist_select ON public.group_shortlist
  FOR SELECT USING (
    public.is_shortlist_item_member(id)
  );

-- Replace the four group_shortlist_votes policies with member-gated versions.
DROP POLICY IF EXISTS "group_shortlist_votes_select" ON public.group_shortlist_votes;
DROP POLICY IF EXISTS "group_shortlist_votes_insert" ON public.group_shortlist_votes;
DROP POLICY IF EXISTS "group_shortlist_votes_update" ON public.group_shortlist_votes;
DROP POLICY IF EXISTS "group_shortlist_votes_delete" ON public.group_shortlist_votes;

CREATE POLICY "group_shortlist_votes_select" ON public.group_shortlist_votes
  FOR SELECT USING (
    public.is_shortlist_item_member(shortlist_item_id)
  );

CREATE POLICY "group_shortlist_votes_insert" ON public.group_shortlist_votes
  FOR INSERT WITH CHECK (
    auth.uid() = user_id
    AND public.is_shortlist_item_member(shortlist_item_id)
  );

CREATE POLICY "group_shortlist_votes_update" ON public.group_shortlist_votes
  FOR UPDATE
  USING (
    auth.uid() = user_id
    AND public.is_shortlist_item_member(shortlist_item_id)
  )
  WITH CHECK (
    auth.uid() = user_id
    AND public.is_shortlist_item_member(shortlist_item_id)
  );

CREATE POLICY "group_shortlist_votes_delete" ON public.group_shortlist_votes
  FOR DELETE USING (
    auth.uid() = user_id
    AND public.is_shortlist_item_member(shortlist_item_id)
  );

CREATE INDEX IF NOT EXISTS idx_group_shortlist_votes_item
  ON public.group_shortlist_votes(shortlist_item_id);
CREATE INDEX IF NOT EXISTS idx_group_shortlist_votes_user
  ON public.group_shortlist_votes(user_id);
