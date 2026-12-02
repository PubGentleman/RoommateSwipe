-- 12_linter_fixes.sql  (DRAFT - not applied)
-- Feature: Supabase advisor findings (checked read-only on 2026-12-02): 1 ERROR, several WARN, some INFO.
-- Each block is independent and idempotent; apply the ones you want. Dashboard-only items are listed at the bottom.
-- Risk: LOW per block, but #1 changes who can read the conversations view, so smoke-test the Messages list right after.

-- 1) ERROR security_definer_view: public.conversations runs with the view owner's rights, so it bypasses RLS and returns the last message
--    text and unread counts of EVERY matched pair to anyone who can SELECT it. security_invoker makes it respect matches/messages RLS.
alter view public.conversations set (security_invoker = true);
revoke all on public.conversations from anon;
revoke insert, update, delete, truncate, references, trigger on public.conversations from authenticated;   -- keep SELECT only
-- VERIFIED READ-ONLY 2026-12-02: anon currently holds SELECT (plus write grants) on this SECURITY DEFINER view, so a signed-out request to
-- /rest/v1/conversations can read every matched pair's last message. Treat this block as the most urgent item in the whole bundle.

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
