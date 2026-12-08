-- Always-aborting live test for draft 85. Replays exactly what delete-account v2 does (service role). Success = FIX85_ALL_PASSED.
BEGIN;
\i fixlist_test_prelude.sql
INSERT INTO public.listings (title, rent, host_id, is_active, is_paused) VALUES
  ('zzfix live', 2000, (SELECT id FROM _ids WHERE k='h'), true, false),
  ('zzfix paused', 2100, (SELECT id FROM _ids WHERE k='h'), true, true),
  ('zzfix off', 2200, (SELECT id FROM _ids WHERE k='h'), false, false);
CREATE OR REPLACE FUNCTION pg_temp.state(p_title text) RETURNS text LANGUAGE sql AS $$
  SELECT is_active::text || '/' || is_paused::text FROM public.listings WHERE title = p_title AND host_id = (SELECT id FROM _ids WHERE k='h') $$;
-- delete-account v2, delete then recover
CREATE OR REPLACE FUNCTION pg_temp.v2_delete() RETURNS void LANGUAGE sql AS $$
  UPDATE public.users SET is_deleted = true, deleted_at = now() WHERE id = (SELECT id FROM _ids WHERE k='h');
  UPDATE public.listings SET is_active = false, is_paused = true WHERE host_id = (SELECT id FROM _ids WHERE k='h');
$$;
CREATE OR REPLACE FUNCTION pg_temp.v2_recover() RETURNS void LANGUAGE sql AS $$
  UPDATE public.users SET is_deleted = false, deleted_at = NULL WHERE id = (SELECT id FROM _ids WHERE k='h');
$$;

SELECT set_config('request.jwt.claims', json_build_object('role','service_role')::text, true); SET LOCAL ROLE service_role;
DO $$ BEGIN
  PERFORM pg_temp.v2_delete(); PERFORM pg_temp.v2_recover();
  PERFORM pg_temp.ok(pg_temp.state('zzfix live') = 'false/true', 'B0 baseline: after delete + recover the live listing stays off (bug reproduced)');
  UPDATE public.listings SET is_active = true, is_paused = false WHERE title = 'zzfix live' AND host_id = pg_temp.uid('h');
  UPDATE public.listings SET is_active = true, is_paused = true WHERE title = 'zzfix paused' AND host_id = pg_temp.uid('h');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

\i 85_listings_restore_on_recover.sql

SELECT set_config('request.jwt.claims', json_build_object('role','service_role')::text, true); SET LOCAL ROLE service_role;
DO $$ BEGIN
  PERFORM pg_temp.v2_delete();
  PERFORM pg_temp.ok(pg_temp.state('zzfix live') = 'false/true' AND pg_temp.state('zzfix paused') = 'false/true', 'L1 delete still takes every listing off');
  PERFORM pg_temp.v2_recover();
  PERFORM pg_temp.ok(pg_temp.state('zzfix live') = 'true/false', 'L2 recover puts the live listing back on');
  PERFORM pg_temp.ok(pg_temp.state('zzfix paused') = 'true/true', 'L3 a listing the host had paused comes back paused');
  PERFORM pg_temp.ok(pg_temp.state('zzfix off') = 'false/true', 'L4 a listing the host had turned off stays off');
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.listings WHERE host_id = pg_temp.uid('h') AND hidden_by_account_deletion IS NOT NULL), 'L5 marks cleared');
  -- delete twice / recover twice is harmless
  PERFORM pg_temp.v2_delete(); PERFORM pg_temp.v2_delete(); PERFORM pg_temp.v2_recover(); PERFORM pg_temp.v2_recover();
  PERFORM pg_temp.ok(pg_temp.state('zzfix live') = 'true/false', 'L6 repeated delete/recover calls are safe');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
-- the delete-account rollback path (function sets is_deleted back to false when the profile/listing update fails)
DO $$ BEGIN
  UPDATE public.users SET is_deleted = true, deleted_at = now() WHERE id = pg_temp.uid('h');
  UPDATE public.users SET is_deleted = false, deleted_at = NULL WHERE id = pg_temp.uid('h');
  PERFORM pg_temp.ok(pg_temp.state('zzfix live') = 'true/false', 'L7 delete-account''s own undo path leaves listings as they were');
END $$;
-- the host cannot fake the trigger: other people's listings untouched
DO $$ BEGIN
  INSERT INTO public.listings (title, rent, host_id, is_active, is_paused) VALUES ('zzfix other', 1900, pg_temp.uid('a'), true, false);
  UPDATE public.users SET is_deleted = true WHERE id = pg_temp.uid('h');
  PERFORM pg_temp.ok((SELECT is_active FROM public.listings WHERE title = 'zzfix other'), 'L8 only the deleted host''s listings change');
END $$;

\i 85_listings_restore_on_recover.rollback.sql
DO $$ BEGIN
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='listings' AND column_name='hidden_by_account_deletion')
    AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'users_listings_follow_account_deletion'), 'R1 rollback removes column and trigger');
END $$;

DO $$ DECLARE f int; msg text; BEGIN
  SELECT count(*) FILTER (WHERE NOT ok) INTO f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY n) INTO msg FROM _t;
  RAISE EXCEPTION '%', CASE WHEN f = 0 THEN 'FIX85_ALL_PASSED ' ELSE 'FIX85_FAILED ' || f || ' ' END || (SELECT count(*) FROM _t) || E' checks\n' || msg;
END $$;
