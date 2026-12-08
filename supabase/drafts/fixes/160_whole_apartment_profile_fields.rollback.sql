-- Rollback for draft 160. Drops the three owner-only columns (their answers are lost; nothing else reads them).
BEGIN;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_household_size_range;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_desired_bathrooms_range;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS household_size;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS desired_bathrooms;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS has_service_animal;
COMMIT;
