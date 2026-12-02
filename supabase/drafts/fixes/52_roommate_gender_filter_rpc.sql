-- 52_roommate_gender_filter_rpc.sql
-- STATUS: DRAFT v1. NOT APPLIED. Written Dec 2 2026 (ET). Part of the "gender preference ON" build (Elon/Forever direction, Dec 2 2026, 3:09 PM ET).
-- WHY: with the roommate gender preference ON and draft 37 applied (users.gender no longer readable by any client), an opted-in viewer's roommate deck
--   and group suggestions can no longer be filtered in the app, because the app cannot see candidate genders. Without this, every opted-in deck would be empty
--   (unknown gender is hidden from opted-in viewers by design). This function does the same filtering ON THE SERVER and returns ONLY the ids that pass.
--   No gender value, no count of hidden people and no reason is ever returned.
-- WHAT: public.filter_roommate_candidates(p_candidate_ids uuid[], p_group_id uuid default null, p_viewer_pref text default null) returns setof uuid.
--   SECURITY DEFINER, authenticated + service_role only (anon has no execute). The caller is always auth.uid(); the viewer cannot be chosen.
--   Rules are a line-for-line port of supabase/functions/_shared/matching/deck.ts (applyOptInGenderPreference / genderPreferenceAllows):
--     * A side's preference counts only if that user opted in (profiles.gender_filter_opt_in, or, when null, household_gender_preference <> 'any'). Default 'any'.
--     * Viewer side: female_only / male_only / women_and_nonbinary / same_gender are checked against the candidate's self-declared gender; unknown, prefer_not_to_say
--       and self_describe candidates do NOT pass an opted-in preference (they are hidden, silently, no count).
--     * Reciprocal side: if the CANDIDATE opted in, the viewer must satisfy the candidate's preference; an unknown viewer gender does not pass.
--     * p_viewer_pref (optional) is the viewer's choice for this request (deck filter chip); it replaces the viewer's STORED preference for this call only and is never stored.
--     * p_group_id (optional, group suggestions): the caller must be an active member of that group (otherwise nothing is returned); then a candidate must pass the
--       rules against the caller AND every other active member of the group (same all-pairs rule as pi-auto-assemble).
--   Candidates are limited to active renters (role = renter, not deleted, not restricted). The caller and the group's existing active members are never returned. Max 200 ids per call.
-- NEVER USED FOR: listings, host decks, host Browse renters, pi-host-matchmaker. The function does not touch listings or host tables (the test checks the function body).
-- RESIDUAL RISK (documented, not removable in a filter design): a signed-in user could call this repeatedly with chosen preferences to learn whether a specific id
--   passes (for example 'is this person a woman'). Mitigations here: authenticated only, 200-id cap, active renters only, no counts, no reasons. Rate limiting would be a separate control.
-- DEPLOY ORDER: this draft FIRST (additive, nothing breaks), then the app/web/OTA build that calls it, then draft 37 LAST. Rollback: 52_roommate_gender_filter_rpc.rollback.sql.

create or replace function private.norm_self_gender(v text) returns text
 language sql immutable set search_path to ''
as $function$
  select case lower(regexp_replace(btrim(coalesce(v, '')), '[\s-]+', '_', 'g'))
    when 'female' then 'woman' when 'woman' then 'woman' when 'f' then 'woman'
    when 'male' then 'man' when 'man' then 'man' when 'm' then 'man'
    when 'other' then 'nonbinary' when 'nonbinary' then 'nonbinary' when 'non_binary' then 'nonbinary' when 'enby' then 'nonbinary'
    when 'self_describe' then 'self_describe' when 'self_described' then 'self_describe'
    when 'prefer_not_to_say' then 'prefer_not_to_say'
    else null end
$function$;

create or replace function private.norm_gender_pref(v text) returns text
 language sql immutable set search_path to ''
as $function$
  select case when v in ('female_only', 'male_only', 'same_gender', 'women_and_nonbinary') then v else 'any' end
$function$;

-- true / false / null (null = candidate gender unknown). Same truth table as genderPreferenceAllows().
create or replace function private.gender_pref_allows(pref text, own text, cand text) returns boolean
 language sql immutable set search_path to ''
as $function$
  select case
    when pref = 'any' then true
    when cand is null or cand in ('prefer_not_to_say', 'self_describe') then null
    when pref = 'female_only' then cand = 'woman'
    when pref = 'male_only' then cand = 'man'
    when pref = 'women_and_nonbinary' then cand in ('woman', 'nonbinary')
    when pref = 'same_gender' then case when own is null then null else cand = own end
    else null end
$function$;

-- Pair check: each side that opted in must be satisfied by the other side (unknown does not pass).
create or replace function private.roommate_pair_gender_ok(a_opt boolean, a_pref text, a_gender text, b_opt boolean, b_pref text, b_gender text) returns boolean
 language sql immutable set search_path to ''
as $function$
  select (not (coalesce(a_opt, false) and a_pref <> 'any') or coalesce(private.gender_pref_allows(a_pref, a_gender, b_gender), false))
     and (not (coalesce(b_opt, false) and b_pref <> 'any') or coalesce(private.gender_pref_allows(b_pref, b_gender, a_gender), false))
$function$;

create or replace function public.filter_roommate_candidates(p_candidate_ids uuid[], p_group_id uuid default null, p_viewer_pref text default null)
 returns setof uuid
 language plpgsql
 stable
 security definer
 set search_path to ''
as $function$
declare
  me uuid := (select auth.uid());
begin
  if me is null or p_candidate_ids is null or cardinality(p_candidate_ids) = 0 then
    return;
  end if;
  if cardinality(p_candidate_ids) > 200 then
    raise exception 'too_many_candidates' using errcode = '22023';
  end if;
  if p_group_id is not null and not exists (
    select 1 from public.group_members gm where gm.group_id = p_group_id and gm.user_id = me and gm.status = 'active'
  ) then
    return;
  end if;

  return query
  with member_ids as (
    select me as id
    union
    select gm.user_id from public.group_members gm
     where p_group_id is not null and gm.group_id = p_group_id and gm.status = 'active'
  ),
  m as (
    select u.id,
           private.norm_self_gender(u.gender) as g,
           case when u.id = me and p_viewer_pref is not null then private.norm_gender_pref(p_viewer_pref) <> 'any'
                else coalesce(p.gender_filter_opt_in, private.norm_gender_pref(p.household_gender_preference) <> 'any') end as opt,
           case when u.id = me and p_viewer_pref is not null then private.norm_gender_pref(p_viewer_pref)
                else private.norm_gender_pref(p.household_gender_preference) end as pref
      from member_ids mi
      join public.users u on u.id = mi.id
      left join public.profiles p on p.user_id = u.id
  ),
  c as (
    select u.id,
           private.norm_self_gender(u.gender) as g,
           coalesce(p.gender_filter_opt_in, private.norm_gender_pref(p.household_gender_preference) <> 'any') as opt,
           private.norm_gender_pref(p.household_gender_preference) as pref
      from public.users u
      left join public.profiles p on p.user_id = u.id
     where u.id = any (p_candidate_ids)
       and u.id <> me
       and not exists (select 1 from member_ids mi where mi.id = u.id)
       and u.role = 'renter'
       and not coalesce(u.is_deleted, false)
       and not coalesce(u.account_restricted, false)
  )
  select c.id
    from c
   where not exists (
     select 1 from m where not private.roommate_pair_gender_ok(m.opt, m.pref, m.g, c.opt, c.pref, c.g)
   );
end;
$function$;

revoke all on function private.norm_self_gender(text), private.norm_gender_pref(text), private.gender_pref_allows(text, text, text),
  private.roommate_pair_gender_ok(boolean, text, text, boolean, text, text) from public, anon, authenticated;
revoke all on function public.filter_roommate_candidates(uuid[], uuid, text) from public, anon;
grant execute on function public.filter_roommate_candidates(uuid[], uuid, text) to authenticated, service_role;
