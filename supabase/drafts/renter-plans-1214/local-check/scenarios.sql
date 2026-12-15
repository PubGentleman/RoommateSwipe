
\set ON_ERROR_STOP 0
\set FREE '''00000000-0000-0000-0000-00000000000a'''
insert into users values ('00000000-0000-0000-0000-00000000000a','renter',null),('00000000-0000-0000-0000-00000000000b','renter',null),('00000000-0000-0000-0000-00000000000c','renter',null),('00000000-0000-0000-0000-00000000000d','host','individual'),('00000000-0000-0000-0000-00000000000e','renter',null);
insert into subscriptions values ('00000000-0000-0000-0000-00000000000a','basic','active',null),('00000000-0000-0000-0000-00000000000b','plus','active',null),('00000000-0000-0000-0000-00000000000c','elite','cancelling',now()+interval '3 days');
insert into matches values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b',null,false),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000d',null,false),
 ('10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000b','20000000-0000-0000-0000-000000000001',false);
insert into groups values ('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b',null,null,false,'roommate'),
 ('30000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000d','00000000-0000-0000-0000-00000000000d',null,false,'listing_inquiry'),
 ('30000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000b',null,null,false,'roommate');
\echo '--- OFF: everything allowed'
insert into interest_cards(sender_id,recipient_id) values (:FREE,'00000000-0000-0000-0000-00000000000b');
insert into messages(match_id,sender_id,content) values ('10000000-0000-0000-0000-000000000001',:FREE,'hi');
insert into group_members values ('30000000-0000-0000-0000-000000000001',:FREE,'active',false);
select 'off_ok' as r;
\echo '--- ON'
update app_config set value=true where key='renter_paywall_enabled';
\echo 'free roommate like (expect plan_required):'
insert into interest_cards(sender_id,recipient_id) values (:FREE,'00000000-0000-0000-0000-00000000000b');
\echo 'free I am interested on listing (expect ok):'
insert into interest_cards(sender_id,recipient_id,listing_id) values (:FREE,'00000000-0000-0000-0000-00000000000d','20000000-0000-0000-0000-000000000001');
\echo 'free like to host (expect ok):'
insert into interest_cards(sender_id,recipient_id) values (:FREE,'00000000-0000-0000-0000-00000000000d');
\echo 'free roommate chat (expect plan_required):'
insert into messages(match_id,sender_id,content) values ('10000000-0000-0000-0000-000000000001',:FREE,'hi');
\echo 'free host chat (expect ok):'
insert into messages(match_id,sender_id,content) values ('10000000-0000-0000-0000-000000000002',:FREE,'hi');
\echo 'free listing chat with renter (expect ok):'
insert into messages(match_id,sender_id,content) values ('10000000-0000-0000-0000-000000000003',:FREE,'hi');
\echo 'free join roommate group (expect plan_required):'
insert into group_members values ('30000000-0000-0000-0000-000000000003',:FREE,'active',false);
\echo 'free join inquiry group (expect ok):'
insert into group_members values ('30000000-0000-0000-0000-000000000002',:FREE,'active',false);
\echo 'free inquiry group message (expect ok):'
insert into group_messages(group_id,sender_id,content) values ('30000000-0000-0000-0000-000000000002',:FREE,'hello host');
\echo 'free roommate group message (expect plan_required):'
insert into group_messages(group_id,sender_id,content) values ('30000000-0000-0000-0000-000000000001',:FREE,'x');
\echo 'free system message (expect ok):'
insert into group_messages(group_id,sender_id,content,message_type) values ('30000000-0000-0000-0000-000000000001',:FREE,'joined','system');
\echo 'free join request agent group (ok) / pi group (plan_required):'
insert into group_join_requests values (:FREE,'30000000-0000-0000-0000-000000000002',null);
insert into group_join_requests values (:FREE,null,gen_random_uuid());
\echo 'free creates roommate group via auth.uid (plan_required):'
insert into cur values (:FREE);
insert into groups values (gen_random_uuid(),:FREE,null,null,false,'roommate');
delete from cur;
\echo 'plus: first group ok, second group_limit:'
insert into group_members values ('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','active',false);
insert into group_members values ('30000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000b','active',false);
\echo 'plus: 50 swipes ok, 51st swipe_limit:'
insert into interest_cards(sender_id,recipient_id) select '00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000e' from generate_series(1,50);
insert into interest_cards(sender_id,recipient_id) values ('00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000e');
\echo 'elite (cancelling, in period) 60 swipes ok, 2 groups ok:'
insert into interest_cards(sender_id,recipient_id) select '00000000-0000-0000-0000-00000000000c','00000000-0000-0000-0000-00000000000e' from generate_series(1,60);
insert into group_members values ('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000c','active',false),('30000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000c','active',false);
\echo 'host roommate-ish like (exempt, ok):'
insert into interest_cards(sender_id,recipient_id) values ('00000000-0000-0000-0000-00000000000d',:FREE);
\echo 'staff free renter (ok):'
insert into admin_users values ('00000000-0000-0000-0000-00000000000e');
insert into interest_cards(sender_id,recipient_id) values ('00000000-0000-0000-0000-00000000000e',:FREE);
insert into cur values (:FREE);
select public.my_renter_access();
select count(*) as swipes_elite from interest_cards where sender_id='00000000-0000-0000-0000-00000000000c';
