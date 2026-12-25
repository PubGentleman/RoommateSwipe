-- ROLLBACK for draft 196 (NOT APPLIED). Restores the live definitions read on Dec 24 2026.
drop function if exists public.live_in_host_renter_genders(uuid, uuid[]);
alter table public.profiles drop column if exists live_in_host_gender_opt_in;

-- Any preference the old CHECK does not allow goes back to 'any' (and its opt-in off).
update public.profiles set household_gender_preference = 'any', gender_filter_opt_in = false
 where household_gender_preference in ('nonbinary_only', 'women_and_nonbinary');

alter table public.profiles drop constraint if exists profiles_household_gender_preference_check;
alter table public.profiles add constraint profiles_household_gender_preference_check
  check (household_gender_preference = any (array['any'::text, 'same_gender'::text, 'male_only'::text, 'female_only'::text]));

create or replace function private.norm_gender_pref(v text)
 returns text language sql immutable set search_path to ''
as $function$
  select case when v in ('female_only', 'male_only', 'same_gender', 'women_and_nonbinary') then v else 'any' end
$function$;

create or replace function private.gender_pref_allows(pref text, own text, cand text)
 returns boolean language sql immutable set search_path to ''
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
