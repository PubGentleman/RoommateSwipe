-- 227_places_filters_DRAFT_NOT_APPLIED.sql
-- StreetEasy-level Places filters: additive listing fields + shared server-side search/count RPCs.
-- DRAFT ONLY. NOT APPLIED to prod (lnjupgvvsbdooomvdjho). Needs Errol's approval before any apply.
-- Additive only: no drops, no rewrites of existing data. Safe to run twice (IF NOT EXISTS / CREATE OR REPLACE).

begin;

-- 1) Missing listing fields (building age; hidden in the UI until hosts fill it) -------------------------------------------------------------
alter table public.listings add column if not exists year_built integer;
alter table public.listings add column if not exists building_era text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'listings_year_built_check') then
    alter table public.listings add constraint listings_year_built_check
      check (year_built is null or (year_built between 1600 and 2100)) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'listings_building_era_check') then
    alter table public.listings add constraint listings_building_era_check
      check (building_era is null or building_era in ('prewar', 'postwar', 'new')) not valid;
  end if;
end $$;

comment on column public.listings.year_built is 'Year the building was built (optional).';
comment on column public.listings.building_era is 'prewar (<1945) / postwar / new (>=2010). Derived from year_built when null.';

-- New columns must be readable by anon/authenticated the same way as the other public listing columns
-- (listings uses column-level SELECT grants).
grant select (year_built, building_era) on public.listings to anon, authenticated;

create index if not exists idx_listings_neighborhood_lower on public.listings (lower(neighborhood));
create index if not exists idx_listings_amenities_gin on public.listings using gin (amenities);

-- 2) Helpers ------------------------------------------------------------------------------
create or replace function public.places_norm_amenity(a text)
returns text language sql immutable set search_path = '' as $$
  select case k
    when 'inunit_laundry' then 'in_unit_laundry'
    when 'washer_dryer_in_unit' then 'in_unit_laundry'
    when 'laundry_in_unit' then 'in_unit_laundry'
    when 'laundry_in_building' then 'in_building_laundry'
    when 'building_laundry' then 'in_building_laundry'
    when 'ac' then 'air_conditioning'
    when 'a_c' then 'air_conditioning'
    when 'central_air' then 'central_ac'
    when 'central_air_conditioning' then 'central_ac'
    when 'central_a_c' then 'central_ac'
    when 'petfriendly' then 'pet_friendly'
    when 'no_broker_fee' then 'no_fee'
    when 'rooftop_access' then 'rooftop'
    when 'roof_deck' then 'rooftop'
    when 'bike_room' then 'bike_storage'
    when 'storage_space' then 'storage'
    when 'wheelchair_access' then 'wheelchair_accessible'
    when 'doorman_security' then 'doorman'
    when 'doorman_concierge' then 'doorman'
    when 'outdoor_space' then 'patio'
    when 'wifi_included' then 'wifi'
    else k end
  from (select trim(both '_' from regexp_replace(replace(lower(coalesce(a, '')), '&', ' and '), '[^a-z0-9]+', '_', 'g')) as k) s
$$;

create or replace function public.places_listing_amenity_keys(p_amenities text[])
returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct public.places_norm_amenity(x)), '{}'::text[]) from unnest(coalesce(p_amenities, '{}'::text[])) x
$$;

create or replace function public.places_room_kind(p_room_type text, p_listing_type text)
returns text language sql immutable set search_path = '' as $$
  select case
    when lower(coalesce(p_room_type, '')) in ('shared_room', 'shared') then 'shared_room'
    when lower(coalesce(p_room_type, '')) in ('room', 'private_room', 'roommate') then 'room'
    when lower(coalesce(p_room_type, '')) in ('entire', 'entire_unit', 'entire_apartment') then 'entire'
    when lower(coalesce(p_listing_type, '')) = 'room' then 'room'
    else 'entire' end
$$;

-- Does the listing have an amenity group (OR of stored keys)? '__parking_type__' = parking_type set and not 'none'.
create or replace function public.places_has_amenity_group(p_keys text[], p_parking_type text, p_group jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select exists (
    select 1 from jsonb_array_elements_text(coalesce(p_group, '[]'::jsonb)) g(k)
    where (g.k = '__parking_type__' and coalesce(lower(p_parking_type), 'none') not in ('', 'none'))
       or (g.k <> '__parking_type__' and g.k = any (p_keys))
  )
$$;

-- 3) Core predicate ------------------------------------------------------------------------
-- p_filters keys (all optional): neighborhoods[], price_min, price_max, price_mode ('per_person'),
-- beds[] (0 studio .. 4 = 4+), baths_min, pets[] ('dogs','cats'), move_in_by (date), subway_lines[],
-- max_walk_min, building_age[] ('prewar','new'), keyword, host_type, min_host_rating, sublets_only, room_types[],
-- must_amenities[][] (stored keys), nice_amenities[][] (sort only). Unknown keys are ignored, so a
-- protected-trait key sent by a client can never filter anything.
create or replace function public.places_listing_matches(l public.listings, p_host_type text, f jsonb)
returns boolean language plpgsql stable set search_path = '' as $$
declare
  v_keys text[] := public.places_listing_amenity_keys(l.amenities);
  v_kind text := public.places_room_kind(l.room_type, l.listing_type);
  v_rent numeric := coalesce(l.rent, l.price);
  v_price numeric;
  v_era text;
  grp jsonb;
  v_walk numeric;
begin
  f := coalesce(f, '{}'::jsonb);

  -- neighborhoods (or borough names matched on listings.city / neighborhood borough)
  if jsonb_typeof(f->'neighborhoods') = 'array' and jsonb_array_length(f->'neighborhoods') > 0 then
    if not exists (
      select 1 from jsonb_array_elements_text(f->'neighborhoods') w(n)
      where lower(trim(w.n)) = lower(trim(coalesce(l.neighborhood, '')))
         or (lower(trim(w.n)) in ('manhattan','brooklyn','queens','bronx','staten island')
             and (lower(trim(coalesce(l.city, ''))) = lower(trim(w.n))
                  or exists (select 1 from public.neighborhood_data nd
                             where lower(nd.neighborhood) = lower(trim(coalesce(l.neighborhood, '')))
                               and lower(nd.borough) = lower(trim(w.n)))))
    ) then return false; end if;
  end if;

  -- price
  if (f ? 'price_min') or (f ? 'price_max') then
    if v_rent is null or v_rent <= 0 then return false; end if;
    if f->>'price_mode' = 'per_person' and v_kind = 'entire' then
      v_price := round(v_rent / greatest(coalesce(l.bedrooms, 1), 1));
    else
      v_price := v_rent;
    end if;
    if (f ? 'price_min') and v_price < (f->>'price_min')::numeric then return false; end if;
    if (f ? 'price_max') and v_price > (f->>'price_max')::numeric then return false; end if;
  end if;

  -- beds (exact; 4 means 4+)
  if jsonb_typeof(f->'beds') = 'array' and jsonb_array_length(f->'beds') > 0 then
    if l.bedrooms is null or not exists (
      select 1 from jsonb_array_elements_text(f->'beds') b(v)
      where (b.v::int >= 4 and l.bedrooms >= 4) or (b.v::int < 4 and l.bedrooms = b.v::int)
    ) then return false; end if;
  end if;

  -- baths
  if f ? 'baths_min' then
    if l.bathrooms is null or l.bathrooms < (f->>'baths_min')::numeric then return false; end if;
  end if;

  -- pets
  if jsonb_typeof(f->'pets') = 'array' and jsonb_array_length(f->'pets') > 0 then
    if not exists (
      select 1 from jsonb_array_elements_text(f->'pets') p(v)
      where lower(coalesce(l.pet_policy, '')) in ('all_pets', 'cats_and_dogs')
         or (p.v = 'dogs' and lower(coalesce(l.pet_policy, '')) = 'dogs_only')
         or (p.v = 'cats' and lower(coalesce(l.pet_policy, '')) = 'cats_only')
         or (p.v = 'any_pet' and lower(coalesce(l.pet_policy, '')) in ('dogs_only', 'cats_only'))
         or (coalesce(lower(l.pet_policy), '') not in ('no_pets','cats_only','dogs_only','cats_and_dogs','all_pets') and 'pet_friendly' = any (v_keys))
    ) then return false; end if;
  end if;

  -- rent per person cap (Designer's separate "Up to, per person")
  if f ? 'per_person_max' then
    if v_rent is null or v_rent <= 0 then return false; end if;
    if (case when v_kind = 'entire' then round(v_rent / greatest(coalesce(l.bedrooms, 1), 1)) else v_rent end) > (f->>'per_person_max')::numeric then
      return false;
    end if;
  end if;

  -- move-in: available on or before the date; null available_date = available now
  if f ? 'move_in_by' then
    if l.available_date is not null and l.available_date > (f->>'move_in_by')::date then return false; end if;
  end if;

  -- subway lines from stored transit_info.stops; a walk limit alone means any subway stop
  if (jsonb_typeof(f->'subway_lines') = 'array' and jsonb_array_length(f->'subway_lines') > 0) or (f ? 'max_walk_min') then
    v_walk := coalesce((f->>'max_walk_min')::numeric, 15);
    if not exists (
      select 1
      from jsonb_array_elements(case when jsonb_typeof(l.transit_info->'stops') = 'array' then l.transit_info->'stops' else '[]'::jsonb end) s(stop)
      where coalesce(lower(s.stop->>'type'), 'subway') = 'subway'
        and (
          not coalesce(jsonb_typeof(f->'subway_lines') = 'array' and jsonb_array_length(f->'subway_lines') > 0, false)
          or exists (
          select 1 from jsonb_array_elements_text(case when jsonb_typeof(s.stop->'lines') = 'array' then s.stop->'lines' else '[]'::jsonb end) sl(line)
          join jsonb_array_elements_text(f->'subway_lines') wl(line) on upper(sl.line) = upper(wl.line)))
        and coalesce((s.stop->>'walkMinutes')::numeric, (s.stop->>'distanceMi')::numeric * 20) <= v_walk
    ) then return false; end if;
  end if;

  -- building age
  if jsonb_typeof(f->'building_age') = 'array' and jsonb_array_length(f->'building_age') > 0 then
    v_era := case
      when l.building_era in ('prewar', 'postwar', 'new') then l.building_era
      when l.year_built is not null and l.year_built < 1945 then 'prewar'
      when l.year_built is not null and l.year_built >= 2010 then 'new'
      when l.year_built is not null then 'postwar'
      else null end;
    if v_era is null or not (f->'building_age') ? v_era then return false; end if;
  end if;

  -- keyword in title, description and address (literal substring, case-insensitive)
  if coalesce(f->>'keyword', '') <> '' then
    if position(lower(f->>'keyword') in lower(coalesce(l.title, '') || E'\n' || coalesce(l.description, '') || E'\n' || coalesce(l.address, ''))) = 0 then return false; end if;
  end if;

  -- host type / min host rating (kept per parent instruction)
  if coalesce(f->>'host_type', 'any') <> 'any' and lower(coalesce(p_host_type, 'individual')) <> lower(f->>'host_type') then return false; end if;
  if f ? 'min_host_rating' and coalesce(l.average_rating, 0) < (f->>'min_host_rating')::numeric then return false; end if;

  if (f->>'sublets_only')::boolean is true and lower(coalesce(l.property_type, '')) <> 'sublet' then return false; end if;
  if f->>'lease_kind' = 'lease' and lower(coalesce(l.property_type, '')) = 'sublet' then return false; end if;

  -- lease lengths: listing passes if it offers any wanted length; listings with no lease info pass (same as listingPassesLeaseFilter)
  if jsonb_typeof(f->'lease_lengths') = 'array' and jsonb_array_length(f->'lease_lengths') > 0 then
    if coalesce(cardinality(l.lease_terms_offered), 0) > 0 then
      if not exists (select 1 from unnest(l.lease_terms_offered) t join jsonb_array_elements_text(f->'lease_lengths') w(v) on t = w.v) then return false; end if;
    elsif l.lease_term is not null then
      if not (f->'lease_lengths') ? l.lease_term then return false; end if;
    end if;
  end if;

  if jsonb_typeof(f->'room_types') = 'array' and jsonb_array_length(f->'room_types') > 0 then
    if not (f->'room_types') ? v_kind then return false; end if;
  end if;

  -- must-have amenities: every group must match
  if jsonb_typeof(f->'must_amenities') = 'array' then
    for grp in select * from jsonb_array_elements(f->'must_amenities') loop
      if not public.places_has_amenity_group(v_keys, l.parking_type, grp) then return false; end if;
    end loop;
  end if;

  return true;
end $$;

create or replace function public.places_nice_score(l public.listings, f jsonb)
returns integer language sql stable set search_path = '' as $$
  select coalesce(count(*), 0)::int
  from jsonb_array_elements(case when jsonb_typeof(f->'nice_amenities') = 'array' then f->'nice_amenities' else '[]'::jsonb end) g(grp)
  where public.places_has_amenity_group(public.places_listing_amenity_keys(l.amenities), l.parking_type, g.grp)
$$;

-- 4) Public RPCs ---------------------------------------------------------------------------
-- SECURITY DEFINER because anon cannot read users.host_type (needed for the host type filter). The function
-- re-applies the public visibility rules itself and returns only public listing columns.
create or replace function public.search_places(
  p_filters jsonb default '{}'::jsonb,
  p_limit integer default 50,
  p_offset integer default 0,
  p_exclude_host uuid default null
)
returns table (listing jsonb, nice_score integer, total_count bigint)
language sql stable security definer set search_path = '' as $$
  with matched as (
    select l.*, public.places_nice_score(l, p_filters) as nice
    from public.listings l
    left join public.users u on u.id = l.host_id
    where coalesce(l.is_active, false)
      and not coalesce(l.is_rented, false)
      and not coalesce(l.is_paused, false)
      and not coalesce(l.auto_hidden, false)
      and not coalesce(l.is_archived, false)
      and private.visible_unless_restricted(l.host_id)
      and (p_exclude_host is null or l.host_id is distinct from p_exclude_host)
      and public.places_listing_matches(l, u.host_type, p_filters)
  ), counted as (
    select count(*) as n from matched
  )
  select
    (to_jsonb(m) - 'home_pet_kinds' - 'is_archived' - 'archived_at' - 'rooms_from_rent' - 'open_rooms_count' - 'rooms_next_available' - 'nice' - 'preferred_tenant_gender') as listing,
    m.nice,
    c.n
  from matched m cross join counted c
  order by
    m.nice desc,
    case when p_filters->>'sort' = 'price_low' then
      case when p_filters->>'price_mode' = 'per_person' and public.places_room_kind(m.room_type, m.listing_type) = 'entire'
        then round(coalesce(m.rent, m.price)::numeric / greatest(coalesce(m.bedrooms, 1), 1)) else coalesce(m.rent, m.price) end
    end asc nulls last,
    case when p_filters->>'sort' = 'price_high' then
      case when p_filters->>'price_mode' = 'per_person' and public.places_room_kind(m.room_type, m.listing_type) = 'entire'
        then round(coalesce(m.rent, m.price)::numeric / greatest(coalesce(m.bedrooms, 1), 1)) else coalesce(m.rent, m.price) end
    end desc nulls last,
    m.created_at desc
  limit greatest(1, least(coalesce(p_limit, 50), 200))
  offset greatest(0, coalesce(p_offset, 0))
$$;

create or replace function public.count_places(
  p_filters jsonb default '{}'::jsonb,
  p_exclude_host uuid default null
)
returns bigint
language sql stable security definer set search_path = '' as $$
  select count(*)
  from public.listings l
  left join public.users u on u.id = l.host_id
  where coalesce(l.is_active, false)
    and not coalesce(l.is_rented, false)
    and not coalesce(l.is_paused, false)
    and not coalesce(l.auto_hidden, false)
    and not coalesce(l.is_archived, false)
    and private.visible_unless_restricted(l.host_id)
    and (p_exclude_host is null or l.host_id is distinct from p_exclude_host)
    and public.places_listing_matches(l, u.host_type, p_filters)
$$;

revoke all on function public.search_places(jsonb, integer, integer, uuid) from public;
revoke all on function public.count_places(jsonb, uuid) from public;
grant execute on function public.search_places(jsonb, integer, integer, uuid) to anon, authenticated;
grant execute on function public.count_places(jsonb, uuid) to anon, authenticated;

commit;
