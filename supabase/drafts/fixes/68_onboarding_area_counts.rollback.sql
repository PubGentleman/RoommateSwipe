-- Rollback for draft 68. Safe: nothing else depends on this function (the client only calls it behind a flag that ships false).
DROP FUNCTION IF EXISTS public.onboarding_area_counts(text[]);
