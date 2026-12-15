
\set ON_ERROR_STOP 0
-- Elite features (02) + host-with-roommate-profile rule (01). Users: a=free renter, b=plus, c=elite, d=host, e=renter (staff later)
\echo '=== 02 while OFF'
update app_config set value=false where key='renter_paywall_enabled';
delete from cur; insert into cur values ('00000000-0000-0000-0000-00000000000b');
select count(*) as priority_off from public.roommate_priority_ids(array['00000000-0000-0000-0000-00000000000c'::uuid]);
select public.my_renter_access() as access_off;
\echo 'OFF undo works for plus (expect a row):'
insert into interest_cards(sender_id,recipient_id,action) values ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000a','pass');
select (public.undo_last_swipe()).action as undone_off;
\echo 'OFF claim boost (expect elite_required: not available while OFF):'
delete from cur; insert into cur values ('00000000-0000-0000-0000-00000000000c');
select public.claim_my_elite_boost();
select private.grant_elite_monthly_boosts() as granted_off;

\echo '=== ON'
update app_config set value=true where key='renter_paywall_enabled';
\echo 'a) priority: only elite c comes back'
select array_agg(x) as priority_on from public.roommate_priority_ids(array['00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000c']::uuid[]) x;
\echo 'b) monthly boost: grant job idempotent, claim once, second claim refused'
select private.grant_elite_monthly_boosts() as granted_1;
select private.grant_elite_monthly_boosts() as granted_2;
select (public.get_my_elite_boost())->>'eligible' as eligible, (public.get_my_elite_boost())->>'claimed_at' as claimed_before;
select (public.claim_my_elite_boost())->>'status' as claim_1;
select public.claim_my_elite_boost();
select count(*) as live_boosts_c, max(duration_hours) h from boosts where user_id='00000000-0000-0000-0000-00000000000c' and is_active;
select stripe_checkout_session_id like 'elite_monthly:%' as keyed, price_paid_cents from profile_boost_purchases;
delete from cur; insert into cur values ('00000000-0000-0000-0000-00000000000b');
\echo 'plus claim (expect elite_required):'
select public.claim_my_elite_boost();

\echo 'c) see who liked you (as role authenticated, RLS on)'
delete from interest_cards;
insert into interest_cards(sender_id,recipient_id,action) values
 ('00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-00000000000b','like'),
 ('00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-00000000000b','super_interest'),
 ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000c','like');
alter table interest_cards enable row level security;
create policy ic_select on interest_cards for select using (auth.uid() = recipient_id or auth.uid() = sender_id);
grant select on interest_cards, matches, cur to authenticated;
set role authenticated;
select 'plus sees received' as who, count(*) filter (where recipient_id='00000000-0000-0000-0000-00000000000b') received, string_agg(action, ',') from interest_cards;
select public.my_hidden_like_count() as plus_hidden_like_count;
reset role;
delete from cur; insert into cur values ('00000000-0000-0000-0000-00000000000c');
set role authenticated;
select 'elite sees received' as who, count(*) filter (where recipient_id='00000000-0000-0000-0000-00000000000c') received from interest_cards;
reset role;

\echo 'd) undo: plus refused, elite ok'
delete from cur; insert into cur values ('00000000-0000-0000-0000-00000000000b');
select public.undo_last_swipe();
delete from cur; insert into cur values ('00000000-0000-0000-0000-00000000000c');
select (public.undo_last_swipe()).action as elite_undone;
select count(*) as base_callable_by_authenticated from pg_proc p where p.proname='undo_last_swipe_base' and has_function_privilege('authenticated', p.oid, 'execute');

\echo 'e) read receipts: plus sender b -> hidden; elite sender c -> visible; host sender d -> visible'
insert into matches values ('10000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000c',null,false,'mutual','matched');
insert into matches values ('10000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000d',null,false,'cold','matched');
insert into messages(match_id,sender_id,content) values ('10000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-00000000000b','hi from plus'),('10000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-00000000000c','hi from elite'),('10000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-00000000000d','hi from host');
delete from cur; insert into cur values ('00000000-0000-0000-0000-00000000000c');
select * from public.my_direct_unread_counts(array['10000000-0000-0000-0000-000000000010']::uuid[]) as before_read_c;
update messages set read=true, read_at=now() where match_id='10000000-0000-0000-0000-000000000010' and sender_id<>'00000000-0000-0000-0000-00000000000c' and read=false;
delete from cur; insert into cur values ('00000000-0000-0000-0000-00000000000b');
update messages set read=true, read_at=now() where match_id='10000000-0000-0000-0000-000000000010' and sender_id<>'00000000-0000-0000-0000-00000000000b' and read=false;
delete from cur; insert into cur values ('00000000-0000-0000-0000-00000000000a');
update messages set read=true, read_at=now() where match_id='10000000-0000-0000-0000-000000000011' and sender_id<>'00000000-0000-0000-0000-00000000000a' and read=false;
select content, read, read_at is not null as has_read_at from messages order by id;
delete from cur; insert into cur values ('00000000-0000-0000-0000-00000000000c');
select coalesce((select unread from public.my_direct_unread_counts(array['10000000-0000-0000-0000-000000000010']::uuid[])), 0) as elite_reader_unread_after;
select count(*) as reader_positions from direct_chat_reads;

\echo 'swipe counter: plus after 3 swipes'
delete from interest_cards;
insert into interest_cards(sender_id,recipient_id) select '00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000e' from generate_series(1,3);
delete from cur; insert into cur values ('00000000-0000-0000-0000-00000000000b');
select public.my_renter_access() as plus_access;
delete from cur; insert into cur values ('00000000-0000-0000-0000-00000000000c');
select public.my_renter_access() as elite_access;

\echo '=== host with a roommate profile (draft 191 column missing -> host exempt; added -> counts as renter)'
insert into users values ('00000000-0000-0000-0000-0000000000f1','host','individual');
delete from cur; insert into cur values ('00000000-0000-0000-0000-0000000000f1');
select (public.my_renter_access())->>'tier' as host_tier_no_column;
insert into interest_cards(sender_id,recipient_id) values ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-00000000000a');
alter table users add column roommate_profile_visible boolean default false;
update users set roommate_profile_visible = true where id = '00000000-0000-0000-0000-0000000000f1';
select (public.my_renter_access())->>'tier' as host_tier_opted_in;
\echo 'opted-in free host roommate like (expect plan_required):'
insert into interest_cards(sender_id,recipient_id) values ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-00000000000a');
\echo 'free renter likes the opted-in host (expect plan_required: host counts as renter):'
insert into interest_cards(sender_id,recipient_id) values ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000f1');
\echo 'opted-in host: cold thread to a renter stays free; roommate (mutual) thread is gated'
insert into matches values ('10000000-0000-0000-0000-000000000020','00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000f1',null,false,'cold','matched'),('10000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-00000000000e','00000000-0000-0000-0000-0000000000f1',null,false,'mutual','matched');
delete from admin_users;
insert into messages(match_id,sender_id,content) values ('10000000-0000-0000-0000-000000000020','00000000-0000-0000-0000-0000000000f1','about my place');
insert into messages(match_id,sender_id,content) values ('10000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-0000000000f1','hey roommate');
update users set roommate_profile_visible = false where id = '00000000-0000-0000-0000-0000000000f1';
\echo 'host opts out again (expect ok):'
insert into messages(match_id,sender_id,content) values ('10000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-0000000000f1','hey again');
