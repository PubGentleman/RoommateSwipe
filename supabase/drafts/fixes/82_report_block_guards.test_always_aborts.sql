-- Always-aborting live test for draft 82 (report / block guards). Success = FIX82_ALL_PASSED.
BEGIN;
\i fixlist_test_prelude.sql

SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r record; BEGIN
  INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (pg_temp.uid('a'), pg_temp.uid('a'));
  INSERT INTO public.reports (reporter_id, reported_id, reported_type, reason, details, status, severity)
    VALUES (pg_temp.uid('a'), pg_temp.uid('b'), 'user', 'other', repeat('d', 5000), 'resolved', 'critical') RETURNING status, severity INTO r;
  PERFORM pg_temp.ok(r.status = 'resolved', 'B0 baseline: self-block, 5k details and status=resolved all accepted today (F1.11, G1.6, G1.4)');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DELETE FROM public.blocked_users WHERE blocker_id = (SELECT id FROM _ids WHERE k='a');
DELETE FROM public.reports WHERE reporter_id = (SELECT id FROM _ids WHERE k='a');

\i 82_report_block_guards.sql

SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r record; BEGIN
  BEGIN INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (pg_temp.uid('a'), pg_temp.uid('a'));
        PERFORM pg_temp.ok(false, 'K1 self-block must be refused');
  EXCEPTION WHEN check_violation THEN PERFORM pg_temp.ok(true, 'K1 self-block refused'); END;
  INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (pg_temp.uid('a'), pg_temp.uid('b'));
  PERFORM pg_temp.ok(true, 'K2 blocking someone else still works');
  BEGIN INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (pg_temp.uid('a'), pg_temp.uid('b'));
        PERFORM pg_temp.ok(false, 'K3 double block must be 23505');
  EXCEPTION WHEN unique_violation THEN PERFORM pg_temp.ok(true, 'K3 blocking twice gives 23505 (the app treats it as done)'); END;

  INSERT INTO public.reports (reporter_id, reported_id, reported_type, reason, details, status, severity, moderator_id, resolution_note, resolved_at)
    VALUES (pg_temp.uid('a'), pg_temp.uid('b'), 'user', 'other', '[Reported from chat x] rude', 'resolved', 'critical', pg_temp.uid('a'), 'closed', now())
    RETURNING status, severity, moderator_id, resolution_note, resolved_at INTO r;
  PERFORM pg_temp.ok(r.status = 'pending' AND r.severity = 'low' AND r.moderator_id IS NULL AND r.resolution_note IS NULL AND r.resolved_at IS NULL,
    'P1 reporter cannot pre-set status/severity/moderator fields (got ' || r.status || '/' || r.severity || ')');
  INSERT INTO public.reports (reporter_id, reported_id, reported_type, reason) VALUES (pg_temp.uid('a'), pg_temp.uid('c'), 'user', 'harassment') RETURNING severity INTO r;
  PERFORM pg_temp.ok(r.severity = 'high', 'P2 severity worked out from the reason (harassment = high)');
  BEGIN INSERT INTO public.reports (reporter_id, reported_id, reported_type, reason, details) VALUES (pg_temp.uid('a'), pg_temp.uid('b'), 'user', 'other', repeat('d', 2001));
        PERFORM pg_temp.ok(false, 'P3 details over 2,000 must be refused');
  EXCEPTION WHEN check_violation THEN PERFORM pg_temp.ok(true, 'P3 details over 2,000 refused'); END;
  BEGIN INSERT INTO public.reports (reporter_id, reported_id, reported_type, reason) VALUES (pg_temp.uid('a'), pg_temp.uid('b'), 'user', '  ');
        PERFORM pg_temp.ok(false, 'P4 empty reason must be refused');
  EXCEPTION WHEN check_violation THEN PERFORM pg_temp.ok(true, 'P4 empty reason refused'); END;
  BEGIN INSERT INTO public.reports (reporter_id, reported_id, reported_type, reason) VALUES (pg_temp.uid('b'), pg_temp.uid('c'), 'user', 'other');
        PERFORM pg_temp.ok(false, 'P5 report as someone else must be refused');
  EXCEPTION WHEN insufficient_privilege THEN PERFORM pg_temp.ok(true, 'P5 report in someone else''s name still refused (RLS)'); END;
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

-- staff (admin_users) keep control
INSERT INTO public.admin_users (user_id) SELECT id FROM _ids WHERE k='d';
SELECT pg_temp.as_user('d'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r record; BEGIN
  INSERT INTO public.reports (reporter_id, reported_id, reported_type, reason, severity) VALUES (pg_temp.uid('d'), pg_temp.uid('b'), 'user', 'other', 'critical') RETURNING severity INTO r;
  PERFORM pg_temp.ok(r.severity = 'critical', 'P6 staff-filed report keeps the chosen severity');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

\i 82_report_block_guards.rollback.sql
DO $$ BEGIN
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname IN ('blocked_users_not_self','reports_details_length','reports_reason_length'))
    AND to_regprocedure('private.reports_insert_guard()') IS NULL, 'R1 rollback removes checks and trigger');
END $$;

DO $$ DECLARE f int; msg text; BEGIN
  SELECT count(*) FILTER (WHERE NOT ok) INTO f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY n) INTO msg FROM _t;
  RAISE EXCEPTION '%', CASE WHEN f = 0 THEN 'FIX82_ALL_PASSED ' ELSE 'FIX82_FAILED ' || f || ' ' END || (SELECT count(*) FROM _t) || E' checks\n' || msg;
END $$;
