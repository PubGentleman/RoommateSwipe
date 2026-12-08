-- Always-aborting live test for draft 81 (message length + rate limits). Ends with RAISE EXCEPTION: nothing is kept.
-- Success = error text starts with FIX81_ALL_PASSED.
BEGIN;
\i fixlist_test_prelude.sql
INSERT INTO public.matches (user_id_1, user_id_2, match_type, status) VALUES ((SELECT id FROM _ids WHERE k='a'), (SELECT id FROM _ids WHERE k='b'), 'mutual', 'matched');
INSERT INTO _ids SELECT 'm', id FROM public.matches WHERE user_id_1 = (SELECT id FROM _ids WHERE k='a');
INSERT INTO public.groups (name, created_by) VALUES ('zzfix group', (SELECT id FROM _ids WHERE k='a'));
INSERT INTO _ids SELECT 'g', id FROM public.groups WHERE created_by = (SELECT id FROM _ids WHERE k='a');
INSERT INTO public.group_members (group_id, user_id, role, status)
  SELECT (SELECT id FROM _ids WHERE k='g'), id, CASE k WHEN 'a' THEN 'admin' ELSE 'member' END, 'active' FROM _ids WHERE k IN ('a','b')
  ON CONFLICT DO NOTHING;

-- baseline: today a 50,000-character message and 30 messages in a row are accepted
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ DECLARE i int; BEGIN
  INSERT INTO public.messages (match_id, sender_id, content) VALUES (pg_temp.uid('m'), pg_temp.uid('a'), repeat('x', 50000));
  FOR i IN 1..30 LOOP INSERT INTO public.messages (match_id, sender_id, content) VALUES (pg_temp.uid('m'), pg_temp.uid('a'), 'hi ' || i); END LOOP;
  PERFORM pg_temp.ok((SELECT count(*) FROM public.messages WHERE match_id = pg_temp.uid('m')) = 31, 'B0 baseline: 50k chars + 30 quick messages all accepted (no limits today)');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DELETE FROM public.messages WHERE match_id = (SELECT id FROM _ids WHERE k='m');

\i 81_message_limits.sql

SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ DECLARE i int; n int; BEGIN
  INSERT INTO public.messages (match_id, sender_id, content) VALUES (pg_temp.uid('m'), pg_temp.uid('a'), repeat('y', 2000));
  PERFORM pg_temp.ok(true, 'L1 2,000 characters accepted');
  BEGIN INSERT INTO public.messages (match_id, sender_id, content) VALUES (pg_temp.uid('m'), pg_temp.uid('a'), repeat('y', 2001));
        PERFORM pg_temp.ok(false, 'L2 2,001 characters must be refused');
  EXCEPTION WHEN check_violation THEN PERFORM pg_temp.ok(SQLERRM LIKE '%messages_content_length%', 'L2 2,001 characters refused (messages_content_length)'); END;
  BEGIN INSERT INTO public.messages (match_id, sender_id, content) VALUES (pg_temp.uid('m'), pg_temp.uid('a'), '   ');
        PERFORM pg_temp.ok(false, 'L3 blank text must be refused');
  EXCEPTION WHEN check_violation THEN PERFORM pg_temp.ok(SQLERRM LIKE '%messages_text_not_blank%', 'L3 blank text refused'); END;
  UPDATE public.messages SET content = repeat('z', 1999) WHERE sender_id = pg_temp.uid('a');
  BEGIN UPDATE public.messages SET content = repeat('z', 2500) WHERE sender_id = pg_temp.uid('a');
        PERFORM pg_temp.ok(false, 'L4 editing past 2,000 must be refused');
  EXCEPTION WHEN check_violation THEN PERFORM pg_temp.ok(true, 'L4 edit past 2,000 refused, edit within limit works'); END;
  -- back-dated rows do not dodge the count
  INSERT INTO public.messages (match_id, sender_id, content, created_at) VALUES (pg_temp.uid('m'), pg_temp.uid('a'), 'old?', now() - interval '3 hours');
  PERFORM pg_temp.ok((SELECT max(created_at) FROM public.messages WHERE content = 'old?') >= now() - interval '1 second', 'L5 created_at pinned to now() for app inserts');
  FOR i IN 3..20 LOOP INSERT INTO public.messages (match_id, sender_id, content) VALUES (pg_temp.uid('m'), pg_temp.uid('a'), 'm' || i); END LOOP;
  SELECT count(*) INTO n FROM public.messages WHERE sender_id = pg_temp.uid('a');
  PERFORM pg_temp.ok(n = 20, 'L6 20 messages in a minute accepted (' || n || ')');
  BEGIN INSERT INTO public.messages (match_id, sender_id, content) VALUES (pg_temp.uid('m'), pg_temp.uid('a'), 'one too many');
        PERFORM pg_temp.ok(false, 'L7 21st message in a minute must be refused');
  EXCEPTION WHEN sqlstate 'P0001' THEN PERFORM pg_temp.ok(SQLERRM LIKE '%too fast%', 'L7 21st message in a minute refused ("too fast")'); END;
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

-- the other person is not affected; minute window rolls over
SELECT pg_temp.as_user('b'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  INSERT INTO public.messages (match_id, sender_id, content) VALUES (pg_temp.uid('m'), pg_temp.uid('b'), 'reply');
  PERFORM pg_temp.ok(true, 'L8 the other person can still reply');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
UPDATE public.messages SET created_at = now() - interval '2 minutes' WHERE sender_id = (SELECT id FROM _ids WHERE k='a');
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  INSERT INTO public.messages (match_id, sender_id, content) VALUES (pg_temp.uid('m'), pg_temp.uid('a'), 'after a minute');
  PERFORM pg_temp.ok(true, 'L9 sending works again after the minute');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
-- hourly cap
INSERT INTO public.messages (match_id, sender_id, content, created_at)
  SELECT (SELECT id FROM _ids WHERE k='m'), (SELECT id FROM _ids WHERE k='a'), 'h' || g, now() - interval '30 minutes' FROM generate_series(1, 190) g;
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN INSERT INTO public.messages (match_id, sender_id, content) VALUES (pg_temp.uid('m'), pg_temp.uid('a'), 'over the hour');
        PERFORM pg_temp.ok(false, 'L10 201st message in an hour must be refused');
  EXCEPTION WHEN sqlstate 'P0001' THEN PERFORM pg_temp.ok(SQLERRM LIKE '%200 messages an hour%', 'L10 201st message in an hour refused'); END;
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

-- server inserts (service role, no auth.uid) are not limited
SELECT set_config('request.jwt.claims', json_build_object('role','service_role')::text, true); SET LOCAL ROLE service_role;
DO $$ BEGIN
  INSERT INTO public.messages (match_id, sender_id, content, message_type) VALUES (pg_temp.uid('m'), pg_temp.uid('a'), 'system note', 'system');
  PERFORM pg_temp.ok(true, 'L11 server (service role) insert not rate limited');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

-- group chat
SELECT pg_temp.as_user('b'); SET LOCAL ROLE authenticated;
DO $$ DECLARE i int; BEGIN
  BEGIN INSERT INTO public.group_messages (group_id, sender_id, content) VALUES (pg_temp.uid('g'), pg_temp.uid('b'), repeat('g', 2001));
        PERFORM pg_temp.ok(false, 'G1 group message over 2,000 must be refused');
  EXCEPTION WHEN check_violation THEN PERFORM pg_temp.ok(true, 'G1 group message over 2,000 refused'); END;
  FOR i IN 1..19 LOOP INSERT INTO public.group_messages (group_id, sender_id, content) VALUES (pg_temp.uid('g'), pg_temp.uid('b'), 'g' || i); END LOOP;
  BEGIN INSERT INTO public.group_messages (group_id, sender_id, content) VALUES (pg_temp.uid('g'), pg_temp.uid('b'), 'g20 after 1 reply');
        PERFORM pg_temp.ok(true, 'G2 group: 20th in a minute (counted per table) accepted');
  EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok(false, 'G2 group 20th: ' || SQLERRM); END;
  BEGIN INSERT INTO public.group_messages (group_id, sender_id, content) VALUES (pg_temp.uid('g'), pg_temp.uid('b'), 'g21');
        PERFORM pg_temp.ok(false, 'G3 group 21st must be refused');
  EXCEPTION WHEN sqlstate 'P0001' THEN PERFORM pg_temp.ok(SQLERRM LIKE '%too fast%', 'G3 group: 21st in a minute refused'); END;
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

\i 81_message_limits.rollback.sql
DO $$ BEGIN
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname IN ('messages_content_length','messages_text_not_blank','group_messages_content_length','group_messages_text_not_blank'))
    AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname IN ('messages_rate_limit','group_messages_rate_limit'))
    AND to_regprocedure('private.message_rate_limit()') IS NULL, 'R1 rollback removes checks, triggers, function');
END $$;

DO $$ DECLARE f int; msg text; BEGIN
  SELECT count(*) FILTER (WHERE NOT ok) INTO f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY n) INTO msg FROM _t;
  RAISE EXCEPTION '%', CASE WHEN f = 0 THEN 'FIX81_ALL_PASSED ' ELSE 'FIX81_FAILED ' || f || ' ' END || (SELECT count(*) FROM _t) || E' checks\n' || msg;
END $$;
