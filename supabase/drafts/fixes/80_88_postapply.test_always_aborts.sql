-- Always-aborting POST-APPLY check for fix-list drafts 80-88 (run after they are live). Success = FIX80_88_POSTAPPLY_ALL_PASSED.
BEGIN;
\i fixlist_test_prelude.sql
-- catalog
SELECT pg_temp.ok(to_regprocedure('public.record_swipe(uuid,text)') IS NOT NULL AND to_regprocedure('public.undo_last_swipe()') IS NOT NULL, '80 record_swipe / undo_last_swipe live');
SELECT pg_temp.ok((SELECT count(*) FROM pg_constraint WHERE conname IN ('messages_content_length','messages_text_not_blank')) = 2
  AND (SELECT count(*) FROM pg_trigger WHERE tgname IN ('messages_rate_limit','group_messages_rate_limit')) = 2, '81 message checks + rate-limit triggers live');
SELECT pg_temp.ok(to_regprocedure('private.reports_insert_guard()') IS NOT NULL AND EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'blocked_users_not_self'), '82 report guard + self-block check live');
SELECT pg_temp.ok((SELECT NOT public FROM storage.buckets WHERE id = 'chat-attachments'), '83 chat-attachments bucket private');
SELECT pg_temp.ok(to_regprocedure('public.purge_prepare_user(uuid)') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname ILIKE '%purge%'), '84 purge functions live, no purge job scheduled (no Vault secret)');
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='listings' AND column_name='hidden_by_account_deletion'), '85 listings.hidden_by_account_deletion live');
SELECT pg_temp.ok(to_regprocedure('private.users_default_host_type()') IS NOT NULL, '86 host_type default trigger live');
SELECT pg_temp.ok((SELECT count(*) FROM pg_trigger WHERE tgname IN ('groups_app_write_guard','group_invites_app_write_guard','group_members_not_deleted')) = 3, '87 groups guards live');
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'grant-monthly-free-boosts') AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'listings_boost_cap'), '88 free-boost job + cap trigger live');
-- behaviour
SELECT pg_temp.ok((SELECT host_type FROM public.users WHERE id = pg_temp.uid('h')) = 'individual', '86 new host gets host_type individual');
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM public.record_swipe(pg_temp.uid('c'), 'pass');
  PERFORM public.undo_last_swipe();
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.interest_cards WHERE sender_id = pg_temp.uid('a') AND recipient_id = pg_temp.uid('c')), '80 pass then undo removes the card');
  PERFORM public.record_swipe(pg_temp.uid('b'), 'like');
  BEGIN INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (pg_temp.uid('a'), pg_temp.uid('a')); PERFORM pg_temp.ok(false, '82 self-block refused');
  EXCEPTION WHEN check_violation THEN PERFORM pg_temp.ok(true, '82 self-block refused'); END;
  INSERT INTO public.reports (reporter_id, reported_id, reason, status, severity) VALUES (pg_temp.uid('a'), pg_temp.uid('d'), 'spam', 'resolved', 'critical');
  PERFORM pg_temp.ok((SELECT status = 'pending' FROM public.reports WHERE reporter_id = pg_temp.uid('a')), '82 reporter cannot pre-resolve a report');
  BEGIN INSERT INTO public.groups (name, created_by) VALUES (repeat('x', 101), pg_temp.uid('a')); PERFORM pg_temp.ok(false, '87 101-char group name refused');
  EXCEPTION WHEN check_violation THEN PERFORM pg_temp.ok(true, '87 101-char group name refused'); END;
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
SELECT pg_temp.as_user('b'); SET LOCAL ROLE authenticated;
DO $$ BEGIN PERFORM public.record_swipe(pg_temp.uid('a'), 'like'); END $$;
RESET ROLE; SELECT pg_temp.as_setup();
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM public.matches WHERE (user_id_1, user_id_2) IN ((pg_temp.uid('a'), pg_temp.uid('b')), (pg_temp.uid('b'), pg_temp.uid('a')))), '80 mutual like makes a match');
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ DECLARE m uuid; i int; refused boolean := false; BEGIN
  SELECT id INTO m FROM public.matches WHERE pg_temp.uid('a') IN (user_id_1, user_id_2) LIMIT 1;
  BEGIN INSERT INTO public.messages (match_id, sender_id, content) VALUES (m, pg_temp.uid('a'), repeat('x', 2001)); PERFORM pg_temp.ok(false, '81 2,001 chars refused');
  EXCEPTION WHEN check_violation THEN PERFORM pg_temp.ok(true, '81 2,001 chars refused'); END;
  FOR i IN 1..21 LOOP
    BEGIN INSERT INTO public.messages (match_id, sender_id, content) VALUES (m, pg_temp.uid('a'), 'hi ' || i);
    EXCEPTION WHEN raise_exception THEN refused := (i = 21); END;
  END LOOP;
  PERFORM pg_temp.ok(refused, '81 21st message in a minute refused, first 20 accepted');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ DECLARE n int; f int; msg text; BEGIN
  SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO n, f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY _t.n) INTO msg FROM _t;
  IF f = 0 THEN RAISE EXCEPTION 'FIX80_88_POSTAPPLY_ALL_PASSED % checks%', n, E'\n' || msg;
  ELSE RAISE EXCEPTION 'FIX80_88_POSTAPPLY_FAILED % of % %', f, n, E'\n' || msg; END IF;
END $$;
ROLLBACK;
