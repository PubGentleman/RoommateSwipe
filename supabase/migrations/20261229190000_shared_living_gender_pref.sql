-- CTO-223: Shared-living optional gender preference (renters + live-in hosts only)
-- Additive migration. Server-enforced Fair Housing guardrails.
-- Approved by owner Errol Brown Dec 29, 2026 (including gender_nonbinary_enabled = true).

-- 1. Additive columns on public.listings
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS live_in_attested boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS live_in_attested_at timestamptz,
  ADD COLUMN IF NOT EXISTS live_in_attestation_version text,
  ADD COLUMN IF NOT EXISTS live_in_pref_suspended boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS live_in_pref_suspended_at timestamptz;

-- Backfill live_in_attested for any existing attested live-in room rows (without altering listing_type of non-live-in rows)
UPDATE public.listings
   SET live_in_attested = true,
       live_in_attested_at = coalesce(live_in_attested_at, not_publicly_assisted_attested_at),
       live_in_attestation_version = coalesce(live_in_attestation_version, not_publicly_assisted_attestation_version, '2026-11-30.v1')
 WHERE host_lives_in IS TRUE
   AND not_publicly_assisted_attested_at IS NOT NULL
   AND live_in_attested IS FALSE;

-- Force any existing non-eligible listing preference to 'any' before tightening constraints
UPDATE public.listings
   SET preferred_tenant_gender = 'any'
 WHERE preferred_tenant_gender IS DISTINCT FROM 'any'
   AND NOT (listing_type = 'room_in_host_home' AND live_in_attested IS TRUE);

-- 2. Update check constraints on public.listings and public.profiles
ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS listings_listing_type_check;
ALTER TABLE public.listings
  ADD CONSTRAINT listings_listing_type_check
  CHECK (listing_type = ANY (ARRAY['room'::text, 'room_in_host_home'::text, 'entire_apartment'::text]));

ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS gender_pref_room_only;
ALTER TABLE public.listings
  ADD CONSTRAINT gender_pref_room_only
  CHECK (
    preferred_tenant_gender = 'any'::text
    OR (listing_type = 'room_in_host_home'::text AND live_in_attested IS TRUE)
  );

ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS gender_pref_valid_values;
ALTER TABLE public.listings
  ADD CONSTRAINT gender_pref_valid_values
  CHECK (
    preferred_tenant_gender = ANY (ARRAY[
      'any'::text,
      'female_only'::text,
      'male_only'::text,
      'nonbinary_only'::text,
      'women_and_nonbinary'::text,
      'men_and_nonbinary'::text,
      'women_and_men'::text
    ])
  );

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_household_gender_preference_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_household_gender_preference_check
  CHECK (
    household_gender_preference = ANY (ARRAY[
      'any'::text,
      'same_gender'::text,
      'male_only'::text,
      'female_only'::text,
      'nonbinary_only'::text,
      'women_and_nonbinary'::text,
      'men_and_nonbinary'::text,
      'women_and_men'::text
    ])
  );

-- 3. Attestation audit log table (append-only record with text version + timestamp)
CREATE TABLE IF NOT EXISTS public.live_in_attestation_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  host_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  attestation_version text NOT NULL,
  attestation_text text NOT NULL,
  attested_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_live_in_attestation_logs_listing_id
  ON public.live_in_attestation_logs (listing_id, attested_at DESC);

ALTER TABLE public.live_in_attestation_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.live_in_attestation_logs FROM public, anon;
GRANT SELECT, INSERT ON public.live_in_attestation_logs TO authenticated;

DROP POLICY IF EXISTS "live_in_attestation_logs_owner_select" ON public.live_in_attestation_logs;
CREATE POLICY "live_in_attestation_logs_owner_select"
  ON public.live_in_attestation_logs
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = host_id OR private.is_staff((select auth.uid())));

DROP POLICY IF EXISTS "live_in_attestation_logs_owner_insert" ON public.live_in_attestation_logs;
CREATE POLICY "live_in_attestation_logs_owner_insert"
  ON public.live_in_attestation_logs
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = host_id);

-- 4. Multi-select gender preference helpers in private schema
CREATE OR REPLACE FUNCTION private.norm_gender_pref(v text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when v in (
      'female_only',
      'male_only',
      'same_gender',
      'women_and_nonbinary',
      'nonbinary_only',
      'men_and_nonbinary',
      'women_and_men'
    ) then v
    else 'any'
  end
$function$;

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
    when pref = 'men_and_nonbinary' then cand in ('man', 'nonbinary')
    when pref = 'women_and_men' then cand in ('woman', 'man')
    when pref = 'same_gender' then case when own is null then null else cand = own end
    else null
  end
$function$;

-- 5. Update listings_sync_listing_type to preserve room_in_host_home and clear pref on type change
CREATE OR REPLACE FUNCTION public.listings_sync_listing_type()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  rt text := lower(btrim(coalesce(new.room_type, '')));
  lt text := lower(btrim(coalesce(new.listing_type, '')));
begin
  if lt = 'room_in_host_home' then
    new.listing_type := 'room_in_host_home';
    if rt in ('', 'entire', 'entire_apartment', 'entire_unit', 'entire_place', 'entire place', 'apartment', 'whole', 'studio') then
      new.room_type := 'room';
    end if;
    new.host_lives_in := true;
  elsif rt in ('entire', 'entire_apartment', 'entire_unit', 'entire_place', 'entire place', 'apartment', 'whole', 'studio') then
    new.listing_type := 'entire_apartment';
    new.host_lives_in := false;
  elsif rt in ('private', 'private_room', 'room', 'shared', 'shared_room') then
    new.listing_type := 'room';
  elsif lt in ('shared_room', 'private_room', 'roommate') then
    new.listing_type := 'room';
  elsif lt = 'entire' then
    new.listing_type := 'entire_apartment';
    new.host_lives_in := false;
  end if;
  return new;
end $function$;

-- 6. Update enforce_listing_fair_housing_gate trigger
CREATE OR REPLACE FUNCTION public.enforce_listing_fair_housing_gate()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  htype text;
  valid_pref boolean;
begin
  select u.host_type into htype from public.users u where u.id = new.host_id;

  -- Non-individual hosts (landlord, agent, company) can never be live-in shared-home hosts
  if coalesce(htype, 'individual') <> 'individual' then
    new.host_lives_in := false;
    new.live_in_attested := false;
    new.live_in_attested_at := null;
    new.live_in_attestation_version := null;
    if new.listing_type = 'room_in_host_home' then
      new.listing_type := 'room';
    end if;
  end if;

  -- Changing listing_type clears the preference (and clears attestation when leaving room_in_host_home)
  if tg_op = 'UPDATE' and old.listing_type is distinct from new.listing_type then
    new.preferred_tenant_gender := 'any';
    if new.listing_type <> 'room_in_host_home' then
      new.live_in_attested := false;
      new.live_in_attested_at := null;
      new.live_in_attestation_version := null;
      new.live_in_pref_suspended := false;
      new.live_in_pref_suspended_at := null;
    end if;
  end if;

  -- If listing_type is not room_in_host_home, attestation & preference are always cleared
  if new.listing_type <> 'room_in_host_home' then
    new.live_in_attested := false;
    new.live_in_attested_at := null;
    new.live_in_attestation_version := null;
    new.preferred_tenant_gender := 'any';
  else
    new.host_lives_in := true;
    if new.live_in_attested is true then
      new.live_in_attested_at := coalesce(new.live_in_attested_at, now());
      new.live_in_attestation_version := coalesce(nullif(btrim(new.live_in_attestation_version), ''), '2026-12-29.v1');
      -- Keep legacy attestation columns in sync
      new.not_publicly_assisted_attested_at := coalesce(new.not_publicly_assisted_attested_at, new.live_in_attested_at);
      new.not_publicly_assisted_attestation_version := coalesce(new.not_publicly_assisted_attestation_version, new.live_in_attestation_version);
    else
      new.live_in_attested_at := null;
      new.live_in_attestation_version := null;
      new.preferred_tenant_gender := 'any';
    end if;
  end if;

  valid_pref := coalesce(new.preferred_tenant_gender, 'any') in (
    'female_only', 'male_only', 'nonbinary_only', 'women_and_nonbinary', 'men_and_nonbinary', 'women_and_men'
  );

  -- Hard server-enforced rule: ONLY listing_type = room_in_host_home AND live_in_attested = true (and not suspended)
  if not (
    new.listing_type = 'room_in_host_home'
    and new.live_in_attested is true
    and new.host_lives_in is true
    and coalesce(htype, 'individual') = 'individual'
    and not coalesce(new.live_in_pref_suspended, false)
  ) or not valid_pref then
    new.preferred_tenant_gender := 'any';
  end if;

  new.requires_background_check := false; -- Legal A3
  return new;
end $function$;

-- 7. Automatic audit log trigger on live-in attestation
CREATE OR REPLACE FUNCTION private.log_live_in_attestation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.live_in_attested is true and new.host_id is not null and (
    tg_op = 'INSERT'
    or old.live_in_attested is not true
    or old.live_in_attestation_version is distinct from new.live_in_attestation_version
    or old.live_in_attested_at is distinct from new.live_in_attested_at
  ) then
    insert into public.live_in_attestation_logs (
      listing_id,
      host_id,
      attestation_version,
      attestation_text,
      attested_at
    ) values (
      new.id,
      new.host_id,
      coalesce(new.live_in_attestation_version, '2026-12-29.v1'),
      'I live in this home, and the room shares a kitchen, bathroom or other living space with me. This isn''t publicly assisted housing, such as NYCHA, Mitchell-Lama or a building with a tax exemption like 421-a.',
      coalesce(new.live_in_attested_at, now())
    );
  end if;
  return new;
end $function$;

DROP TRIGGER IF EXISTS trg_listings_log_live_in_attestation ON public.listings;
CREATE TRIGGER trg_listings_log_live_in_attestation
  AFTER INSERT OR UPDATE ON public.listings
  FOR EACH ROW
  EXECUTE FUNCTION private.log_live_in_attestation();

-- 8. Report trigger: host_does_not_live_here removes preference pending staff review
CREATE OR REPLACE FUNCTION private.reports_insert_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RETURN NEW; END IF;
  IF private.is_staff(v_uid) THEN RETURN NEW; END IF;
  NEW.status := 'pending';
  NEW.moderator_id := NULL;
  NEW.resolution_note := NULL;
  NEW.resolved_at := NULL;
  NEW.created_at := now();
  NEW.severity := CASE
    WHEN NEW.reason IN ('scam_fraud', 'scam', 'underage', 'Scam or fraud') THEN 'critical'
    WHEN NEW.reason IN ('harassment', 'discriminatory', 'host_does_not_live_here', 'impersonation', 'fake_listing', 'Harassment', 'Fake or misleading listing') THEN 'high'
    WHEN NEW.reason IN ('fake_profile', 'fake_photos', 'stolen_photos', 'inappropriate', 'Fake profile', 'Inappropriate content') THEN 'medium'
    ELSE 'low' END;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION private.reports_clear_live_in_pref()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NEW.reported_type = 'listing'
     AND NEW.reason = 'host_does_not_live_here'
     AND NEW.reported_id IS NOT NULL THEN
    UPDATE public.listings
       SET preferred_tenant_gender = 'any',
           live_in_pref_suspended = true,
           live_in_pref_suspended_at = now()
     WHERE id = NEW.reported_id;
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS trg_reports_clear_live_in_pref ON public.reports;
CREATE TRIGGER trg_reports_clear_live_in_pref
  AFTER INSERT ON public.reports
  FOR EACH ROW
  EXECUTE FUNCTION private.reports_clear_live_in_pref();

-- 9. Live-in host deck gender filter RPC (filters ONLY the host's own Roommates deck for that qualifying listing)
CREATE OR REPLACE FUNCTION public.filter_host_deck_candidates(p_listing_id uuid, p_renter_ids uuid[])
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := (select auth.uid());
  htype text;
  l_pref text;
  host_gender text;
begin
  if me is null or p_listing_id is null or p_renter_ids is null or cardinality(p_renter_ids) = 0 then
    return;
  end if;
  if cardinality(p_renter_ids) > 200 then
    raise exception 'too_many_candidates' using errcode = '22023';
  end if;

  select u.host_type, private.norm_self_gender(u.gender)
    into htype, host_gender
    from public.users u
   where u.id = me;

  -- Only explicit individual or live-in hosts apply gender filtering.
  -- NULL, empty, agent, company, broker, landlord and unknown values return all ids unfiltered.
  if htype is null or htype not in ('individual', 'live_in_host') then
    return query select unnest(p_renter_ids);
    return;
  end if;

  select l.preferred_tenant_gender
    into l_pref
    from public.listings l
   where l.id = p_listing_id
     and l.host_id = me
     and l.listing_type = 'room_in_host_home'
     and l.live_in_attested is true
     and l.host_lives_in is true
     and not coalesce(l.live_in_pref_suspended, false);

  if l_pref is null or private.norm_gender_pref(l_pref) = 'any' then
    return query select unnest(p_renter_ids);
    return;
  end if;

  return query
    select u.id
      from public.users u
     where u.id = any (p_renter_ids)
       and not coalesce(u.is_deleted, false)
       and not coalesce(u.account_restricted, false)
       and coalesce(private.gender_pref_allows(private.norm_gender_pref(l_pref), host_gender, private.norm_self_gender(u.gender)), false);
end;
$function$;

REVOKE ALL ON FUNCTION public.filter_host_deck_candidates(uuid, uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.filter_host_deck_candidates(uuid, uuid[]) TO authenticated;

-- 10. Feature flag: gender_nonbinary_enabled (shipping ON per Errol's Dec 29 12:50 PM ET approval)
INSERT INTO public.app_feature_flags (key, category, value_type, value, label, description, high_risk)
VALUES (
  'gender_nonbinary_enabled',
  'kill_switch',
  'boolean',
  'true'::jsonb,
  'Nonbinary gender option & preference chip',
  'Shows Nonbinary in the self-gender field and Nonbinary people in shared-living gender preference chips.',
  false
)
ON CONFLICT (key) DO UPDATE
  SET value = 'true'::jsonb,
      updated_at = now();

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
      ('super_message_charging_enabled'),
      ('gender_nonbinary_enabled')
  ) AS k(key)
  ORDER BY k.key;
$function$;

REVOKE ALL ON FUNCTION public.get_public_feature_flags() FROM public;
GRANT EXECUTE ON FUNCTION public.get_public_feature_flags() TO anon, authenticated;

-- 11. Server-enforced renter gender visibility (Errol / Legal, Dec 29 2026).
-- Phase 1: the new clients read gender only through the RPCs below. Direct reads remain enabled
-- for older installed native builds until phase 2 (20261229191000_revoke_users_gender_select.sql).
-- Renters keep seeing self-reported roommate gender.
-- A host can see it only when users.host_type is explicitly individual or live_in_host,
-- the host has at least one active listing, and ALL active listings
-- are attested room_in_host_home listings. Evaluated from current listings on every read.
CREATE OR REPLACE FUNCTION private.host_can_see_gender(host_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with active_listings as (
    select l.listing_type, l.live_in_attested
      from public.listings l
     where l.host_id = $1
       and coalesce(l.is_active, false)
       and not coalesce(l.is_paused, false)
       and not coalesce(l.is_rented, false)
       and not coalesce(l.is_archived, false)
  )
  select exists (
       select 1 from public.users u
        where u.id = $1
          and u.host_type in ('individual', 'live_in_host')
     )
     and exists (select 1 from active_listings)
     and not exists (
       select 1 from active_listings a
        where not (a.listing_type is not distinct from 'room_in_host_home'
                   and a.live_in_attested is true)
     );
$function$;
REVOKE ALL ON FUNCTION private.host_can_see_gender(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_visible_user_genders(p_user_ids uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me uuid := (select auth.uid());
  viewer_role text;
  allowed boolean := false;
  result jsonb;
begin
  if me is null or p_user_ids is null or cardinality(p_user_ids) = 0 then
    return '[]'::jsonb;
  end if;
  select u.role into viewer_role from public.users u where u.id = me;
  if viewer_role = 'renter' then
    allowed := true;
  elsif viewer_role = 'host' then
    allowed := private.host_can_see_gender(me);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('user_id', u.id, 'gender', btrim(u.gender))), '[]'::jsonb)
    into result
    from public.users u
   where u.id = any(p_user_ids)
     and (u.id = me or allowed)
     and nullif(btrim(u.gender), '') is not null
     and lower(btrim(u.gender)) not in ('prefer_not_to_say', 'prefer not to say')
     and not coalesce(u.is_deleted, false);
  return result;
end;
$function$;
REVOKE ALL ON FUNCTION public.get_visible_user_genders(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_visible_user_genders(uuid[]) TO authenticated;

-- Keep the existing RPC signature for compatibility, without the removed Settings opt-in.
CREATE OR REPLACE FUNCTION public.live_in_host_renter_genders(p_listing_id uuid, p_renter_ids uuid[])
 RETURNS TABLE(renter_id uuid, gender text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare me uuid := (select auth.uid());
begin
  if me is null or p_renter_ids is null or cardinality(p_renter_ids) = 0 then return; end if;
  if cardinality(p_renter_ids) > 200 then
    raise exception 'too_many_candidates' using errcode = '22023';
  end if;
  if not exists (select 1 from public.users u where u.id = me and u.role = 'host')
     or not private.host_can_see_gender(me) then
    return;
  end if;
  return query
    select u.id, btrim(u.gender)
      from public.users u
     where u.id = any(p_renter_ids)
       and nullif(btrim(u.gender), '') is not null
       and lower(btrim(u.gender)) not in ('prefer_not_to_say', 'prefer not to say')
       and not coalesce(u.is_deleted, false);
end;
$function$;
REVOKE ALL ON FUNCTION public.live_in_host_renter_genders(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.live_in_host_renter_genders(uuid, uuid[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
