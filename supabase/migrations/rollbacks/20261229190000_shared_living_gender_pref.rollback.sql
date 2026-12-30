-- Rollback for 20261229190000_shared_living_gender_pref.sql
-- If phase 2 has been applied, run 20261229191000_revoke_users_gender_select.rollback.sql first.
BEGIN;

-- Restore previous renter gender visibility.
DROP FUNCTION IF EXISTS public.get_visible_user_genders(uuid[]);
CREATE OR REPLACE FUNCTION public.live_in_host_renter_genders(p_listing_id uuid, p_renter_ids uuid[])
 RETURNS TABLE(renter_id uuid, gender text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := (select auth.uid());
  htype text;
  agent_or_company boolean;
  opted boolean;
begin
  if me is null or p_listing_id is null or p_renter_ids is null or cardinality(p_renter_ids) = 0 then
    return;
  end if;
  if cardinality(p_renter_ids) > 200 then
    raise exception 'too_many_candidates' using errcode = '22023';
  end if;
  select coalesce(u.host_type, 'individual'), coalesce(u.role, '') in ('agent', 'company') into htype, agent_or_company from public.users u where u.id = me;
  if htype <> 'individual' or coalesce(agent_or_company, false) then
    return;
  end if;
  if not exists (
    select 1 from public.listings l
     where l.id = p_listing_id
       and l.host_id = me
       and l.host_lives_in is true
       and l.room_type in ('room', 'shared_room')
       and coalesce(l.listing_type, 'room') <> 'entire_apartment'
       and l.not_publicly_assisted_attested_at is not null
  ) then
    return;
  end if;
  select coalesce(p.live_in_host_gender_opt_in, false) into opted from public.profiles p where p.user_id = me;
  if not coalesce(opted, false) then
    return;
  end if;
  return query
    select u.id,
           case when private.norm_self_gender(u.gender) in ('woman', 'man', 'nonbinary') then private.norm_self_gender(u.gender) else null end
      from public.users u
     where u.id = any (p_renter_ids)
       and u.role = 'renter'
       and not coalesce(u.is_deleted, false)
       and not coalesce(u.account_restricted, false);
end;
$function$;
DROP FUNCTION IF EXISTS private.host_can_see_gender(uuid);
-- Phase 1 did not change permissions on public.users.gender.


-- 1. Drop new RPC and triggers
DROP FUNCTION IF EXISTS public.filter_host_deck_candidates(uuid, uuid[]);
DROP TRIGGER IF EXISTS trg_reports_clear_live_in_pref ON public.reports;
DROP FUNCTION IF EXISTS private.reports_clear_live_in_pref();
DROP TRIGGER IF EXISTS trg_listings_log_live_in_attestation ON public.listings;
DROP FUNCTION IF EXISTS private.log_live_in_attestation();

-- 2. Remove flag from app_feature_flags and restore get_public_feature_flags
DELETE FROM public.app_feature_flags WHERE key = 'gender_nonbinary_enabled';

CREATE OR REPLACE FUNCTION public.get_public_feature_flags()
 RETURNS TABLE(key text, value boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT
    k.key,
    CASE
      WHEN k.key = 'host_group_likes_enabled' THEN
        to_regclass('public.host_group_likes') IS NOT NULL
        AND to_regprocedure('public.host_like_group(uuid,uuid)') IS NOT NULL
        AND to_regprocedure('public.host_group_likes_state()') IS NOT NULL
      ELSE coalesce(
        (
          SELECT CASE
            WHEN f.value_type = 'boolean' AND pg_catalog.jsonb_typeof(f.value) = 'boolean'
              THEN (f.value = 'true'::jsonb)
            ELSE false
          END
          FROM public.app_feature_flags f
          WHERE f.key = k.key
        ),
        false
      )
    END
  FROM (
    VALUES
      ('paywall_enabled'),
      ('paid_boosts_enabled'),
      ('paid_addons_enabled'),
      ('host_group_likes_enabled'),
      ('super_message_enabled'),
      ('super_message_charging_enabled')
  ) AS k(key)
  ORDER BY k.key;
$function$;

-- Restore the database functions that the migration replaced.
CREATE OR REPLACE FUNCTION private.gender_pref_allows(pref text, own text, cand text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when pref = 'any' then true
    when cand is null or cand in ('prefer_not_to_say', 'self_describe') then null
    when pref = 'female_only' then cand = 'woman'
    when pref = 'male_only' then cand = 'man'
    when pref = 'nonbinary_only' then cand = 'nonbinary'
    when pref = 'women_and_nonbinary' then cand in ('woman', 'nonbinary')
    when pref = 'same_gender' then case when own is null then null else cand = own end
    else null end
$function$;

CREATE OR REPLACE FUNCTION private.norm_gender_pref(v text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when v in ('female_only', 'male_only', 'same_gender', 'women_and_nonbinary', 'nonbinary_only') then v else 'any' end
$function$;

CREATE OR REPLACE FUNCTION private.reports_insert_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN NEW; END IF;
  IF private.is_staff(v_uid) THEN RETURN NEW; END IF;  -- staff = public.admin_users
  NEW.status := 'pending';
  NEW.moderator_id := NULL;
  NEW.resolution_note := NULL;
  NEW.resolved_at := NULL;
  NEW.created_at := now();
  NEW.severity := CASE
    WHEN NEW.reason IN ('scam_fraud', 'scam', 'underage', 'Scam or fraud') THEN 'critical'
    WHEN NEW.reason IN ('harassment', 'discriminatory', 'impersonation', 'fake_listing', 'Harassment', 'Fake or misleading listing') THEN 'high'
    WHEN NEW.reason IN ('fake_profile', 'fake_photos', 'stolen_photos', 'inappropriate', 'Fake profile', 'Inappropriate content') THEN 'medium'
    ELSE 'low' END;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.enforce_listing_fair_housing_gate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare htype text;
begin
  select u.host_type into htype from public.users u where u.id = new.host_id;
  if coalesce(htype, 'individual') <> 'individual' then
    new.host_lives_in := false;
  end if;
  if not (new.room_type in ('room','shared_room')
          and new.host_lives_in is true
          and coalesce(htype, 'individual') = 'individual'
          and new.not_publicly_assisted_attested_at is not null)
     or coalesce(new.preferred_tenant_gender, 'any') not in ('female_only','male_only') then
    new.preferred_tenant_gender := 'any';
  end if;
  new.requires_background_check := false;  -- Legal A3
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.listings_sync_listing_type()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare rt text := lower(btrim(coalesce(new.room_type, '')));
declare lt text := lower(btrim(coalesce(new.listing_type, '')));
begin
  if rt in ('entire', 'entire_apartment', 'entire_unit', 'entire_place', 'entire place', 'apartment', 'whole', 'studio') then
    new.listing_type := 'entire_apartment';
  elsif rt in ('private', 'private_room', 'room', 'shared', 'shared_room') then
    new.listing_type := 'room';
  elsif lt in ('shared_room', 'private_room', 'roommate') then
    new.listing_type := 'room';
  elsif lt = 'entire' then
    new.listing_type := 'entire_apartment';
  end if;
  return new;
end $function$;

-- 3. Clear any new preference values and coerce room_in_host_home back to room before restoring constraints
UPDATE public.listings
   SET preferred_tenant_gender = 'any'
 WHERE preferred_tenant_gender NOT IN ('any', 'female_only', 'male_only');

UPDATE public.listings
   SET listing_type = 'room'
 WHERE listing_type = 'room_in_host_home';

UPDATE public.profiles
   SET household_gender_preference = 'any'
 WHERE household_gender_preference NOT IN ('any', 'same_gender', 'male_only', 'female_only', 'nonbinary_only', 'women_and_nonbinary');

-- 4. Restore previous constraints
ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS gender_pref_room_only;
ALTER TABLE public.listings
  ADD CONSTRAINT gender_pref_room_only
  CHECK ((preferred_tenant_gender = 'any'::text) OR (listing_type = ANY (ARRAY['room'::text, 'private_room'::text, 'shared_room'::text, 'roommate'::text])));

ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS gender_pref_valid_values;
ALTER TABLE public.listings
  ADD CONSTRAINT gender_pref_valid_values
  CHECK (preferred_tenant_gender = ANY (ARRAY['any'::text, 'female_only'::text, 'male_only'::text]));

ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS listings_listing_type_check;
ALTER TABLE public.listings
  ADD CONSTRAINT listings_listing_type_check
  CHECK (listing_type = ANY (ARRAY['room'::text, 'entire_apartment'::text]));

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_household_gender_preference_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_household_gender_preference_check
  CHECK (household_gender_preference = ANY (ARRAY['any'::text, 'same_gender'::text, 'male_only'::text, 'female_only'::text, 'nonbinary_only'::text, 'women_and_nonbinary'::text]));

-- 5. Drop attestation log table and additive columns
DROP TABLE IF EXISTS public.live_in_attestation_logs;

ALTER TABLE public.listings
  DROP COLUMN IF EXISTS live_in_pref_suspended_at,
  DROP COLUMN IF EXISTS live_in_pref_suspended,
  DROP COLUMN IF EXISTS live_in_attestation_version,
  DROP COLUMN IF EXISTS live_in_attested_at,
  DROP COLUMN IF EXISTS live_in_attested;

COMMIT;
