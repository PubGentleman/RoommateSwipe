-- Always-aborting live test for draft 97 (RM4 removed-member invite message). Success = FIX97_ALL_PASSED. Nothing is kept.
BEGIN;
\i fixlist_test_prelude.sql
CREATE OR REPLACE FUNCTION pg_temp.try(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN EXECUTE p_sql; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN 'ERR:' || SQLSTATE || ':' || left(SQLERRM, 100); END $$;
GRANT EXECUTE ON FUNCTION pg_temp.try(text) TO authenticated;
CREATE TEMP TABLE _v (k text PRIMARY KEY, v text) ON COMMIT DROP;
GRANT ALL ON _v TO authenticated;
\i 97_removed_member_invite_message.sql
INSERT INTO _ids VALUES ('g', gen_random_uuid());
INSERT INTO public.groups (id, name, city, created_by, max_members, is_discoverable, type)
  VALUES (pg_temp.uid('g'), 'zzfix97', 'Zz97', pg_temp.uid('a'), 4, false, 'roommate');
INSERT INTO public.group_members (group_id, user_id, role, status) VALUES
  (pg_temp.uid('g'), pg_temp.uid('a'), 'admin', 'active'), (pg_temp.uid('g'), pg_temp.uid('c'), 'member', 'active');
INSERT INTO public.group_invite_codes (group_id, code, enabled, created_by) VALUES (pg_temp.uid('g'), 'ZZOLD97CODE', true, pg_temp.uid('a'));
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN PERFORM pg_temp.ok(pg_temp.try(format('select public.remove_group_member(%L, %L)', pg_temp.uid('g'), pg_temp.uid('c'))) = 'ok', 'T1 admin removes c (code rotates)'); END $$;
RESET ROLE; SELECT pg_temp.as_setup();
INSERT INTO _v SELECT 'new', code FROM public.group_invite_codes WHERE group_id = pg_temp.uid('g');
DO $$ BEGIN PERFORM pg_temp.ok((SELECT v FROM _v WHERE k='new') <> 'ZZOLD97CODE' AND EXISTS (SELECT 1 FROM private.group_invite_codes_retired WHERE code = 'ZZOLD97CODE'), 'T2 old code retired'); END $$;
SELECT pg_temp.as_user('c'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try('select public.join_group_by_code(''ZZOLD97CODE'')') LIKE 'ERR:%You were removed from this group%', 'T3 removed c with the old link: clear "removed" message');
  PERFORM pg_temp.ok(pg_temp.try(format('select public.join_group_by_code(%L)', (SELECT v FROM _v WHERE k='new'))) LIKE 'ERR:%You were removed%', 'T4 removed c with the NEW code is refused too');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
SELECT pg_temp.as_user('b'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try('select public.join_group_by_code(''ZZOLD97CODE'')') LIKE 'ERR:%invite link has expired%', 'T5 anyone else with the old link: "expired, ask for the new one"');
  PERFORM pg_temp.ok(pg_temp.try('select public.join_group_by_code(''ZZNOPE9999'')') LIKE 'ERR:%Invalid invite code%', 'T6 never-existing code: unchanged message');
  PERFORM pg_temp.ok(pg_temp.try(format('select public.join_group_by_code(%L)', (SELECT v FROM _v WHERE k='new'))) = 'ok', 'T7 b joins with the current code');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
\i 97_removed_member_invite_message.rollback.sql
DO $$ BEGIN PERFORM pg_temp.ok(to_regclass('private.group_invite_codes_retired') IS NULL AND position('retired' in pg_get_functiondef('public.join_group_by_code(text)'::regprocedure)) = 0, 'R1 rollback restores the live body'); END $$;
DO $$ DECLARE f int; msg text; BEGIN
  SELECT count(*) FILTER (WHERE NOT ok) INTO f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY n) INTO msg FROM _t;
  RAISE EXCEPTION '%', CASE WHEN f = 0 THEN 'FIX97_ALL_PASSED ' ELSE 'FIX97_FAILED ' || f || ' ' END || (SELECT count(*) FROM _t) || E' checks\n' || msg;
END $$;
