-- Always-aborting live test for draft 95 (hosts invite whole groups). Inlines draft 91 (invite to apply, copy in
-- 91_invite_to_apply.ref.sql) first, since 95 depends on it. Success = FIX95_ALL_PASSED. Nothing is kept.
BEGIN;
\i fixlist_test_prelude.sql
CREATE OR REPLACE FUNCTION pg_temp.try(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN EXECUTE p_sql; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN 'ERR:' || SQLSTATE || ':' || left(SQLERRM, 90); END $$;
GRANT EXECUTE ON FUNCTION pg_temp.try(text) TO authenticated;
CREATE TEMP TABLE _v (k text PRIMARY KEY, v jsonb) ON COMMIT DROP;
GRANT ALL ON _v TO authenticated;
\i 91_invite_to_apply.ref.sql
\i 95_host_group_invites.sql
-- fixtures: open group g (admin a, member c), private group p (admin a), listing l of host h (starter plan), d blocks h
INSERT INTO _ids VALUES ('g', gen_random_uuid()), ('p', gen_random_uuid()), ('l', gen_random_uuid()), ('g2', gen_random_uuid());
INSERT INTO public.groups (id, name, city, created_by, max_members, is_discoverable, type) VALUES
  (pg_temp.uid('g'), 'zzfix95 open', 'Zz95', pg_temp.uid('a'), 4, true, 'roommate'),
  (pg_temp.uid('p'), 'zzfix95 private', 'Zz95', pg_temp.uid('a'), 4, false, 'roommate'),
  (pg_temp.uid('g2'), 'zzfix95 blocked', 'Zz95', pg_temp.uid('d'), 4, true, 'roommate');
INSERT INTO public.group_members (group_id, user_id, role, status) VALUES
  (pg_temp.uid('g'), pg_temp.uid('a'), 'admin', 'active'), (pg_temp.uid('g'), pg_temp.uid('c'), 'member', 'active'),
  (pg_temp.uid('p'), pg_temp.uid('a'), 'admin', 'active'), (pg_temp.uid('g2'), pg_temp.uid('d'), 'admin', 'active');
INSERT INTO public.listings (id, title, host_id, address, city, state, rent, bedrooms, is_active)
  VALUES (pg_temp.uid('l'), 'zzfix95 listing', pg_temp.uid('h'), '95 Zz St', 'Zz95', 'NY', 3000, 3, true);
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (pg_temp.uid('d'), pg_temp.uid('h'));
UPDATE public.users SET host_plan = 'none' WHERE id = pg_temp.uid('h');

SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try(format('select public.send_host_group_invite(%L, %L, null)', pg_temp.uid('g'), pg_temp.uid('l'))) LIKE 'ERR:%paid host plans%', 'T1 no-plan host gets the upsell');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
UPDATE public.users SET host_plan = 'starter' WHERE id = pg_temp.uid('h');

SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r jsonb; BEGIN
  r := public.send_host_group_invite(pg_temp.uid('g'), pg_temp.uid('l'), 'Come see it! call 212-555-0199 or me@x.com');
  INSERT INTO _v VALUES ('inv', r);
  PERFORM pg_temp.ok(r->>'status' = 'sent' AND (r->>'remaining')::int = 9 AND (r->>'monthly_limit')::int = 10, 'T2 starter host sends a group invite; 9 of 10 left');
  PERFORM pg_temp.ok(r->>'note' NOT LIKE '%555%' AND r->>'note' NOT LIKE '%@%', 'T3 contact info scrubbed from the note');
  PERFORM pg_temp.ok(pg_temp.try(format('select public.send_host_group_invite(%L, %L, null)', pg_temp.uid('g'), pg_temp.uid('l'))) LIKE 'ERR:%already has a pending%', 'T4 no duplicate pending invite');
  PERFORM pg_temp.ok(pg_temp.try(format('select public.send_host_group_invite(%L, %L, null)', pg_temp.uid('p'), pg_temp.uid('l'))) LIKE 'ERR:%not open to invites%', 'T5 private group cannot be invited');
  PERFORM pg_temp.ok(pg_temp.try(format('select public.send_host_group_invite(%L, %L, null)', pg_temp.uid('g2'), pg_temp.uid('l'))) LIKE 'ERR:%not open to invites%', 'T6 group with a member who blocked the host cannot be invited');
  PERFORM pg_temp.ok((SELECT count(*) FROM public.list_my_host_group_invites() x WHERE x.direction = 'sent' AND x.status = 'sent') = 1, 'T7 host sees it as sent');
  PERFORM pg_temp.ok(pg_temp.try('select count(*) from public.host_group_invites') LIKE 'ERR:42501%', 'T8 no direct table access');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT count(*) FROM public.notifications n WHERE n.user_id = pg_temp.uid('a') AND n.type = 'host_group_invite') = 1
    AND (SELECT count(*) FROM public.notifications n WHERE n.user_id = pg_temp.uid('c') AND n.type = 'host_group_invite') = 0, 'T9 only the active admin is notified');
  PERFORM pg_temp.ok(private.host_invites_used_month(pg_temp.uid('h')) = 1, 'T10 shared monthly count = 1');
END $$;

SELECT pg_temp.as_user('c'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT bool_and(NOT x.can_respond) FROM public.list_my_host_group_invites() x WHERE x.direction = 'received') AND (SELECT count(*) FROM public.list_my_host_group_invites()) = 1, 'T11 member c sees the invite but cannot answer');
  PERFORM pg_temp.ok(pg_temp.try(format('select public.respond_to_host_group_invite(%L, true)', (SELECT (v->>'id') FROM _v WHERE k = 'inv'))) LIKE 'ERR:%no longer available%', 'T12 member c cannot accept');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r jsonb; BEGIN
  PERFORM pg_temp.ok((SELECT bool_and(x.can_respond) FROM public.list_my_host_group_invites() x WHERE x.direction = 'received'), 'T13 admin a can answer');
  r := public.respond_to_host_group_invite((SELECT (x.v->>'id')::uuid FROM _v x WHERE x.k = 'inv'), true);
  INSERT INTO _v VALUES ('acc', r);
  PERFORM pg_temp.ok(r->>'status' = 'accepted' AND r->>'inquiry_group_id' IS NOT NULL, 'T14 admin a accepts; an inquiry group is created');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ DECLARE q uuid := (SELECT (v->>'inquiry_group_id')::uuid FROM _v WHERE k = 'acc'); BEGIN
  PERFORM pg_temp.ok((SELECT g.type = 'listing_inquiry' AND g.inquiry_status = 'accepted' AND g.address_revealed AND g.source_group_id = pg_temp.uid('g') AND g.host_id = pg_temp.uid('h') FROM public.groups g WHERE g.id = q), 'T15 inquiry group: accepted, address revealed, linked to the group and host');
  PERFORM pg_temp.ok((SELECT count(*) FROM public.group_members m WHERE m.group_id = q AND m.status = 'active') = 3
    AND EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = q AND m.user_id = pg_temp.uid('h') AND m.is_host), 'T16 members a, c and host h are in it');
  PERFORM pg_temp.ok((SELECT count(*) FROM public.notifications n WHERE n.user_id = pg_temp.uid('h') AND n.type = 'host_group_invite_accepted') = 1, 'T17 host notified of the accept');
END $$;
SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try(format('select public.send_host_group_invite(%L, %L, null)', pg_temp.uid('g'), pg_temp.uid('l'))) LIKE 'ERR:%already accepted%', 'T18 cannot re-invite after accept');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

-- silent decline + cap: second listing, decline, host still sees "sent"; cap at 1 used of a 1-cap via 10 used
INSERT INTO _ids VALUES ('l2', gen_random_uuid());
INSERT INTO public.listings (id, title, host_id, address, city, state, rent, bedrooms, is_active)
  VALUES (pg_temp.uid('l2'), 'zzfix95 listing 2', pg_temp.uid('h'), '96 Zz St', 'Zz95', 'NY', 3100, 3, true);
SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ BEGIN INSERT INTO _v VALUES ('inv2', public.send_host_group_invite(pg_temp.uid('g'), pg_temp.uid('l2'), null)); END $$;
RESET ROLE; SELECT pg_temp.as_setup();
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok((public.respond_to_host_group_invite((SELECT (v->>'id')::uuid FROM _v WHERE k = 'inv2'), false))->>'status' = 'declined', 'T19 admin declines the second invite');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT x.status FROM public.list_my_host_group_invites() x WHERE x.id = (SELECT (v->>'id')::uuid FROM _v WHERE k = 'inv2')) = 'sent', 'T20 silent decline: host still sees sent');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
INSERT INTO public.host_invites (host_id, renter_id, listing_id, status)
SELECT pg_temp.uid('h'), pg_temp.uid(k), pg_temp.uid('l'), 'declined' FROM unnest(ARRAY['a','b','c','d','a','b','c','d']) k;
SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try(format('select public.send_host_group_invite(%L, %L, null)', pg_temp.uid('g'), pg_temp.uid('l2'))) LIKE 'ERR:%used all 10%', 'T21 renter + group invites share the 10/month cap');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

-- draft 95b: renter invites + group invites share one cap in send_invite / get_my_invite_quota too
\i 95b_invite_quota_counts_groups.sql
SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try(format('select public.send_invite(%L, %L, null)', pg_temp.uid('b'), pg_temp.uid('l'))) LIKE 'ERR:%used all 10%', 'T22 (95b) renter invite is refused when group invites used up the cap');
  PERFORM pg_temp.ok((SELECT (public.get_my_invite_quota())->>'used') = '10' AND (SELECT (public.get_my_invite_quota())->>'remaining') = '0', 'T23 (95b) quota shows 10 used / 0 left');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
\i 95b_invite_quota_counts_groups.rollback.sql
DO $$ BEGIN
  PERFORM pg_temp.ok(position('host_invites_used_month' in pg_get_functiondef('public.send_invite(uuid,uuid,text)'::regprocedure)) = 0
    AND position('host_invites_used_month' in pg_get_functiondef('public.get_my_invite_quota()'::regprocedure)) = 0, 'R0 95b rollback restores the draft 91 bodies');
END $$;

\i 95_host_group_invites.rollback.sql
DO $$ BEGIN
  PERFORM pg_temp.ok(to_regclass('public.host_group_invites') IS NULL AND to_regprocedure('public.send_host_group_invite(uuid,uuid,text)') IS NULL
    AND NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-host-group-invites'), 'R1 rollback drops table, RPCs and cron job');
END $$;

DO $$ DECLARE f int; msg text; BEGIN
  SELECT count(*) FILTER (WHERE NOT ok) INTO f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY n) INTO msg FROM _t;
  RAISE EXCEPTION '%', CASE WHEN f = 0 THEN 'FIX95_ALL_PASSED ' ELSE 'FIX95_FAILED ' || f || ' ' END || (SELECT count(*) FROM _t) || E' checks\n' || msg;
END $$;
