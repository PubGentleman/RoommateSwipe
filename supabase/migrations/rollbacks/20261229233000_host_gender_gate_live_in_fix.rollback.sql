-- Rollback for 20261229233000_host_gender_gate_live_in_fix.sql
-- Restores private.host_can_see_gender from 20261229190000_shared_living_gender_pref.sql.
-- Run this before rolling back phase 1. Revert the web client as well.
BEGIN;
SET LOCAL lock_timeout = '5s';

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
-- Restore the previous preference rule. Only preferences saved on stored 'room' listings
-- are reset, because the previous constraint did not allow them.
UPDATE public.listings
   SET preferred_tenant_gender = 'any'
 WHERE listing_type IS DISTINCT FROM 'room_in_host_home'
   AND preferred_tenant_gender IS DISTINCT FROM 'any';

ALTER TABLE public.listings DROP CONSTRAINT IF EXISTS gender_pref_room_only;
ALTER TABLE public.listings
  ADD CONSTRAINT gender_pref_room_only
  CHECK (
    preferred_tenant_gender = 'any'::text
    OR (listing_type = 'room_in_host_home'::text AND live_in_attested IS TRUE)
  );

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

COMMIT;
