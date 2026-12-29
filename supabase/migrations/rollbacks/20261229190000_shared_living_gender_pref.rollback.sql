-- Rollback for 20261229190000_shared_living_gender_pref.sql
BEGIN;

-- 1. Drop new RPC and triggers
DROP FUNCTION IF EXISTS public.filter_host_deck_candidates(uuid, uuid[]);
DROP TRIGGER IF EXISTS trg_reports_clear_live_in_pref ON public.reports;
DROP FUNCTION IF EXISTS private.reports_clear_live_in_pref();
DROP TRIGGER IF EXISTS trg_listings_log_live_in_attestation ON public.listings;
DROP FUNCTION IF EXISTS private.log_live_in_attestation();

-- 2. Remove flag from app_feature_flags and restore get_public_feature_flags
DELETE FROM public.app_feature_flags WHERE key = 'gender_nonbinary_enabled';

CREATE OR REPLACE FUNCTION public.get_public_feature_flags()
 RETURNS TABLE(key text, value boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT
    k.key,
    CASE
      WHEN k.key = 'host_group_likes_enabled' THEN
        to_regclass('public.host_group_likes') IS NOT NULL
        AND to_regprocedure('public.host_like_group(uuid,uuid)') IS NOT NULL
        AND to_regprocedure('public.host_group_likes_state()') IS NOT NULL
      ELSE coalesce(
        (
          SELECT CASE
            WHEN f.value_type = 'boolean' AND pg_catalog.jsonb_typeof(f.value) = 'boolean'
              THEN (f.value = 'true'::jsonb)
            ELSE false
          END
          FROM public.app_feature_flags f
          WHERE f.key = k.key
        ),
        false
      )
    END
  FROM (
    VALUES
      ('paywall_enabled'),
      ('paid_boosts_enabled'),
      ('paid_addons_enabled'),
      ('host_group_likes_enabled'),
      ('super_message_enabled'),
      ('super_message_charging_enabled')
  ) AS k(key)
  ORDER BY k.key;
$function$;

-- 3. Clear any new preference values and coerce room_in_host_home back to room before restoring constraints
UPDATE public.listings
   SET preferred_tenant_gender = 'any'
 WHERE preferred_tenant_gender NOT IN ('any', 'female_only', 'male_only');

UPDATE public.listings
   SET listing_type = 'room'
 WHERE listing_type = 'room_in_host_home';

UPDATE public.profiles
   SET household_gender_preference = 'any'
 WHERE household_gender_preference NOT IN ('any', 'same_gender', 'male_only', 'female_only', 'nonbinary_only', 'women_and_nonbinary');

-- 4. Restore previous constraints
ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS gender_pref_room_only;
ALTER TABLE public.listings
  ADD CONSTRAINT gender_pref_room_only
  CHECK ((preferred_tenant_gender = 'any'::text) OR (listing_type = ANY (ARRAY['room'::text, 'private_room'::text, 'shared_room'::text, 'roommate'::text])));

ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS gender_pref_valid_values;
ALTER TABLE public.listings
  ADD CONSTRAINT gender_pref_valid_values
  CHECK (preferred_tenant_gender = ANY (ARRAY['any'::text, 'female_only'::text, 'male_only'::text]));

ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS listings_listing_type_check;
ALTER TABLE public.listings
  ADD CONSTRAINT listings_listing_type_check
  CHECK (listing_type = ANY (ARRAY['room'::text, 'entire_apartment'::text]));

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_household_gender_preference_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_household_gender_preference_check
  CHECK (household_gender_preference = ANY (ARRAY['any'::text, 'same_gender'::text, 'male_only'::text, 'female_only'::text, 'nonbinary_only'::text, 'women_and_nonbinary'::text]));

-- 5. Drop attestation log table and additive columns
DROP TABLE IF EXISTS public.live_in_attestation_logs;

ALTER TABLE public.listings
  DROP COLUMN IF EXISTS live_in_pref_suspended_at,
  DROP COLUMN IF EXISTS live_in_pref_suspended,
  DROP COLUMN IF EXISTS live_in_attestation_version,
  DROP COLUMN IF EXISTS live_in_attested_at,
  DROP COLUMN IF EXISTS live_in_attested;

COMMIT;
