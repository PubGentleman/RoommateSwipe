-- Always-aborting live test for draft 91 (Invite to apply). Ends with RAISE EXCEPTION: nothing is kept.
-- Success = the error text starts with INVITE91_ALL_PASSED. Compose with fixlist_compose_test.py, run through execute_sql.
BEGIN;
\i fixlist_test_prelude.sql
INSERT INTO _ids VALUES ('l1', gen_random_uuid()), ('l2', gen_random_uuid()), ('l3', gen_random_uuid());

\i 91_invite_to_apply.sql

-- fixtures (setup role): h = paid host (starter), listing l1 active, l2 paused, l3 owned by renter a
UPDATE public.users SET host_plan = 'starter' WHERE id = pg_temp.uid('h');
INSERT INTO public.listings (id, host_id, title, neighborhood, rent, is_active, is_paused, is_rented)
VALUES (pg_temp.uid('l1'), pg_temp.uid('h'), 'Sunny room', 'Greenpoint', 1500, true, false, false),
       (pg_temp.uid('l2'), pg_temp.uid('h'), 'Paused room', 'Bushwick', 1200, true, true, false),
       (pg_temp.uid('l3'), pg_temp.uid('a'), 'Not a host listing', 'Astoria', 1100, true, false, false);

-- host h sends
SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r jsonb; q jsonb; BEGIN
  q := public.get_my_invite_quota();
  PERFORM pg_temp.ok((q->>'paid')::boolean AND (q->>'monthly_limit')::int = 10 AND (q->>'remaining')::int = 10, 'Q1 starter host: paid, 10 a month, 10 left');
  PERFORM pg_temp.ok(jsonb_array_length(q->'listings') = 1 AND q->'listings'->0->>'id' = pg_temp.uid('l1')::text, 'Q2 quota lists only the active listing');
  r := public.send_invite(pg_temp.uid('a'), pg_temp.uid('l1'), 'Hi! Call me at 917 555 0142 or email me@example.com. Loved your profile.');
  PERFORM pg_temp.ok(r->>'status' = 'sent' AND (r->>'remaining')::int = 9, 'S1 paid host sends an invite, 9 left');
  PERFORM pg_temp.ok(r->>'note' NOT LIKE '%917%' AND r->>'note' NOT LIKE '%example.com%' AND r->>'note' LIKE '%Loved your profile.%', 'S2 note: phone and email removed, text kept');
  BEGIN PERFORM public.send_invite(pg_temp.uid('a'), pg_temp.uid('l1'), NULL); PERFORM pg_temp.ok(false, 'S3 duplicate');
  EXCEPTION WHEN raise_exception THEN PERFORM pg_temp.ok(SQLERRM LIKE '%already invited%', 'S3 duplicate pending invite refused'); END;
  BEGIN PERFORM public.send_invite(pg_temp.uid('b'), pg_temp.uid('l2'), NULL); PERFORM pg_temp.ok(false, 'S4 paused listing');
  EXCEPTION WHEN sqlstate '22023' THEN PERFORM pg_temp.ok(true, 'S4 paused listing refused'); END;
  BEGIN PERFORM public.send_invite(pg_temp.uid('b'), pg_temp.uid('l3'), NULL); PERFORM pg_temp.ok(false, 'S5 other owner listing');
  EXCEPTION WHEN sqlstate '22023' THEN PERFORM pg_temp.ok(true, 'S5 listing not owned by the host refused'); END;
  BEGIN PERFORM public.send_invite(pg_temp.uid('b'), pg_temp.uid('l1'), repeat('x', 301)); PERFORM pg_temp.ok(false, 'S6 long note');
  EXCEPTION WHEN sqlstate '22023' THEN PERFORM pg_temp.ok(true, 'S6 note over 300 characters refused'); END;
  BEGIN SELECT count(*) FROM public.host_invites; PERFORM pg_temp.ok(false, 'S7 direct table read');
  EXCEPTION WHEN insufficient_privilege THEN PERFORM pg_temp.ok(true, 'S7 no direct read of host_invites'); END;
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

SELECT pg_temp.ok(EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = pg_temp.uid('a') AND n.type = 'host_invite'
        AND n.body = 'A host invited you to apply to their room in Greenpoint, $1,500'), 'N1 renter notified: "A host invited you to apply to their room in Greenpoint, $1,500"');

-- renter a: not a host, sees the invite
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ DECLARE n int; v_id uuid; r jsonb; BEGIN
  BEGIN PERFORM public.send_invite(pg_temp.uid('b'), pg_temp.uid('l1'), NULL); PERFORM pg_temp.ok(false, 'R0 renter sends');
  EXCEPTION WHEN sqlstate '42501' THEN PERFORM pg_temp.ok(true, 'R0 a renter cannot send invites'); END;
  SELECT count(*) INTO n FROM public.list_my_invites() WHERE direction = 'received' AND status = 'pending';
  PERFORM pg_temp.ok(n = 1, 'R1 renter sees 1 pending invite');
  SELECT id INTO v_id FROM public.list_my_invites() WHERE direction = 'received' LIMIT 1;
  PERFORM public.set_my_invite_preference(false);
  PERFORM pg_temp.ok(public.get_my_invite_preference() = false, 'R2 renter turns invites off');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

-- host h: opted-out renter, blocks, cap, free plan
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (pg_temp.uid('c'), pg_temp.uid('h'));
SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ DECLARE i int; r jsonb; n int; BEGIN
  BEGIN PERFORM public.send_invite(pg_temp.uid('a'), pg_temp.uid('l1'), NULL); PERFORM pg_temp.ok(false, 'S8 opted out');
  EXCEPTION WHEN raise_exception THEN PERFORM pg_temp.ok(SQLERRM LIKE '%not accepting invites%', 'S8 renter opted out: refused'); END;
  BEGIN PERFORM public.send_invite(pg_temp.uid('c'), pg_temp.uid('l1'), NULL); PERFORM pg_temp.ok(false, 'S9 blocked');
  EXCEPTION WHEN sqlstate '42501' THEN PERFORM pg_temp.ok(true, 'S9 blocked (either way): refused'); END;
  r := public.send_invite(pg_temp.uid('b'), pg_temp.uid('l1'), NULL);
  PERFORM pg_temp.ok((r->>'remaining')::int = 8, 'S10 second renter invited, 8 left');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

-- renter b accepts
SELECT pg_temp.as_user('b'); SET LOCAL ROLE authenticated;
DO $$ DECLARE v_id uuid; r jsonb; BEGIN
  SELECT id INTO v_id FROM public.list_my_invites() WHERE direction = 'received' LIMIT 1;
  r := public.respond_to_host_invite(v_id, true);
  PERFORM pg_temp.ok(r->>'status' = 'accepted' AND r->>'match_id' IS NOT NULL, 'A1 renter accepts: match created');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM public.matches m WHERE m.status = 'matched' AND pg_temp.uid('h') IN (m.user_id_1, m.user_id_2) AND pg_temp.uid('b') IN (m.user_id_1, m.user_id_2)), 'A2 match row exists (host + renter)');
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = pg_temp.uid('h') AND n.type = 'host_invite_accepted'), 'A3 host notified of the accept');

-- renter a declines (silent)
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ DECLARE v_id uuid; r jsonb; BEGIN
  SELECT id INTO v_id FROM public.list_my_invites() WHERE direction = 'received' LIMIT 1;
  r := public.respond_to_host_invite(v_id, false);
  PERFORM pg_temp.ok(r->>'status' = 'declined', 'D1 renter declines');
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.list_my_invites() WHERE direction = 'received'), 'D2 declined invite leaves the renter list');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = pg_temp.uid('h') AND n.type <> 'host_invite_accepted' AND n.created_at > now() - interval '1 minute'), 'D3 host gets no notification about the decline');

SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ DECLARE n int; BEGIN
  SELECT count(*) INTO n FROM public.list_my_invites() WHERE direction = 'sent' AND status = 'sent';
  PERFORM pg_temp.ok(n = 1, 'D4 host sees the declined invite as "sent"');
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM public.list_my_invites() WHERE direction = 'sent' AND status = 'accepted' AND match_id IS NOT NULL), 'D5 host sees the accepted invite with its match');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

-- expiry
UPDATE public.host_invites SET expires_at = now() - interval '1 minute' WHERE status = 'pending';
INSERT INTO public.host_invites (host_id, renter_id, listing_id, expires_at) VALUES (pg_temp.uid('h'), pg_temp.uid('d'), pg_temp.uid('l1'), now() - interval '1 hour');
SELECT pg_temp.as_user('d'); SET LOCAL ROLE authenticated;
DO $$ DECLARE v_id uuid; BEGIN
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.list_my_invites() WHERE direction = 'received'), 'E1 expired invite hidden from the renter (checked at read time)');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
SELECT pg_temp.ok(NOT EXISTS (SELECT 1 FROM public.host_invites WHERE status = 'pending' AND expires_at <= now()), 'E2 expired invites marked expired');
SELECT pg_temp.ok(EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-host-invites'), 'E3 hourly expiry job scheduled');

-- free host
UPDATE public.users SET host_plan = 'none' WHERE id = pg_temp.uid('h');
SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ DECLARE q jsonb; BEGIN
  q := public.get_my_invite_quota();
  PERFORM pg_temp.ok(NOT (q->>'paid')::boolean AND (q->>'monthly_limit')::int = 0, 'F1 host with no plan: not paid, 0 invites');
  BEGIN PERFORM public.send_invite(pg_temp.uid('d'), pg_temp.uid('l1'), NULL); PERFORM pg_temp.ok(false, 'F2 free host');
  EXCEPTION WHEN raise_exception THEN PERFORM pg_temp.ok(SQLERRM LIKE '%paid host plans%', 'F2 host with no plan refused (upsell)'); END;
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

-- pro / business caps
UPDATE public.users SET host_plan = 'pro' WHERE id = pg_temp.uid('h');
SELECT pg_temp.ok(private.host_invite_quota(pg_temp.uid('h')) = 30, 'C1 pro: 30 a month');
UPDATE public.users SET host_plan = 'business' WHERE id = pg_temp.uid('h');
SELECT pg_temp.ok(private.host_invite_quota(pg_temp.uid('h')) = -1, 'C2 business: unlimited');
UPDATE public.users SET host_plan = 'starter' WHERE id = pg_temp.uid('h');

-- monthly cap reached (starter 10): fill with setup rows this month
INSERT INTO public.host_invites (host_id, renter_id, listing_id, status)
SELECT pg_temp.uid('h'), pg_temp.uid('d'), pg_temp.uid('l2'), 'expired' FROM generate_series(1, 10);
SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN PERFORM public.send_invite(pg_temp.uid('d'), pg_temp.uid('l1'), NULL); PERFORM pg_temp.ok(false, 'C3 cap');
  EXCEPTION WHEN raise_exception THEN PERFORM pg_temp.ok(SQLERRM LIKE '%used all 10 invites%', 'C3 starter at 10 this month: refused'); END;
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

\i 91_invite_to_apply.rollback.sql
SELECT pg_temp.ok(to_regclass('public.host_invites') IS NULL AND to_regprocedure('public.send_invite(uuid,uuid,text)') IS NULL
  AND NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-host-invites'), 'RB1 rollback removes tables, RPCs and job');

DO $$ DECLARE n int; f int; msg text; BEGIN
  SELECT count(*), count(*) FILTER (WHERE NOT ok) INTO n, f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY _t.n) INTO msg FROM _t;
  IF f = 0 THEN RAISE EXCEPTION 'INVITE91_ALL_PASSED % checks%', n, E'\n' || msg;
  ELSE RAISE EXCEPTION 'INVITE91_FAILED % of % %', f, n, E'\n' || msg; END IF;
END $$;
ROLLBACK;
