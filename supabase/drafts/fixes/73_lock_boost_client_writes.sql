-- Draft 73: clients can no longer grant themselves boosts (Errol, Dec 7 2026 5:39 PM ET). NOT applied until Elon says go.
-- Apply AFTER draft 72 (the new server functions are the only writers).
--  * public.boosts (renter/profile boosts): no client INSERT/UPDATE/DELETE. Renter payments are off; there is no renter boost purchase.
--  * public.boost_history: written only by draft-72 functions.
--  * public.listings boost_* columns: a trigger refuses any change by anon/authenticated (other listing edits still work).
--    Server functions (SECURITY DEFINER, owner postgres) and service_role are unaffected.
BEGIN;

DROP POLICY IF EXISTS "Users can create boosts" ON public.boosts;
DROP POLICY IF EXISTS "Users can update own boosts" ON public.boosts;
REVOKE INSERT, UPDATE, DELETE ON public.boosts FROM anon, authenticated;

DROP POLICY IF EXISTS "Hosts can insert own boost history" ON public.boost_history;
REVOKE INSERT, UPDATE, DELETE ON public.boost_history FROM anon, authenticated;

REVOKE INSERT, UPDATE, DELETE ON public.auto_boost_schedules FROM anon;

CREATE OR REPLACE FUNCTION public.listings_boost_columns_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  -- NOT security definer on purpose: current_user is the caller's role.
  IF current_user NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF coalesce(NEW.boost_active, false) OR NEW.boost_expires_at IS NOT NULL OR NEW.boost_duration IS NOT NULL
       OR coalesce(NEW.boost_used_freeboost, false) OR coalesce(NEW.boost_includes_featured_badge, false) OR NEW.boost_badge_label IS NOT NULL THEN
      RAISE EXCEPTION 'Boosts are applied by Rhome after purchase.' USING errcode = '42501';
    END IF;
  ELSIF (NEW.boost_active, NEW.boost_expires_at, NEW.boost_duration, NEW.boost_used_freeboost, NEW.boost_includes_featured_badge, NEW.boost_badge_label)
        IS DISTINCT FROM (OLD.boost_active, OLD.boost_expires_at, OLD.boost_duration, OLD.boost_used_freeboost, OLD.boost_includes_featured_badge, OLD.boost_badge_label) THEN
    RAISE EXCEPTION 'Boosts are applied by Rhome after purchase.' USING errcode = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.listings_boost_columns_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS listings_boost_columns_guard ON public.listings;
CREATE TRIGGER listings_boost_columns_guard BEFORE INSERT OR UPDATE ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.listings_boost_columns_guard();

COMMIT;
