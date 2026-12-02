-- 24_revoke_last_name_full_name_C.sql   ("migration C")
-- STATUS: DRAFT v1. DO NOT APPLY until every gate in `plan-last-name-privacy.md` section "Gates for C" is met (TestFlight builds updated, old web bundles purged, min app
--   version live, 21/22/23 applied, Edge Functions deployed). HIGH risk: any query that names these columns fails the WHOLE select with 'permission denied'.
-- Elon decision (5): no last names from the API for anyone. After this file a signed-in client can read `display_name` and `first_name` of other people, never
--   `last_name` or `full_name`; the caller reads their OWN full name through get_my_user()/get_my_profile() (SECURITY DEFINER); staff read names through
--   admin_search_users / admin_list_reports / admin_user_names (draft 23). service_role (Edge Functions) keeps its grants.
-- WHAT: revoke select (last_name, full_name) on public.users from authenticated (and anon / public, which hold none, for safety). Nothing else.
-- Also revokes nothing from INSERT/UPDATE: users can still WRITE their own names (an UPDATE that RETURNS or filters on these columns would fail; the client updates by id only).
-- Rollback: 24_revoke_last_name_full_name_C.rollback.sql (one GRANT, instant, no data touched).

revoke select (last_name, full_name) on public.users from authenticated, anon;
revoke select (last_name, full_name) on public.users from public;
