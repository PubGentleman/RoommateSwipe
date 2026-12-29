-- Local Postgres tests for public.host_group_member_scores. Runs inside a transaction and rolls back.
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
 ('20000000-0000-0000-0000-000000000003','m3@test','renter',null,'female',31,'Chef'),
 ('20000000-0000-0000-0000-000000000005','m5@test','renter',null,null,null,null);
insert into public.listings(id, host_id, title, rent, bedrooms, room_type, neighborhood, city, available_date, host_lives_in, rooms_available, is_active) values
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Bushwick 2BR',3000,2,'entire','Bushwick','Brooklyn',current_date + 10,false,2,true),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Williamsburg room',1500,2,'room','Williamsburg','Brooklyn',current_date + 10,false,1,true),
 ('30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002','Live-in room',1400,2,'room','Williamsburg','Brooklyn',current_date + 10,true,1,true),
 ('30000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000004','Landlord live-in flagged',1400,2,'room','Williamsburg','Brooklyn',current_date + 10,true,1,true);
insert into public.groups(id, name, city, max_members, budget_min, budget_max, move_in_date, created_by, is_discoverable, type) values
 ('40000000-0000-0000-0000-000000000001','G1','New York',4,1400,1600,current_date + 12,'20000000-0000-0000-0000-000000000001',true,'roommate'),
 ('40000000-0000-0000-0000-000000000002','G2 no data','New York',4,null,null,null,'20000000-0000-0000-0000-000000000003',true,'roommate'),
 ('40000000-0000-0000-0000-000000000003','G3 hidden','New York',4,1400,1600,current_date + 12,'20000000-0000-0000-0000-000000000001',false,'roommate');
insert into public.group_members(group_id, user_id, status) values
 ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','active'),
 ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','active'),
 ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000005','active'),
 ('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000003','active'),
 ('40000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','active');

create temp table tags as select array['qm:smoking:no','qm:chores:split_equally','qm:social:friendly','qm:wfhSchedule:hybrid','qm:cookingHabits:daily_cook','qm:dishesRule:same_day','qm:sharedEssentials:split_all','qm:thermostatVibe:balanced','qm:bathroomRoutine:average','qm:shoesInside:shoes_off','qm:partnerStays:rarely','qm:hostingFriends:dinners','qm:commonAreaAudio:low_volume','qm:alcohol420:social_drinks','qm:commonAreaStyle:cozy']::text[] t;
grant select on tags to authenticated;
insert into public.profiles(user_id, preferred_neighborhoods, budget_max, sleep_schedule, cleanliness, noise_tolerance, guest_policy, smoking, pets, dealbreakers)
select '10000000-0000-0000-0000-000000000002', array['Williamsburg'], 2000, 'early', 4, 2, 'rarely', false, 'no_pets', t from tags;
insert into public.profiles(user_id, preferred_neighborhoods, budget_max, move_in_date, sleep_schedule, cleanliness, noise_tolerance, guest_policy, smoking, pets, dealbreakers)
select '20000000-0000-0000-0000-000000000001', array['Williamsburg'], 1600, current_date + 12, 'early', 4, 2, 'rarely', false, 'no_pets', t from tags;
insert into public.profiles(user_id, preferred_neighborhoods, budget_max, move_in_date, sleep_schedule, cleanliness, noise_tolerance, guest_policy, smoking, pets, dealbreakers)
select '20000000-0000-0000-0000-000000000002', array['Bushwick'], 1200, current_date + 12, 'late', 2, 4, 'frequently', true, 'have_pets',
  array(select replace(replace(x, 'qm:cookingHabits:daily_cook', 'qm:cookingHabits:rarely'), 'qm:hostingFriends:dinners', 'qm:hostingFriends:love_hosting') from unnest(t) x) from tags;
insert into public.profiles(user_id) values ('20000000-0000-0000-0000-000000000003');
insert into public.profiles(user_id, preferred_neighborhoods) values ('10000000-0000-0000-0000-000000000001', array['Williamsburg']);
-- m5: no profile row at all

set local role authenticated;

-- ---------- non-live-in host: per-member Listing fit
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into results select 'listing_fit: one row per active member (3)', count(*) = 3 and bool_and(kind = 'listing_fit'), count(*)::text
  from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001');
-- Bushwick 2BR entire, rent 3000 / 2 rooms = 1500 per person.
-- m1: budget 1600 >= 1500 -> 1; move-in +12 vs avail +10 -> within 14 -> 1; prefers Williamsburg, listing Bushwick -> 0.2 => 73
insert into results select 'listing_fit: m1 own budget/move-in/area = 73', score = 73, coalesce(score::text, 'null')
  from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001') where user_id = '20000000-0000-0000-0000-000000000001';
-- m2: budget 1200 vs 1500 -> over 25% -> 0; move 1; area Bushwick match 1 => 67
insert into results select 'listing_fit: m2 own budget/move-in/area = 67', score = 67, coalesce(score::text, 'null')
  from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001') where user_id = '20000000-0000-0000-0000-000000000002';
insert into results select 'listing_fit: m5 with no data -> NULL score (row kept, kind listing_fit)', count(*) = 1 and bool_and(score is null and kind = 'listing_fit'), count(*)::text
  from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001') where user_id = '20000000-0000-0000-0000-000000000005';
-- Williamsburg room: rent per person 1500. m1 budget 1, move 1, area match 1 => 100; m2 budget 0, move 1, area 0.2 => 40
insert into results select 'listing_fit: Williamsburg room m1 = 100, m2 = 40',
  (select score from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002') where user_id = '20000000-0000-0000-0000-000000000001') = 100
  and (select score from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002') where user_id = '20000000-0000-0000-0000-000000000002') = 40, '';
-- rooms factor excluded: checked below on the room listing, where rooms do not divide the rent
create temp table snap_rooms on commit drop as select * from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001');
grant select on snap_rooms to authenticated;
reset role;
update public.listings set rooms_available = 3, bedrooms = 3 where id = '30000000-0000-0000-0000-000000000002';
set local role authenticated;
insert into results select 'listing_fit: rooms factor left out (room listing, rooms 1 -> 3, member scores unchanged)',
  (select score from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002') where user_id = '20000000-0000-0000-0000-000000000002') = 40, '';
reset role;
update public.listings set rooms_available = 1, bedrooms = 2 where id = '30000000-0000-0000-0000-000000000002';

-- all listings: uses the listing the group badge picked
set local role authenticated;
insert into results select 'all listings: member scores follow the group badge listing',
  (select listing_id from public.host_group_scores(null) where group_id = '40000000-0000-0000-0000-000000000001') is not null
  and not exists (
    (select * from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null)
     except select * from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', (select listing_id from public.host_group_scores(null) where group_id = '40000000-0000-0000-0000-000000000001')))
  ), (select listing_id::text from public.host_group_scores(null) where group_id = '40000000-0000-0000-0000-000000000001');

-- hidden (not discoverable) group -> nothing
insert into results select 'visibility: non-discoverable group returns no rows', count(*) = 0, count(*)::text
  from public.host_group_member_scores('40000000-0000-0000-0000-000000000003', null);

-- fair housing: protected traits do not change scores
create temp table snap_fit on commit drop as select * from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null);
grant select on snap_fit to authenticated;
reset role;
update public.users set gender = 'nonbinary', age = 71, birthday = '1955-03-02', zodiac_sign = 'pisces', occupation = 'Retired';
update public.profiles set household_gender_preference = 'women';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
insert into results select 'fair housing: listing_fit member scores unchanged after gender/age/birthday/zodiac/occupation change',
  not exists ((select * from snap_fit except select * from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null))
              union all (select * from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null) except select * from snap_fit)), '';
delete from results where name like 'fair housing: RPC returns only%';
insert into results select 'fair housing: RPC returns only user_id, score, kind',
  (select proargnames from pg_proc where proname = 'host_group_member_scores') = array['group_id','listing_id','user_id','score','kind']
  and array_length((select proargnames from pg_proc where proname = 'host_group_member_scores'), 1) = 5, 
  (select array_to_string(proargnames, ',') from pg_proc where proname = 'host_group_member_scores');
insert into results select 'fair housing: function source never references protected columns',
  not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (('public','host_group_member_scores'), ('private','hgs_member_listing_fit'), ('private','hgs_pi_member'))
      and pg_get_functiondef(p.oid) ~* '(gender|birthday|zodiac|occupation|\\mage\\M|date_of_birth|ethnicity|religion)'), '';

-- ---------- live-in host: Pi Match per member
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into results select 'pi: live-in host sees each member own Pi Match (m1 100, m2 56)',
  (select score from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null) where user_id = '20000000-0000-0000-0000-000000000001') = 100
  and (select score from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null) where user_id = '20000000-0000-0000-0000-000000000002') = 56
  and (select bool_and(kind = 'pi') from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null)),
  (select string_agg(right(user_id::text, 1) || ':' || coalesce(score::text, 'null') || ':' || kind, ' ' order by user_id) from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null));
insert into results select 'pi: member with no answers -> NULL with kind pi', score is null and kind = 'pi', coalesce(score::text, 'null')
  from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null) where user_id = '20000000-0000-0000-0000-000000000005';
insert into results select 'pi: member average equals the group badge (100 + 56) / 2 = 78',
  (select round(avg(score)) from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null) where score is not null)
  = (select score from public.host_group_scores(null) where group_id = '40000000-0000-0000-0000-000000000001'), '';

create temp table snap_pi on commit drop as select * from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null);
grant select on snap_pi to authenticated;
reset role;
update public.users set gender = 'male', age = 19, occupation = 'Other' where role = 'renter';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into results select 'pi: unchanged after member gender/age/occupation change',
  not exists ((select * from snap_pi except select * from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null))
              union all (select * from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null) except select * from snap_pi)), '';

-- member under 12 answers -> NULL for that member only
reset role;
update public.profiles set dealbreakers = '{}', cleanliness = null, noise_tolerance = null, guest_policy = null, sleep_schedule = null, pets = null where user_id = '20000000-0000-0000-0000-000000000002';
set local role authenticated;
insert into results select 'pi: member under 12 answers -> NULL (kind pi), other member still scored',
  (select score is null and kind = 'pi' from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null) where user_id = '20000000-0000-0000-0000-000000000002')
  and (select score = 100 from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null) where user_id = '20000000-0000-0000-0000-000000000001'), '';
-- host under 12 -> all NULL kind pi
reset role;
update public.profiles set dealbreakers = array['qm:chores:split_equally'], cleanliness = null, noise_tolerance = null, guest_policy = null where user_id = '10000000-0000-0000-0000-000000000002';
set local role authenticated;
insert into results select 'pi: host under 12 answers -> every member NULL with kind pi', count(*) = 3 and bool_and(score is null and kind = 'pi'), count(*)::text
  from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null);
reset role;
update public.profiles set dealbreakers = (select t from tags), cleanliness = 4, noise_tolerance = 2, guest_policy = 'rarely' where user_id = '10000000-0000-0000-0000-000000000002';

-- ---------- fail closed on host_type
set local role authenticated;
do $t$
declare ht text; got text; n int;
begin
  foreach ht in array array['NULL','landlord','agent','company','broker','', 'INDIVIDUAL '] loop
    perform set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
    execute 'reset role';
    update public.users set host_type = case when ht = 'NULL' then null else ht end where id = '10000000-0000-0000-0000-000000000002';
    execute 'set local role authenticated';
    select string_agg(distinct x.kind, ','), count(*) into got, n from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003') x;
    insert into results values ('fail closed: host_type ' || case when ht = 'NULL' then 'NULL' else '''' || ht || '''' end || ' -> ' || case when btrim(lower(ht)) = 'individual' then 'pi' else 'listing_fit' end,
      n = 3 and got = case when btrim(lower(ht)) = 'individual' then 'pi' else 'listing_fit' end, coalesce(got, 'none') || ' n=' || n);
  end loop;
end $t$;
reset role;
update public.users set host_type = 'live_in_host' where id = '10000000-0000-0000-0000-000000000002';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
insert into results select 'live-in: host_type live_in_host -> pi', bool_and(kind = 'pi'), string_agg(distinct kind, ',')
  from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null);
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', true);
insert into results select 'landlord flagged live-in -> listing_fit, not pi', count(*) > 0 and bool_and(kind = 'listing_fit'), string_agg(distinct kind, ',')
  from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null);

-- ---------- security
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
do $$ begin
  perform * from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003');
  insert into results values ('security: non-owner (other host''s listing) rejected', false, 'no error');
exception when insufficient_privilege then
  insert into results values ('security: non-owner (other host''s listing) rejected', true, sqlerrm);
end $$;
select set_config('request.jwt.claim.sub', '20000000-0000-0000-0000-000000000001', true);
do $$ begin
  perform * from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null);
  insert into results values ('security: renter rejected (hosts only)', false, 'no error');
exception when insufficient_privilege then
  insert into results values ('security: renter rejected (hosts only)', true, sqlerrm);
end $$;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  perform * from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null);
  insert into results values ('security: no uid rejected', false, 'no error');
exception when others then
  insert into results values ('security: no uid rejected', true, sqlerrm);
end $$;
reset role;
insert into results select 'security: helpers not executable by authenticated',
  not has_function_privilege('authenticated', 'private.hgs_member_listing_fit(uuid,uuid,uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.hgs_pi_member(uuid,uuid)', 'execute')
  and not has_function_privilege('anon', 'public.host_group_member_scores(uuid,uuid)', 'execute'), '';
set local role anon;
do $$ begin
  perform * from public.host_group_member_scores('40000000-0000-0000-0000-000000000001', null);
  insert into results values ('security: anon role cannot execute', false, 'no error');
exception when insufficient_privilege then
  insert into results values ('security: anon role cannot execute', true, sqlerrm);
end $$;
reset role;

select case when ok then 'PASS' else 'FAIL' end as result, name, detail from results;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from results;
rollback;
