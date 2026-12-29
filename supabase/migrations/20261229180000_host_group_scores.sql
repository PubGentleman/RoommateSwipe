-- Host group score badge (host Groups swipe deck). Additive only: new private helpers + one public RPC.
-- Nothing existing is altered. Scores are display-only and never feed ranking.
--
-- kind 'pi'          : listing is a live-in host listing (same rule as isLiveInHostListing:
--                      host_lives_in, room/shared room, individual host). "Pi Match" = the Pi lifestyle
--                      match (scoreHousehold: scoreMatch over the household categories, logistics removed)
--                      between the host's own profile and each active renter member, averaged over members
--                      that qualify. Requires >= 12 of the 24 Pi Matchmaker questions answered on BOTH sides.
-- kind 'listing_fit' : every other listing. Uses ONLY budget vs rent per person, move-in vs availability,
--                      current member count vs open rooms (GROUP_ROOM_FIT_MODE = 'current_members'),
--                      and area/neighborhood. No lifestyle and no protected trait is read.
-- Missing data => the group is simply not returned (client shows no badge).
--
-- listing_id argument: a listing the caller owns -> scores against that listing.
--                      null ("All my listings") -> best score across the caller's active listings,
--                      returning the listing_id it came from so the client can name it.

begin;

-- ---------------------------------------------------------------- helpers
create or replace function private.hgs_tag(p_tags text[], p_prefix text)
returns text language sql immutable set search_path = '' as $$
  select case when t is null then null else nullif(substr(t, length(p_prefix) + 1), '') end
  from (select (select x from unnest(coalesce(p_tags, '{}'::text[])) x where x like p_prefix || '%' limit 1) t) s;
$$;

create or replace function private.hgs_is_live_in(p_lives boolean, p_room_type text, p_host_type text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_lives, false)
     and lower(btrim(coalesce(p_room_type, ''))) in ('room', 'private', 'private_room', 'shared', 'shared_room')
     and lower(coalesce(p_host_type, 'individual')) not in ('agent', 'company', 'broker', 'landlord');
$$;

-- Answered count over the 24 Pi Matchmaker questions (mirrors utils/quickMatchQuestions.isQuickMatchAnswered).
create or replace function private.hgs_answered_count(p public.profiles)
returns integer language plpgsql immutable set search_path = '' as $$
declare
  d text[] := coalesce(p.dealbreakers, '{}'::text[]);
  n int := 0;
  k text;
  sm text := lower(btrim(coalesce(p.smoking::text, '')));
begin
  -- smoking: profiles.smoking defaults to false, so a bare "no" only counts with a tag / no-smoking dealbreaker
  if private.hgs_tag(d, 'qm:smoking:') is not null
     or p.smoking is true
     or sm in ('yes', 'true', 'occasionally', 'sometimes', 'social', 'outside', 'only_outside', 'outside_only')
     or ((p.smoking is false or sm in ('false', 'no', 'none', '0', 'non_smoker', 'non-smoker', 'non smoker', 'never'))
         and exists (select 1 from unnest(d) x where lower(btrim(x)) in ('smoking', 'no_smokers', 'no_smoking', 'no_smoking_indoors')))
  then n := n + 1; end if;
  if nullif(btrim(coalesce(p.pets, '')), '') is not null or p.has_pets is not null then n := n + 1; end if;
  if nullif(btrim(coalesce(p.sleep_schedule, '')), '') is not null and lower(btrim(p.sleep_schedule)) not in ('flexible', 'null') then n := n + 1; end if;
  if p.cleanliness is not null then n := n + 1; end if;
  if p.noise_tolerance is not null or exists (select 1 from unnest(d) x where x ~* '^quiet[_ -]?hours$') then n := n + 1; end if;
  if nullif(btrim(coalesce(p.guest_policy, '')), '') is not null
     or exists (select 1 from unnest(d) x where x ~* '^no[_ -]?overnight[_ -]?guests$' or x ~* '^guests_3plus$') then n := n + 1; end if;
  if private.hgs_tag(d, 'qm:chores:') is not null then n := n + 1; end if;
  if private.hgs_tag(d, 'qm:social:') is not null then n := n + 1; end if;
  foreach k in array array['wfhSchedule','cookingHabits','dishesRule','sharedEssentials','thermostatVibe','bathroomRoutine','shoesInside','partnerStays','hostingFriends','commonAreaAudio','alcohol420','commonAreaStyle','houseCommunication','budgetFlex','moveInFlex','leaseLength'] loop
    if private.hgs_tag(d, 'qm:' || k || ':') is not null then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- Normalized lifestyle view of one profile (allow-listed fields only; never gender/age/occupation/etc).
create or replace function private.hgs_lifestyle(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  p public.profiles;
  u public.users;
  d text[];
  answered boolean;
  qm jsonb := '{}'::jsonb;
  quiz jsonb := '{}'::jsonb;
  k text; v text;
  sleep text; smoking text; drinking text; guests int;
  clean numeric; noise numeric;
  pet_has boolean; pet_okay text; pet_okay_src text; pet_kinds text[]; pet_allergy boolean;
  legacy text;
  wfh numeric; wh text;
  dbs text[] := '{}'::text[];
  starter_no_smoking boolean;
begin
  select * into u from public.users where id = p_user;
  select * into p from public.profiles where user_id = p_user order by created_at nulls last limit 1;
  d := coalesce(p.dealbreakers, '{}'::text[]);

  answered := p.budget_max is not null or p.cleanliness is not null or p.noise_tolerance is not null
    or coalesce(array_length(p.preferred_neighborhoods, 1), 0) > 0 or coalesce(array_length(u.preferred_neighborhoods, 1), 0) > 0
    or p.move_in_date is not null
    or exists (select 1 from unnest(coalesce(p.interests, '{}'::text[])) x where btrim(x) <> '')
    or exists (select 1 from unnest(d) x where x not like 'qm:%')
    or nullif(btrim(coalesce(p.work_hours, '')), '') is not null or p.wfh_days is not null
    or nullif(btrim(coalesce(p.guest_policy, '')), '') is not null
    or (coalesce(array_length(p.preferred_trains, 1), 0) > 0)
    or (nullif(btrim(coalesce(p.sleep_schedule, '')), '') is not null and lower(p.sleep_schedule) <> 'flexible')
    or p.smoking is true
    or (nullif(btrim(coalesce(p.pets, '')), '') is not null and p.pets <> 'no_pets')
    or p.has_pets is not null or p.pets_okay is not null or p.pet_allergy is not null
    or (nullif(btrim(coalesce(p.drinking, '')), '') is not null and lower(p.drinking) <> 'sometimes');

  -- quick-match tags
  foreach k in array array['wfhSchedule','cookingHabits','dishesRule','sharedEssentials','thermostatVibe','bathroomRoutine','shoesInside','partnerStays','hostingFriends','commonAreaAudio','alcohol420','commonAreaStyle','houseCommunication','budgetFlex','moveInFlex','leaseLength'] loop
    v := private.hgs_tag(d, 'qm:' || k || ':');
    if v is not null then qm := qm || jsonb_build_object(k, v); end if;
  end loop;
  v := private.hgs_tag(d, 'qm:chores:');
  if v is not null and (case v when 'split_equally' then 'immediate' when 'take_turns' then 'sameday' when 'hire_cleaner' then 'nextday' when 'relaxed' then 'flexible' end) is not null then
    quiz := quiz || jsonb_build_object('q3', case v when 'split_equally' then 'immediate' when 'take_turns' then 'sameday' when 'hire_cleaner' then 'nextday' when 'relaxed' then 'flexible' end);
  end if;
  v := private.hgs_tag(d, 'qm:social:');
  if v is not null and (case v when 'social' then 'friends' when 'friendly' then 'friendly' when 'private' then 'parallel' end) is not null then
    quiz := quiz || jsonb_build_object('q4', case v when 'social' then 'friends' when 'friendly' then 'friendly' when 'private' then 'parallel' end);
  end if;

  if answered then
    sleep := case lower(btrim(coalesce(p.sleep_schedule, '')))
      when 'early_sleeper' then 'early' when 'early' then 'early' when 'early_bird' then 'early'
      when 'late_sleeper' then 'late' when 'late' then 'late' when 'night_owl' then 'late'
      when 'flexible' then 'flexible'
      when 'irregular' then 'irregular' when 'shift' then 'irregular' when 'shift_worker' then 'irregular' end;
    v := private.hgs_tag(d, 'qm:smoking:');
    if v in ('outside', 'only_outside', 'outdoors') then smoking := 'outside';
    elsif v in ('yes', 'no') then smoking := v;
    elsif p.smoking is true then smoking := 'yes';
    elsif p.smoking is false then smoking := 'no';
    else smoking := case lower(btrim(coalesce(p.smoking::text, '')))
      when 'no' then 'no' when 'non_smoker' then 'no' when 'never' then 'no'
      when 'only_outside' then 'outside' when 'outside' then 'outside' when 'outdoors' then 'outside'
      when 'yes' then 'yes' when 'smoker' then 'yes' when 'indoors' then 'yes' end;
    end if;
    drinking := case lower(btrim(coalesce(p.drinking, '')))
      when 'none' then 'none' when 'no' then 'none' when 'never' then 'none'
      when 'social' then 'social' when 'socially' then 'social' when 'occasionally' then 'social' when 'sometimes' then 'social'
      when 'heavy' then 'heavy' when 'often' then 'heavy' when 'regularly' then 'heavy' when 'frequently' then 'heavy' when 'daily' then 'heavy' end;
    if drinking is null and qm ? 'alcohol420' then
      drinking := case when qm->>'alcohol420' = 'neither' then 'none'
                       when qm->>'alcohol420' in ('social_drinks', '420_friendly', 'both_fine') then 'social' end;
    end if;
  else
    v := private.hgs_tag(d, 'qm:smoking:');
    if v in ('outside', 'only_outside', 'outdoors') then smoking := 'outside';
    elsif v in ('yes', 'no') then smoking := v; end if;
  end if;
  -- smoking tag overrides even when answered (applyQuickMatchTags runs last)
  v := private.hgs_tag(d, 'qm:smoking:');
  if v in ('outside', 'only_outside', 'outdoors') then smoking := 'outside';
  elsif v in ('yes', 'no') then smoking := v; end if;

  clean := case lower(btrim(coalesce(p.cleanliness::text, ''))) when 'very_tidy' then 5 when 'moderately_tidy' then 3 when 'relaxed' then 1
           else case when p.cleanliness is null then null else least(5, greatest(1, case when p.cleanliness > 5 then p.cleanliness / 2.0 else p.cleanliness end)) end end;
  noise := case lower(btrim(coalesce(p.noise_tolerance::text, ''))) when 'prefer_quiet' then 1 when 'normal_noise' then 3 when 'loud_environments' then 5
           else case when p.noise_tolerance is null then null else least(5, greatest(1, case when p.noise_tolerance > 5 then p.noise_tolerance / 2.0 else p.noise_tolerance end)) end end;
  guests := array_position(array['prefer_no_guests', 'rarely', 'occasionally', 'frequently'], btrim(coalesce(p.guest_policy, ''))) - 1;

  -- pets
  pet_has := p.has_pets;
  pet_kinds := case when p.pet_kinds is null then null else array(select distinct case lower(x) when 'dogs' then 'dog' when 'cats' then 'cat'
      when 'bird' then 'other' when 'fish' then 'other' when 'reptile' then 'other' when 'small_animal' then 'other' else lower(x) end
      from unnest(p.pet_kinds) x where lower(x) in ('dog','dogs','cat','cats','other','bird','fish','reptile','small_animal')) end;
  if pet_has is null and pet_kinds is not null and array_length(pet_kinds, 1) > 0 then pet_has := true; end if;
  pet_okay := case when lower(coalesce(p.pets_okay, '')) in ('yes', 'no', 'depends') then lower(p.pets_okay) end;
  pet_okay_src := case when pet_okay is not null then 'explicit' end;
  pet_allergy := p.pet_allergy;
  if answered and not (pet_kinds is not null and (array_length(pet_kinds, 1) > 0 or p.has_pets is not null)) then
    legacy := lower(btrim(coalesce(p.pets, '')));
    if pet_has is null then
      pet_has := case legacy when 'has_dogs' then true when 'has_cats' then true when 'has_both' then true when 'have_pets' then true
        when 'has_pets' then true when 'have' then true when 'yes' then true when 'no_pets' then false end;
      if pet_has is null and lower(coalesce(p.pet_type, '')) in ('cat', 'dog', 'other') then pet_has := true; end if;
    end if;
    if pet_kinds is null or array_length(pet_kinds, 1) is null then
      pet_kinds := case legacy when 'has_dogs' then array['dog'] when 'has_cats' then array['cat'] when 'has_both' then array['dog','cat']
        else case when legacy in ('have_pets','has_pets','have','yes') or (legacy = '' and lower(coalesce(p.pet_type,'')) in ('cat','dog','other'))
          then case when lower(coalesce(p.pet_type,'')) in ('cat','dog','other') then array[lower(p.pet_type)] else '{}'::text[] end
          else '{}'::text[] end end;
    end if;
    if pet_okay is null then
      pet_okay := case when legacy in ('has_dogs','has_cats','has_both','have_pets','has_pets','have','yes','open_to_pets','ok_with_pets','pet_friendly','open','ok') then 'yes'
                       when legacy = 'no_pets' then 'no' end;
      if pet_okay is not null then pet_okay_src := 'legacy'; end if;
    end if;
  elsif not answered then
    pet_kinds := coalesce(pet_kinds, '{}'::text[]);
  end if;
  if pet_has is false then pet_kinds := '{}'::text[]; end if;

  -- work
  wh := case when lower(coalesce(p.work_hours, '')) in ('day','evening','night','variable') then lower(p.work_hours) end;
  wfh := p.wfh_days;
  if wfh is null and qm ? 'wfhSchedule' then
    wfh := case qm->>'wfhSchedule' when 'in_person' then 0 when 'hybrid' then 3 when 'mostly_wfh' then 5 when 'varies' then 2 end;
  end if;
  if wfh is null then
    wfh := case lower(coalesce(p.work_location, '')) when 'wfh_fulltime' then 5 when 'wfh' then 5 when 'remote' then 5
      when 'hybrid' then 2.5 when 'flexible' then 2.5 when 'office_fulltime' then 0 when 'office' then 0 end;
  end if;
  if wh is null then
    wh := case lower(coalesce(p.work_location, '')) when 'night_shift' then 'night' when 'irregular' then 'variable' when 'shifts' then 'variable' end;
  end if;

  -- dealbreakers
  select coalesce(array_agg(distinct c), '{}'::text[]) into dbs from (
    select case lower(btrim(x))
      when 'smoking' then 'no_smoking_indoors' when 'no_smokers' then 'no_smoking_indoors' when 'no_smoking' then 'no_smoking_indoors' when 'no_smoking_indoors' then 'no_smoking_indoors'
      when 'pets' then 'no_pets' when 'no_pets' then 'no_pets'
      when 'no_cats' then 'no_cats' when 'cats' then 'no_cats' when 'no_dogs' then 'no_dogs' when 'dogs' then 'no_dogs'
      when 'overnight_guests' then 'no_overnight_guests' when 'no_overnight_guests' then 'no_overnight_guests' when 'guests' then 'no_overnight_guests'
      when 'drinking' then 'no_heavy_drinking' when 'heavy_drinking' then 'no_heavy_drinking' when 'no_drinking' then 'no_heavy_drinking' when 'no_heavy_drinking' then 'no_heavy_drinking'
      when 'loud_music' then 'no_loud_music' when 'no_loud_music' then 'no_loud_music' when 'noise' then 'no_loud_music'
      when 'drugs' then 'no_drugs' when 'drug_use' then 'no_drugs' when 'no_drugs' then 'no_drugs' end c
    from unnest(d) x) s where c is not null;

  return jsonb_build_object(
    'answered', private.hgs_answered_count(p),
    'sleep', sleep, 'clean', clean, 'noise', noise, 'guests', guests, 'smoking', smoking,
    'pet_has', pet_has, 'pet_okay', pet_okay, 'pet_okay_src', pet_okay_src, 'pet_kinds', to_jsonb(coalesce(pet_kinds, '{}'::text[])),
    'pet_allergy', pet_allergy, 'pet_type', lower(nullif(btrim(coalesce(p.pet_type, '')), '')),
    'drinking', drinking, 'drugs', case when lower(coalesce(p.drugs_in_home, '')) = 'true' then true end,
    'wfh', wfh, 'work_hours', wh, 'qm', qm, 'quiz', quiz,
    'interests', to_jsonb(coalesce(p.interests, '{}'::text[])),
    'dealbreakers', to_jsonb(dbs));
end $$;

create or replace function private.hgs_habit_sim(p_key text, x text, y text)
returns numeric language plpgsql immutable set search_path = '' as $$
declare
  ord text[]; cl1 int; cl2 int; i int; j int;
begin
  if x is null or y is null then return null; end if;
  if x = y then return 1; end if;
  if x in ('flexible', 'varies') or y in ('flexible', 'varies') then return 0.7; end if;
  ord := case p_key
    when 'wfhSchedule' then array['in_person','hybrid','mostly_wfh']
    when 'cookingHabits' then array['rarely','quick_meals','daily_cook','shared_dinners']
    when 'dishesRule' then array['right_away','same_day','next_morning']
    when 'sharedEssentials' then array['split_all','split_basics','buy_own']
    when 'thermostatVibe' then array['cool','balanced','warm']
    when 'bathroomRoutine' then array['quick','average','private_bath']
    when 'shoesInside' then array['shoes_off','prefer_off','shoes_on']
    when 'partnerStays' then array['rarely','one_two','three_plus']
    when 'hostingFriends' then array['quiet','dinners','love_hosting']
    when 'commonAreaAudio' then array['headphones','low_volume','open_lively']
    when 'commonAreaStyle' then array['minimal','cozy','flexible']
    when 'budgetFlex' then array['strict','plus_150','plus_300']
    when 'moveInFlex' then array['exact','two_weeks','one_month','flexible']
    when 'leaseLength' then array['short','standard','long'] end;
  if ord is not null then
    i := array_position(ord, x); j := array_position(ord, y);
    if i is null or j is null then return null; end if;
    return greatest(0, least(1, 1 - abs(i - j)::numeric / greatest(1, array_length(ord, 1) - 1)));
  end if;
  if p_key = 'alcohol420' then
    cl1 := case when x = 'neither' then 1 when x in ('social_drinks','420_friendly','both_fine') then 2 end;
    cl2 := case when y = 'neither' then 1 when y in ('social_drinks','420_friendly','both_fine') then 2 end;
  elsif p_key = 'houseCommunication' then
    cl1 := case when x in ('direct','quick_text') then 1 when x = 'casual' then 2 end;
    cl2 := case when y in ('direct','quick_text') then 1 when y = 'casual' then 2 end;
  end if;
  if cl1 is null or cl2 is null then return null; end if;
  return case when cl1 = cl2 then 0.75 else 0.2 end;
end $$;

create or replace function private.hgs_quiz_sim(q text, x text, y text)
returns numeric language plpgsql immutable set search_path = '' as $$
declare ord text[]; i int; j int; c1 int; c2 int;
begin
  if x is null or y is null then return null; end if;
  if x = y then return 1; end if;
  ord := case q when 'q3' then array['immediate','sameday','nextday','flexible']
                when 'q4' then array['friends','friendly','respectful','parallel']
                when 'q5' then array['under_20','under_40','under_60','flexible'] end;
  if ord is not null then
    i := array_position(ord, x); j := array_position(ord, y);
    if i is null or j is null then return null; end if;
    return greatest(0, least(1, 1 - abs(i - j)::numeric / (array_length(ord, 1) - 1)));
  end if;
  if q = 'q1' then
    c1 := case when x in ('alone','music') then 1 when x in ('social','kitchen') then 2 end;
    c2 := case when y in ('alone','music') then 1 when y in ('social','kitchen') then 2 end;
  elsif q = 'q2' then
    c1 := case when x in ('text','flow') then 1 when x in ('direct','meeting') then 2 end;
    c2 := case when y in ('text','flow') then 1 when y in ('direct','meeting') then 2 end;
  end if;
  if c1 is null or c2 is null then return null; end if;
  return case when c1 = c2 then 0.8 else 0.2 end;
end $$;

create or replace function private.hgs_violates(p_db text, o jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case p_db
    when 'no_smoking_indoors' then o->>'smoking' = 'yes'
    when 'no_pets' then (o->>'pet_has')::boolean is true
    when 'no_cats' then (o->>'pet_has')::boolean is true and ((o->'pet_kinds') ? 'cat' or o->>'pet_type' = 'cat')
    when 'no_dogs' then (o->>'pet_has')::boolean is true and ((o->'pet_kinds') ? 'dog' or o->>'pet_type' = 'dog')
    when 'no_overnight_guests' then (o->>'guests')::int = 3
    when 'no_heavy_drinking' then o->>'drinking' = 'heavy'
    when 'no_loud_music' then (o->>'noise')::numeric >= 5
    when 'no_drugs' then (o->>'drugs')::boolean is true
    else false end;
$$;

-- Pi lifestyle match of host (a) and member (b): scoreHousehold. Null when not enough shared answers.
create or replace function private.hgs_pi_pair(a jsonb, b jsonb)
returns numeric language plpgsql immutable set search_path = '' as $$
declare
  w_total numeric := 0; w_known numeric := 0; pts numeric := 0;
  s numeric; k text; x text; y text;
  sims numeric[]; n int;
  pa_known boolean; pb_known boolean;
  conflict boolean := false; hard boolean := false; depends boolean := false;
  pet_hard boolean := false;
  db text;
  parts numeric[];
  ia text[]; ib text[]; ov int;
  score numeric; conf numeric;
begin
  -- dealbreakers (mutual hard filter)
  for db in select jsonb_array_elements_text(a->'dealbreakers') loop
    if private.hgs_violates(db, b) then return 0; end if;
  end loop;
  for db in select jsonb_array_elements_text(b->'dealbreakers') loop
    if private.hgs_violates(db, a) then return 0; end if;
  end loop;

  -- sleep (7)
  s := null;
  if a->>'sleep' is not null and b->>'sleep' is not null then
    s := case when a->>'sleep' = b->>'sleep' then 1
              when a->>'sleep' = 'flexible' or b->>'sleep' = 'flexible' then 0.7
              when a->>'sleep' = 'irregular' or b->>'sleep' = 'irregular' then 0.4 else 0 end;
  end if;
  w_total := w_total + 7; if s is not null then w_known := w_known + 7; pts := pts + 7 * s; end if;

  -- cleanliness (7)
  s := case when a->>'clean' is null or b->>'clean' is null then null
       else greatest(0, least(1, 1 - abs((a->>'clean')::numeric - (b->>'clean')::numeric) / 4)) end;
  w_total := w_total + 7; if s is not null then w_known := w_known + 7; pts := pts + 7 * s; end if;

  -- smoking (6)
  s := null;
  if a->>'smoking' is not null and b->>'smoking' is not null then
    s := case when a->>'smoking' = b->>'smoking' then 1
              when (a->>'smoking' = 'outside' or b->>'smoking' = 'outside') and (a->>'smoking' = 'no' or b->>'smoking' = 'no') then 0.6
              when (a->>'smoking' = 'outside' or b->>'smoking' = 'outside') then 0.5
              else 0 end;
  end if;
  w_total := w_total + 6; if s is not null then w_known := w_known + 6; pts := pts + 6 * s; end if;

  -- guests (5)
  s := null;
  if a->>'guests' is not null and b->>'guests' is not null then
    if ((a->>'guests')::int = 0 and (b->>'guests')::int >= 2) or ((b->>'guests')::int = 0 and (a->>'guests')::int >= 2) then s := 0;
    else s := greatest(0, least(1, 1 - abs((a->>'guests')::int - (b->>'guests')::int) / 3.0)); end if;
  end if;
  w_total := w_total + 5; if s is not null then w_known := w_known + 5; pts := pts + 5 * s; end if;

  -- noise (5)
  s := case when a->>'noise' is null or b->>'noise' is null then null
       else greatest(0, least(1, 1 - abs((a->>'noise')::numeric - (b->>'noise')::numeric) / 4)) end;
  w_total := w_total + 5; if s is not null then w_known := w_known + 5; pts := pts + 5 * s; end if;

  -- pets (5)
  pa_known := (a->>'pet_has') is not null or (a->>'pet_okay') is not null or (a->>'pet_allergy') is not null;
  pb_known := (b->>'pet_has') is not null or (b->>'pet_okay') is not null or (b->>'pet_allergy') is not null;
  s := null;
  if pa_known and pb_known then
    if (a->>'pet_has')::boolean is true and ((b->>'pet_allergy')::boolean is true or b->>'pet_okay' = 'no') then
      conflict := true; hard := hard or (b->>'pet_allergy')::boolean is true or b->>'pet_okay_src' = 'explicit';
    elsif (a->>'pet_has')::boolean is true and b->>'pet_okay' = 'depends' then depends := true; end if;
    if (b->>'pet_has')::boolean is true and ((a->>'pet_allergy')::boolean is true or a->>'pet_okay' = 'no') then
      conflict := true; hard := hard or (a->>'pet_allergy')::boolean is true or a->>'pet_okay_src' = 'explicit';
    elsif (b->>'pet_has')::boolean is true and a->>'pet_okay' = 'depends' then depends := true; end if;
    if conflict then s := 0; pet_hard := hard;
    elsif ((a->>'pet_has')::boolean is true or (b->>'pet_has')::boolean is true) and depends then s := 0.6;
    else s := 1; end if;
  end if;
  w_total := w_total + 5; if s is not null then w_known := w_known + 5; pts := pts + 5 * s; end if;

  -- habits (13): quiz q1..q5 + 16 quick-match habit answers, averaged
  sims := '{}';
  foreach k in array array['q1','q2','q3','q4','q5'] loop
    s := private.hgs_quiz_sim(k, a->'quiz'->>k, b->'quiz'->>k);
    if s is not null then sims := sims || s; end if;
  end loop;
  foreach k in array array['wfhSchedule','cookingHabits','dishesRule','sharedEssentials','thermostatVibe','bathroomRoutine','shoesInside','partnerStays','hostingFriends','commonAreaAudio','alcohol420','commonAreaStyle','houseCommunication','budgetFlex','moveInFlex','leaseLength'] loop
    s := private.hgs_habit_sim(k, a->'qm'->>k, b->'qm'->>k);
    if s is not null then sims := sims || s; end if;
  end loop;
  n := coalesce(array_length(sims, 1), 0);
  s := case when n = 0 then null else (select avg(v) from unnest(sims) v) end;
  w_total := w_total + 13; if s is not null then w_known := w_known + 13; pts := pts + 13 * s; end if;

  -- work (3)
  parts := '{}';
  if a->>'wfh' is not null and b->>'wfh' is not null then
    parts := parts || (case when abs((a->>'wfh')::numeric - (b->>'wfh')::numeric) <= 1 then 1
                            when abs((a->>'wfh')::numeric - (b->>'wfh')::numeric) <= 3 then 0.7 else 0.6 end)::numeric;
  end if;
  if a->>'work_hours' is not null and b->>'work_hours' is not null then
    parts := parts || (case when a->>'work_hours' = b->>'work_hours' then 1
                            when a->>'work_hours' = 'variable' or b->>'work_hours' = 'variable' then 0.6 else 0.4 end)::numeric;
  end if;
  s := case when coalesce(array_length(parts, 1), 0) = 0 then null else (select avg(v) from unnest(parts) v) end;
  w_total := w_total + 3; if s is not null then w_known := w_known + 3; pts := pts + 3 * s; end if;

  -- expenses (2): profiles has no shared_expenses column in prod -> unknown
  w_total := w_total + 2;

  -- interests (1), protected-characteristic tags dropped
  ia := array(select t from jsonb_array_elements_text(a->'interests') t where t !~* '(religio|church|muslim|christian|jewish|islam|hindu|buddh|catholic|race|ethnic|gender|pregnan|disab)');
  ib := array(select t from jsonb_array_elements_text(b->'interests') t where t !~* '(religio|church|muslim|christian|jewish|islam|hindu|buddh|catholic|race|ethnic|gender|pregnan|disab)');
  s := null;
  if coalesce(array_length(ia, 1), 0) > 0 and coalesce(array_length(ib, 1), 0) > 0 then
    select count(*) into ov from unnest(ib) t where t = any(ia);
    s := ov::numeric / least(array_length(ia, 1), array_length(ib, 1));
    if ('smoker' = any(ia) and 'non_smoker' = any(ib)) or ('non_smoker' = any(ia) and 'smoker' = any(ib)) then s := s - 0.5; end if;
    if ('pet_friendly' = any(ia) and 'no_pets_tag' = any(ib)) or ('no_pets_tag' = any(ia) and 'pet_friendly' = any(ib)) then s := s - 0.5; end if;
    if ('early_bird' = any(ia) and 'night_owl' = any(ib)) or ('night_owl' = any(ia) and 'early_bird' = any(ib)) then s := s - 0.5; end if;
    if ('host_gatherings' = any(ia) and 'rarely_guests' = any(ib)) or ('rarely_guests' = any(ia) and 'host_gatherings' = any(ib)) then s := s - 0.5; end if;
    s := greatest(0, least(1, s));
  end if;
  w_total := w_total + 1; if s is not null then w_known := w_known + 1; pts := pts + 1 * s; end if;

  conf := w_known / 100;
  if conf < 0.3 then return null; end if;
  score := case when w_known > 0 then pts * 100 / w_known else 50 end;
  if pet_hard then score := least(score, 35); end if;
  return round(score, 1);
end $$;

-- Listing fit: ONLY budget vs rent per person, move-in vs availability, current members vs open rooms, area.
create or replace function private.hgs_listing_fit(p_group uuid, p_listing uuid)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare
  l public.listings;
  g public.groups;
  members int;
  rooms int;
  per_person numeric;
  bmax numeric; b_nolimit boolean; b_known boolean := false;
  mv date;
  areas text[];
  s_budget numeric; s_move numeric; s_rooms numeric; s_area numeric;
  known int := 0; total numeric := 0;
  over_by numeric; late int; avail date;
  hood text;
begin
  select * into l from public.listings where id = p_listing;
  select * into g from public.groups where id = p_group;
  if l.id is null or g.id is null then return null; end if;

  select count(*) into members
    from public.group_members m join public.users u on u.id = m.user_id
   where m.group_id = p_group and m.status = 'active' and not coalesce(m.is_host, false)
     and not coalesce(u.is_deleted, false) and not coalesce(u.account_restricted, false);

  -- budget vs rent per person
  bmax := coalesce(g.budget_max, g.budget_min);
  if bmax is null then
    select max(coalesce(p.budget_per_person_max, p.budget_max)), bool_or(coalesce(p.budget_no_limit, false))
      into bmax, b_nolimit
      from public.group_members m join public.profiles p on p.user_id = m.user_id
      join public.users u on u.id = m.user_id
     where m.group_id = p_group and m.status = 'active' and not coalesce(m.is_host, false)
       and not coalesce(u.is_deleted, false);
  end if;
  rooms := coalesce(nullif(l.rooms_available, 0), nullif(l.open_rooms_count, 0), nullif(l.bedrooms, 0));
  if lower(coalesce(l.room_type, '')) in ('room', 'private', 'private_room', 'shared', 'shared_room') then
    per_person := coalesce(nullif(l.rooms_from_rent, 0), nullif(l.rent, 0), nullif(l.price, 0));
  else
    per_person := coalesce(nullif(l.rent, 0), nullif(l.price, 0))::numeric / greatest(coalesce(rooms, 1), 1);
  end if;
  if per_person is not null and per_person > 0 then
    if coalesce(b_nolimit, false) and bmax is null then s_budget := 1;
    elsif bmax is not null and bmax > 0 then
      over_by := (per_person - bmax) / bmax;
      s_budget := case when over_by <= 0 then 1 when over_by <= 0.05 then 0.7 when over_by <= 0.1 then 0.45 when over_by <= 0.2 then 0.2 else 0 end;
    end if;
  end if;

  -- move-in vs availability
  mv := g.move_in_date;
  if mv is null then
    select min(p.move_in_date) into mv
      from public.group_members m join public.profiles p on p.user_id = m.user_id
     where m.group_id = p_group and m.status = 'active' and not coalesce(m.is_host, false) and p.move_in_date >= current_date - 30;
  end if;
  if mv is not null then
    avail := coalesce(l.rooms_next_available, l.available_date);
    if avail is null or avail < current_date then avail := current_date; end if;
    late := avail - mv;
    if abs(late) <= 14 then s_move := 1;
    elsif late > 0 then s_move := case when late <= 30 then 0.6 when late <= 60 then 0.3 else 0.1 end;
    elsif -late <= 30 then s_move := 1;
    else s_move := case when -late <= 60 then 0.75 when -late <= 90 then 0.5 else 0.3 end;
    end if;
  end if;

  -- group size (current members) vs open rooms
  if rooms is not null and members > 0 then
    if members <= rooms then s_rooms := 1;
    elsif members = rooms + 1 then s_rooms := 0.4;
    else s_rooms := 0.1; end if;
  end if;

  -- area / neighborhood
  select array_agg(distinct lower(btrim(x))) into areas from (
    select unnest(coalesce(p.preferred_neighborhoods, '{}'::text[]) || coalesce(u.preferred_neighborhoods, '{}'::text[])) x
      from public.group_members m join public.users u on u.id = m.user_id
      left join public.profiles p on p.user_id = m.user_id
     where m.group_id = p_group and m.status = 'active' and not coalesce(m.is_host, false)
       and not coalesce(u.is_deleted, false)
  ) s where btrim(coalesce(x, '')) <> '';
  hood := lower(btrim(coalesce(l.neighborhood, '')));
  if hood <> '' and coalesce(array_length(areas, 1), 0) > 0 then
    if exists (select 1 from unnest(areas) x where x = hood or x like '%' || hood || '%' or hood like '%' || x || '%') then s_area := 1;
    else s_area := 0.2; end if;
  elsif coalesce(array_length(areas, 1), 0) = 0 and nullif(btrim(coalesce(g.city, '')), '') is not null and nullif(btrim(coalesce(l.city, '')), '') is not null then
    s_area := case when lower(btrim(g.city)) = lower(btrim(l.city))
                    or (lower(btrim(g.city)) in ('new york', 'nyc', 'new york city') and lower(btrim(l.city)) in ('new york', 'nyc', 'new york city', 'brooklyn', 'queens', 'bronx', 'manhattan', 'staten island'))
                   then 0.6 else 0.2 end;
  end if;

  if s_budget is not null then known := known + 1; total := total + s_budget; end if;
  if s_move is not null then known := known + 1; total := total + s_move; end if;
  if s_rooms is not null then known := known + 1; total := total + s_rooms; end if;
  if s_area is not null then known := known + 1; total := total + s_area; end if;
  -- Need at least the budget or room factor plus one more, otherwise there is too little to say.
  if known < 2 then return null; end if;
  return round(total * 100 / known);
end $$;

create or replace function private.hgs_pi_group(p_host uuid, p_group uuid)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare
  h jsonb := private.hgs_lifestyle(p_host);
  m record;
  mp jsonb;
  s numeric;
  total numeric := 0; n int := 0;
begin
  if coalesce((h->>'answered')::int, 0) < 12 then return null; end if;
  for m in
    select gm.user_id from public.group_members gm join public.users u on u.id = gm.user_id
     where gm.group_id = p_group and gm.status = 'active' and not coalesce(gm.is_host, false)
       and gm.user_id <> p_host
       and not coalesce(u.is_deleted, false) and not coalesce(u.account_restricted, false)
  loop
    mp := private.hgs_lifestyle(m.user_id);
    if coalesce((mp->>'answered')::int, 0) < 12 then continue; end if;
    s := private.hgs_pi_pair(h, mp);
    if s is null then continue; end if;
    total := total + s; n := n + 1;
  end loop;
  if n = 0 then return null; end if;
  return round(total / n);
end $$;


create or replace function private.hgs_guard(p_listing uuid)
returns integer language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_listing is not null and not exists (select 1 from public.listings l where l.id = p_listing and l.host_id = v_uid) then
    raise exception 'Listing not found.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.listings l where l.host_id = v_uid) then
    raise exception 'Hosts only.' using errcode = '42501';
  end if;
  return 1;
end $$;
revoke all on function private.hgs_guard(uuid) from public, anon, authenticated;

create or replace function public.host_group_scores(listing_id uuid default null)
returns table(group_id uuid, score integer, kind text, listing_id uuid)
language sql stable security definer set search_path = '' as $$
  with guard as (select private.hgs_guard($1) as ok),
  my_listings as (
    select l.id, l.host_id,
           private.hgs_is_live_in(l.host_lives_in, l.room_type, (select u.host_type from public.users u where u.id = l.host_id)) as live_in
      from public.listings l
     where l.host_id = (select auth.uid())
       and (case when $1 is not null then l.id = $1
                 else not coalesce(l.is_archived, false) and not coalesce(l.is_rented, false) and l.rented_date is null
                      and not coalesce(l.is_paused, false) and l.is_active is not false end)
  ),
  open_groups as (
    select g.id
      from public.groups g
     where coalesce(g.is_discoverable, false)
       and not coalesce(g.is_archived, false)
       and coalesce(g.type, 'roommate') = 'roommate'
       and not private.group_has_block_with(g.id, (select auth.uid()))
  ),
  scored as (
    select og.id as gid, ml.id as lid,
           case when ml.live_in then private.hgs_pi_group((select auth.uid()), og.id) else private.hgs_listing_fit(og.id, ml.id) end as sc,
           case when ml.live_in then 'pi' else 'listing_fit' end as k
      from open_groups og cross join my_listings ml
  ),
  best as (
    select distinct on (s.gid) s.gid, s.lid, s.sc, s.k
      from scored s
     where s.sc is not null
     order by s.gid, s.sc desc, s.lid
  )
  select b.gid, greatest(0, least(100, round(b.sc)))::int, b.k, b.lid from best b, guard where guard.ok = 1;
$$;

revoke all on function public.host_group_scores(uuid) from public, anon;
grant execute on function public.host_group_scores(uuid) to authenticated, service_role;

revoke all on function private.hgs_tag(text[], text) from public, anon, authenticated;
revoke all on function private.hgs_is_live_in(boolean, text, text) from public, anon, authenticated;
revoke all on function private.hgs_answered_count(public.profiles) from public, anon, authenticated;
revoke all on function private.hgs_lifestyle(uuid) from public, anon, authenticated;
revoke all on function private.hgs_habit_sim(text, text, text) from public, anon, authenticated;
revoke all on function private.hgs_quiz_sim(text, text, text) from public, anon, authenticated;
revoke all on function private.hgs_violates(text, jsonb) from public, anon, authenticated;
revoke all on function private.hgs_pi_pair(jsonb, jsonb) from public, anon, authenticated;
revoke all on function private.hgs_listing_fit(uuid, uuid) from public, anon, authenticated;
revoke all on function private.hgs_pi_group(uuid, uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
