-- 89_gender_privacy_users_and_roommate_preference.sql  (Dec 7 2026)
-- Draft 37 (users.gender private) + its extension to the renter roommate gender-preference columns (fixlist-1207 item 10: "direct DB reads remain").
-- Approved by Errol in chat, Dec 7 2026 7:37 PM ET: "Yes, test the gender privacy fix and make it live".
--
-- After this:
--   * no client (anon or signed-in) can SELECT public.users.gender, public.profiles.household_gender_preference or public.profiles.gender_filter_opt_in
--     from the API, not even on their own row;
--   * the signed-in user reads their OWN values through public.get_my_user() / public.get_my_profile() (SECURITY DEFINER, own row only, unchanged);
--   * writing is unchanged (authenticated keeps INSERT/UPDATE on these columns);
--   * service_role (Edge Functions) and SECURITY DEFINER functions (filter_roommate_candidates, draft 52) are unaffected.
-- DEPLOY ORDER: the web build on branch web-candidate-gender-privacy (no client select names these columns) must be live FIRST.
-- Not covered (still held): draft 63 (listings.preferred_tenant_gender, pi_auto_groups.gender_composition); age/zodiac removal.
revoke select (gender) on public.users from anon, authenticated;
revoke select (household_gender_preference, gender_filter_opt_in) on public.profiles from anon, authenticated;
