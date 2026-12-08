-- Always-aborting live test for draft 84 (30-day purge). Success = FIX84_ALL_PASSED.
-- Simulates what the Edge Function does: accounts_due_for_purge -> purge_prepare_user -> delete the auth user.
BEGIN;
\i fixlist_test_prelude.sql
INSERT INTO public.listings (title, rent, host_id) VALUES ('zzfix listing', 2000, (SELECT id FROM _ids WHERE k='h'));
INSERT INTO _ids SELECT 'l', id FROM public.listings WHERE host_id = (SELECT id FROM _ids WHERE k='h') AND title = 'zzfix listing';
INSERT INTO public.bookings (listing_id, host_id, renter_id, move_in_date, lease_length, monthly_rent, status)
  VALUES ((SELECT id FROM _ids WHERE k='l'), (SELECT id FROM _ids WHERE k='h'), (SELECT id FROM _ids WHERE k='c'), current_date + 30, '12 months', 2000, 'confirmed');
INSERT INTO public.reports (reporter_id, reported_id, reported_type, reason, moderator_id, status)
  VALUES ((SELECT id FROM _ids WHERE k='c'), (SELECT id FROM _ids WHERE k='b'), 'user', 'other', (SELECT id FROM _ids WHERE k='h'), 'resolved');
INSERT INTO public.photo_moderation (user_id, photo_url, reviewed_by)
  VALUES ((SELECT id FROM _ids WHERE k='c'), 'https://example.invalid/p.jpg', (SELECT id FROM _ids WHERE k='h'));
UPDATE public.users SET is_deleted = true, deleted_at = now() - interval '31 days' WHERE id = (SELECT id FROM _ids WHERE k='h');
UPDATE public.users SET is_deleted = true, deleted_at = now() - interval '29 days' WHERE id = (SELECT id FROM _ids WHERE k='b');

-- baseline: deleting the person fails today (X1)
DO $$ BEGIN
  BEGIN DELETE FROM auth.users WHERE id = pg_temp.uid('h'); PERFORM pg_temp.ok(false, 'B0 baseline delete should fail');
  EXCEPTION WHEN foreign_key_violation THEN PERFORM pg_temp.ok(true, 'B0 baseline: removing a host with a booking / moderated report fails (' || SQLERRM || ')'); END;
  PERFORM pg_temp.ok(to_regprocedure('public.accounts_due_for_purge(integer)') IS NULL AND NOT EXISTS (SELECT 1 FROM cron.job),
    'B1 baseline: no purge function and no cron job exist');
END $$;

\i 84_account_purge.sql

DO $$ BEGIN
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-deleted-accounts'), 'P1 no Vault secret -> no job scheduled (nothing runs until Errol adds it)');
  PERFORM pg_temp.ok((SELECT confdeltype FROM pg_constraint WHERE conname = 'reports_moderator_id_fkey') = 'n', 'P2 reports.moderator_id is now ON DELETE SET NULL');
END $$;

SELECT pg_temp.as_user('c'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN PERFORM public.accounts_due_for_purge(10); PERFORM pg_temp.ok(false, 'P3 signed-in user must not list purge candidates');
  EXCEPTION WHEN insufficient_privilege THEN PERFORM pg_temp.ok(true, 'P3 signed-in users cannot call the purge functions'); END;
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

SELECT set_config('request.jwt.claims', json_build_object('role','service_role')::text, true); SET LOCAL ROLE service_role;
DO $$ DECLARE j jsonb; BEGIN
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM public.accounts_due_for_purge(100) WHERE user_id = pg_temp.uid('h'))
                AND NOT EXISTS (SELECT 1 FROM public.accounts_due_for_purge(100) WHERE user_id = pg_temp.uid('b')),
                'P4 31-day-old deletion is due, 29-day-old is not');
  BEGIN PERFORM public.purge_prepare_user(pg_temp.uid('b')); PERFORM pg_temp.ok(false, 'P5 inside the 30 days must be refused');
  EXCEPTION WHEN sqlstate '22023' THEN PERFORM pg_temp.ok(true, 'P5 purge inside the 30-day window refused'); END;
  j := public.purge_prepare_user(pg_temp.uid('h'));
  PERFORM pg_temp.ok(j->'cleared' ? 'public.bookings.host_id', 'P6 purge_prepare_user clears the NOT NULL booking reference: ' || (j->'cleared')::text);
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

DO $$ BEGIN
  DELETE FROM auth.users WHERE id = pg_temp.uid('h');
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.users WHERE id = pg_temp.uid('h')), 'P7 the auth user (and public.users) can now be removed');
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM public.reports WHERE reporter_id = pg_temp.uid('c') AND moderator_id IS NULL)
                 AND EXISTS (SELECT 1 FROM public.photo_moderation WHERE user_id = pg_temp.uid('c') AND reviewed_by IS NULL),
                 'P8 other people''s report and photo review stay (moderator link set to NULL)');
EXCEPTION WHEN OTHERS THEN PERFORM pg_temp.ok(false, 'P7 delete failed: ' || SQLERRM);
END $$;

-- the job is scheduled (dry run) once the secret exists
DO $$ BEGIN
  PERFORM vault.create_secret('zzfix-not-a-key', 'service_role_key');
  PERFORM cron.schedule('purge-deleted-accounts', '0 8 * * *', $c$select public._cron_call_function('purge-deleted-accounts', '{"dryRun": true}'::jsonb)$c$);
  PERFORM pg_temp.ok((SELECT command FROM cron.job WHERE jobname = 'purge-deleted-accounts') LIKE '%"dryRun": true%', 'P9 with the secret, the daily job is a dry run');
END $$;

\i 84_account_purge.rollback.sql
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT confdeltype FROM pg_constraint WHERE conname = 'reports_moderator_id_fkey') = 'a'
    AND to_regprocedure('public.purge_prepare_user(uuid)') IS NULL
    AND NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-deleted-accounts'), 'R1 rollback restores NO ACTION and removes functions + job');
END $$;

DO $$ DECLARE f int; msg text; BEGIN
  SELECT count(*) FILTER (WHERE NOT ok) INTO f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY n) INTO msg FROM _t;
  RAISE EXCEPTION '%', CASE WHEN f = 0 THEN 'FIX84_ALL_PASSED ' ELSE 'FIX84_FAILED ' || f || ' ' END || (SELECT count(*) FROM _t) || E' checks\n' || msg;
END $$;
