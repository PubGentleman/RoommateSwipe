-- Always-aborting live test for draft 80 (record_swipe / undo_last_swipe). Ends with RAISE EXCEPTION: nothing is kept.
-- Success = the error text starts with FIX80_ALL_PASSED. Compose with fixlist_compose_test.py, run through execute_sql.
BEGIN;
\i fixlist_test_prelude.sql

-- baseline (before the draft): the bug, as the app did it
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  INSERT INTO public.interest_cards (sender_id, recipient_id, action) VALUES (pg_temp.uid('a'), pg_temp.uid('b'), 'pass');
  BEGIN
    INSERT INTO public.interest_cards (sender_id, recipient_id, action) VALUES (pg_temp.uid('a'), pg_temp.uid('b'), 'like');
    PERFORM pg_temp.ok(false, 'B0 baseline: like after pass should fail before the draft');
  EXCEPTION WHEN unique_violation THEN PERFORM pg_temp.ok(true, 'B0 baseline: like after pass fails with 23505 (D1.9 reproduced)');
  END;
  PERFORM pg_temp.ok((SELECT count(*) FROM public.interest_cards WHERE sender_id = pg_temp.uid('a')) = 1, 'B1 baseline: the pass stays');
END $$;
RESET ROLE;
UPDATE public.interest_cards SET created_at = now() - interval '15 days' WHERE sender_id = (SELECT id FROM _ids WHERE k='a');

\i 80_swipe_record_and_undo.sql

SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r public.interest_cards; n int; BEGIN
  r := public.record_swipe(pg_temp.uid('b'), 'pass');
  PERFORM pg_temp.ok(r.action = 'pass' AND r.created_at > now() - interval '1 minute', 'A1 pass again on a 15-day-old pass: replaced, new date');
  r := public.record_swipe(pg_temp.uid('b'), 'like');
  SELECT count(*) INTO n FROM public.interest_cards WHERE sender_id = pg_temp.uid('a') AND recipient_id = pg_temp.uid('b');
  PERFORM pg_temp.ok(r.action = 'like' AND n = 1, 'A2 like after pass works (14-day return), one row');
  r := public.record_swipe(pg_temp.uid('b'), 'pass');
  PERFORM pg_temp.ok(r.action = 'like', 'A3 a later pass does not take back a like');
  BEGIN PERFORM public.record_swipe(pg_temp.uid('b'), 'super_interest'); PERFORM pg_temp.ok(false, 'A4 super_interest must be refused');
  EXCEPTION WHEN sqlstate '22023' THEN PERFORM pg_temp.ok(true, 'A4 super_interest refused (paid path only)'); END;
  BEGIN PERFORM public.record_swipe(pg_temp.uid('a'), 'like'); PERFORM pg_temp.ok(false, 'A5 self swipe must be refused');
  EXCEPTION WHEN sqlstate '22023' THEN PERFORM pg_temp.ok(true, 'A5 self swipe refused'); END;
END $$;
RESET ROLE;

SELECT pg_temp.as_user('b'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r public.interest_cards; BEGIN
  r := public.record_swipe(pg_temp.uid('a'), 'like');
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM public.matches m WHERE m.status = 'matched'
      AND least(m.user_id_1, m.user_id_2) = least(pg_temp.uid('a'), pg_temp.uid('b'))
      AND greatest(m.user_id_1, m.user_id_2) = greatest(pg_temp.uid('a'), pg_temp.uid('b'))), 'A6 mutual like through record_swipe creates the match');
  BEGIN PERFORM public.undo_last_swipe(); PERFORM pg_temp.ok(false, 'A7 undo of a like that matched must be refused');
  EXCEPTION WHEN sqlstate 'P0001' THEN PERFORM pg_temp.ok(true, 'A7 undo of a like that already matched: refused'); END;
END $$;
RESET ROLE;

SELECT pg_temp.as_user('c'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r public.interest_cards; n int; BEGIN
  PERFORM public.record_swipe(pg_temp.uid('a'), 'pass');
  r := public.undo_last_swipe();
  SELECT count(*) INTO n FROM public.interest_cards WHERE sender_id = pg_temp.uid('c');
  PERFORM pg_temp.ok(r.recipient_id = pg_temp.uid('a') AND n = 0, 'A8 undo a pass: row deleted, returns who comes back');
  PERFORM public.record_swipe(pg_temp.uid('d'), 'like');
  r := public.undo_last_swipe();
  SELECT count(*) INTO n FROM public.interest_cards WHERE sender_id = pg_temp.uid('c');
  PERFORM pg_temp.ok(r.action = 'like' AND n = 0, 'A9 undo an unmatched like: deleted');
  BEGIN PERFORM public.undo_last_swipe(); PERFORM pg_temp.ok(false, 'A10 nothing to undo must raise');
  EXCEPTION WHEN sqlstate 'P0002' THEN PERFORM pg_temp.ok(true, 'A10 nothing to undo: clear error'); END;
  BEGIN DELETE FROM public.interest_cards WHERE sender_id = pg_temp.uid('a'); GET DIAGNOSTICS n = ROW_COUNT;
        PERFORM pg_temp.ok(n = 0, 'A11 still no direct delete of other people''s cards (policies unchanged)');
  END;
END $$;
RESET ROLE;

-- old card (> 30 min) and Super Interest cannot be undone
INSERT INTO public.interest_cards (sender_id, recipient_id, action, created_at)
VALUES ((SELECT id FROM _ids WHERE k='c'), (SELECT id FROM _ids WHERE k='b'), 'pass', now() - interval '2 hours');
SELECT pg_temp.as_user('c'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN PERFORM public.undo_last_swipe(); PERFORM pg_temp.ok(false, 'A12 undo after 30 min must be refused');
  EXCEPTION WHEN sqlstate 'P0001' THEN PERFORM pg_temp.ok(true, 'A12 undo after 30 minutes: refused'); END;
END $$;
RESET ROLE;
INSERT INTO public.interest_cards (sender_id, recipient_id, action)
VALUES ((SELECT id FROM _ids WHERE k='c'), (SELECT id FROM _ids WHERE k='d'), 'super_interest');
SELECT pg_temp.as_user('c'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN PERFORM public.undo_last_swipe(); PERFORM pg_temp.ok(false, 'A13 undo of a Super Interest must be refused');
  EXCEPTION WHEN sqlstate 'P0001' THEN PERFORM pg_temp.ok(true, 'A13 Super Interest cannot be undone'); END;
END $$;
RESET ROLE;

-- blocks
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES ((SELECT id FROM _ids WHERE k='a'), (SELECT id FROM _ids WHERE k='d'));
SELECT pg_temp.as_user('d'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN PERFORM public.record_swipe(pg_temp.uid('a'), 'like'); PERFORM pg_temp.ok(false, 'A14 swipe on someone who blocked you must be refused');
  EXCEPTION WHEN sqlstate '42501' THEN PERFORM pg_temp.ok(true, 'A14 swipe on someone who blocked you: refused'); END;
END $$;
RESET ROLE;

-- anon
SELECT set_config('request.jwt.claims', '', true); SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM public.record_swipe(gen_random_uuid(), 'like'); PERFORM pg_temp.ok(false, 'A15 anon must be refused');
  EXCEPTION WHEN insufficient_privilege THEN PERFORM pg_temp.ok(true, 'A15 anon cannot call record_swipe'); END;
END $$;
RESET ROLE;

\i 80_swipe_record_and_undo.rollback.sql
DO $$ BEGIN
  PERFORM pg_temp.ok(to_regprocedure('public.record_swipe(uuid,text)') IS NULL AND to_regprocedure('public.undo_last_swipe()') IS NULL, 'R1 rollback removes both functions');
END $$;

DO $$ DECLARE f int; msg text; BEGIN
  SELECT count(*) FILTER (WHERE NOT ok) INTO f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY n) INTO msg FROM _t;
  RAISE EXCEPTION '%', CASE WHEN f = 0 THEN 'FIX80_ALL_PASSED ' ELSE 'FIX80_FAILED ' || f || ' ' END
    || (SELECT count(*) FROM _t) || E' checks\n' || msg;
END $$;
