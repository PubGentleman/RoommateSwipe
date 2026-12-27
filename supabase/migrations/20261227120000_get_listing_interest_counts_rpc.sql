-- Read-only aggregate interest counts for renter-facing apartment cards.
-- Returns only (listing_id, interest_count); zero renter PII.
-- Applied to production lnjupgvvsbdooomvdjho on 2026-12-27 via execute_sql after an aborting dry-run.
-- Rollback: supabase/migrations/rollbacks/20261227120000_get_listing_interest_counts_rpc.rollback.sql

CREATE OR REPLACE FUNCTION public.get_listing_interest_counts(p_listing_ids uuid[])
RETURNS TABLE (listing_id uuid, interest_count integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT ic.listing_id, COUNT(DISTINCT ic.sender_id)::integer AS interest_count
  FROM public.interest_cards ic
  WHERE ic.listing_id = ANY(p_listing_ids)
    AND ic.action IN ('like', 'super_interest')
  GROUP BY ic.listing_id;
$$;

REVOKE ALL ON FUNCTION public.get_listing_interest_counts(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_listing_interest_counts(uuid[]) TO anon, authenticated;
