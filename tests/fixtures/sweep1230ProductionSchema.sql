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

DROP TABLE IF EXISTS public.app_feature_flags, public.group_members, public.groups, public.notifications, public.super_message_credit_balances, public.super_message_credit_ledger, public.super_messages, public.host_subscriptions, public.subscriptions CASCADE;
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


-- Added for public.send_super_message and its weekly allowance helper, from production on Dec 30, 2026.
CREATE TABLE public.app_feature_flags (
  "key" text NOT NULL,
  "category" text NOT NULL,
  "value_type" text NOT NULL,
  "value" jsonb NOT NULL,
  "label" text NOT NULL,
  "description" text DEFAULT ''::text NOT NULL,
  "high_risk" boolean DEFAULT false NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_by" uuid,
  CONSTRAINT "app_feature_flags_category_check" CHECK ((category = ANY (ARRAY['kill_switch'::text, 'monetization'::text, 'beta_rule'::text, 'ui_banner'::text]))),
  CONSTRAINT "app_feature_flags_pkey" PRIMARY KEY (key),
  CONSTRAINT "app_feature_flags_value_type_check" CHECK ((value_type = ANY (ARRAY['boolean'::text, 'integer'::text, 'text'::text, 'json'::text])))
);

CREATE TABLE public.group_members (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "group_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "role" text DEFAULT 'member'::text,
  "status" text DEFAULT 'active'::text,
  "joined_at" timestamp with time zone DEFAULT now(),
  "is_couple" boolean DEFAULT false,
  "partner_user_id" uuid,
  "is_host" boolean DEFAULT false,
  "muted" boolean DEFAULT false,
  "nickname" text,
  "last_read_message_id" uuid,
  CONSTRAINT "group_members_group_id_user_id_key" UNIQUE (group_id, user_id),
  CONSTRAINT "group_members_pkey" PRIMARY KEY (id),
  CONSTRAINT "group_members_role_check" CHECK ((role = ANY (ARRAY['admin'::text, 'member'::text]))),
  CONSTRAINT "group_members_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'pending'::text, 'left'::text])))
);

CREATE TABLE public.groups (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "city" text,
  "state" text,
  "max_members" integer DEFAULT 4,
  "budget_min" integer,
  "budget_max" integer,
  "move_in_date" date,
  "photo_url" text,
  "created_by" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  "apartment_price" integer,
  "bedrooms" integer,
  "pi_auto_group_id" uuid,
  "is_discoverable" boolean DEFAULT false,
  "host_type" text DEFAULT 'individual'::text,
  "created_by_agent" uuid,
  "agent_assembled" boolean DEFAULT false,
  "target_listing_id" uuid,
  "group_status" text DEFAULT 'assembling'::text,
  "status" text GENERATED ALWAYS AS (group_status) STORED,
  "type" text,
  "listing_id" uuid,
  "host_id" uuid,
  "listing_address" text,
  "is_archived" boolean DEFAULT false,
  "inquiry_status" text,
  "address_revealed" boolean DEFAULT false,
  "settings" jsonb,
  "is_visible_to_hosts" boolean DEFAULT true NOT NULL,
  "source_group_id" uuid,
  CONSTRAINT "groups_description_len" CHECK (((description IS NULL) OR (char_length(description) <= 500))),
  CONSTRAINT "groups_host_type_check" CHECK ((host_type = ANY (ARRAY['individual'::text, 'landlord'::text, 'company'::text, 'agent'::text]))),
  CONSTRAINT "groups_name_len" CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 100))),
  CONSTRAINT "groups_pkey" PRIMARY KEY (id)
);

CREATE TABLE public.notifications (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "type" text NOT NULL,
  "title" text NOT NULL,
  "body" text,
  "data" jsonb,
  "read" boolean DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "notifications_pkey" PRIMARY KEY (id)
);

CREATE TABLE public.super_message_credit_balances (
  "user_id" uuid NOT NULL,
  "pack_credits" integer DEFAULT 0 NOT NULL,
  "weekly_used" integer DEFAULT 0 NOT NULL,
  "weekly_period_start" timestamp with time zone DEFAULT (date_trunc('week'::text, (now() AT TIME ZONE 'America/New_York'::text)) AT TIME ZONE 'America/New_York'::text) NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "super_message_credit_balances_pack_credits_check" CHECK ((pack_credits >= 0)),
  CONSTRAINT "super_message_credit_balances_pkey" PRIMARY KEY (user_id),
  CONSTRAINT "super_message_credit_balances_weekly_used_check" CHECK ((weekly_used >= 0))
);

CREATE TABLE public.super_message_credit_ledger (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "delta" integer NOT NULL,
  "bucket" text NOT NULL,
  "reason" text NOT NULL,
  "super_message_id" uuid,
  "pack_id" text,
  "amount_cents" integer,
  "provider" text,
  "idempotency_key" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "super_message_credit_ledger_bucket_check" CHECK ((bucket = ANY (ARRAY['weekly'::text, 'pack'::text, 'free_beta'::text]))),
  CONSTRAINT "super_message_credit_ledger_idempotency_key_key" UNIQUE (idempotency_key),
  CONSTRAINT "super_message_credit_ledger_pkey" PRIMARY KEY (id),
  CONSTRAINT "super_message_credit_ledger_provider_check" CHECK (((provider IS NULL) OR (provider = ANY (ARRAY['stripe'::text, 'apple'::text, 'google'::text, 'revenuecat'::text, 'system'::text])))),
  CONSTRAINT "super_message_credit_ledger_reason_check" CHECK ((reason = ANY (ARRAY['send'::text, 'return'::text, 'pack_purchase'::text, 'migration'::text, 'admin_adjustment'::text])))
);

CREATE TABLE public.super_messages (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "sender_id" uuid NOT NULL,
  "recipient_user_id" uuid,
  "recipient_group_id" uuid,
  "listing_id" uuid,
  "note" text DEFAULT ''::text NOT NULL,
  "status" text DEFAULT 'delivered'::text NOT NULL,
  "credit_source" text,
  "credit_returned" boolean DEFAULT false NOT NULL,
  "match_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "delivered_at" timestamp with time zone,
  "responded_at" timestamp with time zone,
  CONSTRAINT "super_messages_credit_source_check" CHECK ((credit_source = ANY (ARRAY['free_beta'::text, 'weekly'::text, 'pack'::text]))),
  CONSTRAINT "super_messages_no_self" CHECK (((recipient_user_id IS NULL) OR (sender_id <> recipient_user_id))),
  CONSTRAINT "super_messages_note_len" CHECK ((char_length(note) <= 300)),
  CONSTRAINT "super_messages_one_recipient" CHECK ((((recipient_user_id IS NOT NULL) AND (recipient_group_id IS NULL)) OR ((recipient_user_id IS NULL) AND (recipient_group_id IS NOT NULL)))),
  CONSTRAINT "super_messages_pkey" PRIMARY KEY (id),
  CONSTRAINT "super_messages_status_check" CHECK ((status = ANY (ARRAY['sent'::text, 'delivered'::text, 'undelivered'::text, 'replied'::text, 'ignored'::text])))
);

CREATE TABLE public.host_subscriptions (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "plan" text,
  "status" text DEFAULT 'active'::text,
  "provider" text DEFAULT 'revenuecat'::text,
  "expires_at" timestamp with time zone,
  "boost_credits" jsonb DEFAULT '{"quick": 0, "extended": 0, "standard": 0}'::jsonb,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "host_subscriptions_pkey" PRIMARY KEY (id),
  CONSTRAINT "host_subscriptions_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'expired'::text, 'cancelled'::text, 'trialing'::text]))),
  CONSTRAINT "host_subscriptions_user_id_key" UNIQUE (user_id)
);

CREATE TABLE public.subscriptions (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL,
  "plan" text DEFAULT 'basic'::text,
  "billing_cycle" text,
  "stripe_customer_id" text,
  "stripe_subscription_id" text,
  "status" text DEFAULT 'active'::text,
  "current_period_end" timestamp with time zone,
  "cancel_at_period_end" boolean DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now(),
  "updated_at" timestamp with time zone DEFAULT now(),
  CONSTRAINT "subscriptions_billing_cycle_check" CHECK ((billing_cycle = ANY (ARRAY['monthly'::text, '3month'::text, 'annual'::text]))),
  CONSTRAINT "subscriptions_pkey" PRIMARY KEY (id),
  CONSTRAINT "subscriptions_plan_check" CHECK ((plan = ANY (ARRAY['basic'::text, 'plus'::text, 'elite'::text, 'starter'::text, 'pro'::text, 'business'::text]))),
  CONSTRAINT "subscriptions_status_check" CHECK ((status = ANY (ARRAY['active'::text, 'cancelled'::text, 'cancelling'::text, 'past_due'::text, 'trialing'::text]))),
  CONSTRAINT "subscriptions_user_id_key" UNIQUE (user_id)
);

-- Stub for a foreign-key target not read by send_super_message.
CREATE TABLE IF NOT EXISTS public.pi_auto_groups (id uuid PRIMARY KEY);
ALTER TABLE public.group_members ADD CONSTRAINT "group_members_group_id_fkey" FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE;
ALTER TABLE public.group_members ADD CONSTRAINT "group_members_partner_user_id_fkey" FOREIGN KEY (partner_user_id) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE public.group_members ADD CONSTRAINT "group_members_user_id_fkey" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.groups ADD CONSTRAINT "groups_created_by_agent_fkey" FOREIGN KEY (created_by_agent) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE public.groups ADD CONSTRAINT "groups_created_by_fkey" FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.groups ADD CONSTRAINT "groups_listing_id_fkey" FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE SET NULL;
ALTER TABLE public.groups ADD CONSTRAINT "groups_pi_auto_group_id_fkey" FOREIGN KEY (pi_auto_group_id) REFERENCES pi_auto_groups(id) ON DELETE SET NULL;
ALTER TABLE public.groups ADD CONSTRAINT "groups_source_group_id_fkey" FOREIGN KEY (source_group_id) REFERENCES groups(id) ON DELETE SET NULL;
ALTER TABLE public.groups ADD CONSTRAINT "groups_target_listing_id_fkey" FOREIGN KEY (target_listing_id) REFERENCES listings(id) ON DELETE SET NULL;
ALTER TABLE public.notifications ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.super_message_credit_balances ADD CONSTRAINT "super_message_credit_balances_user_id_fkey" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.super_message_credit_ledger ADD CONSTRAINT "super_message_credit_ledger_super_message_id_fkey" FOREIGN KEY (super_message_id) REFERENCES super_messages(id) ON DELETE SET NULL;
ALTER TABLE public.super_message_credit_ledger ADD CONSTRAINT "super_message_credit_ledger_user_id_fkey" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.super_messages ADD CONSTRAINT "super_messages_listing_id_fkey" FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE SET NULL;
ALTER TABLE public.super_messages ADD CONSTRAINT "super_messages_match_id_fkey" FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE SET NULL;
ALTER TABLE public.super_messages ADD CONSTRAINT "super_messages_recipient_group_id_fkey" FOREIGN KEY (recipient_group_id) REFERENCES groups(id) ON DELETE CASCADE;
ALTER TABLE public.super_messages ADD CONSTRAINT "super_messages_recipient_user_id_fkey" FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.super_messages ADD CONSTRAINT "super_messages_sender_id_fkey" FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.host_subscriptions ADD CONSTRAINT "host_subscriptions_user_id_fkey" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.subscriptions ADD CONSTRAINT "subscriptions_user_id_fkey" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

CREATE OR REPLACE FUNCTION public._validate_super_message_note(p_note text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_note text := coalesce(p_note, '');
BEGIN
  IF char_length(v_note) > 300 THEN
    RETURN 'Keep your note to 300 characters or fewer.';
  END IF;

  IF btrim(v_note) = '' THEN
    RETURN NULL;
  END IF;

  -- Block URLs / links
  IF v_note ~* '(https?://|www\.|[a-z0-9-]+\.(com|net|org|io|co|me|app|gg|ly|link|info|biz)(/|\y))' THEN
    RETURN 'Remove links from your message before sending.';
  END IF;

  -- Block email addresses
  IF v_note ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' THEN
    RETURN 'Remove email addresses from your message before sending.';
  END IF;

  -- Block phone numbers (7+ digits with optional separators)
  IF v_note ~ '([+]?1[[:space:].-]?)?([(]?[0-9]{3}[)]?[[:space:].-]?[0-9]{3}[[:space:].-]?[0-9]{4}|[0-9]{3}[[:space:].-][0-9]{4})' THEN
    RETURN 'Remove phone numbers from your message before sending.';
  END IF;

  -- Block payment requests
  IF v_note ~* '\y(venmo|cash[[:space:]]*app|cashapp|zelle|paypal|wire[[:space:]]+transfer|crypto|bitcoin|send[[:space:]]+deposit|pay[[:space:]]+me[[:space:]]+directly)\y' THEN
    RETURN 'Payment requests are not allowed in Super messages.';
  END IF;

  -- Fair Housing discriminatory-language check (exclusionary phrasing targeting protected traits)
  IF v_note ~* '\y(no[[:space:]]+(kids|children|families|babies|vouchers|section[[:space:]]*8|hud|assistance|service[[:space:]]+animals|wheelchairs|disabled|blacks|whites|hispanics|latinos|asians|jews|muslims|christians|immigrants|men|women|males|females|seniors|elderly)|only[[:space:]]+(christian|muslim|jewish|white|black|asian|male|female|men|women|young|single|students|professionals)|must[[:space:]]+be[[:space:]]+(christian|muslim|jewish|white|black|asian|young|under[[:space:]]+[0-9]+|over[[:space:]]+[0-9]+|female|male|married|single)|voucher[[:space:]]+not[[:space:]]+accepted|prefer[[:space:]]+(christian|muslim|jewish|white|black|asian|female|male|young))\y' THEN
    RETURN 'Messages that exclude people because of a protected trait are not allowed.';
  END IF;

  RETURN NULL;
END;
$function$
;

CREATE OR REPLACE FUNCTION public._super_message_weekly_allowance(p_user_id uuid)
 RETURNS TABLE(plan_id text, user_role text, weekly_allowance integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_role text;
  v_host_plan text;
  v_agent_plan text;
  v_sub_plan text;
  v_host_sub_plan text;
  v_effective_plan text;
  v_allowance integer := 0;
BEGIN
  SELECT coalesce(u.role, 'renter'), lower(coalesce(u.host_plan, '')), lower(coalesce(u.agent_plan, ''))
  INTO v_role, v_host_plan, v_agent_plan
  FROM public.users u
  WHERE u.id = p_user_id;

  SELECT lower(s.plan) INTO v_sub_plan
  FROM public.subscriptions s
  WHERE s.user_id = p_user_id
    AND s.status IN ('active', 'trialing')
    AND (s.current_period_end IS NULL OR s.current_period_end > now())
  ORDER BY s.updated_at DESC NULLS LAST
  LIMIT 1;

  SELECT lower(hs.plan) INTO v_host_sub_plan
  FROM public.host_subscriptions hs
  WHERE hs.user_id = p_user_id
    AND hs.status IN ('active', 'trialing')
    AND (hs.expires_at IS NULL OR hs.expires_at > now())
  ORDER BY hs.updated_at DESC NULLS LAST
  LIMIT 1;

  IF v_role IN ('host', 'agent', 'company', 'landlord') THEN
    v_effective_plan := coalesce(nullif(v_host_sub_plan, ''), nullif(v_host_plan, ''), nullif(v_agent_plan, ''), 'host-free');
    IF v_effective_plan IN ('business', 'host_business', 'agent_business', 'company_enterprise', 'enterprise') THEN
      v_allowance := 15;
    ELSIF v_effective_plan IN ('pro', 'host_pro', 'agent_pro', 'company_pro') THEN
      v_allowance := 7;
    ELSIF v_effective_plan IN ('starter', 'host_starter', 'agent_starter', 'company_starter') THEN
      v_allowance := 3;
    ELSE
      v_allowance := 0;
    END IF;
  ELSE
    v_effective_plan := coalesce(nullif(v_sub_plan, ''), 'free');
    IF v_effective_plan = 'elite' THEN
      v_allowance := 7;
    ELSIF v_effective_plan = 'plus' THEN
      v_allowance := 3;
    ELSE
      v_allowance := 0;
    END IF;
  END IF;

  RETURN QUERY SELECT v_effective_plan, coalesce(v_role, 'renter'), v_allowance;
END;
$function$
;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated;
GRANT SELECT (id, role, full_name, first_name, display_name) ON public.users TO authenticated;
-- Production triggers on the tables send_super_message writes.
CREATE TABLE IF NOT EXISTS public.admin_users (user_id uuid PRIMARY KEY);
CREATE OR REPLACE FUNCTION private.is_restricted(p_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select u.account_restricted from public.users u where u.id = p_uid), false);
$function$
;

CREATE OR REPLACE FUNCTION private.is_staff(p_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.admin_users a where a.user_id = p_uid);
$function$
;

CREATE OR REPLACE FUNCTION public.agent_company_has_paid_plan(p_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.users u
     where u.id = p_uid
       and (regexp_replace(lower(coalesce(u.agent_plan, '')), '^(agent_|company_)', '') in ('starter', 'pro', 'business', 'enterprise')
         or regexp_replace(lower(coalesce(u.host_plan, '')), '^(agent_|company_)', '') in ('starter', 'pro', 'business', 'enterprise'))
  );
$function$
;

CREATE OR REPLACE FUNCTION public.host_live_listing_count(p_uid uuid)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select count(*)::int from public.listings l
   where (l.host_id = p_uid or l.assigned_agent_id = p_uid)
     and coalesce(l.is_active, true) and not coalesce(l.is_paused, false)
     and not coalesce(l.is_rented, false) -- live has no listings.is_archived (found at deploy, Dec 14)
$function$
;

CREATE OR REPLACE FUNCTION public.is_agent_or_company(p_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.users u
     where u.id = p_uid
       and (coalesce(u.host_type, '') in ('agent', 'company') or coalesce(u.role, '') in ('agent', 'company'))
  );
$function$
;

CREATE OR REPLACE FUNCTION public.is_in_renter_mode(p_uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select p.active_mode from public.profiles p where p.user_id = p_uid limit 1), 'host') = 'renter';
$function$
;

CREATE OR REPLACE FUNCTION public.restricted_service_write_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := auth.uid();
  j jsonb := to_jsonb(new);
  col text;
  v uuid;
begin
  if me is not null and private.is_staff(me) then
    return new;
  end if;
  -- account notices (deletion/export/legal) may still reach a paused account
  if tg_table_name = 'notifications' and coalesce(j ->> 'type', '') ~ '^(account_|data_export|legal_)' then
    return new;
  end if;
  foreach col in array tg_argv loop
    v := nullif(j ->> col, '')::uuid;
    if v is not null and private.is_restricted(v) then
      if tg_table_name = 'pi_auto_group_members' then
        raise exception 'This action is not available.' using errcode = '42501';
      end if;
      return null;   -- drop the row, no error, no AFTER triggers
    end if;
  end loop;
  return new;
end
$function$
;

CREATE OR REPLACE FUNCTION public.enforce_super_message_outreach()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_role text;
begin
  if new.sender_id is null then return new; end if;
  select u.role into v_role from public.users u where u.id = new.sender_id;
  if public.is_in_renter_mode(new.sender_id) and not public.is_agent_or_company(new.sender_id) then
    return new;
  end if;
  if public.is_acting_host(new.sender_id) or public.is_agent_or_company(new.sender_id)
     or coalesce(v_role, '') in ('host', 'agent', 'company', 'landlord') then
    if public.host_live_listing_count(new.sender_id) = 0 then
      raise exception 'Post a listing to message renters first.' using errcode = 'P0001', hint = 'host_no_listing';
    end if;
    if new.listing_id is not null and not exists (
      select 1 from public.listings l
       where l.id = new.listing_id
         and coalesce(l.is_active, true) and not coalesce(l.is_paused, false) and not coalesce(l.is_rented, false)
    ) then
      raise exception 'Choose one of your active listings.' using errcode = 'P0001', hint = 'listing_not_live';
    end if;
  end if;
  if public.is_agent_or_company(new.sender_id)
     and not public.agent_company_has_paid_plan(new.sender_id) then
    raise exception 'You can reply once they message you. Upgrade your plan to start new conversations.'
      using errcode = 'P0001', hint = 'agent_cold_outbound';
  end if;
  return new;
end $function$
;

CREATE TRIGGER restricted_service_guard BEFORE INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION restricted_service_write_guard('user_id');
CREATE TRIGGER trg_super_message_outreach BEFORE INSERT ON public.super_messages FOR EACH ROW EXECUTE FUNCTION enforce_super_message_outreach();
COMMIT;
