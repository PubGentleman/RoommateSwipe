-- Always-aborting live test for draft 87 (groups guards). Success = FIX87_ALL_PASSED.
BEGIN;
\i fixlist_test_prelude.sql
CREATE OR REPLACE FUNCTION pg_temp.try(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN EXECUTE p_sql; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN 'ERR:' || SQLSTATE || ':' || left(SQLERRM, 80); END $$;

-- baseline G-03
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try(format('insert into public.groups (name, created_by, max_members, host_id) values (%L, %L, 500, %L)', repeat('n', 5000), pg_temp.uid('a'), pg_temp.uid('h'))) = 'ok',
    'B0 baseline: 5,000-char name, 500 members and a stranger as host_id accepted (G-03)');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DELETE FROM public.groups WHERE created_by = (SELECT id FROM _ids WHERE k='a');

\i 87_groups_guards.sql

-- create_group (RPC) still works and makes A admin
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ DECLARE g public.groups; r jsonb; BEGIN
  g := public.create_group('Fix house', 'desc', 'New York', 'NY', 4, 1000, 2000, NULL, NULL, true);
  INSERT INTO _ids VALUES ('g', g.id);
  PERFORM pg_temp.ok(public.is_group_admin(g.id), 'G1 create_group still works, creator is admin');
  PERFORM pg_temp.ok(pg_temp.try(format('insert into public.groups (name, created_by) values (%L, %L)', repeat('n', 101), pg_temp.uid('a'))) LIKE 'ERR:23514%', 'G2 direct insert with a 101-char name refused');
  PERFORM pg_temp.ok(pg_temp.try(format('insert into public.groups (name, created_by, max_members) values (%L, %L, 500)', 'big', pg_temp.uid('a'))) LIKE 'ERR:22023%', 'G3 direct insert with 500 members refused');
  PERFORM pg_temp.ok(pg_temp.try(format('insert into public.groups (name, created_by, type, max_members) values (%L, %L, %L, 4)', 'pre', pg_temp.uid('a'), 'roommate')) = 'ok', 'G4 the app''s direct insert shape (convertToRealGroup) still works');
  PERFORM pg_temp.ok((SELECT host_id IS NULL AND NOT address_revealed FROM public.groups WHERE name = 'pre' AND created_by = pg_temp.uid('a')), 'G5 host_id / address_revealed cannot be pre-set');
  PERFORM pg_temp.ok(pg_temp.try(format('insert into public.groups (name, created_by, type) values (%L, %L, %L)', 'inq', pg_temp.uid('a'), 'listing_inquiry')) LIKE 'ERR:42501%', 'G6 fake listing inquiry by direct insert refused');
  PERFORM pg_temp.ok(pg_temp.try(format('update public.groups set name = %L where id = %L', 'Renamed', pg_temp.uid('g'))) = 'ok', 'G7 admin can rename');
  PERFORM pg_temp.ok(pg_temp.try(format('update public.groups set max_members = 500 where id = %L', pg_temp.uid('g'))) LIKE 'ERR:22023%', 'G8 max_members 500 refused');
  PERFORM pg_temp.ok(pg_temp.try(format('update public.groups set address_revealed = true, inquiry_status = %L where id = %L', 'accepted', pg_temp.uid('g'))) LIKE 'ERR:42501%', 'G9 member cannot set inquiry_status / address_revealed');
  PERFORM pg_temp.ok(pg_temp.try(format('update public.groups set host_id = %L where id = %L', pg_temp.uid('h'), pg_temp.uid('g'))) LIKE 'ERR:42501%', 'G10 cannot point host_id at a stranger');
  r := public.invite_to_group(pg_temp.uid('g'), pg_temp.uid('b'));
  PERFORM pg_temp.ok(r IS NOT NULL, 'G11 invite_to_group still works');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

SELECT pg_temp.as_user('b'); SET LOCAL ROLE authenticated;
DO $$ DECLARE v_inv uuid; BEGIN
  SELECT id INTO v_inv FROM public.group_invites WHERE invitee_id = pg_temp.uid('b') AND group_id = pg_temp.uid('g');
  PERFORM pg_temp.ok(pg_temp.try(format('update public.group_invites set invitee_id = %L where id = %L', pg_temp.uid('c'), v_inv)) LIKE 'ERR:42501%', 'I1 invitee cannot rewrite the invite');
  PERFORM pg_temp.ok(pg_temp.try(format('update public.group_invites set status = %L where id = %L', 'accepted', v_inv)) LIKE 'ERR:42501%', 'I2 accepting by direct update refused (must use the RPC)');
  PERFORM public.respond_to_group_invite(v_inv, true);
  PERFORM pg_temp.ok(public.is_group_member(pg_temp.uid('g')), 'I3 respond_to_group_invite still adds the member');
  PERFORM pg_temp.ok(pg_temp.try(format('update public.groups set name = %L where id = %L', 'hijack', pg_temp.uid('g'))) <> 'ok'
     OR (SELECT name FROM public.groups WHERE id = pg_temp.uid('g')) = 'Renamed', 'I4 a plain member cannot rename the group');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

-- deleted account
UPDATE public.users SET is_deleted = true, deleted_at = now() WHERE id = (SELECT id FROM _ids WHERE k='d');
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try(format('insert into public.group_invites (group_id, inviter_id, invitee_id) values (%L, %L, %L)', pg_temp.uid('g'), pg_temp.uid('a'), pg_temp.uid('d'))) LIKE 'ERR:P0001%', 'I5 direct invite of a deleted account refused');
  PERFORM pg_temp.ok(pg_temp.try(format('insert into public.group_invites (group_id, inviter_id, invitee_id) values (%L, %L, %L)', pg_temp.uid('g'), pg_temp.uid('a'), pg_temp.uid('b'))) LIKE 'ERR:%', 'I6 inviting someone already in the group refused');
  PERFORM pg_temp.ok(pg_temp.try(format('update public.groups set max_members = 2 where id = %L', pg_temp.uid('g'))) = 'ok', 'G12 max_members down to the member count works');
  PERFORM pg_temp.ok(pg_temp.try(format('insert into public.group_invites (group_id, inviter_id, invitee_id) values (%L, %L, %L)', pg_temp.uid('g'), pg_temp.uid('a'), pg_temp.uid('c'))) LIKE 'ERR:P0001%', 'I7 direct invite into a full group refused');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try(format('insert into public.group_members (group_id, user_id, role, status) values (%L, %L, %L, %L)', pg_temp.uid('g'), pg_temp.uid('d'), 'member', 'active')) LIKE 'ERR:P0001%', 'M1 a deleted account cannot become an active member (R10), even server-side');
END $$;

-- ex-member creator (G-02 follow-up): after A leaves, A cannot delete B's group
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM public.promote_group_member(pg_temp.uid('g'), pg_temp.uid('b'));
  PERFORM public.leave_group(pg_temp.uid('g'));
  PERFORM pg_temp.try(format('delete from public.groups where id = %L', pg_temp.uid('g')));
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ BEGIN
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM public.groups WHERE id = pg_temp.uid('g')), 'G13 creator who left cannot delete the group any more');
END $$;

-- host answers an inquiry through respond_to_inquiry (unchanged RPC still works with the guard)
INSERT INTO public.groups (name, created_by, type, host_id, inquiry_status, max_members)
  VALUES ('zzfix inquiry', (SELECT id FROM _ids WHERE k='c'), 'listing_inquiry', (SELECT id FROM _ids WHERE k='h'), 'pending', 6);
INSERT INTO _ids SELECT 'q', id FROM public.groups WHERE name = 'zzfix inquiry';
SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM public.respond_to_inquiry(pg_temp.uid('q'), true);
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT inquiry_status = 'accepted' AND address_revealed FROM public.groups WHERE id = pg_temp.uid('q')), 'Q1 host accepts the inquiry through respond_to_inquiry');
END $$;

\i 87_groups_guards.rollback.sql
DO $$ BEGIN
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'groups' AND policyname = 'Group creators can update')
    AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname IN ('groups_app_write_guard','group_invites_app_write_guard','group_members_not_deleted')), 'R1 rollback restores policies, removes triggers');
END $$;

DO $$ DECLARE f int; msg text; BEGIN
  SELECT count(*) FILTER (WHERE NOT ok) INTO f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY n) INTO msg FROM _t;
  RAISE EXCEPTION '%', CASE WHEN f = 0 THEN 'FIX87_ALL_PASSED ' ELSE 'FIX87_FAILED ' || f || ' ' END || (SELECT count(*) FROM _t) || E' checks\n' || msg;
END $$;
