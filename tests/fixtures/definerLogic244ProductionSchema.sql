-- Production column snapshot (lnjupgvvsbdooomvdjho) for the CTO-244 logic fixes, read Dec 30, 2026.
-- Adds/replaces the tables used by join_preformed_group_by_code, pi_vote_on_replacement and
-- increment_host_review_helpful. Load after tests/fixtures/sweep1230ProductionSchema.sql into a disposable local database.
BEGIN;
CREATE OR REPLACE FUNCTION public.compute_display_name(p_first text, p_last text, p_full text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  with n as (
    select nullif(btrim(regexp_replace(coalesce(p_full, ''), '\s+', ' ', 'g')), '') as full_clean,
           nullif(btrim(regexp_replace(coalesce(p_first, ''), '\s+', ' ', 'g')), '') as first_clean,
           nullif(btrim(regexp_replace(coalesce(p_last, ''), '\s+', ' ', 'g')), '') as last_clean
  ), p as (
    select coalesce(first_clean, split_part(full_clean, ' ', 1)) as f,
           coalesce(last_clean, case when position(' ' in full_clean) > 0 then regexp_replace(full_clean, '^.*\s', '') end) as l
    from n
  )
  select case
           when nullif(f, '') is null then null
           when nullif(l, '') is null then f
           else f || ' ' || upper(left(l, 1)) || '.'
         end
  from p;
$function$;
CREATE OR REPLACE FUNCTION public.compute_display_name(p_first text, p_last text, p_full text, p_host_type text, p_company text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
           when p_host_type = 'company' and nullif(btrim(regexp_replace(coalesce(p_company, ''), '\s+', ' ', 'g')), '') is not null
             then nullif(btrim(regexp_replace(coalesce(p_company, ''), '\s+', ' ', 'g')), '')
           else public.compute_display_name(p_first, p_last, p_full)
         end;
$function$;
CREATE OR REPLACE FUNCTION public.member_name_as_display_name()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_table_name = 'preformed_group_members' then
    if new.user_id is not null then
      new.name := coalesce((select u.display_name from public.users u where u.id = new.user_id), public.compute_display_name(null, null, new.name), 'Member');
    else
      new.name := coalesce(public.compute_display_name(null, null, new.name), 'Member');
    end if;
  elsif tg_table_name = 'agent_group_invites' then
    if new.agent_id is not null then
      new.agent_name := (select u.display_name from public.users u where u.id = new.agent_id);
    end if;
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.restricted_write_guard()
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
  m record;
begin
  if me is null then
    return new;                                   -- service role / SQL editor / auth sign-up trigger: no JWT user
  end if;
  if private.is_staff(me) then
    return new;
  end if;
  if private.is_restricted(me) then
    raise exception 'This account is paused.' using errcode = '42501';
  end if;
  foreach col in array tg_argv loop
    v := nullif(j ->> col, '')::uuid;
    if v is not null and v <> me and private.is_restricted(v) then
      raise exception 'This action is not available.' using errcode = '42501';
    end if;
  end loop;
  if tg_table_name = 'messages' then
    select user_id_1, user_id_2 into m from public.matches where id = new.match_id;
    if found and (private.is_restricted(m.user_id_1) or private.is_restricted(m.user_id_2)) then
      raise exception 'This action is not available.' using errcode = '42501';
    end if;
  end if;
  if tg_table_name = 'group_members' then
    -- cannot join a group that a restricted person created (that group is hidden from everyone else)
    if exists (select 1 from public.groups g where g.id = new.group_id and private.is_restricted(g.created_by)) then
      raise exception 'This action is not available.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;
DROP TABLE IF EXISTS public.profiles, public.preformed_group_members, public.preformed_groups, public.pi_auto_group_members, public.pi_auto_groups, public.host_reviews CASCADE;
CREATE TABLE public.preformed_groups (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  name text,
  group_lead_id uuid,
  group_size integer DEFAULT 2 NOT NULL,
  status text DEFAULT 'forming'::text NOT NULL,
  invite_code text NOT NULL,
  city text,
  preferred_neighborhoods jsonb,
  combined_budget_min numeric,
  combined_budget_max numeric,
  desired_bedroom_count integer,
  move_in_date date,
  created_at timestamp with time zone DEFAULT now(),
  converted_group_id uuid,
  needs_replacement boolean DEFAULT false,
  replacement_slots integer DEFAULT 0,
  open_to_requests boolean DEFAULT false
);
ALTER TABLE public.preformed_groups ADD CONSTRAINT preformed_groups_pkey PRIMARY KEY (id);
ALTER TABLE public.preformed_groups ADD CONSTRAINT preformed_groups_invite_code_key UNIQUE (invite_code);
ALTER TABLE public.preformed_groups ADD CONSTRAINT preformed_groups_status_check CHECK ((status = ANY (ARRAY['forming'::text, 'ready'::text, 'searching'::text, 'applied'::text, 'placed'::text])));
ALTER TABLE public.preformed_groups ADD CONSTRAINT preformed_groups_group_lead_id_fkey FOREIGN KEY (group_lead_id) REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE TRIGGER restricted_guard BEFORE INSERT ON public.preformed_groups FOR EACH ROW EXECUTE FUNCTION restricted_write_guard('group_lead_id');
ALTER TABLE public.preformed_groups ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.preformed_group_members (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  preformed_group_id uuid,
  user_id uuid,
  name text NOT NULL,
  status text DEFAULT 'invited'::text NOT NULL,
  invited_at timestamp with time zone DEFAULT now(),
  joined_at timestamp with time zone,
  invite_link text
);
ALTER TABLE public.preformed_group_members ADD CONSTRAINT preformed_group_members_pkey PRIMARY KEY (id);
ALTER TABLE public.preformed_group_members ADD CONSTRAINT preformed_group_members_preformed_group_id_user_id_key UNIQUE (preformed_group_id, user_id);
ALTER TABLE public.preformed_group_members ADD CONSTRAINT preformed_group_members_status_check CHECK ((status = ANY (ARRAY['invited'::text, 'joined'::text, 'declined'::text])));
ALTER TABLE public.preformed_group_members ADD CONSTRAINT preformed_group_members_preformed_group_id_fkey FOREIGN KEY (preformed_group_id) REFERENCES preformed_groups(id) ON DELETE CASCADE;
ALTER TABLE public.preformed_group_members ADD CONSTRAINT preformed_group_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE TRIGGER preformed_members_display_name BEFORE INSERT OR UPDATE OF name, user_id ON public.preformed_group_members FOR EACH ROW EXECUTE FUNCTION member_name_as_display_name();
CREATE TRIGGER restricted_guard BEFORE INSERT ON public.preformed_group_members FOR EACH ROW EXECUTE FUNCTION restricted_write_guard('user_id');
ALTER TABLE public.preformed_group_members ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.profiles (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  user_id uuid NOT NULL,
  budget_min integer,
  budget_max integer,
  move_in_date date,
  lease_duration text,
  room_type text,
  looking_for text,
  work_location text,
  cleanliness integer,
  noise_tolerance integer,
  sleep_schedule text,
  wake_time text,
  sleep_time text,
  pets text,
  smoking boolean DEFAULT false,
  drinking text,
  guests text,
  interests text[],
  photos text[],
  private_bathroom boolean DEFAULT false,
  bathrooms integer DEFAULT 1,
  coordinates jsonb,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  active_mode text DEFAULT 'renter'::text NOT NULL,
  has_completed_host_onboarding boolean DEFAULT false NOT NULL,
  apartment_search_type text,
  listing_type_preference text DEFAULT 'any'::text,
  is_group_lead boolean DEFAULT false,
  ideal_roommate_text text,
  pi_parsed_preferences jsonb,
  desired_roommate_count integer DEFAULT 0,
  desired_bedroom_count integer DEFAULT 0,
  household_gender_preference text DEFAULT 'any'::text,
  pi_auto_match_enabled boolean DEFAULT true,
  pi_last_match_attempt timestamp with time zone,
  preferred_neighborhoods text[] DEFAULT '{}'::text[],
  dealbreakers text[] DEFAULT '{}'::text[],
  max_roommates integer,
  search_paused boolean DEFAULT false,
  search_paused_at timestamp with time zone,
  search_paused_reason text,
  pet_type text,
  guest_policy text,
  zip_code text,
  desired_bedrooms integer,
  budget_per_person_min integer,
  budget_per_person_max integer,
  preferred_trains text[],
  amenity_must_haves text[],
  location_flexible boolean DEFAULT false,
  wfh boolean DEFAULT false,
  apartment_prefs_complete boolean DEFAULT false,
  instagram_handle text,
  space_photos text[],
  safety_mode_enabled boolean DEFAULT false,
  profile_note text,
  host_tier text,
  cover_photo_url text,
  work_hours text,
  wfh_days smallint,
  home_during_day boolean,
  drugs_in_home text,
  gender_filter_opt_in boolean DEFAULT false NOT NULL,
  age_range_opt_in boolean DEFAULT false NOT NULL,
  preferred_age_min smallint,
  preferred_age_max smallint,
  zodiac_sign_selected text,
  zodiac_show_opt_in boolean DEFAULT false NOT NULL,
  zodiac_count_opt_in boolean DEFAULT false NOT NULL,
  commute_address text,
  household_size smallint,
  desired_bathrooms smallint,
  has_service_animal boolean,
  has_pets boolean,
  pet_kinds text[],
  pets_okay text,
  pet_allergy boolean,
  pets_needs_review boolean DEFAULT false NOT NULL,
  host_about_you_at timestamp with time zone,
  budget_no_limit boolean DEFAULT false NOT NULL,
  lease_flexible boolean,
  instagram_verified boolean DEFAULT false,
  instagram_connected_at timestamp with time zone,
  live_in_host_gender_opt_in boolean DEFAULT false NOT NULL
);
ALTER TABLE public.profiles ADD CONSTRAINT profiles_pkey PRIMARY KEY (id);
ALTER TABLE public.profiles ADD CONSTRAINT profiles_user_id_key UNIQUE (user_id);
ALTER TABLE public.profiles ADD CONSTRAINT profiles_active_mode_check CHECK ((active_mode = ANY (ARRAY['renter'::text, 'host'::text])));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_apartment_search_type_check CHECK ((apartment_search_type = ANY (ARRAY['solo'::text, 'with_partner'::text, 'with_roommates'::text, 'have_group'::text, 'entire_apartment'::text])));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_cleanliness_check CHECK (((cleanliness >= 1) AND (cleanliness <= 5)));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_desired_bathrooms_range CHECK (((desired_bathrooms IS NULL) OR ((desired_bathrooms >= 1) AND (desired_bathrooms <= 4))));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_household_gender_preference_check CHECK ((household_gender_preference = ANY (ARRAY['any'::text, 'same_gender'::text, 'male_only'::text, 'female_only'::text, 'nonbinary_only'::text, 'women_and_nonbinary'::text, 'men_and_nonbinary'::text, 'women_and_men'::text])));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_household_size_range CHECK (((household_size IS NULL) OR ((household_size >= 1) AND (household_size <= 10))));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_listing_type_preference_check CHECK ((listing_type_preference = ANY (ARRAY['room'::text, 'entire_apartment'::text, 'any'::text])));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_max_roommates_check CHECK (((max_roommates >= 1) AND (max_roommates <= 4)));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_noise_tolerance_check CHECK (((noise_tolerance >= 1) AND (noise_tolerance <= 5)));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_pet_kinds_check CHECK (((pet_kinds IS NULL) OR (pet_kinds <@ ARRAY['dog'::text, 'cat'::text, 'other'::text])));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_pets_okay_check CHECK (((pets_okay IS NULL) OR (pets_okay = ANY (ARRAY['yes'::text, 'no'::text, 'depends'::text]))));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_wfh_days_check CHECK (((wfh_days IS NULL) OR ((wfh_days >= 0) AND (wfh_days <= 7))));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_work_hours_check CHECK (((work_hours IS NULL) OR (work_hours = ANY (ARRAY['day'::text, 'evening'::text, 'night'::text, 'variable'::text]))));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_work_location_check CHECK ((work_location = ANY (ARRAY['wfh_fulltime'::text, 'hybrid'::text, 'office_fulltime'::text, 'irregular'::text])));
ALTER TABLE public.profiles ADD CONSTRAINT profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.pi_auto_groups (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  status text DEFAULT 'forming'::text NOT NULL,
  anchor_user_id uuid,
  match_score integer DEFAULT 0,
  member_count integer DEFAULT 0,
  max_members integer DEFAULT 2 NOT NULL,
  desired_bedrooms integer DEFAULT 0,
  budget_min numeric DEFAULT 0,
  budget_max numeric DEFAULT 0,
  city text,
  state text,
  neighborhoods text[] DEFAULT '{}'::text[],
  gender_composition text,
  move_in_window_start date,
  move_in_window_end date,
  pi_rationale text,
  model_used text,
  acceptance_deadline timestamp with time zone,
  deadline_extended boolean,
  claim_price_cents integer,
  listing_id uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  ready_at timestamp with time zone,
  expires_at timestamp with time zone,
  dissolved_at timestamp with time zone,
  amenity_preferences text[] DEFAULT '{}'::text[],
  location_preferences text[] DEFAULT '{}'::text[],
  open_to_requests boolean DEFAULT true
);
ALTER TABLE public.pi_auto_groups ADD CONSTRAINT pi_auto_groups_pkey PRIMARY KEY (id);
ALTER TABLE public.pi_auto_groups ADD CONSTRAINT pi_auto_groups_status_check CHECK ((status = ANY (ARRAY['forming'::text, 'pending_acceptance'::text, 'partial'::text, 'ready'::text, 'invited'::text, 'claimed'::text, 'placed'::text, 'expired'::text, 'dissolved'::text, 'awaiting_replacement_vote'::text])));
ALTER TABLE public.pi_auto_groups ADD CONSTRAINT pi_auto_groups_anchor_user_id_fkey FOREIGN KEY (anchor_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.pi_auto_groups ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.pi_auto_group_members (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  group_id uuid NOT NULL,
  user_id uuid NOT NULL,
  role text DEFAULT 'member'::text NOT NULL,
  status text DEFAULT 'pending'::text NOT NULL,
  compatibility_score integer,
  pi_reason text,
  invited_at timestamp with time zone DEFAULT now() NOT NULL,
  responded_at timestamp with time zone,
  reminder_sent boolean DEFAULT false,
  is_replacement boolean DEFAULT false,
  replacement_approved_by jsonb DEFAULT '[]'::jsonb,
  replacement_passed_by jsonb DEFAULT '[]'::jsonb,
  compatibility_with_group numeric,
  pi_member_insight text
);
ALTER TABLE public.pi_auto_group_members ADD CONSTRAINT pi_auto_group_members_pkey PRIMARY KEY (id);
ALTER TABLE public.pi_auto_group_members ADD CONSTRAINT pi_auto_group_members_group_id_user_id_key UNIQUE (group_id, user_id);
ALTER TABLE public.pi_auto_group_members ADD CONSTRAINT pi_auto_group_members_role_check CHECK ((role = ANY (ARRAY['member'::text, 'anchor'::text])));
ALTER TABLE public.pi_auto_group_members ADD CONSTRAINT pi_auto_group_members_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'declined'::text, 'expired'::text, 'left'::text, 'removed'::text])));
ALTER TABLE public.pi_auto_group_members ADD CONSTRAINT pi_auto_group_members_group_id_fkey FOREIGN KEY (group_id) REFERENCES pi_auto_groups(id) ON DELETE CASCADE;
ALTER TABLE public.pi_auto_group_members ADD CONSTRAINT pi_auto_group_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE TRIGGER restricted_service_guard BEFORE INSERT ON public.pi_auto_group_members FOR EACH ROW EXECUTE FUNCTION restricted_service_write_guard('user_id');
ALTER TABLE public.pi_auto_group_members ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.host_reviews (
  id uuid DEFAULT gen_random_uuid() NOT NULL,
  host_id uuid NOT NULL,
  reviewer_id uuid NOT NULL,
  rating integer NOT NULL,
  review_text text,
  tags text[] DEFAULT '{}'::text[],
  host_reply text,
  host_replied_at timestamp with time zone,
  helpful_count integer DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  status text DEFAULT 'published'::text
);
ALTER TABLE public.host_reviews ADD CONSTRAINT host_reviews_pkey PRIMARY KEY (id);
ALTER TABLE public.host_reviews ADD CONSTRAINT host_reviews_host_id_reviewer_id_key UNIQUE (host_id, reviewer_id);
ALTER TABLE public.host_reviews ADD CONSTRAINT host_reviews_rating_check CHECK (((rating >= 1) AND (rating <= 5)));
ALTER TABLE public.host_reviews ADD CONSTRAINT host_reviews_status_check CHECK ((status = ANY (ARRAY['published'::text, 'hidden'::text, 'flagged'::text, 'removed'::text])));
ALTER TABLE public.host_reviews ADD CONSTRAINT host_reviews_host_id_fkey FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE public.host_reviews ADD CONSTRAINT host_reviews_reviewer_id_fkey FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE CASCADE;
CREATE TRIGGER restricted_guard BEFORE INSERT ON public.host_reviews FOR EACH ROW EXECUTE FUNCTION restricted_write_guard('reviewer_id', 'host_id');
ALTER TABLE public.host_reviews ENABLE ROW LEVEL SECURITY;
COMMIT;
