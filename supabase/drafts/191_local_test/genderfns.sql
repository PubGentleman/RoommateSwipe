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

