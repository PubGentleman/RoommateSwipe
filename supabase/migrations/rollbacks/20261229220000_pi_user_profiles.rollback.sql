-- Rollback for 20261229220000_pi_user_profiles.sql
begin;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin perform cron.unschedule('pi-profile-purge-daily'); exception when others then null; end;
    begin perform cron.unschedule('pi-profile-rollup-nightly-est'); exception when others then null; end;
    begin perform cron.unschedule('pi-profile-rollup-nightly-edt'); exception when others then null; end;
  end if;
end $$;

drop trigger if exists pi_profile_consent_change on public.users;
drop trigger if exists pi_capture_users_prefs on public.users;
drop trigger if exists pi_capture_profiles on public.profiles;
drop trigger if exists pi_capture_listing_views on public.listing_views;
drop trigger if exists pi_capture_saved_listings on public.saved_listings;
drop trigger if exists pi_capture_saved_searches on public.saved_searches;
drop trigger if exists pi_capture_interest_cards on public.interest_cards;
drop trigger if exists pi_capture_super_interests on public.super_interests;
drop trigger if exists pi_capture_super_messages on public.super_messages;
drop trigger if exists pi_capture_profile_views on public.profile_views;
drop trigger if exists pi_capture_group_members on public.group_members;

drop function if exists public.pi_admin_finalize_bulk_export(uuid);
drop function if exists public.pi_admin_prepare_bulk_export(date, date, text, text);
drop function if exists public.pi_admin_download_profile(uuid, text, text);
drop function if exists public.pi_admin_view_profile(uuid, text);
drop function if exists public.pi_admin_list_profiles(text, integer, integer, text);
drop function if exists public.pi_profile_exports_to_clean();
drop function if exists public.pi_profile_purge();
drop function if exists public.pi_profile_read(uuid);
drop function if exists public.pi_profile_fail(uuid, uuid);
drop function if exists public.pi_profile_commit(uuid, bigint, uuid, bigint[], text, jsonb, jsonb, text, text, text, boolean);
drop function if exists public.pi_profile_claim();
drop function if exists public.pi_profile_enqueue(uuid, jsonb);
drop function if exists public.get_my_pi_profile_settings();
drop function if exists public.delete_my_pi_profile();
drop function if exists public.set_pi_ai_summary_allowed(boolean);
drop function if exists public.set_pi_learning_enabled(boolean);

drop schema if exists pi_private cascade;

alter table public.users
  drop column if exists pi_learning_enabled,
  drop column if exists pi_learning_disabled_at,
  drop column if exists pi_ai_summary_allowed,
  drop column if exists pi_ai_summary_decided_at;


drop function if exists public.pi_admin_fulfill_privacy_request(uuid, text, text);
drop function if exists public.pi_admin_list_privacy_requests(text, integer, integer);
drop function if exists public.pi_admin_create_privacy_ticket(uuid, text, text, text, uuid);
drop function if exists public.submit_pi_privacy_request(text, text, uuid);

drop function if exists public.pi_admin_list_audit_log(text, text, date, date, integer, integer);
drop function if exists public._require_pi_admin_aal2();

-- Restore the original append-only audit guard.
create or replace function public._admin_audit_immutable() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'admin_audit_log is append-only' using errcode = '42501';
end $$;
commit;
