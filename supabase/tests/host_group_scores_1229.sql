
-- Local Postgres tests for public.host_group_scores. Runs inside a transaction and rolls back.
\set ON_ERROR_STOP 1
begin;
create temp table results(name text, ok boolean, detail text) on commit drop;
grant all on results to authenticated, anon;

insert into public.users(id, email, role, host_type, gender, age, occupation) values
 ('10000000-0000-0000-0000-000000000001','h1@test','host','individual','female',30,'Nurse'),
 ('10000000-0000-0000-0000-000000000002','h2@test','host','individual','male',45,'Engineer'),
 ('10000000-0000-0000-0000-000000000004','h4@test','host','landlord',null,null,null),
 ('20000000-0000-0000-0000-000000000001','m1@test','renter',null,'male',22,'Student'),
 ('20000000-0000-0000-0000-000000000002','m2@test','renter',null,'female',28,'Chef'),
 ('20000000-0000-0000-0000-000000000003','m3@test','renter',null,'female',31,'Chef');
insert into public.listings(id, host_id, title, rent, bedrooms, room_type, neighborhood, city, available_date, host_lives_in, rooms_available, is_active) values
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Bushwick 2BR',3000,2,'entire','Bushwick','Brooklyn',current_date + 10,false,2,true),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Williamsburg room',1500,2,'room','Williamsburg','Brooklyn',current_date + 10,false,1,true),
 ('30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002','Live-in room',1400,2,'room','Williamsburg','Brooklyn',current_date + 10,true,1,true),
 ('30000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004','Landlord live-in flagged',1400,2,'room','Williamsburg','Brooklyn',current_date + 10,true,1,true);
insert into public.groups(id, name, city, max_members, budget_min, budget_max, move_in_date, created_by, is_discoverable, type) values
 ('40000000-0000-0000-0000-000000000001','G1','New York',4,1400,1600,current_date + 12,'20000000-0000-0000-0000-000000000001',true,'roommate'),
 ('40000000-0000-0000-0000-000000000002','G2 no data','New York',4,null,null,null,'20000000-0000-0000-0000-000000000003',true,'roommate');
insert into public.group_members(group_id, user_id, status) values
 ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','active'),
 ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','active'),
 ('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000003','active');

-- 15 + core answers = 20 answered
create temp table tags as select array['qm:smoking:no','qm:chores:split_equally','qm:social:friendly','qm:wfhSchedule:hybrid','qm:cookingHabits:daily_cook','qm:dishesRule:same_day','qm:sharedEssentials:split_all','qm:thermostatVibe:balanced','qm:bathroomRoutine:average','qm:shoesInside:shoes_off','qm:partnerStays:rarely','qm:hostingFriends:dinners','qm:commonAreaAudio:low_volume','qm:alcohol420:social_drinks','qm:commonAreaStyle:cozy']::text[] t;
grant select on tags to authenticated;
insert into public.profiles(user_id, preferred_neighborhoods, budget_max, sleep_schedule, cleanliness, noise_tolerance, guest_policy, smoking, pets, dealbreakers)
select '10000000-0000-0000-0000-000000000002', array['Williamsburg'], 2000, 'early', 4, 2, 'rarely', false, 'no_pets', t from tags;
insert into public.profiles(user_id, preferred_neighborhoods, budget_max, sleep_schedule, cleanliness, noise_tolerance, guest_policy, smoking, pets, dealbreakers)
select '20000000-0000-0000-0000-000000000001', array['Williamsburg'], 1600, 'early', 4, 2, 'rarely', false, 'no_pets', t from tags;
insert into public.profiles(user_id, preferred_neighborhoods, budget_max, sleep_schedule, cleanliness, noise_tolerance, guest_policy, smoking, pets, dealbreakers)
select '20000000-0000-0000-0000-000000000002', array['Bushwick'], 1500, 'late', 2, 4, 'frequently', true, 'have_pets',
  array(select replace(replace(x, 'qm:cookingHabits:daily_cook', 'qm:cookingHabits:rarely'), 'qm:hostingFriends:dinners', 'qm:hostingFriends:love_hosting') from unnest(t) x) from tags;
insert into public.profiles(user_id) values ('20000000-0000-0000-0000-000000000003');
insert into public.profiles(user_id, preferred_neighborhoods) values ('10000000-0000-0000-0000-000000000001', array['Williamsburg']);

set local role authenticated;

-- non-live-in host
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into results select 'listing_fit: specific listing Bushwick', kind = 'listing_fit' and listing_id = '30000000-0000-0000-0000-000000000001' and score = 100, kind || ' ' || score
  from public.host_group_scores('30000000-0000-0000-0000-000000000001') where group_id = '40000000-0000-0000-0000-000000000001';
insert into results select 'listing_fit: specific listing Williamsburg room (2 members > 1 room)', kind = 'listing_fit' and score = 85, kind || ' ' || score
  from public.host_group_scores('30000000-0000-0000-0000-000000000002') where group_id = '40000000-0000-0000-0000-000000000001';
insert into results select 'all listings: best fit is Bushwick', listing_id = '30000000-0000-0000-0000-000000000001' and score = 100, listing_id || ' ' || score
  from public.host_group_scores(null) where group_id = '40000000-0000-0000-0000-000000000001';
-- G2 has no budget / move-in / areas, but rooms and city are known -> scored from those real facts only
insert into results select 'partial data: group with no budget/move-in/areas scored from rooms + city only', count(*) = 1, count(*)::text
  from public.host_group_scores(null) where group_id = '40000000-0000-0000-0000-000000000002';
reset role;
update public.groups set city = null where id = '40000000-0000-0000-0000-000000000002';
update public.listings set rent = null, price = null, bedrooms = null, rooms_available = null, open_rooms_count = null, neighborhood = null, city = null, available_date = null where host_id = '10000000-0000-0000-0000-000000000001';
set local role authenticated;
insert into results select 'missing data: nothing computable -> no row (no fake number)', count(*) = 0, count(*)::text
  from public.host_group_scores(null);
create temp table before_fit as select * from public.host_group_scores(null);
grant select on before_fit to authenticated;

reset role;
update public.users set gender = 'nonbinary', age = 71, birthday = '1955-03-02', zodiac_sign = 'pisces', occupation = 'Retired';
update public.profiles set household_gender_preference = 'women';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into results select 'fair housing: listing_fit unchanged after gender/age/birthday/zodiac/occupation change',
  not exists ((select * from before_fit except select * from public.host_group_scores(null)) union all (select * from public.host_group_scores(null) except select * from before_fit)), '';

-- live-in host
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into results select 'pi: live-in host sees Pi Match averaged over members (100 + 56) / 2 = 78', kind = 'pi' and score = 78, kind || ' ' || score
  from public.host_group_scores(null) where group_id = '40000000-0000-0000-0000-000000000001';
reset role;
insert into results select 'pi: matches TS scoreHousehold parity (pair scores 100 and 56)',
  private_pair_ok.ok, '' from (select private.hgs_pi_pair(private.hgs_lifestyle('10000000-0000-0000-0000-000000000002'), private.hgs_lifestyle('20000000-0000-0000-0000-000000000001')) = 100
    and private.hgs_pi_pair(private.hgs_lifestyle('10000000-0000-0000-0000-000000000002'), private.hgs_lifestyle('20000000-0000-0000-0000-000000000002')) = 56 as ok) private_pair_ok;

reset role;
create temp table before_pi as select * from public.host_group_scores(null);
grant select on before_pi to authenticated;
update public.users set gender = 'male', age = 19, occupation = 'Other' where role = 'renter';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into results select 'pi: unchanged after member gender/age/occupation change',
  not exists ((select * from before_pi except select * from public.host_group_scores(null)) union all (select * from public.host_group_scores(null) except select * from before_pi)), '';

-- fewer than 12 answers on host -> no badge
reset role;
update public.profiles set dealbreakers = array['qm:chores:split_equally'], cleanliness = null, noise_tolerance = null, guest_policy = null where user_id = '10000000-0000-0000-0000-000000000002';
insert into results select 'pi: host under 12 answered questions -> no row', private.hgs_answered_count(p) < 12, private.hgs_answered_count(p)::text from public.profiles p where user_id = '10000000-0000-0000-0000-000000000002';
set local role authenticated;
insert into results select 'pi: host under 12 answered -> RPC returns nothing for group', count(*) = 0, count(*)::text
  from public.host_group_scores(null) where group_id = '40000000-0000-0000-0000-000000000001';

-- members under 12 but host ok -> no row
reset role;
update public.profiles set dealbreakers = (select t from tags), cleanliness = 4, noise_tolerance = 2, guest_policy = 'rarely' where user_id = '10000000-0000-0000-0000-000000000002';
update public.profiles set dealbreakers = '{}', cleanliness = null, noise_tolerance = null, guest_policy = null, sleep_schedule = null, pets = null where user_id in ('20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002');
set local role authenticated;
insert into results select 'pi: members under 12 answered -> no row', count(*) = 0, count(*)::text
  from public.host_group_scores(null) where group_id = '40000000-0000-0000-0000-000000000001';

-- landlord flagged live-in is NOT live-in -> listing_fit
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
insert into results select 'landlord with host_lives_in is listing_fit, not pi', bool_and(kind = 'listing_fit'), string_agg(kind, ',')
  from public.host_group_scores(null);

-- security: other host's listing
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
do $$ begin
  perform * from public.host_group_scores('30000000-0000-0000-0000-000000000003');
  insert into results values ('security: other host listing rejected', false, 'no error');
exception when insufficient_privilege then
  insert into results values ('security: other host listing rejected', true, sqlerrm);
end $$;
select set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-000000000001', true);
do $$ begin
  perform * from public.host_group_scores(null);
  insert into results values ('security: renter rejected', false, 'no error');
exception when insufficient_privilege then
  insert into results values ('security: renter rejected', true, sqlerrm);
end $$;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  perform * from public.host_group_scores(null);
  insert into results values ('security: no uid rejected', false, 'no error');
exception when others then
  insert into results values ('security: no uid rejected', true, sqlerrm);
end $$;
reset role;
set local role anon;
do $$ begin
  perform * from public.host_group_scores(null);
  insert into results values ('security: anon role cannot execute', false, 'no error');
exception when insufficient_privilege then
  insert into results values ('security: anon role cannot execute', true, sqlerrm);
end $$;
reset role;
insert into results select 'grants: authenticated can execute', has_function_privilege('authenticated', 'public.host_group_scores(uuid)', 'execute'), '';
insert into results select 'security definer + stable', p.prosecdef, p.provolatile::text from pg_proc p where p.oid = 'public.host_group_scores(uuid)'::regprocedure;

reset role;
update public.profiles p set dealbreakers = (select t from tags), cleanliness = 4, noise_tolerance = 2, guest_policy = 'rarely',
  sleep_schedule = 'early', pets = 'no_pets', smoking = false
 where p.user_id in ('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);

do $t$
declare ht text; got text; got_all text; n int; n_all int; lbl text;
begin
  foreach ht in array array['NULL','','unknown','landlord','agent','company','broker','individual','live_in_host'] loop
    update public.users set host_type = case when ht = 'NULL' then null else ht end where id = '10000000-0000-0000-0000-000000000002';
    select string_agg(distinct x.kind, ','), count(*) into got, n from public.host_group_scores('30000000-0000-0000-0000-000000000003') x;
    select string_agg(distinct x.kind, ','), count(*) into got_all, n_all from public.host_group_scores(null) x;
    lbl := case when ht in ('individual','live_in_host') then 'pi' else 'listing_fit' end;
    insert into results values ('host_type ' || case when ht='NULL' then 'NULL' else '''' || ht || '''' end || ' -> ' || lbl,
      coalesce(n > 0 and n_all > 0 and got = lbl and got_all = lbl, false), coalesce(got,'none') || ' / ' || coalesce(got_all,'none'));
  end loop;

  update public.users set host_type = 'individual' where id = '10000000-0000-0000-0000-000000000002';
  update public.listings set host_lives_in = false where id = '30000000-0000-0000-0000-000000000003';
  insert into results select 'fail closed: individual with host_lives_in false gets listing_fit', bool_and(kind = 'listing_fit'), string_agg(distinct kind, ',') from public.host_group_scores(null);
  update public.listings set host_lives_in = true, room_type = 'entire' where id = '30000000-0000-0000-0000-000000000003';
  insert into results select 'fail closed: individual entire unit gets listing_fit', bool_and(kind = 'listing_fit'), string_agg(distinct kind, ',') from public.host_group_scores(null);
  update public.listings set room_type = 'shared_room' where id = '30000000-0000-0000-0000-000000000003';
  insert into results select 'live-in: individual shared room gets pi', bool_and(kind = 'pi'), string_agg(distinct kind, ',') from public.host_group_scores(null);
  insert into results values ('fail closed: NULL room type or NULL host_lives_in is not live-in',
    private.hgs_is_live_in(true, null, 'individual') is false and private.hgs_is_live_in(null, 'room', 'individual') is false, '');
end $t$;

select case when ok then 'PASS' else 'FAIL' end as result, name, detail from results;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from results;
rollback;
