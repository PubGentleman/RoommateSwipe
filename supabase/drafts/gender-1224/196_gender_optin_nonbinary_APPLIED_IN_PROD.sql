-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho).
-- The older "NOT APPLIED" / "PROPOSED" wording below is historical. Do NOT re-run it against production.
-- See supabase/migrations/README.md.
-- DRAFT 196 (Dec 24 2026) - NOT APPLIED. Do not run on production without approval.
-- 1. Allow the Non-binary roommate preference ('nonbinary_only') and the existing 'women_and_nonbinary' value.
-- 2. Live-in host Settings toggle: profiles.live_in_host_gender_opt_in, default false (OFF).
-- 3. Server-gated gender labels for an eligible live-in host (Settings ON + selected listing qualifies).
-- users.gender has no CHECK constraint, so 'nonbinary' can already be stored there.

-- 1. Preference values -------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_household_gender_preference_check;
alter table public.profiles add constraint profiles_household_gender_preference_check
  check (household_gender_preference = any (array['any'::text, 'same_gender'::text, 'male_only'::text, 'female_only'::text, 'nonbinary_only'::text, 'women_and_nonbinary'::text]));

create or replace function private.norm_gender_pref(v text)
 returns text language sql immutable set search_path to ''
as $function$
  select case when v in ('female_only', 'male_only', 'same_gender', 'women_and_nonbinary', 'nonbinary_only') then v else 'any' end
$function$;

create or replace function private.gender_pref_allows(pref text, own text, cand text)
 returns boolean language sql immutable set search_path to ''
as $function$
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

-- 2. Live-in host Settings toggle ---------------------------------------------------
alter table public.profiles add column if not exists live_in_host_gender_opt_in boolean not null default false;
grant update (live_in_host_gender_opt_in) on public.profiles to authenticated;
grant insert (live_in_host_gender_opt_in) on public.profiles to authenticated;
-- Not granted SELECT to anon/authenticated: the owner reads it through get_my_profile() (SECURITY DEFINER).

-- 3. Gender labels for an eligible live-in host -------------------------------------
-- Returns (renter_id, gender) only when ALL hold:
--   * caller owns the listing and is an individual host (host_type individual or null; never agent/broker/company)
--   * listing: host_lives_in = true, room / shared room (never entire), not-publicly-assisted attestation recorded
--   * caller's profiles.live_in_host_gender_opt_in = true
-- Otherwise returns no rows. Blank / Prefer not to say / self-described are returned as null gender.
create or replace function public.live_in_host_renter_genders(p_listing_id uuid, p_renter_ids uuid[])
 returns table (renter_id uuid, gender text)
 language plpgsql stable security definer set search_path to ''
as $function$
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
revoke all on function public.live_in_host_renter_genders(uuid, uuid[]) from public, anon;
grant execute on function public.live_in_host_renter_genders(uuid, uuid[]) to authenticated;
