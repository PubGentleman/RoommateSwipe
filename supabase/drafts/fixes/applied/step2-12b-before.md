# Step 2 / draft 12 remaining blocks (file 12b_linter_fixes_remaining.sql) BEFORE, Wed Dec 2, 2026 ET. Authorized pt263u. (Block 1 was Step 1.)
Live before (read-only):
- ACLs: check_agent_company_email_domain(), check_mutual_match(), handle_auth_user_created(), handle_new_user(), increment_helpful_count(uuid), update_last_seen(): {=X (PUBLIC), postgres, anon, authenticated, service_role}; pi_dissolve_group(uuid,uuid): same incl. PUBLIC; release_pi_group(uuid): {postgres, anon, authenticated, service_role} (no PUBLIC).
- search_path: update_last_seen() none (mutable); the others already fixed.
- Trigger usage: check_agent_company_email_domain -> auth.users; handle_auth_user_created -> auth.users; handle_new_user -> public.users; check_mutual_match -> interest_cards; update_last_seen -> messages. No other function calls any of them. Client RPC users: pi_dissolve_group / release_pi_group (piAutoMatchService), increment_helpful_count (reviewService), all signed-in.
- Proof that revoking trigger-function EXECUTE is safe: aborted-transaction test with a transient table + trigger function (EXECUTE revoked from PUBLIC/anon/authenticated); an INSERT as role authenticated still fired the trigger. Transient objects rolled back (re-checked after).
- 10 tables with RLS on and ZERO policies: admin_audit_log(0 rows), admin_users(1), beta_waitlist(0), contact_messages(0), group_invite_codes(0), legacy_outcome_fee_audit(0), license_review_queue(0), matching_optin_boost_log(0), stripe_processed_events(3), whitelisted_emails(0); none FORCE RLS. A deny-all policy changes no behaviour (they are already closed to clients; service role / owner bypass RLS).
## Exact rollback = fixes/12b_linter_fixes_remaining.rollback.sql
```sql
alter function public.update_last_seen() reset search_path;
grant execute on function public.check_agent_company_email_domain() to public, anon, authenticated;
grant execute on function public.handle_auth_user_created() to public, anon, authenticated;
grant execute on function public.handle_new_user() to public, anon, authenticated;
grant execute on function public.check_mutual_match() to public, anon, authenticated;
grant execute on function public.pi_dissolve_group(uuid, uuid) to public, anon;
grant execute on function public.release_pi_group(uuid) to anon;
grant execute on function public.increment_helpful_count(uuid) to public, anon;
-- plus: drop policy "<table>_no_client_access" on each of the 10 tables
```
