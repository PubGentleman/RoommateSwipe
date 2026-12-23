-- Allow hosts and assigned agents to read their own draft/paused/rented listings directly.
-- Fixes HTTP 403 / 42501 on INSERT ... RETURNING for draft listings (is_active = false),
-- where can_view_listing_row(id) ran a subquery against the pre-statement snapshot.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'listings' AND policyname = 'listings_select_own'
  ) THEN
    CREATE POLICY "listings_select_own"
      ON public.listings
      FOR SELECT
      TO authenticated
      USING (host_id = (select auth.uid()) OR assigned_agent_id = (select auth.uid()));
  END IF;
END $$;
