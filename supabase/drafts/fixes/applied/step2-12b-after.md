# Step 2 / draft 12 remaining blocks AFTER: APPLIED as migration `step2_12b_linter_fixes_remaining`
- ACLs now: check_agent_company_email_domain, check_mutual_match, handle_auth_user_created, handle_new_user = postgres + service_role only. pi_dissolve_group, release_pi_group, increment_helpful_count = postgres + authenticated + service_role (anon and PUBLIC removed). update_last_seen search_path = '' (ACL unchanged).
- All 5 triggers still enabled (auth.users x2, users, interest_cards, messages). Transient probe objects from the semantics test are gone.
- 10 deny-all policies `<table>_no_client_access` (anon, authenticated) created on the 10 closed tables.
- Counts 395/393/241/393 unchanged. Step 1 still in place (conversations security_invoker=true).
- Unverified: a real sign-up (fires the revoked auth.users/users triggers) and a real mutual like (fires check_mutual_match). Semantics proven by the aborted-transaction probe, not by an actual sign-up. If a sign-up ever fails with "permission denied for function", run the 12b rollback.
