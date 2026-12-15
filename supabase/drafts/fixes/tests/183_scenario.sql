
\set ON_ERROR_STOP 1
insert into users values
 ('00000000-0000-0000-0000-0000000000a1','host','individual','none','pay_per_use'),
 ('00000000-0000-0000-0000-0000000000a2','host','individual','pro','pay_per_use'),
 ('00000000-0000-0000-0000-0000000000a3','host','individual','starter',null),
 ('00000000-0000-0000-0000-0000000000a4','host','agent','none','pro'),
 ('00000000-0000-0000-0000-0000000000b1','renter',null,null,null),
 ('00000000-0000-0000-0000-0000000000b2','renter',null,null,null),
 ('00000000-0000-0000-0000-0000000000b3','renter',null,null,null);
insert into listings (id,title,host_id,rent,bedrooms,city,listing_type) values
 ('10000000-0000-0000-0000-000000000001','Free host flat','00000000-0000-0000-0000-0000000000a1',2000,2,'New York','room'),
 ('10000000-0000-0000-0000-000000000002','Pro host flat','00000000-0000-0000-0000-0000000000a2',2000,2,'New York','room'),
 ('10000000-0000-0000-0000-000000000003','Pro host rented','00000000-0000-0000-0000-0000000000a2',2500,2,'New York','room');
update listings set is_rented=true, rented_date=current_date where id='10000000-0000-0000-0000-000000000003';
-- 5 peers from other hosts
insert into listings (title,host_id,rent,bedrooms,city,listing_type) select 'peer '||g, gen_random_uuid(), 2100, 2, 'new york', 'room' from generate_series(1,5) g;

create or replace function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub',u,'role','authenticated')::text, false) $$;

-- views (renters b1,b2 on pro listing twice same day = 1 each; host's own view ignored)
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1'); select record_listing_view('10000000-0000-0000-0000-000000000002'); select record_listing_view('10000000-0000-0000-0000-000000000002');
select record_listing_view('10000000-0000-0000-0000-000000000001');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b2'); select record_listing_view('10000000-0000-0000-0000-000000000002');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2'); select record_listing_view('10000000-0000-0000-0000-000000000002');
-- saves
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
insert into saved_listings (user_id, listing_id) values ('00000000-0000-0000-0000-0000000000b1','10000000-0000-0000-0000-000000000002');
insert into saved_listings (user_id, listing_id) values ('00000000-0000-0000-0000-0000000000b1','not-a-uuid');
-- inquiries: interest card from b1 (then accepted), apartment inquiry from b2, group inquiry from b3 (accepted, host replies after 2h)
insert into interest_cards (id, sender_id, recipient_id, action, status, listing_id, created_at) values ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000a2','like','pending','10000000-0000-0000-0000-000000000002', now() - interval '3 hours');
update interest_cards set status='accepted', responded_at=now() where id='20000000-0000-0000-0000-000000000001';
insert into apartment_inquiries (listing_id, renter_id, host_id) values ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000a2');
insert into groups (id, name, type, listing_id, created_by, inquiry_status, created_at) values ('30000000-0000-0000-0000-000000000001','Inq','listing_inquiry','10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000b3','pending', now() - interval '2 hours');
update groups set inquiry_status='accepted' where id='30000000-0000-0000-0000-000000000001';
insert into group_messages (group_id, sender_id, content, created_at) values ('30000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a2','hi', now());
reset role;

do $$ declare n int; begin
  select count(*) into n from listing_analytics_events where listing_id='10000000-0000-0000-0000-000000000002' and event_type='view'; if n <> 2 then raise exception 'views %', n; end if;
  select count(*) into n from listing_analytics_events where event_type='save'; if n <> 1 then raise exception 'saves %', n; end if;
  select count(*) into n from listing_analytics_events where event_type='inquiry'; if n <> 3 then raise exception 'inquiries %', n; end if;
  select count(*) into n from listing_analytics_events where event_type='match'; if n <> 2 then raise exception 'matches %', n; end if;
end $$;

-- access
set role authenticated; select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
do $$ begin perform count(*) from listing_analytics_events; raise exception 'should be denied'; exception when insufficient_privilege then null; end $$;
do $$ begin perform host_analytics_for('00000000-0000-0000-0000-0000000000a2'); raise exception 'should be denied'; exception when insufficient_privilege then null; end $$;
-- free host asks for 30 days: gets 7, no daily, no pro
do $$ declare j jsonb := get_host_analytics(30); begin
  if (j->>'tier') <> 'free' or (j->>'days')::int <> 7 or (j->>'max_days')::int <> 7 then raise exception 'free window %', j; end if;
  if j ? 'pro' then raise exception 'free got pro'; end if;
  if (j->'listings'->0) ? 'daily' or (j->'listings'->0) ? 'matches' then raise exception 'free got daily/matches %', j; end if;
  if (j->'listings'->0->>'views')::int <> 1 then raise exception 'free views %', j; end if;
  if (j->'features'->>'daily')::boolean then raise exception 'free daily flag'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
do $$ declare j jsonb := get_host_analytics(400); begin
  if (j->>'tier') <> 'starter' or (j->>'days')::int <> 90 then raise exception 'starter %', j->>'days'; end if;
  if j ? 'pro' then raise exception 'starter got pro'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
do $$ declare j jsonb := get_host_analytics(30); l jsonb; begin
  if (j->>'tier') <> 'pro' or not j ? 'pro' then raise exception 'pro %', j; end if;
  select x into l from jsonb_array_elements(j->'listings') x where x->>'id'='10000000-0000-0000-0000-000000000002';
  if jsonb_array_length(l->'daily') <> 30 then raise exception 'daily len'; end if;
  if (l->>'views')::int <> 2 or (l->>'saves')::int <> 1 or (l->>'inquiries')::int <> 3 or (l->>'matches')::int <> 2 then raise exception 'pro listing %', l; end if;
  if (j->'pro'->'funnel'->>'viewers')::int <> 2 or (j->'pro'->'funnel'->>'matched')::int <> 2 then raise exception 'funnel %', j->'pro'->'funnel'; end if;
  if (j->'pro'->'response'->>'inquiries')::int <> 3 or (j->'pro'->'response'->>'answered')::int <> 2 then raise exception 'response %', j->'pro'->'response'; end if;
  if (j->'pro'->'revenue'->>'monthly_rent')::int <> 2500 then raise exception 'revenue %', j->'pro'->'revenue'; end if;
  if (j->'pro'->'compare'->0->>'peers')::int <> 6 or not (j->'pro'->'compare'->0) ? 'peer_median_views' then raise exception 'compare %', j->'pro'->'compare'; end if;
  if j::text ~ '00000000-0000-0000-0000-0000000000b' then raise exception 'actor id leaked'; end if;
  raise notice 'pro payload ok: %', left((j->'pro')::text, 400);
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
do $$ declare j jsonb := get_host_analytics(30); begin if (j->>'tier') <> 'pro' then raise exception 'agent tier %', j->>'tier'; end if; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
do $$ begin perform get_host_analytics(7); raise exception 'renter allowed'; exception when insufficient_privilege then null; end $$;
reset role;
set role anon;
do $$ begin perform get_host_analytics(7); raise exception 'anon allowed'; exception when insufficient_privilege then null; end $$;
reset role;
select 'ALL SCENARIO CHECKS PASSED';
