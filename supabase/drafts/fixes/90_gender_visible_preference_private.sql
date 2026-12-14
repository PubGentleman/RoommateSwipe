-- 90_gender_visible_preference_private.sql  (Dec 7 2026)
-- Errol, Dec 7 2026 8:16 PM ET: "They need to see the person gender and the app should respect the user preference".
-- Draft 89 (8:04 PM ET) made users.gender unreadable by clients. This draft makes users.gender readable again by SIGNED-IN users only.
-- anon still cannot read it. The roommate gender-preference columns (profiles.household_gender_preference, profiles.gender_filter_opt_in)
-- stay PRIVATE (draft 89 unchanged for them). Writes unchanged. service_role and SECURITY DEFINER functions (draft 52 filter) unaffected.
-- Numbering: the Invite to apply work moves its draft to 91.
-- DEPLOY ORDER: this DB change FIRST, then the web build that selects users.gender (branch web-candidate-gender-visible).
grant select (gender) on public.users to authenticated;
