-- Always-aborting live test for draft 94 (group like notifications + like guard). Success = FIX94_ALL_PASSED. Nothing is kept.
BEGIN;
\i fixlist_test_prelude.sql
CREATE OR REPLACE FUNCTION pg_temp.try(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN EXECUTE p_sql; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN 'ERR:' || SQLSTATE || ':' || left(SQLERRM, 80); END $$;
GRANT EXECUTE ON FUNCTION pg_temp.try(text) TO authenticated;
INSERT INTO _ids VALUES ('g', gen_random_uuid()), ('f', gen_random_uuid());
INSERT INTO public.groups (id, name, city, created_by, max_members, is_discoverable, type) VALUES
  (pg_temp.uid('g'), 'zzfix94 open', 'Zz94', pg_temp.uid('a'), 4, true, 'roommate'),
  (pg_temp.uid('f'), 'zzfix94 full', 'Zz94', pg_temp.uid('a'), 2, true, 'roommate');
INSERT INTO public.group_members (group_id, user_id, role, status) VALUES
  (pg_temp.uid('g'), pg_temp.uid('a'), 'admin', 'active'), (pg_temp.uid('g'), pg_temp.uid('c'), 'member', 'active'),
  (pg_temp.uid('f'), pg_temp.uid('a'), 'admin', 'active'), (pg_temp.uid('f'), pg_temp.uid('c'), 'member', 'active');
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (pg_temp.uid('d'), pg_temp.uid('c'));

\i 94_group_like_notifications.sql

SELECT pg_temp.as_user('b'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try(format('insert into public.group_likes (group_id, user_id) values (%L, %L)', pg_temp.uid('g'), pg_temp.uid('b'))) = 'ok', 'T1 b likes the open group (RLS + guard allow)');
  PERFORM pg_temp.ok(pg_temp.try(format('insert into public.group_likes (group_id, user_id) values (%L, %L)', pg_temp.uid('f'), pg_temp.uid('b'))) LIKE 'ERR:%full%', 'T2 b cannot like a full group');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT count(*) FROM public.notifications n WHERE n.user_id = pg_temp.uid('a') AND n.type = 'group_like' AND (n.data->>'group_id')::uuid = pg_temp.uid('g')) = 1, 'T3 active admin a gets one group_like notification');
  PERFORM pg_temp.ok((SELECT count(*) FROM public.notifications n WHERE n.user_id = pg_temp.uid('c') AND n.type = 'group_like') = 0, 'T4 plain member c is not notified');
  PERFORM pg_temp.ok((SELECT count(*) FROM public.notifications n WHERE n.type = 'group_like' AND n.user_id = pg_temp.uid('a') AND n.body LIKE '%Fix%') = 0, 'T5 the notification does not carry the liker name');
END $$;

SELECT pg_temp.as_user('d'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try(format('insert into public.group_likes (group_id, user_id) values (%L, %L)', pg_temp.uid('g'), pg_temp.uid('d'))) LIKE 'ERR:%not available%', 'T6 d (who blocked member c) cannot like the group');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try(format('update public.group_likes set admin_liked_back = true, liked_back_at = now() where group_id = %L and user_id = %L', pg_temp.uid('g'), pg_temp.uid('b'))) = 'ok', 'T7 admin a likes b back');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT count(*) FROM public.notifications n WHERE n.user_id = pg_temp.uid('b') AND n.type = 'group_like_back' AND (n.data->>'group_id')::uuid = pg_temp.uid('g')) = 1, 'T8 b gets one group_like_back notification');
END $$;
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.try(format('update public.group_likes set admin_liked_back = true where group_id = %L and user_id = %L', pg_temp.uid('g'), pg_temp.uid('b')));
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT count(*) FROM public.notifications n WHERE n.user_id = pg_temp.uid('b') AND n.type = 'group_like_back') = 1, 'T9 a repeat like-back does not notify twice');
END $$;
SELECT pg_temp.as_user('b'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r text; BEGIN
  r := pg_temp.try(format('delete from public.group_likes where group_id = %L and user_id = %L', pg_temp.uid('g'), pg_temp.uid('b')));
  PERFORM pg_temp.ok(r = 'ok'
    AND NOT EXISTS (SELECT 1 FROM public.group_likes WHERE group_id = pg_temp.uid('g') AND user_id = pg_temp.uid('b')), 'T10 undo: b deletes own like');
  PERFORM pg_temp.ok(pg_temp.try('select public.join_open_group(' || quote_literal(pg_temp.uid('g')) || ')') = 'ok', 'T11 b can still join the open group directly');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

\i 94_group_like_notifications.rollback.sql
DO $$ BEGIN
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.group_likes'::regclass AND tgname IN ('group_likes_guard', 'group_likes_notify'))
    AND to_regprocedure('private.group_likes_notify()') IS NULL, 'R1 rollback removes both triggers and functions');
END $$;

DO $$ DECLARE f int; msg text; BEGIN
  SELECT count(*) FILTER (WHERE NOT ok) INTO f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY n) INTO msg FROM _t;
  RAISE EXCEPTION '%', CASE WHEN f = 0 THEN 'FIX94_ALL_PASSED ' ELSE 'FIX94_FAILED ' || f || ' ' END || (SELECT count(*) FROM _t) || E' checks\n' || msg;
END $$;
