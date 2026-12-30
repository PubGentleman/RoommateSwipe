-- pg test for draft 227 (local database only). Run after 227_local_test_stub_schema.sql and the draft.
\set ON_ERROR_STOP on
begin;
truncate public.listings, public.users, public.neighborhood_data;

insert into public.users (id, host_type, account_restricted) values
  ('00000000-0000-0000-0000-000000000001', 'individual', false),
  ('00000000-0000-0000-0000-000000000002', 'agent', false),
  ('00000000-0000-0000-0000-000000000003', 'landlord', false),
  ('00000000-0000-0000-0000-000000000004', 'individual', true);

insert into public.neighborhood_data (neighborhood, borough) values ('Williamsburg', 'Brooklyn'), ('Astoria', 'Queens');

-- A: Williamsburg 2BR entire, $3000, dogs+cats, elevator + legacy 'Dishwasher', L train 4 min, no fee amenity, owner
insert into public.listings (id, title, description, rent, bedrooms, bathrooms, city, neighborhood, room_type, listing_type, amenities, available_date, property_type, pet_policy, transit_info, host_id, year_built)
values ('10000000-0000-0000-0000-00000000000a', 'Sunny loft', 'Bright Williamsburg loft', 3000, 2, 1, 'Brooklyn', 'Williamsburg', 'entire', 'entire_apartment', array['elevator','Dishwasher','no_fee'], current_date, 'lease', 'cats_and_dogs',
 '{"stops":[{"name":"Bedford Av","type":"subway","lines":["L"],"walkMinutes":4}]}', '00000000-0000-0000-0000-000000000001', 1920);

-- B: Astoria private room, $1200, no pets, agent, sublet, gym, N/W 7 min
insert into public.listings (id, title, description, rent, bedrooms, bathrooms, city, neighborhood, room_type, listing_type, amenities, available_date, property_type, pet_policy, transit_info, host_id, year_built)
values ('10000000-0000-0000-0000-00000000000b', 'Room near park', 'Quiet room', 1200, 1, 1, 'Queens', 'Astoria', 'room', 'room', array['gym'], current_date + 60, 'sublet', 'no_pets',
 '{"stops":[{"name":"Astoria Blvd","type":"subway","lines":["N","W"],"walkMinutes":7}]}', '00000000-0000-0000-0000-000000000002', 2018);

-- C: Williamsburg studio entire, $2200, cats only, landlord, parking via parking_type, central_ac
insert into public.listings (id, title, description, rent, bedrooms, bathrooms, city, neighborhood, room_type, listing_type, amenities, available_date, property_type, pet_policy, parking_type, host_id, building_era)
values ('10000000-0000-0000-0000-00000000000c', 'Studio with parking', 'Cozy studio', 2200, 0, 1, 'Brooklyn', 'Williamsburg', 'entire', 'entire_apartment', array['central_ac'], current_date + 10, 'lease', 'cats_only', 'garage', '00000000-0000-0000-0000-000000000003', null);

-- D: hidden (paused) should never appear
insert into public.listings (id, title, rent, bedrooms, city, neighborhood, room_type, is_paused, host_id)
values ('10000000-0000-0000-0000-00000000000d', 'Paused', 1000, 1, 'Brooklyn', 'Williamsburg', 'entire', true, '00000000-0000-0000-0000-000000000001');

-- E: restricted host should never appear
insert into public.listings (id, title, rent, bedrooms, city, neighborhood, room_type, host_id)
values ('10000000-0000-0000-0000-00000000000e', 'Restricted host', 1000, 1, 'Brooklyn', 'Williamsburg', 'entire', '00000000-0000-0000-0000-000000000004');

create or replace function pg_temp.expect(label text, got bigint, want bigint) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception 'FAIL %: got %, want %', label, got, want; end if;
  raise notice 'ok % = %', label, got;
end $$;

select pg_temp.expect('visible total', public.count_places('{}'), 3);
select pg_temp.expect('neighborhood', public.count_places('{"neighborhoods":["williamsburg"]}'), 2);
select pg_temp.expect('borough', public.count_places('{"neighborhoods":["Brooklyn"]}'), 2);
select pg_temp.expect('price max', public.count_places('{"price_max":2200}'), 2);
select pg_temp.expect('per person max 1500 (A 1500, B 1200, C 2200)', public.count_places('{"price_max":1500,"price_mode":"per_person"}'), 2);
select pg_temp.expect('studio', public.count_places('{"beds":[0]}'), 1);
select pg_temp.expect('studio or 2br', public.count_places('{"beds":[0,2]}'), 2);
select pg_temp.expect('baths 2', public.count_places('{"baths_min":2}'), 0);
select pg_temp.expect('dogs', public.count_places('{"pets":["dogs"]}'), 1);
select pg_temp.expect('cats', public.count_places('{"pets":["cats"]}'), 2);
select pg_temp.expect('move in 30 days', public.count_places(jsonb_build_object('move_in_by', (current_date + 30)::text)), 2);
select pg_temp.expect('L train', public.count_places('{"subway_lines":["L"]}'), 1);
select pg_temp.expect('W train', public.count_places('{"subway_lines":["W"]}'), 1);
select pg_temp.expect('L train walk 3', public.count_places('{"subway_lines":["L"],"max_walk_min":3}'), 0);
select pg_temp.expect('prewar', public.count_places('{"building_age":["prewar"]}'), 1);
select pg_temp.expect('new', public.count_places('{"building_age":["new"]}'), 1);
select pg_temp.expect('keyword title', public.count_places('{"keyword":"STUDIO"}'), 1);
select pg_temp.expect('keyword description', public.count_places('{"keyword":"quiet room"}'), 1);
select pg_temp.expect('keyword literal %', public.count_places('{"keyword":"%"}'), 0);
-- No fee / By owner were dropped by Errol: the keys are ignored if a client still sends them.
select pg_temp.expect('dropped no_fee ignored', public.count_places('{"no_fee":true}'), 3);
select pg_temp.expect('dropped by_owner ignored', public.count_places('{"by_owner":true}'), 3);
select pg_temp.expect('host type agent', public.count_places('{"host_type":"agent"}'), 1);
select pg_temp.expect('sublets', public.count_places('{"sublets_only":true}'), 1);
select pg_temp.expect('room type room', public.count_places('{"room_types":["room"]}'), 1);
select pg_temp.expect('must elevator', public.count_places('{"must_amenities":[["elevator"]]}'), 1);
select pg_temp.expect('must dishwasher (legacy label)', public.count_places('{"must_amenities":[["dishwasher"]]}'), 1);
select pg_temp.expect('must parking via parking_type', public.count_places('{"must_amenities":[["parking","__parking_type__"]]}'), 1);
select pg_temp.expect('must elevator+gym', public.count_places('{"must_amenities":[["elevator"],["gym"]]}'), 0);
select pg_temp.expect('nice does not filter', public.count_places('{"nice_amenities":[["gym"]]}'), 3);
select pg_temp.expect('protected key ignored', public.count_places('{"gender":"female","preferred_tenant_gender":"female_only"}'), 3);
select pg_temp.expect('exclude host', public.count_places('{}', '00000000-0000-0000-0000-000000000002'), 2);

select pg_temp.expect('pets ok', public.count_places('{"pets":["any_pet"]}'), 2);
select pg_temp.expect('per person cap 1500', public.count_places('{"per_person_max":1500}'), 2);
select pg_temp.expect('lease only', public.count_places('{"lease_kind":"lease"}'), 2);
select pg_temp.expect('lease length 12 (all 12 or unset)', public.count_places('{"lease_lengths":["12_months"]}'), 3);
select pg_temp.expect('lease length 6 (none offer, unset pass)', public.count_places('{"lease_lengths":["6_months"]}'), 3);
select pg_temp.expect('walk 5 any line', public.count_places('{"max_walk_min":5}'), 1);
select pg_temp.expect('walk 10 any line', public.count_places('{"max_walk_min":10}'), 2);

-- search returns rows, nice boost first, no private columns
do $$
declare r record; first_title text; n int := 0;
begin
  for r in select * from public.search_places('{"nice_amenities":[["gym"]]}') loop
    n := n + 1;
    if n = 1 then first_title := r.listing->>'title'; end if;
    if r.total_count <> 3 then raise exception 'FAIL total_count %', r.total_count; end if;
    if r.listing ? 'home_pet_kinds' or r.listing ? 'preferred_tenant_gender' or r.listing ? 'is_archived' then
      raise exception 'FAIL private column returned';
    end if;
  end loop;
  if n <> 3 then raise exception 'FAIL search rows %', n; end if;
  if first_title <> 'Room near park' then raise exception 'FAIL nice boost, first = %', first_title; end if;
  raise notice 'ok search nice boost + column stripping';
end $$;

-- anon can execute
set local role anon;
select pg_temp.expect('anon count', public.count_places('{}'), 3);
reset role;

rollback;
select 'ALL PG TESTS PASSED' as result;
