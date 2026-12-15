-- Local test for draft 195 (generated layout; run with scripts/test-draft-195.sh). Success = DRAFT195_ALL_PASSED.
\set ON_ERROR_STOP on
CREATE TABLE IF NOT EXISTS public._r (n serial, name text, pass boolean);
GRANT ALL ON public._r TO PUBLIC; GRANT USAGE ON SEQUENCE public._r_n_seq TO PUBLIC;
CREATE OR REPLACE FUNCTION public._ok(c boolean, name text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN INSERT INTO public._r(name, pass) VALUES (name, coalesce(c,false)); END $$;
CREATE OR REPLACE FUNCTION public._try(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN EXECUTE p_sql; GET DIAGNOSTICS n = ROW_COUNT; RETURN 'ok:' || n; EXCEPTION WHEN OTHERS THEN RETURN 'ERR:' || SQLSTATE || ':' || left(SQLERRM, 160); END $$;
CREATE OR REPLACE FUNCTION public._as_user(u text) RETURNS void LANGUAGE sql AS $f$ SELECT set_config('request.jwt.claim.sub', u, false) $f$;
GRANT EXECUTE ON FUNCTION public._ok(boolean, text), public._try(text), public._as_user(text) TO PUBLIC;

INSERT INTO auth.users VALUES ('aaaaaaaa-0000-4000-8000-000000000001'), ('bbbbbbbb-0000-4000-8000-000000000002'), ('cccccccc-0000-4000-8000-000000000003'), ('dddddddd-0000-4000-8000-000000000004');
INSERT INTO public.listings (id, host_id, title, rent, bedrooms, room_type, photos, host_lives_in, existing_roommates_count, deposit_mode, security_deposit) VALUES
 ('11111111-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'A 4BR, host lives in: 3 open', 3600, 4, 'private', ARRAY['p1','p2','p3'], true, 0, 'amount', 900),
 ('11111111-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'A whole unit', 4000, 2, 'entire', ARRAY[]::text[], false, 0, null, null),
 ('11111111-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000001', 'A 1 open room', 1200, 2, 'private', ARRAY[]::text[], true, 0, null, null),
 ('11111111-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000001', 'A paused 3BR', 3000, 3, 'room', ARRAY[]::text[], false, 0, null, null);
INSERT INTO public.preformed_groups VALUES ('99999999-0000-4000-8000-000000000001', 'G');
INSERT INTO public.preformed_group_members VALUES ('99999999-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002', 'joined'), ('99999999-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000004', 'invited');
\i supabase/drafts/195_rooms_for_rent_PROPOSED_NOT_APPLIED.sql
INSERT INTO public.listing_rooms (id, listing_id, position, rent) VALUES ('22222222-0000-4000-8000-000000000009','11111111-0000-4000-8000-000000000004',1,1000);
UPDATE public.listings SET is_paused = true WHERE id = '11111111-0000-4000-8000-000000000004';
SELECT public._as_user('aaaaaaaa-0000-4000-8000-000000000001'); SET ROLE authenticated;
DO $$ BEGIN
  PERFORM public._ok(public._try($q$insert into public.listing_rooms (id, listing_id, position, label, rent, available_date, photo_urls, private_bath) values ('22222222-0000-4000-8000-000000000001','11111111-0000-4000-8000-000000000001',1,' Back bedroom ',1100,'2027-01-15',ARRAY['p1'],true)$q$) = 'ok:1', 'T01 owner inserts room 1');
  PERFORM public._ok(public._try($q$insert into public.listing_rooms (id, listing_id, position, rent, available_date) values ('22222222-0000-4000-8000-000000000002','11111111-0000-4000-8000-000000000001',2,1300,'2027-01-01')$q$) = 'ok:1', 'T02 owner inserts room 2');
  PERFORM public._ok(public._try($q$insert into public.listing_rooms (id, listing_id, position, rent) values ('22222222-0000-4000-8000-000000000003','11111111-0000-4000-8000-000000000001',3,1500)$q$) = 'ok:1', 'T03 owner inserts room 3');
  PERFORM public._ok(public._try($q$insert into public.listing_rooms (listing_id, position, rent) values ('11111111-0000-4000-8000-000000000001',4,1500)$q$) LIKE 'ERR:22023:%at most 3%', 'T04 no more rooms than open rooms (3)');
  PERFORM public._ok(public._try($q$insert into public.listing_rooms (listing_id, position, rent) values ('11111111-0000-4000-8000-000000000002',1,1500)$q$) LIKE 'ERR:22023:%whole apartments%', 'T05 whole-apartment listing cannot have rooms');
  PERFORM public._ok(public._try($q$insert into public.listing_rooms (listing_id, position, rent) values ('11111111-0000-4000-8000-000000000003',1,1200)$q$) LIKE 'ERR:22023:%2 or more%', 'T06 single-open-room listing cannot have rooms');
  PERFORM public._ok(public._try($q$update public.listing_rooms set photo_urls = ARRAY['https://evil/x.jpg'] where id = '22222222-0000-4000-8000-000000000002'$q$) LIKE 'ERR:22023:%listing''s photos%', 'T07 room photos must be listing photos');
  PERFORM public._ok(public._try($q$update public.listing_rooms set rent = 800 where id = '22222222-0000-4000-8000-000000000002'$q$) LIKE 'ERR:23514:%one month''s rent for this room%', 'T08 room rent below the $900 deposit refused (NY cap per room)');
  PERFORM public._ok(public._try($q$update public.listing_rooms set rent = 100 where id = '22222222-0000-4000-8000-000000000002'$q$) LIKE 'ERR:%', 'T09 rent below $200 refused');
  PERFORM public._ok(public._try($q$update public.listing_rooms set rent = 60000 where id = '22222222-0000-4000-8000-000000000002'$q$) LIKE 'ERR:23514:%', 'T10 rent above $50k refused');
  PERFORM public._ok(public._try($q$update public.listings set security_deposit = 1200 where id = '11111111-0000-4000-8000-000000000001'$q$) LIKE 'ERR:23514:%cheapest room ($1100)%', 'T11 listing deposit above cheapest room refused');
  PERFORM public._ok(public._try($q$update public.listings set security_deposit = 1100 where id = '11111111-0000-4000-8000-000000000001'$q$) = 'ok:1', 'T12 listing deposit equal to cheapest room ok');
END $$;
RESET ROLE;
DO $$ BEGIN
  PERFORM public._ok((SELECT open_rooms_count = 3 AND rooms_from_rent = 1100 AND rooms_next_available = '2027-01-01' AND rent = 3900 FROM public.listings WHERE id = '11111111-0000-4000-8000-000000000001'), 'T13 summary synced: 3 open, from $1100, next 2027-01-01, rent = open total 3900');
  PERFORM public._ok((SELECT label = 'Back bedroom' FROM public.listing_rooms WHERE id = '22222222-0000-4000-8000-000000000001'), 'T14 label trimmed');
END $$;
SELECT public._as_user('aaaaaaaa-0000-4000-8000-000000000001'); SET ROLE authenticated;
DO $$ BEGIN
  PERFORM public._ok(public._try($q$update public.listing_rooms set status = 'rented' where id = '22222222-0000-4000-8000-000000000002'$q$) = 'ok:1', 'T15 owner marks room 2 rented');
END $$;
RESET ROLE;
DO $$ BEGIN
  PERFORM public._ok((SELECT open_rooms_count = 2 AND rooms_from_rent = 1100 AND rooms_next_available = '2027-01-15' AND rent = 2600 AND rooms_available = 3 FROM public.listings WHERE id = '11111111-0000-4000-8000-000000000001'), 'T16 effective open rooms 2 (generated rooms_available 3), rent 2600');
  PERFORM public._ok((SELECT rented_at IS NOT NULL FROM public.listing_rooms WHERE id = '22222222-0000-4000-8000-000000000002'), 'T17 rented_at set');
END $$;
SELECT public._as_user('bbbbbbbb-0000-4000-8000-000000000002'); SET ROLE authenticated;
DO $$ BEGIN
  PERFORM public._ok(public._try($q$insert into public.listing_rooms (listing_id, position, rent) values ('11111111-0000-4000-8000-000000000001',5,1000)$q$) LIKE 'ERR:%', 'T18 renter cannot insert a room (RLS)');
  PERFORM public._ok(public._try($q$update public.listing_rooms set rent = 9999 where listing_id = '11111111-0000-4000-8000-000000000001'$q$) = 'ok:0', 'T19 renter update touches 0 rows');
  PERFORM public._ok(public._try($q$update public.listing_rooms set status = 'open' where id = '22222222-0000-4000-8000-000000000002'$q$) = 'ok:0', 'T20 renter cannot re-open a room');
  PERFORM public._ok(public._try($q$delete from public.listing_rooms where listing_id = '11111111-0000-4000-8000-000000000001'$q$) = 'ok:0', 'T21 renter delete touches 0 rows');
  PERFORM public._ok((SELECT count(*) = 3 FROM public.listing_rooms WHERE listing_id = '11111111-0000-4000-8000-000000000001'), 'T22 renter reads rooms of an active listing');
  PERFORM public._ok((SELECT count(*) = 0 FROM public.listing_rooms WHERE listing_id = '11111111-0000-4000-8000-000000000004'), 'T23 renter cannot see rooms of a paused listing');
END $$;
RESET ROLE;
SELECT public._as_user(''); SET ROLE anon;
DO $$ BEGIN
  PERFORM public._ok((SELECT count(*) = 3 FROM public.listing_rooms), 'T24 signed-out visitor reads rooms of the active listing only');
  PERFORM public._ok(public._try($q$insert into public.listing_rooms (listing_id, position, rent) values ('11111111-0000-4000-8000-000000000001',5,1000)$q$) LIKE 'ERR:42501:%', 'T25 anon cannot insert');
END $$;
RESET ROLE;
SELECT public._as_user('aaaaaaaa-0000-4000-8000-000000000001'); SET ROLE authenticated;
DO $$ BEGIN
  PERFORM public._ok((SELECT count(*) = 1 FROM public.listing_rooms WHERE listing_id = '11111111-0000-4000-8000-000000000004'), 'T26 owner sees rooms of own paused listing');
  PERFORM public._ok(public._try($q$update public.listing_rooms set listing_id = '11111111-0000-4000-8000-000000000004' where id = '22222222-0000-4000-8000-000000000003'$q$) LIKE 'ERR:22023:%moved%', 'T27 a room cannot move to another listing');
END $$;
RESET ROLE;
SELECT public._as_user('bbbbbbbb-0000-4000-8000-000000000002'); SET ROLE authenticated;
DO $$ BEGIN
  PERFORM public._ok(public._try($q$insert into public.listing_room_interests (listing_id, room_id, user_id) values ('11111111-0000-4000-8000-000000000001','22222222-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002')$q$) = 'ok:1', 'T28 renter is interested in room 1');
  PERFORM public._ok(public._try($q$insert into public.listing_room_interests (listing_id, room_id, user_id) values ('11111111-0000-4000-8000-000000000001','22222222-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002')$q$) LIKE 'ERR:23505:%', 'T29 duplicate interest refused');
  PERFORM public._ok(public._try($q$insert into public.listing_room_interests (listing_id, room_id, user_id, group_id) values ('11111111-0000-4000-8000-000000000001','22222222-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','99999999-0000-4000-8000-000000000001'),('11111111-0000-4000-8000-000000000001','22222222-0000-4000-8000-000000000003','bbbbbbbb-0000-4000-8000-000000000002','99999999-0000-4000-8000-000000000001')$q$) = 'ok:2', 'T30 joined group member picks 2 rooms for the group');
  PERFORM public._ok(public._try($q$insert into public.listing_room_interests (listing_id, room_id, user_id) values ('11111111-0000-4000-8000-000000000001','22222222-0000-4000-8000-000000000002','bbbbbbbb-0000-4000-8000-000000000002')$q$) LIKE 'ERR:22023:%rented%', 'T31 cannot pick a rented room');
  PERFORM public._ok(public._try($q$insert into public.listing_room_interests (listing_id, room_id, user_id) values ('11111111-0000-4000-8000-000000000002','22222222-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002')$q$) LIKE 'ERR:22023:%part of this listing%', 'T32 room must belong to the listing');
  PERFORM public._ok(public._try($q$insert into public.listing_room_interests (listing_id, room_id, user_id) values ('11111111-0000-4000-8000-000000000001','22222222-0000-4000-8000-000000000003','cccccccc-0000-4000-8000-000000000003')$q$) LIKE 'ERR:42501:%', 'T33 cannot insert interest as someone else');
END $$;
RESET ROLE;
SELECT public._as_user('dddddddd-0000-4000-8000-000000000004'); SET ROLE authenticated;
DO $$ BEGIN
  PERFORM public._ok(public._try($q$insert into public.listing_room_interests (listing_id, room_id, user_id, group_id) values ('11111111-0000-4000-8000-000000000001','22222222-0000-4000-8000-000000000001','dddddddd-0000-4000-8000-000000000004','99999999-0000-4000-8000-000000000001')$q$) LIKE 'ERR:42501:%', 'T34 invited (not joined) member cannot act for the group');
  PERFORM public._ok((SELECT count(*) = 0 FROM public.listing_room_interests), 'T35 non-member sees no interest rows');
END $$;
RESET ROLE;
SELECT public._as_user('aaaaaaaa-0000-4000-8000-000000000001'); SET ROLE authenticated;
DO $$ BEGIN
  PERFORM public._ok((SELECT count(*) = 3 FROM public.listing_room_interests WHERE listing_id = '11111111-0000-4000-8000-000000000001'), 'T36 host sees which rooms renters want on own listing');
  PERFORM public._ok(public._try($q$insert into public.listing_room_interests (listing_id, room_id, user_id) values ('11111111-0000-4000-8000-000000000001','22222222-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000001')$q$) LIKE 'ERR:22023:%own listing%', 'T37 host cannot express interest in own room');
  PERFORM public._ok(public._try($q$delete from public.listing_room_interests where user_id = 'bbbbbbbb-0000-4000-8000-000000000002'$q$) = 'ok:0', 'T38 host cannot delete renter interest rows');
END $$;
RESET ROLE;
SELECT public._as_user('cccccccc-0000-4000-8000-000000000003'); SET ROLE authenticated;
DO $$ BEGIN
  PERFORM public._ok((SELECT count(*) = 0 FROM public.listing_room_interests), 'T39 unrelated renter sees no interest rows');
END $$;
RESET ROLE;
SELECT public._as_user('aaaaaaaa-0000-4000-8000-000000000001'); SET ROLE authenticated;
DO $$ BEGIN
  PERFORM public._ok(public._try($q$delete from public.listing_rooms where listing_id = '11111111-0000-4000-8000-000000000001'$q$) = 'ok:3', 'T40 owner deletes all rooms');
END $$;
RESET ROLE;
DO $$ BEGIN
  PERFORM public._ok((SELECT open_rooms_count IS NULL AND rooms_from_rent IS NULL AND rooms_next_available IS NULL FROM public.listings WHERE id = '11111111-0000-4000-8000-000000000001'), 'T41 no rows -> summary NULL (today''s behaviour)');
  PERFORM public._ok((SELECT count(*) = 0 FROM public.listing_room_interests), 'T42 room interests cascade with their rooms');
  PERFORM public._ok((SELECT open_rooms_count IS NULL FROM public.listings WHERE id = '11111111-0000-4000-8000-000000000002'), 'T43 untouched listing has NULL summary');
END $$;
SELECT 'FAIL: ' || name FROM public._r WHERE NOT pass ORDER BY n;
SELECT CASE WHEN bool_and(pass) AND count(*) = 43 THEN 'DRAFT195_ALL_PASSED (' || count(*) || ' checks)' ELSE 'DRAFT195_FAILED ' || count(*) FILTER (WHERE NOT pass) || ' of ' || count(*) || ' (expected 43)' END FROM public._r;
DROP TABLE public._r; DROP FUNCTION public._ok(boolean, text); DROP FUNCTION public._try(text); DROP FUNCTION public._as_user(text);