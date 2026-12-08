-- Always-aborting live test for draft 86. Success = FIX86_ALL_PASSED.
BEGIN;
\i fixlist_test_prelude.sql
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT host_type FROM public.users WHERE id = pg_temp.uid('h')) IS NULL, 'B0 baseline: a host signed up through auth has host_type NULL (I1.1)');
END $$;

\i 86_host_type_default.sql

DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT host_type FROM public.users WHERE id = pg_temp.uid('h')) = 'individual', 'H1 backfill set the existing host to individual');
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.users WHERE role = 'host' AND host_type IS NULL), 'H2 no host left with NULL host_type');
  PERFORM pg_temp.ok((SELECT host_type FROM public.users WHERE id = pg_temp.uid('a')) IS NULL, 'H3 renters keep NULL host_type');
END $$;
INSERT INTO _ids VALUES ('h2', gen_random_uuid());
INSERT INTO auth.users (id, email, raw_user_meta_data)
  SELECT id, 'zzfix-h2-' || left(id::text, 8) || '@example.invalid', '{"full_name":"Fix H2","role":"host","host_type":"individual","birthday":"1990-01-01"}'::jsonb FROM _ids WHERE k = 'h2';
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT host_type || '/' || coalesce(host_type_locked_at::text, 'unlocked') FROM public.users WHERE id = pg_temp.uid('h2')) = 'individual/unlocked',
    'H4 new host sign-up: host_type individual right away, not locked');
END $$;
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM public.set_my_host_setup(p_role => 'host');
  PERFORM pg_temp.ok((SELECT host_type FROM public.users WHERE id = pg_temp.uid('a')) = 'individual', 'H5 renter who becomes a host through set_my_host_setup gets individual');
  PERFORM public.set_my_host_setup(p_host_type => 'individual', p_lock => true);
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT host_type_locked_at IS NOT NULL FROM public.users WHERE id = pg_temp.uid('a')), 'H6 setup step can still lock the type as before');
END $$;

\i 86_host_type_default.rollback.sql
DO $$ BEGIN
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'users_default_host_type'), 'R1 rollback removes the trigger');
END $$;

DO $$ DECLARE f int; msg text; BEGIN
  SELECT count(*) FILTER (WHERE NOT ok) INTO f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY n) INTO msg FROM _t;
  RAISE EXCEPTION '%', CASE WHEN f = 0 THEN 'FIX86_ALL_PASSED ' ELSE 'FIX86_FAILED ' || f || ' ' END || (SELECT count(*) FROM _t) || E' checks\n' || msg;
END $$;
