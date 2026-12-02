-- restrict_pii_columns_users_profiles  (2026-12-01)
-- Problem: every signed-in user could SELECT every row of public.users / public.profiles,
-- including email, birthday, exact coordinates, plan/billing fields and similar private fields.
-- Fix: column-level SELECT. Private columns are no longer readable by anon/authenticated via the API.
--   * Own private fields are read through SECURITY DEFINER RPCs that only ever return auth.uid()'s row.
--   * Writes are untouched (INSERT/UPDATE/DELETE grants and RLS policies stay as they were).
--   * New columns added later are NOT readable by clients until explicitly granted (fail closed).
-- (live version 20261202005009)
-- Rollback: /home/box/shared/roommateswipe/pre-privacy-fix-backup/rollback.sql

-- 1. Own-row RPCs -----------------------------------------------------------------------
create or replace function public.get_my_user()
returns setof public.users
language sql stable security definer set search_path = ''
as $$ select u.* from public.users u where u.id = (select auth.uid()) $$;

create or replace function public.get_my_profile()
returns setof public.profiles
language sql stable security definer set search_path = ''
as $$ select p.* from public.profiles p where p.user_id = (select auth.uid()) $$;

-- Referral-code lookup without exposing the referral_code column of other people.
create or replace function public.find_referrer_id(p_code text)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select u.id from public.users u
  where (select auth.uid()) is not null
    and p_code is not null and length(p_code) between 4 and 32
    and u.referral_code = upper(p_code)
  limit 1
$$;

revoke all on function public.get_my_user() from public, anon;
revoke all on function public.get_my_profile() from public, anon;
revoke all on function public.find_referrer_id(text) from public, anon;
grant execute on function public.get_my_user() to authenticated;
grant execute on function public.get_my_profile() to authenticated;
grant execute on function public.find_referrer_id(text) to authenticated;

-- 2. Trigger that reads referral_code of all users must keep working for invoking clients --
create or replace function public.generate_referral_code()
returns trigger language plpgsql security definer set search_path = ''
as $$
DECLARE code TEXT; attempts INT := 0;
BEGIN
  IF NEW.referral_code IS NULL THEN
    LOOP
      code := 'RHOME-' || upper(substr(md5(random()::text), 1, 6));
      EXIT WHEN NOT EXISTS (SELECT 1 FROM public.users WHERE referral_code = code);
      attempts := attempts + 1; EXIT WHEN attempts > 10;
    END LOOP;
    NEW.referral_code := code;
  END IF;
  RETURN NEW;
END;
$$;

-- 3. Column-level SELECT --------------------------------------------------------------
-- PRIVATE users columns (self only, via get_my_user()):
--   birthday, privacy_settings, host_type_locked_at, host_type_change_requested, license_document_url, license_verified_at, referred_by_code, type_onboarding_complete, free_message_unlock_used, free_message_unlock_conversation_id, free_message_unlock_used_at, selfie_verified_at, restricted_reason, referral_code, referral_credits, host_plan, host_listings_included, host_free_boosts_remaining, host_agent_verification_paid, identity_verified_at, background_check_status, gender_self_description, status, premium_until, email
revoke select on public.users from anon, authenticated;
grant select (
  id, role, full_name, avatar_url, bio, age, zodiac_sign, gender, occupation, location,
  neighborhood, city, state, onboarding_step, created_at, updated_at, verification,
  license_number, agency_name, company_name, license_state, license_verified,
  license_verification_status, first_name, last_name, response_rate,
  preferred_neighborhoods, preferred_bedrooms, amenity_preferences,
  nice_to_have_amenities, move_in_timeline, apartment_search_type,
  listing_type_preference, host_badge, accept_agent_offers, host_avg_rating,
  host_review_count, parent_company_id, selfie_verified, renter_avg_rating,
  renter_review_count, account_restricted, public_profile_enabled, profile_slug,
  profile_tagline, profile_stats, last_seen_at, is_online, notification_preferences,
  last_active_at, host_type, zip_code, what_i_do, host_is_verified_agent, agent_plan,
  identity_verified, adult_verified, brokerage_name
) on public.users to authenticated;

-- PRIVATE profiles columns (self only, via get_my_profile()):
--   coordinates, ideal_roommate_text, pi_auto_match_enabled, pi_last_match_attempt, search_paused_reason, safety_mode_enabled, age_range_opt_in, preferred_age_min, preferred_age_max
revoke select on public.profiles from anon, authenticated;
grant select (
  id, user_id, budget_min, budget_max, move_in_date, lease_duration, room_type,
  looking_for, work_location, cleanliness, noise_tolerance, sleep_schedule, wake_time,
  sleep_time, pets, smoking, drinking, guests, interests, photos, private_bathroom,
  bathrooms, created_at, updated_at, active_mode, has_completed_host_onboarding,
  apartment_search_type, listing_type_preference, is_group_lead, pi_parsed_preferences,
  desired_roommate_count, desired_bedroom_count, household_gender_preference,
  preferred_neighborhoods, dealbreakers, max_roommates, search_paused, search_paused_at,
  pet_type, guest_policy, zip_code, desired_bedrooms, budget_per_person_min,
  budget_per_person_max, preferred_trains, amenity_must_haves, location_flexible, wfh,
  apartment_prefs_complete, instagram_handle, space_photos, profile_note, host_tier,
  cover_photo_url, work_hours, wfh_days, home_during_day, drugs_in_home,
  gender_filter_opt_in, zodiac_sign_selected, zodiac_show_opt_in, zodiac_count_opt_in
) on public.profiles to authenticated;
