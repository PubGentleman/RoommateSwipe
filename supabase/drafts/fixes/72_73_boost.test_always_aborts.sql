-- Always-aborting live test for drafts 72 + 73 (boost server functions + client write lock).
-- Runs both drafts inside ONE transaction, exercises them as anon / authenticated / service_role
-- (SET LOCAL ROLE + request.jwt.claims), and ends with RAISE EXCEPTION so nothing is ever kept.
-- Fixtures (production, Dec 7 2026): the only listing ee767b24… owned by host dc65704b… (7 quick credits, 0 free boosts);
-- renter 835e7f65….  Success = the final error message starts with BOOST_72_73_ALL_PASSED.
BEGIN;
\i 72_listing_boost_server_functions.sql
\i 73_lock_boost_client_writes.sql

CREATE TEMP TABLE _t (n serial, ok boolean, what text) ON COMMIT DROP;
GRANT ALL ON _t TO anon, authenticated, service_role; GRANT USAGE ON SEQUENCE _t_n_seq TO anon, authenticated, service_role;

-- ── authenticated host ──
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub','dc65704b-f40e-4d82-9ad0-5ae9cf045756','role','authenticated')::text, true);
DO $$
DECLARE r record; b record; n int;
BEGIN
  SELECT * INTO b FROM public.get_my_boost_balance();
  INSERT INTO _t(ok, what) VALUES (b.quick = 7 AND b.standard = 0 AND b.free_boosts_remaining = 0, 'balance before: quick 7');

  SELECT * INTO r FROM public.activate_listing_boost('ee767b24-2ec3-48c3-baa2-8209941273da', 'quick', 'credit');
  INSERT INTO _t(ok, what) VALUES (r.credits_remaining = 6 AND abs(extract(epoch FROM r.expires_at - (now() + interval '24 hours'))) < 5, 'credit spend: 6 left, expires now+24h');
  SELECT * INTO b FROM public.get_my_boost_balance();
  INSERT INTO _t(ok, what) VALUES (b.quick = 6, 'balance after: quick 6');
  SELECT count(*) INTO n FROM public.listings WHERE id = 'ee767b24-2ec3-48c3-baa2-8209941273da' AND boost_active AND boost_expires_at > now() AND boost_duration = '24h';
  INSERT INTO _t(ok, what) VALUES (n = 1, 'listing is boosted (real columns)');
  SELECT count(*) INTO n FROM public.boost_history WHERE listing_id = 'ee767b24-2ec3-48c3-baa2-8209941273da' AND used_credit AND duration = '24h';
  INSERT INTO _t(ok, what) VALUES (n = 1, 'boost_history row written by server');

  BEGIN PERFORM public.activate_listing_boost('ee767b24-2ec3-48c3-baa2-8209941273da', 'standard', 'credit');
        INSERT INTO _t(ok, what) VALUES (false, 'no standard credits must refuse');
  EXCEPTION WHEN sqlstate 'P0001' THEN INSERT INTO _t(ok, what) VALUES (true, 'no standard credits: refused'); END;
  BEGIN PERFORM public.activate_listing_boost('ee767b24-2ec3-48c3-baa2-8209941273da', 'quick', 'free');
        INSERT INTO _t(ok, what) VALUES (false, 'no free boosts must refuse');
  EXCEPTION WHEN sqlstate 'P0001' THEN INSERT INTO _t(ok, what) VALUES (true, 'no free boosts: refused'); END;
  BEGIN PERFORM public.activate_listing_boost('ee767b24-2ec3-48c3-baa2-8209941273da', 'mega', 'credit');
        INSERT INTO _t(ok, what) VALUES (false, 'unknown tier must refuse');
  EXCEPTION WHEN sqlstate '22023' THEN INSERT INTO _t(ok, what) VALUES (true, 'unknown tier: refused'); END;

  -- self-grant holes (draft 73)
  BEGIN UPDATE public.listings SET boost_active = true, boost_expires_at = now() + interval '30 days' WHERE id = 'ee767b24-2ec3-48c3-baa2-8209941273da';
        INSERT INTO _t(ok, what) VALUES (false, 'client boost column write must refuse');
  EXCEPTION WHEN sqlstate '42501' THEN INSERT INTO _t(ok, what) VALUES (true, 'client boost column write: refused'); END;
  BEGIN UPDATE public.listings SET boost_active = false WHERE id = 'ee767b24-2ec3-48c3-baa2-8209941273da';
        INSERT INTO _t(ok, what) VALUES (false, 'client boost clear must refuse');
  EXCEPTION WHEN sqlstate '42501' THEN INSERT INTO _t(ok, what) VALUES (true, 'client boost clear: refused'); END;
  UPDATE public.listings SET title = title WHERE id = 'ee767b24-2ec3-48c3-baa2-8209941273da';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO _t(ok, what) VALUES (n = 1, 'ordinary listing edit by owner still works');
  BEGIN INSERT INTO public.boost_history (host_id, listing_id, boost_type, duration, started_at, expires_at)
        VALUES ('dc65704b-f40e-4d82-9ad0-5ae9cf045756', 'ee767b24-2ec3-48c3-baa2-8209941273da', 'quick', '24h', now(), now() + interval '1 day');
        INSERT INTO _t(ok, what) VALUES (false, 'client boost_history insert must refuse');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, 'client boost_history insert: refused'); END;
  BEGIN INSERT INTO public.boosts (user_id, is_active, expires_at, duration_hours) VALUES ('dc65704b-f40e-4d82-9ad0-5ae9cf045756', true, now() + interval '1 day', 24);
        INSERT INTO _t(ok, what) VALUES (false, 'client boosts insert must refuse');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, 'client boosts insert: refused'); END;
  BEGIN UPDATE public.boosts SET expires_at = now() + interval '1 year' WHERE user_id = 'dc65704b-f40e-4d82-9ad0-5ae9cf045756';
        INSERT INTO _t(ok, what) VALUES (false, 'client boosts update must refuse');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, 'client boosts update: refused'); END;
  BEGIN PERFORM public.apply_paid_listing_boost('ee767b24-2ec3-48c3-baa2-8209941273da', 'dc65704b-f40e-4d82-9ad0-5ae9cf045756', 'extended', 168, now(), 0, 'cs_fake');
        INSERT INTO _t(ok, what) VALUES (false, 'client must not call apply_paid_listing_boost');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, 'client apply_paid_listing_boost: no execute'); END;
  BEGIN PERFORM public.add_boost_credits('dc65704b-f40e-4d82-9ad0-5ae9cf045756', 'extended', 10, 0, 'ext_10', 'cs_fake');
        INSERT INTO _t(ok, what) VALUES (false, 'client must not call add_boost_credits');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, 'client add_boost_credits: no execute'); END;
END $$;

-- ── authenticated renter (not the owner) ──
SELECT set_config('request.jwt.claims', json_build_object('sub','835e7f65-5a98-46e0-96a5-3438f31fbb84','role','authenticated')::text, true);
DO $$ BEGIN
  BEGIN PERFORM public.activate_listing_boost('ee767b24-2ec3-48c3-baa2-8209941273da', 'quick', 'credit');
        INSERT INTO _t(ok, what) VALUES (false, 'renter boosting someone else''s listing must refuse');
  EXCEPTION WHEN sqlstate '42501' THEN INSERT INTO _t(ok, what) VALUES (true, 'renter / non-owner: refused'); END;
END $$;

-- ── anon ──
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
DO $$ BEGIN
  BEGIN PERFORM public.activate_listing_boost('ee767b24-2ec3-48c3-baa2-8209941273da', 'quick', 'credit');
        INSERT INTO _t(ok, what) VALUES (false, 'anon must not call activate_listing_boost');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, 'anon activate: no execute'); END;
  BEGIN UPDATE public.listings SET boost_active = true WHERE id = 'ee767b24-2ec3-48c3-baa2-8209941273da';
        INSERT INTO _t(ok, what) VALUES (NOT FOUND, 'anon listing boost write changed nothing');
  EXCEPTION WHEN sqlstate '42501' THEN INSERT INTO _t(ok, what) VALUES (true, 'anon listing boost write: refused'); END;
END $$;

-- ── service_role (stripe-webhook) ──
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
DO $$
DECLARE v text; e timestamptz; b jsonb; n int;
BEGIN
  SELECT boost_expires_at INTO e FROM public.listings WHERE id = 'ee767b24-2ec3-48c3-baa2-8209941273da';
  v := public.apply_paid_listing_boost('ee767b24-2ec3-48c3-baa2-8209941273da', 'dc65704b-f40e-4d82-9ad0-5ae9cf045756', 'extended', 168, now(), 799, 'cs_test_boost72');
  INSERT INTO _t(ok, what) VALUES (v = 'applied', 'paid boost applied');
  INSERT INTO _t(ok, what) SELECT boost_expires_at = e + interval '168 hours' AND boost_duration = '7d' AND boost_includes_featured_badge, 'paid 7-day boost extends the live 24h boost'
    FROM public.listings WHERE id = 'ee767b24-2ec3-48c3-baa2-8209941273da';
  v := public.apply_paid_listing_boost('ee767b24-2ec3-48c3-baa2-8209941273da', 'dc65704b-f40e-4d82-9ad0-5ae9cf045756', 'extended', 168, now(), 799, 'cs_test_boost72');
  INSERT INTO _t(ok, what) VALUES (v = 'duplicate', 'same Checkout Session twice: duplicate, no double boost');
  SELECT count(*) INTO n FROM public.boost_history WHERE stripe_checkout_session_id = 'cs_test_boost72' AND price_paid_cents = 799;
  INSERT INTO _t(ok, what) VALUES (n = 1, 'one paid boost_history row');
  BEGIN PERFORM public.apply_paid_listing_boost('ee767b24-2ec3-48c3-baa2-8209941273da', 'dc65704b-f40e-4d82-9ad0-5ae9cf045756', 'extended', 12, now(), 799, 'cs_test_b');
        INSERT INTO _t(ok, what) VALUES (false, 'old 12h duration must refuse');
  EXCEPTION WHEN sqlstate '22023' THEN INSERT INTO _t(ok, what) VALUES (true, 'stale 12h duration: refused'); END;
  BEGIN PERFORM public.apply_paid_listing_boost('ee767b24-2ec3-48c3-baa2-8209941273da', '835e7f65-5a98-46e0-96a5-3438f31fbb84', 'quick', 24, now(), 299, 'cs_test_c');
        INSERT INTO _t(ok, what) VALUES (false, 'wrong owner must refuse');
  EXCEPTION WHEN sqlstate '42501' THEN INSERT INTO _t(ok, what) VALUES (true, 'paid boost wrong owner: refused'); END;

  v := public.add_boost_credits('dc65704b-f40e-4d82-9ad0-5ae9cf045756', 'standard', 3, 1197, 'std_3', 'cs_test_pack72');
  INSERT INTO _t(ok, what) VALUES (v = 'applied', 'pack credited');
  v := public.add_boost_credits('dc65704b-f40e-4d82-9ad0-5ae9cf045756', 'standard', 3, 1197, 'std_3', 'cs_test_pack72');
  INSERT INTO _t(ok, what) VALUES (v = 'duplicate', 'same pack session twice: duplicate');
  SELECT boost_credits INTO b FROM public.host_subscriptions WHERE user_id = 'dc65704b-f40e-4d82-9ad0-5ae9cf045756';
  INSERT INTO _t(ok, what) VALUES ((b->>'quick')::int = 6 AND (b->>'standard')::int = 3 AND (b->>'extended')::int = 0, 'credits now quick 6 / standard 3: ' || b::text);
  SELECT count(*) INTO n FROM public.host_transactions WHERE metadata->>'checkout_session_id' = 'cs_test_pack72';
  INSERT INTO _t(ok, what) VALUES (n = 1, 'one host_transactions row for the pack');

  UPDATE public.listings SET boost_active = false WHERE id = 'ee767b24-2ec3-48c3-baa2-8209941273da';
  GET DIAGNOSTICS n = ROW_COUNT;
  INSERT INTO _t(ok, what) VALUES (n = 1, 'service_role may still write boost columns');
END $$;

RESET ROLE;
DO $$
DECLARE f text; c int; t int;
BEGIN
  SELECT count(*) FILTER (WHERE NOT ok), count(*), string_agg(CASE WHEN NOT ok THEN what END, '; ') INTO c, t, f FROM _t;
  IF c > 0 THEN RAISE EXCEPTION 'BOOST_72_73_FAILED % of %: %', c, t, f; END IF;
  RAISE EXCEPTION 'BOOST_72_73_ALL_PASSED % checks (aborting on purpose, nothing kept)', t;
END $$;
ROLLBACK;
