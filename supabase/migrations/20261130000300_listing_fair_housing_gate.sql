-- R1: tenant-gender preference only for live-in individual hosts renting a room/shared room
-- in a unit attested as not publicly assisted. Enforced in the DB as well as listingService.
-- A3: no background-check requirement on any listing. FILE ONLY.

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS host_lives_in boolean,
  ADD COLUMN IF NOT EXISTS not_publicly_assisted_attested_at timestamptz,
  ADD COLUMN IF NOT EXISTS not_publicly_assisted_attestation_version text;

CREATE OR REPLACE FUNCTION public.enforce_listing_fair_housing_gate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE htype text;
BEGIN
  SELECT host_type INTO htype FROM users WHERE id = NEW.host_id;
  IF coalesce(htype, 'individual') <> 'individual' THEN
    NEW.host_lives_in := false;
  END IF;
  IF NOT (NEW.room_type IN ('room','shared_room')
          AND NEW.host_lives_in IS TRUE
          AND coalesce(htype, 'individual') = 'individual'
          AND NEW.not_publicly_assisted_attested_at IS NOT NULL)
     OR coalesce(NEW.preferred_tenant_gender, 'any') NOT IN ('female_only','male_only') THEN
    NEW.preferred_tenant_gender := 'any';
  END IF;
  NEW.requires_background_check := false;  -- Legal A3
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_listing_fair_housing_gate ON public.listings;
CREATE TRIGGER trg_listing_fair_housing_gate BEFORE INSERT OR UPDATE ON public.listings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_listing_fair_housing_gate();

-- Backfill: no existing listing has the attestation, so every stored preference becomes 'any'.
UPDATE public.listings SET preferred_tenant_gender = 'any'
 WHERE preferred_tenant_gender IS DISTINCT FROM 'any';
UPDATE public.listings SET requires_background_check = false WHERE requires_background_check IS TRUE;
