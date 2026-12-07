-- Always-aborting test for draft 68. Run the draft and this file inside ONE transaction; it ends in ROLLBACK, so nothing persists.
BEGIN;
\i 68_onboarding_area_counts.sql
-- anon cannot call it
SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM public.onboarding_area_counts(ARRAY['Williamsburg']);
  RAISE EXCEPTION 'FAIL: anon could call onboarding_area_counts';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'ok: anon refused';
END $$;
RESET ROLE;
-- signed-in caller gets only buckets
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub', (SELECT id FROM public.users WHERE role = 'renter' LIMIT 1), 'role', 'authenticated')::text, true);
DO $$ DECLARE rb text; lb text; BEGIN
  SELECT renters_bucket, listings_bucket INTO rb, lb FROM public.onboarding_area_counts(ARRAY['Williamsburg','Astoria','Harlem']);
  IF rb NOT IN ('few','10+','25+','50+','100+') OR lb NOT IN ('few','10+','25+','50+','100+') THEN RAISE EXCEPTION 'FAIL: unexpected bucket % %', rb, lb; END IF;
  SELECT renters_bucket INTO rb FROM public.onboarding_area_counts(ARRAY[]::text[]);
  IF rb <> 'few' THEN RAISE EXCEPTION 'FAIL: empty areas should be few'; END IF;
  RAISE NOTICE 'ok: buckets % / %', rb, lb;
END $$;
RESET ROLE;
ROLLBACK;
