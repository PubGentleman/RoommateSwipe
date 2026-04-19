-- Migration 123: Add missing pet_type / guest_policy columns to profiles
-- Bug: discoverService.applyDealbreakerFilter selects these columns but they
-- were never created. PostgREST returns HTTP 400 and the dealbreaker filter
-- silently breaks the entire roommate discovery flow.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS pet_type TEXT,
  ADD COLUMN IF NOT EXISTS guest_policy TEXT;

COMMENT ON COLUMN public.profiles.pet_type IS 'cat | dog | other | none — used by no_cats / no_dogs dealbreakers';
COMMENT ON COLUMN public.profiles.guest_policy IS 'rarely | sometimes | frequently — used by no_overnight_guests dealbreaker';
