-- Production schema snapshot (lnjupgvvsbdooomvdjho), read on Dec 30, 2026.
-- Every table referenced by the three 20261230 200000/201000/202000 migrations.
-- Load only into a disposable local PostgreSQL database, before inserting test data.
BEGIN;
SET LOCAL client_min_messages TO warning;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS private;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;
CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY);
CREATE TABLE IF NOT EXISTS public.profiles (user_id uuid, active_mode text);
CREATE TABLE IF NOT EXISTS public.matches (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.preformed_groups (id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE IF NOT EXISTS public.listing_rooms (id uuid PRIMARY KEY DEFAULT gen_random_uuid());

DROP TABLE IF EXISTS public.users, public.listings, public.blocked_users, public.interest_cards, public.listing_room_interests, public.listing_interactions, public.listing_analytics_events, public.host_tour_availability, public.apartment_inquiries CASCADE;

CREATE OR REPLACE FUNCTION public.ideal_renter_prefs_valid(p jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select p is not null
     and jsonb_typeof(p) = 'object'
     and not exists (select 1 from jsonb_object_keys(p) k
                      where k <> all (array['quiet','wfhFriendly','nonSmoker','guestsMax','cleanlinessMin','sleep']))
     and (not p ? 'quiet'          or jsonb_typeof(p->'quiet') = 'boolean')
     and (not p ? 'wfhFriendly'    or jsonb_typeof(p->'wfhFriendly') = 'boolean')
     and (not p ? 'nonSmoker'      or jsonb_typeof(p->'nonSmoker') = 'boolean')
     and (not p ? 'guestsMax'      or (p->>'guestsMax') in ('rarely','occasionally','frequently'))
     and (not p ? 'cleanlinessMin' or (jsonb_typeof(p->'cleanlinessMin') = 'number' and (p->>'cleanlinessMin') in ('1','2','3','4','5')))
     and (not p ? 'sleep'          or (p->>'sleep') in ('early','night'))
$function$
;

CREATE TABLE public.users (
  id uuid NOT NULL,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'renter'::text,
  full_name text,
  avatar_url text,
  bio text,
  age integer,
  birthday date,
  zodiac_sign text,
  gender text,
  occupation text,
  location text,
  neighborhood text,
  city text,
  state text,
  onboarding_step text DEFAULT 'profile'::text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  verification jsonb DEFAULT '{}'::jsonb,
  privacy_settings jsonb DEFAULT '{}'::jsonb,
  host_type_locked_at timestamp with time zone,
  host_type_change_requested boolean DEFAULT false,
  license_number text,
  agency_name text,
  company_name text,
  license_state text,
  license_document_url text,
  license_verified boolean DEFAULT false,
  license_verified_at timestamp with time zone,
  license_verification_status text DEFAULT 'unverified'::text,
  first_name text,
  last_name text,
  response_rate numeric,
  referred_by_code text,
  type_onboarding_complete boolean DEFAULT false,
  preferred_neighborhoods text[] DEFAULT '{}'::text[],
  preferred_bedrooms integer,
  amenity_preferences text[] DEFAULT '{}'::text[],
  nice_to_have_amenities text[] DEFAULT '{}'::text[],
  move_in_timeline text,
  apartment_search_type text,
  listing_type_preference text DEFAULT 'any'::text,
  host_badge text,
  accept_agent_offers boolean DEFAULT false,
  free_message_unlock_used boolean DEFAULT false,
  free_message_unlock_conversation_id text,
  free_message_unlock_used_at timestamp with time zone,
  host_avg_rating numeric(2,1) DEFAULT NULL::numeric,
  host_review_count integer DEFAULT 0,
  parent_company_id uuid,
  selfie_verified boolean DEFAULT false,
  selfie_verified_at timestamp with time zone,
  renter_avg_rating numeric(2,1),
  renter_review_count integer DEFAULT 0,
  account_restricted boolean DEFAULT false,
  restricted_reason text,
  public_profile_enabled boolean DEFAULT false,
  profile_slug text,
  profile_tagline text,
  profile_stats jsonb DEFAULT '{}'::jsonb,
  referral_code text,
  referral_credits integer DEFAULT 0,
  last_seen_at timestamp with time zone,
  is_online boolean DEFAULT false,
  notification_preferences jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_active_at timestamp with time zone DEFAULT now(),
  host_type text,
  zip_code text,
  what_i_do text,
  host_plan text DEFAULT 'none'::text,
  host_listings_included integer DEFAULT 0,
  host_free_boosts_remaining integer DEFAULT 0,
  host_is_verified_agent boolean DEFAULT false,
  host_agent_verification_paid boolean DEFAULT false,
  agent_plan text DEFAULT 'pay_per_use'::text,
  identity_verified boolean DEFAULT false,
  identity_verified_at timestamp with time zone,
  background_check_status text,
  gender_self_description text,
  adult_verified boolean NOT NULL DEFAULT false,
  brokerage_name text,
  status text,
  premium_until timestamp with time zone,
  is_deleted boolean NOT NULL DEFAULT false,
  deleted_at timestamp with time zone,
  owner_attested_at timestamp with time zone,
  display_name text,
  terms_accepted_at timestamp with time zone,
  terms_version text,
  pi_chat_learning_opt_in boolean NOT NULL DEFAULT false,
  pi_chat_learning_opt_in_at timestamp with time zone,
  roommate_profile_visible boolean NOT NULL DEFAULT false,
  host_renter_search text,
  avg_response_time_minutes numeric(10,2),
  median_response_time_minutes numeric(10,2),
  response_rate_updated_at timestamp with time zone,
  accept_super_messages boolean NOT NULL DEFAULT true,
  open_to_host_messages boolean NOT NULL DEFAULT false,
  purged_at timestamp with time zone,
  under_13 boolean NOT NULL DEFAULT false,
  CONSTRAINT users_agent_plan_check CHECK (((agent_plan IS NULL) OR (agent_plan = ANY (ARRAY['pay_per_use'::text, 'starter'::text, 'pro'::text, 'business'::text])))),
  CONSTRAINT users_apartment_search_type_check CHECK ((apartment_search_type = ANY (ARRAY['solo'::text, 'with_partner'::text, 'with_roommates'::text, 'have_group'::text, 'entire_apartment'::text]))),
  CONSTRAINT users_email_key UNIQUE (email),
  CONSTRAINT users_host_badge_check CHECK ((host_badge = ANY (ARRAY['rhome_select'::text, 'top_agent'::text, 'top_company'::text]))),
  CONSTRAINT users_host_renter_search_check CHECK (((host_renter_search IS NULL) OR (host_renter_search = ANY (ARRAY['whole_apartment'::text, 'with_roommates'::text])))),
  CONSTRAINT users_host_type_check CHECK ((host_type = ANY (ARRAY['individual'::text, 'landlord'::text, 'agent'::text, 'company'::text]))),
  CONSTRAINT users_license_verification_status_check CHECK ((license_verification_status = ANY (ARRAY['unverified'::text, 'pending'::text, 'verified'::text, 'failed'::text, 'manual_review'::text]))),
  CONSTRAINT users_listing_type_preference_check CHECK ((listing_type_preference = ANY (ARRAY['room'::text, 'entire_apartment'::text, 'any'::text]))),
  CONSTRAINT users_onboarding_step_check CHECK ((onboarding_step = ANY (ARRAY['profile'::text, 'plan'::text, 'complete'::text]))),
  CONSTRAINT users_pkey PRIMARY KEY (id),
  CONSTRAINT users_profile_slug_key UNIQUE (profile_slug),
  CONSTRAINT users_referral_code_key UNIQUE (referral_code),
  CONSTRAINT users_role_check CHECK ((role = ANY (ARRAY['renter'::text, 'host'::text]))),
  CONSTRAINT users_what_i_do_check CHECK (((what_i_do IS NULL) OR (char_length(what_i_do) <= 80)))
);

CREATE TABLE public.listings (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  rent integer NOT NULL,
  bedrooms integer,
  bathrooms integer,
  address text,
  city text,
  state text,
  neighborhood text,
  room_type text,
  amenities text[],
  photos text[],
  available_date date,
  is_active boolean DEFAULT true,
  is_paused boolean DEFAULT false,
  is_rented boolean DEFAULT false,
  coordinates jsonb,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  property_type text,
  sqft integer,
  neighborhood_briefing text,
  neighborhood_briefing_at timestamp with time zone,
  walk_score integer,
  transit_score integer,
  assigned_agent_id uuid,
  listing_type text DEFAULT 'room'::text,
  host_badge text,
  published_at timestamp with time zone,
  preferred_tenant_gender text DEFAULT 'any'::text,
  unit_number text,
  lease_term text DEFAULT '12_months'::text,
  pet_policy text,
  parking_type text DEFAULT 'none'::text,
  mls_number text,
  auto_hidden boolean DEFAULT false,
  auto_hidden_reason text,
  host_id uuid,
  zip_code text,
  host_lives_in boolean NOT NULL DEFAULT false,
  existing_roommates_count integer NOT NULL DEFAULT 0,
  rooms_available integer GENERATED ALWAYS AS (((bedrooms -
CASE
    WHEN host_lives_in THEN 1
    ELSE 0
END) - existing_roommates_count)) STORED,
  price integer GENERATED ALWAYS AS (rent) STORED,
  available boolean GENERATED ALWAYS AS ((is_active AND (NOT COALESCE(is_paused, false)) AND (NOT COALESCE(is_rented, false)))) STORED,
  boost_active boolean DEFAULT false,
  boost_expires_at timestamp with time zone,
  boost_duration text,
  boost_used_freeboost boolean DEFAULT false,
  boost_includes_featured_badge boolean DEFAULT false,
  boost_badge_label text,
  transit_info jsonb,
  walk_score_label text,
  transit_score_label text,
  host_name text,
  host_profile_id uuid,
  existing_roommates integer,
  rented_date date,
  requires_background_check boolean DEFAULT false,
  average_rating numeric,
  not_publicly_assisted_attested_at timestamp with time zone,
  not_publicly_assisted_attestation_version text,
  hidden_by_account_deletion text,
  walkscore_meta jsonb,
  home_pet_kinds text[],
  is_archived boolean NOT NULL DEFAULT false,
  archived_at timestamp with time zone,
  deposit_mode text,
  security_deposit integer,
  lease_terms_offered text[],
  ideal_renter_prefs jsonb NOT NULL DEFAULT '{}'::jsonb,
  open_rooms_count integer,
  rooms_from_rent integer,
  rooms_next_available date,
  live_in_attested boolean NOT NULL DEFAULT false,
  live_in_attested_at timestamp with time zone,
  live_in_attestation_version text,
  live_in_pref_suspended boolean NOT NULL DEFAULT false,
  live_in_pref_suspended_at timestamp with time zone,
  CONSTRAINT gender_pref_room_only CHECK (((preferred_tenant_gender = 'any'::text) OR ((listing_type = 'room_in_host_home'::text) AND (live_in_attested IS TRUE)) OR ((listing_type = 'room'::text) AND (host_lives_in IS TRUE) AND (live_in_attested IS TRUE)))),
  CONSTRAINT gender_pref_valid_values CHECK ((preferred_tenant_gender = ANY (ARRAY['any'::text, 'female_only'::text, 'male_only'::text, 'nonbinary_only'::text, 'women_and_nonbinary'::text, 'men_and_nonbinary'::text, 'women_and_men'::text]))),
  CONSTRAINT listings_deposit_cap_check CHECK (((deposit_mode IS DISTINCT FROM 'amount'::text) OR (security_deposit IS NULL) OR (rent IS NULL) OR (security_deposit <= rent))) NOT VALID,
  CONSTRAINT listings_deposit_mode_check CHECK (((deposit_mode IS NULL) OR (deposit_mode = ANY (ARRAY['none'::text, 'required'::text, 'amount'::text])))) NOT VALID,
  CONSTRAINT listings_hidden_by_account_deletion_check CHECK ((hidden_by_account_deletion = ANY (ARRAY['live'::text, 'paused'::text]))),
  CONSTRAINT listings_home_pet_kinds_check CHECK (((home_pet_kinds IS NULL) OR (home_pet_kinds <@ ARRAY['dog'::text, 'cat'::text, 'other'::text]))),
  CONSTRAINT listings_host_badge_check CHECK ((host_badge = ANY (ARRAY['rhome_select'::text, 'top_agent'::text, 'top_company'::text]))),
  CONSTRAINT listings_ideal_renter_prefs_check CHECK (ideal_renter_prefs_valid(ideal_renter_prefs)),
  CONSTRAINT listings_lease_term_check CHECK ((lease_term = ANY (ARRAY['month_to_month'::text, '6_months'::text, '12_months'::text, '24_months'::text]))),
  CONSTRAINT listings_lease_terms_offered_check CHECK (((lease_terms_offered IS NULL) OR (((cardinality(lease_terms_offered) >= 1) AND (cardinality(lease_terms_offered) <= 4)) AND (lease_terms_offered <@ ARRAY['month_to_month'::text, '6_months'::text, '12_months'::text, '24_months'::text])))),
  CONSTRAINT listings_listing_type_check CHECK ((listing_type = ANY (ARRAY['room'::text, 'room_in_host_home'::text, 'entire_apartment'::text]))),
  CONSTRAINT listings_parking_type_check CHECK ((parking_type = ANY (ARRAY['none'::text, 'street'::text, 'lot'::text, 'garage'::text, 'covered'::text]))),
  CONSTRAINT listings_pet_policy_check CHECK ((pet_policy = ANY (ARRAY['no_pets'::text, 'cats_only'::text, 'dogs_only'::text, 'cats_and_dogs'::text, 'all_pets'::text]))),
  CONSTRAINT listings_pkey PRIMARY KEY (id),
  CONSTRAINT listings_security_deposit_nonneg_check CHECK (((security_deposit IS NULL) OR (security_deposit >= 0))) NOT VALID
);

CREATE TABLE public.blocked_users (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  blocker_id uuid NOT NULL,
  blocked_id uuid NOT NULL,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT blocked_users_blocker_id_blocked_id_key UNIQUE (blocker_id, blocked_id),
  CONSTRAINT blocked_users_not_self CHECK ((blocker_id <> blocked_id)),
  CONSTRAINT blocked_users_pkey PRIMARY KEY (id)
);

CREATE TABLE public.interest_cards (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL,
  recipient_id uuid NOT NULL,
  action text NOT NULL,
  created_at timestamp with time zone DEFAULT now(),
  status text DEFAULT 'pending'::text,
  responded_at timestamp with time zone,
  listing_id uuid,
  listing_title text,
  compatibility_score integer,
  budget_range text,
  move_in_date text,
  lifestyle_tags text[],
  personal_note text,
  CONSTRAINT interest_cards_action_check CHECK ((action = ANY (ARRAY['like'::text, 'pass'::text, 'super_interest'::text]))),
  CONSTRAINT interest_cards_no_self CHECK ((sender_id <> recipient_id)),
  CONSTRAINT interest_cards_pkey PRIMARY KEY (id),
  CONSTRAINT interest_cards_sender_id_recipient_id_key UNIQUE (sender_id, recipient_id),
  CONSTRAINT interest_cards_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'passed'::text, 'expired'::text])))
);

CREATE TABLE public.listing_room_interests (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL,
  room_id uuid NOT NULL,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  group_id uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT listing_room_interests_pkey PRIMARY KEY (id),
  CONSTRAINT listing_room_interests_unique UNIQUE NULLS NOT DISTINCT (room_id, user_id, group_id)
);

CREATE TABLE public.listing_interactions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  listing_id uuid NOT NULL,
  interaction_type text NOT NULL,
  source text,
  view_duration_seconds integer,
  listing_snapshot jsonb,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT listing_interactions_interaction_type_check CHECK ((interaction_type = ANY (ARRAY['view'::text, 'view_long'::text, 'save'::text, 'unsave'::text, 'inquiry'::text, 'share'::text, 'phone_call'::text, 'apply'::text, 'hide'::text, 'report'::text]))),
  CONSTRAINT listing_interactions_pkey PRIMARY KEY (id)
);

CREATE TABLE public.listing_analytics_events (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  listing_id uuid NOT NULL,
  host_id uuid NOT NULL,
  event_type text NOT NULL,
  actor_id uuid,
  source text NOT NULL,
  source_id uuid,
  day date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/New_York'::text))::date,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT listing_analytics_events_event_type_check CHECK ((event_type = ANY (ARRAY['view'::text, 'save'::text, 'inquiry'::text, 'match'::text]))),
  CONSTRAINT listing_analytics_events_pkey PRIMARY KEY (id)
);

CREATE TABLE public.host_tour_availability (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  host_id uuid NOT NULL,
  listing_id uuid NOT NULL,
  weekday smallint,
  specific_date date,
  start_minute smallint NOT NULL,
  end_minute smallint NOT NULL,
  slot_minutes smallint NOT NULL DEFAULT 30,
  tour_type text NOT NULL DEFAULT 'in_person'::text,
  timezone text NOT NULL DEFAULT 'America/New_York'::text,
  is_open boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT host_tour_availability_day CHECK ((((weekday IS NOT NULL) AND (specific_date IS NULL)) OR ((weekday IS NULL) AND (specific_date IS NOT NULL)))),
  CONSTRAINT host_tour_availability_end_minute_check CHECK (((end_minute >= 1) AND (end_minute <= 1440))),
  CONSTRAINT host_tour_availability_pkey PRIMARY KEY (id),
  CONSTRAINT host_tour_availability_range CHECK ((end_minute > start_minute)),
  CONSTRAINT host_tour_availability_slot_minutes_check CHECK ((slot_minutes = ANY (ARRAY[15, 30, 45, 60]))),
  CONSTRAINT host_tour_availability_start_minute_check CHECK (((start_minute >= 0) AND (start_minute <= 1439))),
  CONSTRAINT host_tour_availability_timezone_check CHECK ((timezone = 'America/New_York'::text)),
  CONSTRAINT host_tour_availability_tour_type_check CHECK ((tour_type = ANY (ARRAY['in_person'::text, 'virtual'::text, 'either'::text]))),
  CONSTRAINT host_tour_availability_weekday_check CHECK (((weekday IS NULL) OR ((weekday >= 0) AND (weekday <= 6))))
);

CREATE TABLE public.apartment_inquiries (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL,
  renter_id uuid NOT NULL,
  host_id uuid NOT NULL,
  match_id uuid,
  kind text NOT NULL DEFAULT 'message'::text,
  status text NOT NULL DEFAULT 'sent'::text,
  shared jsonb NOT NULL DEFAULT '{}'::jsonb,
  note text,
  proposed_times timestamp with time zone[] NOT NULL DEFAULT '{}'::timestamp with time zone[],
  host_proposed_time timestamp with time zone,
  tour_time timestamp with time zone,
  host_note text,
  closed_by uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  viewed_at timestamp with time zone,
  replied_at timestamp with time zone,
  tour_type text,
  availability_slot_id uuid,
  confirmed_at timestamp with time zone,
  CONSTRAINT apartment_inquiries_kind CHECK ((kind = ANY (ARRAY['message'::text, 'tour'::text]))),
  CONSTRAINT apartment_inquiries_not_self CHECK ((renter_id <> host_id)),
  CONSTRAINT apartment_inquiries_pkey PRIMARY KEY (id),
  CONSTRAINT apartment_inquiries_status CHECK ((status = ANY (ARRAY['sent'::text, 'viewed'::text, 'replied'::text, 'tour_proposed'::text, 'tour_scheduled'::text, 'declined'::text, 'closed'::text]))),
  CONSTRAINT apartment_inquiries_text_len CHECK ((((note IS NULL) OR (char_length(note) <= 500)) AND ((host_note IS NULL) OR (char_length(host_note) <= 300)))),
  CONSTRAINT apartment_inquiries_times CHECK ((cardinality(proposed_times) <= 3)),
  CONSTRAINT apartment_inquiries_tour_type CHECK (((tour_type IS NULL) OR (tour_type = ANY (ARRAY['in_person'::text, 'virtual'::text]))))
);

ALTER TABLE public.apartment_inquiries ADD CONSTRAINT apartment_inquiries_availability_slot_id_fkey FOREIGN KEY (availability_slot_id) REFERENCES host_tour_availability(id) ON DELETE SET NULL;
ALTER TABLE public.apartment_inquiries ADD CONSTRAINT apartment_inquiries_closed_by_fkey FOREIGN KEY (closed_by) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE public.apartment_inquiries ADD CONSTRAINT apartment_inquiries_host_id_fkey FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.apartment_inquiries ADD CONSTRAINT apartment_inquiries_listing_id_fkey FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE;
ALTER TABLE public.apartment_inquiries ADD CONSTRAINT apartment_inquiries_match_id_fkey FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE SET NULL;
ALTER TABLE public.apartment_inquiries ADD CONSTRAINT apartment_inquiries_renter_id_fkey FOREIGN KEY (renter_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.host_tour_availability ADD CONSTRAINT host_tour_availability_host_id_fkey FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.host_tour_availability ADD CONSTRAINT host_tour_availability_listing_id_fkey FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE;
ALTER TABLE public.listings ADD CONSTRAINT listings_assigned_agent_id_fkey FOREIGN KEY (assigned_agent_id) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE public.listings ADD CONSTRAINT listings_host_id_fkey FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.users ADD CONSTRAINT users_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.users ADD CONSTRAINT users_parent_company_id_fkey FOREIGN KEY (parent_company_id) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE public.interest_cards ADD CONSTRAINT interest_cards_listing_id_fkey FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE SET NULL;
ALTER TABLE public.interest_cards ADD CONSTRAINT interest_cards_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.interest_cards ADD CONSTRAINT interest_cards_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.blocked_users ADD CONSTRAINT blocked_users_blocked_id_fkey FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.blocked_users ADD CONSTRAINT blocked_users_blocker_id_fkey FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.listing_interactions ADD CONSTRAINT listing_interactions_listing_id_fkey FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE;
ALTER TABLE public.listing_interactions ADD CONSTRAINT listing_interactions_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.listing_analytics_events ADD CONSTRAINT listing_analytics_events_listing_id_fkey FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE;
ALTER TABLE public.listing_room_interests ADD CONSTRAINT listing_room_interests_group_id_fkey FOREIGN KEY (group_id) REFERENCES preformed_groups(id) ON DELETE CASCADE;
ALTER TABLE public.listing_room_interests ADD CONSTRAINT listing_room_interests_listing_id_fkey FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE;
ALTER TABLE public.listing_room_interests ADD CONSTRAINT listing_room_interests_room_id_fkey FOREIGN KEY (room_id) REFERENCES listing_rooms(id) ON DELETE CASCADE;
ALTER TABLE public.listing_room_interests ADD CONSTRAINT listing_room_interests_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX lae_view_daily ON public.listing_analytics_events USING btree (listing_id, actor_id, day) WHERE (event_type = 'view'::text);
CREATE UNIQUE INDEX lae_save_once ON public.listing_analytics_events USING btree (listing_id, actor_id) WHERE (event_type = 'save'::text);
CREATE UNIQUE INDEX lae_source_once ON public.listing_analytics_events USING btree (event_type, source, source_id) WHERE (source_id IS NOT NULL);
CREATE INDEX lae_host_day ON public.listing_analytics_events USING btree (host_id, day);
CREATE INDEX lae_listing_day ON public.listing_analytics_events USING btree (listing_id, event_type, day);

CREATE OR REPLACE FUNCTION public.is_acting_host(p_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.users u
     where u.id = p_uid and u.role = 'host'
       and (coalesce(u.host_type, 'individual') in ('agent', 'company')
            or coalesce((select p.active_mode from public.profiles p where p.user_id = u.id limit 1), 'host') = 'host')
  )
$function$
;

CREATE OR REPLACE FUNCTION private.tour_listing_is_live(l listings)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  SELECT coalesce(l.is_active, false) AND NOT coalesce(l.is_paused, false) AND NOT coalesce(l.is_rented, false)
$function$
;

CREATE OR REPLACE FUNCTION private.host_analytics_tier(p_uid uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
           when u.host_type = 'agent' then
             case when u.agent_plan in ('starter', 'solo') then 'starter' when u.agent_plan in ('pro', 'business') then u.agent_plan else 'free' end
           when u.role = 'host' or u.host_type is not null then
             case when u.host_plan in ('starter', 'pro', 'business') then u.host_plan else 'free' end
           else null
         end
    from public.users u where u.id = p_uid
$function$
;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
GRANT SELECT (id, role, full_name, first_name, display_name) ON public.users TO authenticated;
COMMIT;
