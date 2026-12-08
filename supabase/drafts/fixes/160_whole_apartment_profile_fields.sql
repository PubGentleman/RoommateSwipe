-- Draft 160 (Errol, Dec 7 2026 11:37 PM ET "fix everything whole apartment flow"): whole-apartment renter preferences.
-- Adds three OWNER-ONLY profile fields (no SELECT grant to anon/authenticated: other people can't read them; the owner reads
-- them through get_my_profile(), which returns p.*):
--   household_size      people moving in, incl. the renter (1-10). NULL = not answered.
--   desired_bathrooms   bathrooms needed (1-4). NULL = not answered. (profiles.bathrooms keeps its old default 1, so it is NOT used.)
--   has_service_animal  service or support animal. NOT a pet. Never used in any score, filter or ranking, never shown to hosts.
--                       (Kept separate on purpose so the pets dealbreaker work can never count it against anyone.)
-- Pets stay in profiles.pets with has-pet facts: has_dogs | has_cats | has_both | has_other | no_pets
--   (has_dogs / has_cats / no_pets already exist; has_both is already read by utils/apartmentFit.ts; has_other is new).
-- Bedrooms keep using profiles.desired_bedrooms (no default). desired_bedroom_count's column default 0 is left alone.
-- Rollback: 160_whole_apartment_profile_fields.rollback.sql
BEGIN;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS household_size smallint;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS desired_bathrooms smallint;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS has_service_animal boolean;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_household_size_range') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_household_size_range CHECK (household_size IS NULL OR household_size BETWEEN 1 AND 10);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_desired_bathrooms_range') THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_desired_bathrooms_range CHECK (desired_bathrooms IS NULL OR desired_bathrooms BETWEEN 1 AND 4);
  END IF;
END $$;
REVOKE SELECT (household_size, desired_bathrooms, has_service_animal) ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT INSERT (household_size, desired_bathrooms, has_service_animal), UPDATE (household_size, desired_bathrooms, has_service_animal)
  ON public.profiles TO authenticated;
COMMIT;
