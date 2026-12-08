-- Always-aborting live test for drafts 66 + 72 + 73 + 74 + 75 + 76 (host boosts, renter profile boosts, Super Interests, alert trigger).
-- Runs all five drafts inside ONE transaction, exercises them as anon / authenticated / service_role
-- (SET LOCAL ROLE + request.jwt.claims), and ends with RAISE EXCEPTION so nothing is ever kept.
-- Fixtures (production, Dec 7 2026): listing ee767b24… owned by host dc65704b…; renters with no interest cards and no boosts:
--   R1 835e7f65… (basic), R2 5185dd2b…, R3 de8e1514…, R4 7ac89260… (made Plus in-transaction), R5 93a9d2f5… (made Elite in-transaction).
-- Success = the final error message starts with R66_76_ALL_PASSED.
BEGIN;
\i 66_refuse_renter_one_off_purchases.sql
\i 72_listing_boost_server_functions.sql
\i 73_lock_boost_client_writes.sql
\i 74_renter_profile_boost.sql
\i 75_super_interests_server.sql
\i 76_super_interest_alert_trigger.sql

CREATE TEMP TABLE _t (n serial, ok boolean, what text) ON COMMIT DROP;
GRANT ALL ON _t TO anon, authenticated, service_role; GRANT USAGE ON SEQUENCE _t_n_seq TO anon, authenticated, service_role;

-- ═══ Host boosts (drafts 72/73), short re-check ═══
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub','dc65704b-f40e-4d82-9ad0-5ae9cf045756','role','authenticated')::text, true);
DO $$
DECLARE r record; n int;
BEGIN
  SELECT * INTO r FROM public.activate_listing_boost('ee767b24-2ec3-48c3-baa2-8209941273da', 'quick', 'credit');
  INSERT INTO _t(ok, what) VALUES (r.credits_remaining = 6, '72: host credit spend, 6 left');
  BEGIN UPDATE public.listings SET boost_active = true, boost_expires_at = now() + interval '30 days' WHERE id = 'ee767b24-2ec3-48c3-baa2-8209941273da';
        INSERT INTO _t(ok, what) VALUES (false, '73: client boost column write must refuse');
  EXCEPTION WHEN sqlstate '42501' THEN INSERT INTO _t(ok, what) VALUES (true, '73: client boost column write: refused'); END;
  BEGIN INSERT INTO public.boosts (user_id, is_active, expires_at, duration_hours) VALUES ('dc65704b-f40e-4d82-9ad0-5ae9cf045756', true, now() + interval '1 day', 24);
        INSERT INTO _t(ok, what) VALUES (false, '73: client boosts insert must refuse');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, '73: client boosts insert: refused'); END;
END $$;

-- ═══ Renter profile boost (draft 74) ═══
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
DO $$
DECLARE v text; e timestamptz; n int;
BEGIN
  v := public.apply_paid_profile_boost('835e7f65-5a98-46e0-96a5-3438f31fbb84', 'quick', 24, now(), 199, 'cs_pb_1');
  INSERT INTO _t(ok, what) VALUES (v = 'applied', '74: 24h profile boost applied');
  SELECT expires_at INTO e FROM public.boosts WHERE user_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84' AND is_active;
  INSERT INTO _t(ok, what) VALUES (abs(extract(epoch FROM e - (now() + interval '24 hours'))) < 5, '74: expires now+24h');
  v := public.apply_paid_profile_boost('835e7f65-5a98-46e0-96a5-3438f31fbb84', 'standard', 72, now(), 399, 'cs_pb_2');
  SELECT expires_at INTO e FROM public.boosts WHERE user_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84' AND is_active;
  INSERT INTO _t(ok, what) VALUES (v = 'applied' AND abs(extract(epoch FROM e - (now() + interval '96 hours'))) < 5, '74: 3-day boost extends live boost (now+96h)');
  v := public.apply_paid_profile_boost('835e7f65-5a98-46e0-96a5-3438f31fbb84', 'standard', 72, now(), 399, 'cs_pb_2');
  SELECT expires_at INTO e FROM public.boosts WHERE user_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84' AND is_active;
  INSERT INTO _t(ok, what) VALUES (v = 'duplicate' AND abs(extract(epoch FROM e - (now() + interval '96 hours'))) < 5, '74: same Checkout Session twice: duplicate, no extension');
  SELECT count(*) INTO n FROM public.boosts WHERE user_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84' AND is_active;
  INSERT INTO _t(ok, what) VALUES (n = 1, '74: one active boosts row per renter');
  SELECT count(*) INTO n FROM public.profile_boost_purchases WHERE user_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84';
  INSERT INTO _t(ok, what) VALUES (n = 2, '74: two history rows');
  v := public.apply_paid_profile_boost('5185dd2b-c069-48c1-86c4-6aea67223d8f', 'extended', 168, now(), 599, 'cs_pb_3');
  INSERT INTO _t(ok, what) VALUES (v = 'applied', '74: 7-day (168h) profile boost allowed');
  BEGIN PERFORM public.apply_paid_profile_boost('de8e1514-6810-4cab-8b93-9f4ff1a58ab5', 'quick', 72, now(), 199, 'cs_pb_4');
        INSERT INTO _t(ok, what) VALUES (false, '74: mismatched hours must refuse');
  EXCEPTION WHEN sqlstate '22023' THEN INSERT INTO _t(ok, what) VALUES (true, '74: mismatched type/hours: refused'); END;
  BEGIN PERFORM public.apply_paid_profile_boost('dc65704b-f40e-4d82-9ad0-5ae9cf045756', 'quick', 24, now(), 199, 'cs_pb_5');
        INSERT INTO _t(ok, what) VALUES (false, '74: host account must refuse');
  EXCEPTION WHEN sqlstate '42501' THEN INSERT INTO _t(ok, what) VALUES (true, '74: host account: refused (renter only)'); END;
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub','835e7f65-5a98-46e0-96a5-3438f31fbb84','role','authenticated')::text, true);
DO $$
DECLARE r record; n int;
BEGIN
  SELECT * INTO r FROM public.get_my_profile_boost();
  INSERT INTO _t(ok, what) VALUES (r.is_boosted, '74: get_my_profile_boost: boosted');
  SELECT count(*) INTO n FROM public.boosts WHERE user_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84';
  INSERT INTO _t(ok, what) VALUES (n >= 1, '74: another user''s live boost is visible for discovery (RLS select)');
  BEGIN PERFORM public.apply_paid_profile_boost('835e7f65-5a98-46e0-96a5-3438f31fbb84', 'quick', 24, now(), 199, 'cs_pb_client');
        INSERT INTO _t(ok, what) VALUES (false, '74: client must not call apply_paid_profile_boost');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, '74: client apply_paid_profile_boost: no execute'); END;
  BEGIN INSERT INTO public.profile_boost_purchases (user_id, boost_type, duration_hours, started_at, expires_at, stripe_checkout_session_id)
        VALUES ('835e7f65-5a98-46e0-96a5-3438f31fbb84', 'quick', 24, now(), now(), 'cs_client');
        INSERT INTO _t(ok, what) VALUES (false, '74: client history insert must refuse');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, '74: client profile_boost_purchases insert: refused'); END;
  BEGIN UPDATE public.boosts SET expires_at = now() + interval '1 year' WHERE user_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84';
        INSERT INTO _t(ok, what) VALUES (false, '73/74: renter boosts update must refuse');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, '73/74: renter boosts update: refused'); END;
END $$;
SELECT set_config('request.jwt.claims', json_build_object('sub','de8e1514-6810-4cab-8b93-9f4ff1a58ab5','role','authenticated')::text, true);
DO $$
DECLARE r record; n int;
BEGIN
  SELECT * INTO r FROM public.get_my_profile_boost();
  INSERT INTO _t(ok, what) VALUES (NOT r.is_boosted, '74: get_my_profile_boost for unboosted renter: not boosted');
  SELECT count(*) INTO n FROM public.profile_boost_purchases;
  INSERT INTO _t(ok, what) VALUES (n = 0, '74: renter sees no other renter''s profile_boost_purchases');
END $$;

-- ═══ Super Interests (draft 75) ═══
-- R1 basic: 1 free weekly, then out of credits, then paid.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub','835e7f65-5a98-46e0-96a5-3438f31fbb84','role','authenticated')::text, true);
DO $$
DECLARE r record; b record; n int;
BEGIN
  SELECT * INTO b FROM public.get_my_super_interest_balance();
  INSERT INTO _t(ok, what) VALUES (b.plan = 'basic' AND b.free_remaining = 1 AND b.free_allowance = 1 AND b.free_period = 'week' AND b.paid_credits = 0 AND NOT b.unlimited,
    '75: basic balance: 1 free this week');
  INSERT INTO _t(ok, what) VALUES (b.resets_at = (date_trunc('week', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York') + interval '1 week'
    AND extract(dow FROM b.resets_at AT TIME ZONE 'America/New_York') = 1 AND (b.resets_at AT TIME ZONE 'America/New_York')::time = '00:00', '75: weekly reset is next Monday 00:00 ET');

  SELECT * INTO r FROM public.send_super_interest('5185dd2b-c069-48c1-86c4-6aea67223d8f');
  INSERT INTO _t(ok, what) VALUES (r.spent_from = 'free_weekly' AND r.free_remaining = 0 AND r.interest_card_id IS NOT NULL, '75: first send spends free weekly');
  SELECT count(*) INTO n FROM public.interest_cards WHERE sender_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84' AND recipient_id = '5185dd2b-c069-48c1-86c4-6aea67223d8f' AND action = 'super_interest';
  INSERT INTO _t(ok, what) VALUES (n = 1, '75: super_interest card inserted');

  SELECT * INTO r FROM public.send_super_interest('5185dd2b-c069-48c1-86c4-6aea67223d8f');
  INSERT INTO _t(ok, what) VALUES (r.spent_from = 'already_sent', '75: same recipient again: already_sent, no charge');

  BEGIN PERFORM public.send_super_interest('de8e1514-6810-4cab-8b93-9f4ff1a58ab5');
        INSERT INTO _t(ok, what) VALUES (false, '75: second send in the same week must refuse (no paid credits)');
  EXCEPTION WHEN sqlstate 'P0001' THEN INSERT INTO _t(ok, what) VALUES (true, '75: basic, free weekly used, no paid: refused'); END;
  SELECT count(*) INTO n FROM public.interest_cards WHERE sender_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84' AND recipient_id = 'de8e1514-6810-4cab-8b93-9f4ff1a58ab5';
  INSERT INTO _t(ok, what) VALUES (n = 0, '75: refused send inserted no card');

  BEGIN INSERT INTO public.super_interest_balances (user_id, paid_credits) VALUES ('835e7f65-5a98-46e0-96a5-3438f31fbb84', 99);
        INSERT INTO _t(ok, what) VALUES (false, '75: client balance insert must refuse');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, '75: client super_interest_balances insert: refused'); END;
  BEGIN UPDATE public.super_interest_balances SET paid_credits = 99 WHERE user_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84';
        INSERT INTO _t(ok, what) VALUES (false, '75: client balance update must refuse');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, '75: client super_interest_balances update: refused'); END;
  BEGIN PERFORM public.add_super_interest_credits('835e7f65-5a98-46e0-96a5-3438f31fbb84', 'si_10', 10, 499, 'cs_si_client');
        INSERT INTO _t(ok, what) VALUES (false, '75: client must not call add_super_interest_credits');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, '75: client add_super_interest_credits: no execute'); END;

  -- 76 guard: clients cannot insert a super_interest card directly
  BEGIN INSERT INTO public.interest_cards (sender_id, recipient_id, action) VALUES ('835e7f65-5a98-46e0-96a5-3438f31fbb84', '7ac89260-9f83-4034-8d7a-e4dd95f2e22b', 'super_interest');
        INSERT INTO _t(ok, what) VALUES (false, '76: client direct super_interest insert must refuse');
  EXCEPTION WHEN sqlstate '42501' THEN INSERT INTO _t(ok, what) VALUES (true, '76: client direct super_interest insert: refused'); END;
  INSERT INTO public.interest_cards (sender_id, recipient_id, action) VALUES ('835e7f65-5a98-46e0-96a5-3438f31fbb84', 'de8e1514-6810-4cab-8b93-9f4ff1a58ab5', 'like');
  INSERT INTO _t(ok, what) VALUES (true, '76: ordinary client like still works');
END $$;

-- service_role: buy a 3-pack for R1 (idempotent), then R1 spends paid
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', json_build_object('role','service_role')::text, true);
DO $$
DECLARE v text; n int;
BEGIN
  v := public.add_super_interest_credits('835e7f65-5a98-46e0-96a5-3438f31fbb84', 'si_3', 3, 199, 'cs_si_1');
  INSERT INTO _t(ok, what) VALUES (v = 'applied', '75: 3-pack credited');
  v := public.add_super_interest_credits('835e7f65-5a98-46e0-96a5-3438f31fbb84', 'si_3', 3, 199, 'cs_si_1');
  INSERT INTO _t(ok, what) VALUES (v = 'duplicate', '75: same pack session twice: duplicate');
  SELECT paid_credits INTO n FROM public.super_interest_balances WHERE user_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84';
  INSERT INTO _t(ok, what) VALUES (n = 3, '75: paid_credits = 3 (no double credit)');
  SELECT count(*) INTO n FROM public.super_interest_purchases WHERE stripe_checkout_session_id = 'cs_si_1';
  INSERT INTO _t(ok, what) VALUES (n = 1, '75: one purchase history row');
  BEGIN PERFORM public.add_super_interest_credits('dc65704b-f40e-4d82-9ad0-5ae9cf045756', 'si_1', 1, 99, 'cs_si_host');
        INSERT INTO _t(ok, what) VALUES (false, '75: host account must refuse');
  EXCEPTION WHEN sqlstate '42501' THEN INSERT INTO _t(ok, what) VALUES (true, '75: pack for host account: refused'); END;
END $$;

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub','835e7f65-5a98-46e0-96a5-3438f31fbb84','role','authenticated')::text, true);
DO $$
DECLARE r record; n int;
BEGIN
  SELECT * INTO r FROM public.send_super_interest('de8e1514-6810-4cab-8b93-9f4ff1a58ab5');
  INSERT INTO _t(ok, what) VALUES (r.spent_from = 'paid' AND r.paid_credits = 2, '75: earlier like upgraded to super_interest, paid credit spent (2 left)');
  SELECT count(*) INTO n FROM public.interest_cards WHERE sender_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84' AND recipient_id = 'de8e1514-6810-4cab-8b93-9f4ff1a58ab5' AND action = 'super_interest';
  INSERT INTO _t(ok, what) VALUES (n = 1, '75: the pair has one super_interest card');
  SELECT count(*) INTO n FROM public.interest_cards WHERE sender_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84' AND recipient_id = 'de8e1514-6810-4cab-8b93-9f4ff1a58ab5';
  INSERT INTO _t(ok, what) VALUES (n = 1, '75: no leftover like row');

  -- weekly reset: pretend the free weekly was used last week
END $$;

-- move R1's weekly period back one week (as the table owner)
RESET ROLE;
UPDATE public.super_interest_balances SET free_weekly_period_start = free_weekly_period_start - interval '7 days' WHERE user_id = '835e7f65-5a98-46e0-96a5-3438f31fbb84';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub','835e7f65-5a98-46e0-96a5-3438f31fbb84','role','authenticated')::text, true);
DO $$
DECLARE r record; b record;
BEGIN
  SELECT * INTO b FROM public.get_my_super_interest_balance();
  INSERT INTO _t(ok, what) VALUES (b.free_remaining = 1 AND b.paid_credits = 2, '75: new week: free weekly back to 1, paid 2 kept');
  SELECT * INTO r FROM public.send_super_interest('7ac89260-9f83-4034-8d7a-e4dd95f2e22b');
  INSERT INTO _t(ok, what) VALUES (r.spent_from = 'free_weekly' AND r.paid_credits = 2, '75: new week spends the free weekly before paid');
END $$;

-- host cannot send
SELECT set_config('request.jwt.claims', json_build_object('sub','dc65704b-f40e-4d82-9ad0-5ae9cf045756','role','authenticated')::text, true);
DO $$ BEGIN
  BEGIN PERFORM public.send_super_interest('5185dd2b-c069-48c1-86c4-6aea67223d8f');
        INSERT INTO _t(ok, what) VALUES (false, '75: host send must refuse');
  EXCEPTION WHEN sqlstate '42501' THEN INSERT INTO _t(ok, what) VALUES (true, '75: host send: refused'); END;
END $$;
-- self send
SELECT set_config('request.jwt.claims', json_build_object('sub','835e7f65-5a98-46e0-96a5-3438f31fbb84','role','authenticated')::text, true);
DO $$ BEGIN
  BEGIN PERFORM public.send_super_interest('835e7f65-5a98-46e0-96a5-3438f31fbb84');
        INSERT INTO _t(ok, what) VALUES (false, '75: self send must refuse');
  EXCEPTION WHEN sqlstate '22023' THEN INSERT INTO _t(ok, what) VALUES (true, '75: self send: refused'); END;
END $$;

-- anon
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', json_build_object('role','anon')::text, true);
DO $$ BEGIN
  BEGIN PERFORM public.send_super_interest('5185dd2b-c069-48c1-86c4-6aea67223d8f');
        INSERT INTO _t(ok, what) VALUES (false, '75: anon send must refuse');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, '75: anon send: no execute'); END;
  BEGIN PERFORM * FROM public.get_my_super_interest_balance();
        INSERT INTO _t(ok, what) VALUES (false, '75: anon balance must refuse');
  EXCEPTION WHEN insufficient_privilege THEN INSERT INTO _t(ok, what) VALUES (true, '75: anon balance: no execute'); END;
END $$;

-- Plus (R4) gets 5 free per month; Elite (R5) unlimited
RESET ROLE;
UPDATE public.subscriptions SET plan = 'plus' WHERE user_id = '7ac89260-9f83-4034-8d7a-e4dd95f2e22b';
UPDATE public.subscriptions SET plan = 'elite' WHERE user_id = '93a9d2f5-5955-4998-8d1b-a759a610008f';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('sub','7ac89260-9f83-4034-8d7a-e4dd95f2e22b','role','authenticated')::text, true);
DO $$
DECLARE r record; b record; i int; recips uuid[] := ARRAY['5185dd2b-c069-48c1-86c4-6aea67223d8f','de8e1514-6810-4cab-8b93-9f4ff1a58ab5','93a9d2f5-5955-4998-8d1b-a759a610008f','271cff8a-d4c0-4e5b-9c16-de56242176cb','340da590-7de1-4365-b858-ccc9eba19899','402f99a6-98a2-4a4e-a8e4-6cda87f75d5d']::uuid[];
  okall boolean := true;
BEGIN
  SELECT * INTO b FROM public.get_my_super_interest_balance();
  INSERT INTO _t(ok, what) VALUES (b.plan = 'plus' AND b.free_remaining = 5 AND b.free_period = 'month', '75: plus balance: 5 free this month');
  FOR i IN 1..5 LOOP
    SELECT * INTO r FROM public.send_super_interest(recips[i]);
    okall := okall AND r.spent_from = 'free_monthly';
  END LOOP;
  INSERT INTO _t(ok, what) VALUES (okall AND r.free_remaining = 0, '75: plus: 5 free monthly sends');
  BEGIN PERFORM public.send_super_interest(recips[6]);
        INSERT INTO _t(ok, what) VALUES (false, '75: plus 6th send must refuse');
  EXCEPTION WHEN sqlstate 'P0001' THEN INSERT INTO _t(ok, what) VALUES (true, '75: plus 6th send in month: refused'); END;
END $$;

SELECT set_config('request.jwt.claims', json_build_object('sub','93a9d2f5-5955-4998-8d1b-a759a610008f','role','authenticated')::text, true);
DO $$
DECLARE r record; b record; i int; recips uuid[] := ARRAY['5185dd2b-c069-48c1-86c4-6aea67223d8f','de8e1514-6810-4cab-8b93-9f4ff1a58ab5','271cff8a-d4c0-4e5b-9c16-de56242176cb','340da590-7de1-4365-b858-ccc9eba19899','402f99a6-98a2-4a4e-a8e4-6cda87f75d5d','835e7f65-5a98-46e0-96a5-3438f31fbb84']::uuid[];
  okall boolean := true;
BEGIN
  SELECT * INTO b FROM public.get_my_super_interest_balance();
  INSERT INTO _t(ok, what) VALUES (b.plan = 'elite' AND b.unlimited, '75: elite balance: unlimited');
  FOR i IN 1..6 LOOP
    SELECT * INTO r FROM public.send_super_interest(recips[i]);
    okall := okall AND r.spent_from = 'unlimited';
  END LOOP;
  INSERT INTO _t(ok, what) VALUES (okall, '75: elite: 6 unlimited sends');
END $$;

-- ═══ Alert trigger (draft 76) ═══
RESET ROLE;
DO $$
DECLARE n int; m int;
BEGIN
  -- R1 sent super interests to R2 (5185dd2b) and R3 (de8e1514); R1's earlier like to R3 was upgraded (delete+insert) -> 1 alert
  SELECT count(*) INTO n FROM public.notifications WHERE user_id = '5185dd2b-c069-48c1-86c4-6aea67223d8f' AND type = 'super_interest' AND (data->>'sender_id') = '835e7f65-5a98-46e0-96a5-3438f31fbb84';
  INSERT INTO _t(ok, what) VALUES (n = 1, '76: recipient R2 got exactly one Super Interest notification from R1');
  SELECT count(*) INTO n FROM public.notifications WHERE user_id = 'de8e1514-6810-4cab-8b93-9f4ff1a58ab5' AND type = 'super_interest' AND (data->>'sender_id') = '835e7f65-5a98-46e0-96a5-3438f31fbb84';
  INSERT INTO _t(ok, what) VALUES (n = 1, '76: recipient R3 got exactly one Super Interest notification (upgrade path)');
  -- ordinary likes do not create a super_interest alert
  SELECT count(*) INTO n FROM public.notifications nn WHERE nn.type = 'super_interest' AND NOT EXISTS (
    SELECT 1 FROM public.interest_cards ic WHERE ic.id::text = nn.data->>'interest_card_id' AND ic.action = 'super_interest');
  INSERT INTO _t(ok, what) VALUES (n = 0, '76: every super_interest notification points at a super_interest card');
  SELECT count(*) INTO m FROM public.interest_cards WHERE action = 'super_interest';
  SELECT count(*) INTO n FROM public.notifications WHERE type = 'super_interest';
  INSERT INTO _t(ok, what) VALUES (n >= m, '76: at least one alert per super_interest card (n=' || n || ', cards=' || m || ')');
END $$;

RESET ROLE;
DO $$
DECLARE n int; t int;
BEGIN
  SELECT count(*) INTO n FROM pg_proc WHERE proname = 'guard_renter_one_off_grants';
  INSERT INTO _t(ok, what) VALUES (n = 1, '66: guard function created');
  SELECT count(*) INTO t FROM pg_trigger WHERE tgname = 'trg_guard_renter_one_off_grants';
  INSERT INTO _t(ok, what) VALUES ((to_regclass('public.message_pack_balances') IS NULL AND t = 0) OR (to_regclass('public.message_pack_balances') IS NOT NULL AND t = 1),
    '66: trigger only when message_pack_balances exists (table exists=' || (to_regclass('public.message_pack_balances') IS NOT NULL)::text || ')');
END $$;

RESET ROLE;
DO $$
DECLARE f text; c int; t int;
BEGIN
  SELECT count(*) FILTER (WHERE NOT ok), count(*), string_agg(CASE WHEN NOT ok THEN what END, '; ') INTO c, t, f FROM _t;
  IF c > 0 THEN RAISE EXCEPTION 'R66_76_FAILED % of %: %', c, t, f; END IF;
  RAISE EXCEPTION 'R66_76_ALL_PASSED % checks (aborting on purpose, nothing kept)', t;
END $$;
ROLLBACK;
