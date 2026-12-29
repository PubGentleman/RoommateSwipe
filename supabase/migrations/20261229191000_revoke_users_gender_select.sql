-- CTO-223 phase 2: revoke direct client reads of public.users.gender.
-- Apply only after testers have installed the native build containing the shared-living gender preference port.
-- Requires 20261229190000_shared_living_gender_pref.sql. Apply this file by itself, not with a bulk migration push.
REVOKE SELECT (gender) ON public.users FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
