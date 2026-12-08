-- Always-aborting live test for draft 88. Success = FIX88_ALL_PASSED. Uses activate_listing_boost when draft 72 is live, otherwise
-- the boost columns directly (same trigger path).
BEGIN;
\i fixlist_test_prelude.sql
INSERT INTO public.listings (title, rent, host_id) SELECT 'zzfix L' || g, 2000, (SELECT id FROM _ids WHERE k='h') FROM generate_series(1, 4) g;
CREATE OR REPLACE FUNCTION pg_temp.lid(p int) RETURNS uuid LANGUAGE sql AS $$
  SELECT id FROM public.listings WHERE title = 'zzfix L' || p AND host_id = (SELECT id FROM _ids WHERE k='h') $$;
CREATE OR REPLACE FUNCTION pg_temp.boost(p int, p_source text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF to_regprocedure('public.activate_listing_boost(uuid,text,text)') IS NOT NULL THEN
    EXECUTE 'select 1 from public.activate_listing_boost($1, ''quick'', $2)' USING pg_temp.lid(p), p_source;
  ELSE
    UPDATE public.listings SET boost_active = true, boost_expires_at = now() + interval '1 day' WHERE id = pg_temp.lid(p);
  END IF;
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN RETURN 'ERR:' || SQLSTATE || ':' || left(SQLERRM, 90);
END $$;
UPDATE public.users SET host_type = 'individual' WHERE id = (SELECT id FROM _ids WHERE k='h');
UPDATE public.host_subscriptions SET boost_credits = '{"quick": 10}'::jsonb WHERE user_id = (SELECT id FROM _ids WHERE k='h');
INSERT INTO public.host_subscriptions (user_id, plan, status, boost_credits)
  SELECT id, 'free', 'active', '{"quick": 10}'::jsonb FROM _ids WHERE k='h'
  AND NOT EXISTS (SELECT 1 FROM public.host_subscriptions WHERE user_id = (SELECT id FROM _ids WHERE k='h'));

\i 88_host_free_boosts_and_cap.sql

DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT coalesce(host_free_boosts_remaining, 0) FROM public.users WHERE id = pg_temp.uid('h')) = 0, 'F1 host on no plan: 0 free boosts');
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'grant-monthly-free-boosts' AND schedule = '5 5 1 * *'), 'F2 monthly grant job scheduled (1st, 05:05 UTC)');
END $$;
UPDATE public.users SET host_plan = 'business' WHERE id = (SELECT id FROM _ids WHERE k='h');
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT host_free_boosts_remaining FROM public.users WHERE id = pg_temp.uid('h')) = 2, 'F3 upgrade to business tops up to 2 free boosts at once');
END $$;
UPDATE public.users SET host_free_boosts_remaining = 0 WHERE id = (SELECT id FROM _ids WHERE k='h');
DO $$ BEGIN
  PERFORM private.grant_monthly_free_boosts();
  PERFORM pg_temp.ok((SELECT host_free_boosts_remaining FROM public.users WHERE id = pg_temp.uid('h')) = 2, 'F4 the monthly run resets business to 2');
  PERFORM private.grant_monthly_free_boosts();
  PERFORM pg_temp.ok((SELECT host_free_boosts_remaining FROM public.users WHERE id = pg_temp.uid('h')) = 2, 'F5 running it twice does not pile up');
END $$;
UPDATE public.users SET host_plan = 'starter', host_free_boosts_remaining = 1 WHERE id = (SELECT id FROM _ids WHERE k='h');

SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r text; BEGIN
  r := pg_temp.boost(1, 'free');
  PERFORM pg_temp.ok(r = 'ok', 'C1 starter: first boost (free) works: ' || r);
  r := pg_temp.boost(2, 'credit');
  PERFORM pg_temp.ok(r LIKE 'ERR:P0001:Your plan allows 1%', 'C2 starter: a second boost at the same time is refused: ' || r);
  r := pg_temp.boost(1, 'credit');
  PERFORM pg_temp.ok(r = 'ok', 'C3 extending the live boost is still allowed: ' || r);
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
UPDATE public.users SET host_plan = 'pro' WHERE id = (SELECT id FROM _ids WHERE k='h');
SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r text; BEGIN
  PERFORM pg_temp.ok(pg_temp.boost(2, 'credit') = 'ok' AND pg_temp.boost(3, 'credit') = 'ok', 'C4 pro: 3 at once allowed');
  r := pg_temp.boost(4, 'credit');
  PERFORM pg_temp.ok(r LIKE 'ERR:P0001%', 'C5 pro: the 4th is refused: ' || r);
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
-- paid boost from the server (stripe-webhook, no signed-in user) is never refused after payment
DO $$ BEGIN
  UPDATE public.listings SET boost_active = true, boost_expires_at = now() + interval '1 day' WHERE id = pg_temp.lid(4);
  PERFORM pg_temp.ok((SELECT boost_active FROM public.listings WHERE id = pg_temp.lid(4)), 'C6 server-side paid boost over the cap is applied (no refusal after payment)');
END $$;

\i 88_host_free_boosts_and_cap.rollback.sql
DO $$ BEGIN
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'grant-monthly-free-boosts')
    AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname IN ('listings_boost_cap', 'users_plan_free_boost_topup')), 'R1 rollback removes job and triggers');
END $$;

DO $$ DECLARE f int; msg text; BEGIN
  SELECT count(*) FILTER (WHERE NOT ok) INTO f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY n) INTO msg FROM _t;
  RAISE EXCEPTION '%', CASE WHEN f = 0 THEN 'FIX88_ALL_PASSED ' ELSE 'FIX88_FAILED ' || f || ' ' END || (SELECT count(*) FROM _t) || E' checks\n' || msg;
END $$;
