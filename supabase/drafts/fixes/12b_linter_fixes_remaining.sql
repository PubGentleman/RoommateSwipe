-- 12b_linter_fixes_remaining.sql: blocks 2-4 of 12_linter_fixes.sql (block 1, the conversations view, was applied separately as step 1 on Dec 2, 2026).
-- Step-2 safety checks done read-only before applying: all five revoked trigger functions are only used as triggers (auth.users x2, users, interest_cards) and a
-- transient aborted-transaction test proved a trigger still fires for a role that has no EXECUTE on its function; the three RPCs revoked from anon are only called by signed-in
-- client code (piAutoMatchService, reviewService); the 10 tables in block 4 already have RLS on and no policy (= already closed), the deny-all policy changes nothing but documents it.
-- 2) WARN function_search_path_mutable: update_last_seen() (trigger on messages) has no fixed search_path. Body already schema-qualifies public.users.
alter function public.update_last_seen() set search_path = '';

-- 3) WARN anon-executable SECURITY DEFINER functions. These are trigger functions or RPCs that only signed-in users call.
--    Trigger functions do not need EXECUTE for the role that fires the trigger, so revoking is safe.
revoke execute on function public.check_agent_company_email_domain() from public, anon, authenticated;
revoke execute on function public.handle_auth_user_created() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.check_mutual_match() from public, anon, authenticated;
-- RPCs: remove anon only (signed-in users keep them)
revoke execute on function public.pi_dissolve_group(uuid, uuid) from public, anon;
revoke execute on function public.release_pi_group(uuid) from public, anon;
revoke execute on function public.increment_helpful_count(uuid) from public, anon;
-- NOT changed on purpose (needs a product decision or is used inside RLS policies): is_shortlist_item_member (policy helper),
-- lookup_preformed_group_by_code / join_preformed_group_by_code (signed-out invite preview?), increment_host_review_helpful.

-- 4) INFO rls_enabled_no_policy: these tables are intentionally closed to clients (service role / SECURITY DEFINER only). An explicit
--    deny-all policy documents that and silences the finding without changing behaviour.
do $$
declare t text;
begin
  foreach t in array array['admin_audit_log','admin_users','beta_waitlist','contact_messages','group_invite_codes','license_review_queue',
                           'stripe_processed_events','matching_optin_boost_log','legacy_outcome_fee_audit','whitelisted_emails'] loop
    if to_regclass('public.' || t) is not null and not exists (select 1 from pg_policy p where p.polrelid = ('public.' || t)::regclass) then
      execute format('create policy %I on public.%I for all to anon, authenticated using (false) with check (false)', t || '_no_client_access', t);
    end if;
  end loop;
end $$;

-- DASHBOARD / OTHER (cannot be fixed from SQL here):
--  * auth_leaked_password_protection: Dashboard > Authentication > Providers/Policies > turn on "Prevent use of leaked passwords" (Pro plan feature).
--  * Email auto-confirm is ON (anyone can sign up with a fake address): Dashboard > Authentication > Providers > Email > turn on "Confirm email".
--    Turn it on together with a working sign-up confirmation screen (the Resend button is fixed in this branch).
--  * extension_in_public (pg_net): pg_net does not support ALTER EXTENSION ... SET SCHEMA. The cron draft calls it as net.http_post, so it works
--    either way. Leave it; this WARN is low value.
