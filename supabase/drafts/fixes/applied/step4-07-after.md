# Step 4 / draft 07 AFTER, Wed Dec 2, 2026 ET. Migration `step4_07_signup_trigger` applied to production. Result: APPLIED, no rollback.
- handle_auth_user_created(): SECURITY DEFINER, search_path "", ACL still postgres + service_role only, body now handles first_name / last_name / birthday and the under-18 backstop. Triggers on auth.users unchanged (check_agent_company_email, on_auth_user_created, both enabled).
- Live test suite (temporary auth.users fixtures in an always-aborting transaction), 24/24 PASS (same list as step4-07-before.md).
- Counts unchanged: auth.users 395, users 393, profiles 241, subscriptions 393, usage_tracking 393, listings 1; no test e-mails left (zz=0); matches 0; pg_net queue 0.
- Advisors: performance identical; security identical to the post-06 state (no new findings).
## NOT verified (needs a real sign-up, NOT approved)
1. A real GoTrue sign-up as supabase_auth_admin (the role could not be impersonated here). Expect success because trigger-function EXECUTE is not checked at fire time and the body runs as postgres. If it fails with "Database error saving new user" for a normal adult, roll back with fixes/07_signup_name_birthday.rollback.sql at once.
2. Under-18 error text in the UI: GoTrue returns a generic "Database error saving new user" (the form's own 18+ check is the friendly path).
3. The new web build (name + date-of-birth fields) must be deployed together; the old build simply sends no birthday and behaves as before.
## Residual
- Backstop only at sign-up: authenticated users still hold column UPDATE on users.birthday / first_name / last_name and can edit birthday later.
- Birthday far in the future/past is not range-checked beyond "under 18".
