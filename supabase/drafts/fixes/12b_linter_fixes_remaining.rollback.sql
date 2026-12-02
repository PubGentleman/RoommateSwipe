-- Rollback for 12b: restores the exact ACLs seen before (all five trigger functions + 2 RPCs had PUBLIC, anon, authenticated EXECUTE; release_pi_group had no PUBLIC entry).
alter function public.update_last_seen() reset search_path;
grant execute on function public.check_agent_company_email_domain() to public, anon, authenticated;
grant execute on function public.handle_auth_user_created() to public, anon, authenticated;
grant execute on function public.handle_new_user() to public, anon, authenticated;
grant execute on function public.check_mutual_match() to public, anon, authenticated;
grant execute on function public.pi_dissolve_group(uuid, uuid) to public, anon;
grant execute on function public.release_pi_group(uuid) to anon;
grant execute on function public.increment_helpful_count(uuid) to public, anon;
do $$
declare t text;
begin
  foreach t in array array['admin_audit_log','admin_users','beta_waitlist','contact_messages','group_invite_codes','license_review_queue',
                           'stripe_processed_events','matching_optin_boost_log','legacy_outcome_fee_audit','whitelisted_emails'] loop
    execute format('drop policy if exists %I on public.%I', t || '_no_client_access', t);
  end loop;
end $$;
