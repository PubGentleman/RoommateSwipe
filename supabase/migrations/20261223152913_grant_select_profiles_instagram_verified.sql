-- Fix 403 / 42501 on /verification: public.profiles uses column-level grants,
-- and 20261223142500_add_profiles_instagram_verified.sql added instagram_verified
-- without GRANT SELECT to authenticated. SELECT-only so clients cannot forge the badge.
GRANT SELECT (instagram_verified) ON public.profiles TO authenticated;
