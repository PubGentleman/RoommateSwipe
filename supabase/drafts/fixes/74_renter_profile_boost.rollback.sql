-- Rollback for draft 74. Restores the 12/24/48 duration check. Any boosts row written with 72/168 hours would block
-- re-adding the old check; those rows are deactivated and their duration cleared first (they are paid: review before rollback).
BEGIN;
DROP FUNCTION IF EXISTS public.get_my_profile_boost();
DROP FUNCTION IF EXISTS public.apply_paid_profile_boost(uuid, text, integer, timestamptz, integer, text);
DROP TABLE IF EXISTS public.profile_boost_purchases;
UPDATE public.boosts SET is_active = false, duration_hours = NULL WHERE duration_hours IN (72, 168);
ALTER TABLE public.boosts DROP CONSTRAINT IF EXISTS boosts_duration_hours_check;
ALTER TABLE public.boosts ADD CONSTRAINT boosts_duration_hours_check
  CHECK (duration_hours = ANY (ARRAY[12, 24, 48]));
COMMIT;
