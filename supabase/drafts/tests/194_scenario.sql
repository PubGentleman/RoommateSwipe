-- Draft 194 scenario tests (local stub only). Always ends in ROLLBACK.
\set ON_ERROR_STOP on
BEGIN;
create function pg_temp.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond then raise notice 'PASS %', label; else raise exception 'FAIL %', label; end if;
end $$;
create function pg_temp.inq_members(q uuid) returns text language sql as $$
  select coalesce(string_agg(right(m.user_id::text, 2) || case when m.is_host then 'h' else '' end || case when m.status <> 'active' then '(' || m.status || ')' else '' end, ',' order by m.user_id), '')
    from public.group_members m where m.group_id = q
$$;

insert into public.users (id, role) values
 ('00000000-0000-0000-0000-000000000001','renter'), ('00000000-0000-0000-0000-000000000002','renter'),
 ('00000000-0000-0000-0000-000000000003','renter'), ('00000000-0000-0000-0000-000000000004','renter'),
 ('00000000-0000-0000-0000-000000000005','renter'), ('00000000-0000-0000-0000-0000000000a1','host'),
 ('00000000-0000-0000-0000-0000000000a2','host');

insert into public.groups (id, name, type, created_by, max_members) values ('10000000-0000-0000-0000-0000000000f1','G','roommate','00000000-0000-0000-0000-000000000001',6);
insert into public.group_members (group_id, user_id, role) values ('10000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-000000000001','admin');
insert into public.groups (id, name, type, host_id, created_by, source_group_id, inquiry_status, is_archived) values
 ('20000000-0000-0000-0000-000000000001','Q1','listing_inquiry','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-0000000000f1','pending',false),
 ('20000000-0000-0000-0000-000000000002','Q2','listing_inquiry','00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-0000000000f1','accepted',false),
 ('20000000-0000-0000-0000-000000000003','Q3','listing_inquiry','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-0000000000f1','declined',false),
 ('20000000-0000-0000-0000-000000000004','Q4','listing_inquiry','00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-0000000000f1','pending',true);
insert into public.group_members (group_id, user_id, is_host) values
 ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',false), ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a1',true),
 ('20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001',false), ('20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000a2',true),
 ('20000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001',false), ('20000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-0000000000a1',true),
 ('20000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000001',false), ('20000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-0000000000a2',true);

-- BEFORE the draft: later joiner 02 is missing (reproduces bug B)
insert into public.group_members (group_id, user_id) values ('10000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-000000000002');
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000001') = '01,a1h', 'B0 before draft: joiner 02 missing from Q1 (bug reproduced)');

\i /workspace/rhome-groupfix/supabase/drafts/194_group_joiners_PROPOSED_NOT_APPLIED.sql
BEGIN;

select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000001') = '01,02,a1h', 'B1 backfill adds existing later joiner 02 to pending Q1');
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000002') = '01,02,a2h', 'B2 backfill adds 02 to accepted Q2');
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000003') = '01,a1h', 'B3 declined Q3 untouched');
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000004') = '01,a2h', 'B4 archived Q4 untouched');

insert into public.group_members (group_id, user_id) values ('10000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-000000000003');
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000001') = '01,02,03,a1h', 'B5 new joiner 03 added to Q1');
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000002') = '01,02,03,a2h', 'B6 new joiner 03 added to Q2');

insert into public.group_members (group_id, user_id, status) values ('10000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-000000000004','pending');
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000001') = '01,02,03,a1h', 'B7 pending member 04 not added');
update public.group_members set status = 'active' where group_id = '10000000-0000-0000-0000-0000000000f1' and user_id = '00000000-0000-0000-0000-000000000004';
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000001') = '01,02,03,04,a1h', 'B8 pending -> active adds 04');

update public.group_members set status = 'left' where group_id = '10000000-0000-0000-0000-0000000000f1' and user_id = '00000000-0000-0000-0000-000000000004';
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000001') = '01,02,03,a1h', 'B9 active -> left removes 04 from Q1');
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000002') = '01,02,03,a2h', 'B10 active -> left removes 04 from Q2');
insert into public.group_members (group_id, user_id) values ('10000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-000000000004')
  on conflict (group_id, user_id) do update set status = 'active', role = 'member', joined_at = now();
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000001') = '01,02,03,04,a1h', 'B11 rejoin (left -> active upsert) re-adds 04');

delete from public.group_members where group_id = '10000000-0000-0000-0000-0000000000f1' and user_id = '00000000-0000-0000-0000-000000000002';
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000001') = '01,03,04,a1h', 'B12 leaver 02 removed from Q1');
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000002') = '01,03,04,a2h', 'B13 leaver 02 removed from Q2');

insert into public.group_members (group_id, user_id) values ('10000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000a1');
delete from public.group_members where group_id = '10000000-0000-0000-0000-0000000000f1' and user_id = '00000000-0000-0000-0000-0000000000a1';
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000001') like '%a1h', 'B14 host row in Q1 kept');

insert into public.group_member_bans (group_id, user_id) values ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000005');
insert into public.group_members (group_id, user_id) values ('10000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-000000000005');
select pg_temp.ok(exists (select 1 from public.group_members where group_id = '10000000-0000-0000-0000-0000000000f1' and user_id = '00000000-0000-0000-0000-000000000005'), 'B15 join of 05 to source group succeeds');
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000001') = '01,03,04,a1h', 'B16 05 banned from Q1 not added there');
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000002') = '01,03,04,05,a2h', 'B17 05 added to Q2 (not banned there)');

update public.users set account_restricted = true where id = '00000000-0000-0000-0000-000000000002';
insert into public.group_members (group_id, user_id) values ('10000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-000000000002');
select pg_temp.ok(pg_temp.inq_members('20000000-0000-0000-0000-000000000002') = '01,03,04,05,a2h', 'B18 restricted 02 not added');

delete from public.group_members where group_id = '20000000-0000-0000-0000-000000000002' and user_id = '00000000-0000-0000-0000-000000000003';
select pg_temp.ok(exists (select 1 from public.group_members where group_id = '10000000-0000-0000-0000-0000000000f1' and user_id = '00000000-0000-0000-0000-000000000003' and status = 'active'), 'B19 edits in an inquiry group do not touch the source group');

select pg_temp.ok((select count(*) from public.groups where type = 'listing_inquiry') = 4, 'B20 no new inquiry groups created');
select pg_temp.ok((select count(*) from public.interest_cards) = 0, 'B21 no interest_cards written');

\i /workspace/rhome-groupfix/supabase/drafts/194_group_joiners_PROPOSED_NOT_APPLIED.rollback.sql
BEGIN;
select pg_temp.ok(not exists (select 1 from pg_trigger where tgname = 'sync_inquiry_members_on_group_members'), 'R1 rollback drops trigger');
select pg_temp.ok(to_regprocedure('private.sync_inquiry_members_for_group(uuid)') is null and to_regprocedure('private.trg_sync_inquiry_members()') is null, 'R2 rollback drops functions');
ROLLBACK;
