-- Adds the `zip_code` column on listings (and users/profiles for parity).
-- Migration 045 added these originally but they were never applied to the
-- production database, causing "Could not find the 'zip_code' column of
-- 'listings' in the schema cache" when publishing a listing.

ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS zip_code TEXT;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS zip_code TEXT;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS zip_code TEXT;

NOTIFY pgrst, 'reload schema';
