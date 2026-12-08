-- Draft 135 (Dec 7 2026; renumbered from 131, which collided with draft131_store_compatibility_scores): Walk Score / Transit Score cache on listings, for the non-AI edge function listing-walkscore.
-- Adds listings.walkscore_meta (jsonb): { cacheKey, fetchedAt, attemptedAt, status, wsLink, logoUrl, helpLink }.
--   cacheKey   = normalized address|city|state|zip|lat|lng the score was fetched for (cache: no re-fetch while unchanged)
--   wsLink     = Walk Score's address-specific page (required link for each displayed score)
--   logoUrl    = Walk Score logo returned by the API (required attribution)
--   helpLink   = "How Walk Score Works" page
-- Scores themselves stay in the existing walk_score, walk_score_label, transit_score, transit_score_label columns.
-- Trigger listings_walkscore_guard (BEFORE INSERT/UPDATE):
--   * when the address, city, state, zip or coordinates change, clears the scores and meta so stale scores are never shown;
--   * otherwise, anon/authenticated clients cannot set or change the scores or meta (only the edge function, service role, writes them).
-- No bike column exists on listings, so Bike Score is not saved.
-- Rollback: 135_listing_walkscore_cache.rollback.sql

ALTER TABLE public.listings ADD COLUMN IF NOT EXISTS walkscore_meta jsonb;

-- Column-level SELECT so signed-out visitors (no table-wide SELECT on listings since draft 98) can read the attribution links.
GRANT SELECT (walkscore_meta) ON public.listings TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.listings_walkscore_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO '' AS $$
DECLARE client boolean := current_user IN ('anon', 'authenticated');  -- not security definer on purpose
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF client THEN
      NEW.walk_score := NULL; NEW.walk_score_label := NULL;
      NEW.transit_score := NULL; NEW.transit_score_label := NULL;
      NEW.walkscore_meta := NULL;
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.address IS DISTINCT FROM OLD.address
     OR NEW.city IS DISTINCT FROM OLD.city
     OR NEW.state IS DISTINCT FROM OLD.state
     OR NEW.zip_code IS DISTINCT FROM OLD.zip_code
     OR NEW.coordinates IS DISTINCT FROM OLD.coordinates THEN
    NEW.walk_score := NULL;
    NEW.walk_score_label := NULL;
    NEW.transit_score := NULL;
    NEW.transit_score_label := NULL;
    NEW.walkscore_meta := NULL;
  ELSIF client THEN
    NEW.walk_score := OLD.walk_score;
    NEW.walk_score_label := OLD.walk_score_label;
    NEW.transit_score := OLD.transit_score;
    NEW.transit_score_label := OLD.transit_score_label;
    NEW.walkscore_meta := OLD.walkscore_meta;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.listings_walkscore_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS listings_walkscore_guard ON public.listings;
CREATE TRIGGER listings_walkscore_guard
  BEFORE INSERT OR UPDATE ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.listings_walkscore_guard();
