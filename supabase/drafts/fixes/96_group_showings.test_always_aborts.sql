-- Always-aborting live test for draft 96 (group showing booking). Success = FIX96_ALL_PASSED. Nothing is kept.
BEGIN;
\i fixlist_test_prelude.sql
CREATE OR REPLACE FUNCTION pg_temp.try(p_sql text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN EXECUTE p_sql; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN 'ERR:' || SQLSTATE || ':' || left(SQLERRM, 90); END $$;
GRANT EXECUTE ON FUNCTION pg_temp.try(text) TO authenticated;
CREATE TEMP TABLE _v (k text PRIMARY KEY, v jsonb) ON COMMIT DROP;
GRANT ALL ON _v TO authenticated;
\i 96_group_showings.sql
INSERT INTO _ids VALUES ('g', gen_random_uuid()), ('l', gen_random_uuid()), ('l2', gen_random_uuid());
INSERT INTO public.groups (id, name, city, created_by, max_members, is_discoverable, type)
  VALUES (pg_temp.uid('g'), 'zzfix96 group', 'Zz96', pg_temp.uid('a'), 4, false, 'roommate');
INSERT INTO public.group_members (group_id, user_id, role, status) VALUES
  (pg_temp.uid('g'), pg_temp.uid('a'), 'admin', 'active'), (pg_temp.uid('g'), pg_temp.uid('c'), 'member', 'active');
INSERT INTO public.listings (id, title, host_id, address, city, state, rent, bedrooms, is_active) VALUES
  (pg_temp.uid('l'), 'zzfix96 listing', pg_temp.uid('h'), '96 Zz St', 'Zz96', 'NY', 3000, 3, true),
  (pg_temp.uid('l2'), 'zzfix96 listing 2', pg_temp.uid('h'), '97 Zz St', 'Zz96', 'NY', 3000, 3, true);

SELECT pg_temp.as_user('b'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try(format('select public.request_group_showing(%L, %L, array[now() + interval ''2 days'']::timestamptz[], null)', pg_temp.uid('g'), pg_temp.uid('l'))) LIKE 'ERR:%Only members%', 'T1 non-member b cannot book for the group');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

SELECT pg_temp.as_user('c'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r jsonb; BEGIN
  PERFORM pg_temp.ok(pg_temp.try(format('select public.request_group_showing(%L, %L, array[now() + interval ''10 minutes'']::timestamptz[], null)', pg_temp.uid('g'), pg_temp.uid('l'))) LIKE 'ERR:%at least an hour%', 'T2 times must be at least an hour ahead');
  PERFORM pg_temp.ok(pg_temp.try(format('select public.request_group_showing(%L, %L, array[now()+interval ''1 day'', now()+interval ''2 day'', now()+interval ''3 day'', now()+interval ''4 day'']::timestamptz[], null)', pg_temp.uid('g'), pg_temp.uid('l'))) LIKE 'ERR:%1 to 3%', 'T3 at most 3 times');
  r := public.request_group_showing(pg_temp.uid('g'), pg_temp.uid('l'), ARRAY[date_trunc('hour', now()) + interval '2 days', date_trunc('hour', now()) + interval '3 days'], 'Two of us after 6pm');
  INSERT INTO _v VALUES ('s', r);
  PERFORM pg_temp.ok(r->>'status' = 'requested' AND jsonb_array_length(r->'proposed_times') = 2, 'T4 member c requests a showing with 2 times');
  PERFORM pg_temp.ok(pg_temp.try(format('select public.request_group_showing(%L, %L, array[now() + interval ''5 days'']::timestamptz[], null)', pg_temp.uid('g'), pg_temp.uid('l'))) LIKE 'ERR:%already has a showing%', 'T5 one open request per group and listing');
  PERFORM pg_temp.ok(pg_temp.try('select count(*) from public.group_showings') LIKE 'ERR:42501%', 'T6 no direct table access');
  PERFORM pg_temp.ok((SELECT count(*) FROM public.list_group_showings(pg_temp.uid('g'))) = 1, 'T7 member sees the request');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT count(*) FROM public.notifications n WHERE n.user_id = pg_temp.uid('h') AND n.type = 'group_showing_request') = 1, 'T8 host notified of the request');
END $$;

SELECT pg_temp.as_user('b'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT count(*) FROM public.list_group_showings(pg_temp.uid('g'))) = 0 AND (SELECT count(*) FROM public.list_host_showings()) = 0, 'T9 outsider b sees nothing');
  PERFORM pg_temp.ok(pg_temp.try(format('select public.respond_group_showing(%L, now() + interval ''2 days'', null)', (SELECT x.v->>'id' FROM _v x WHERE x.k = 's'))) LIKE 'ERR:%no longer available%', 'T10 b cannot answer');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ DECLARE r jsonb; sid uuid := (SELECT (x.v->>'id')::uuid FROM _v x WHERE x.k = 's'); BEGIN
  PERFORM pg_temp.ok((SELECT x.group_name = 'zzfix96 group' AND x.group_size = 2 FROM public.list_host_showings() x WHERE x.id = sid), 'T11 host sees group name and size');
  PERFORM pg_temp.ok(pg_temp.try(format('select public.respond_group_showing(%L, now() + interval ''9 days'', null)', sid)) LIKE 'ERR:%one of the times%', 'T12 host must pick an offered time');
  r := public.respond_group_showing(sid, date_trunc('hour', now()) + interval '3 days', 'Ring 2B');
  PERFORM pg_temp.ok(r->>'status' = 'confirmed', 'T13 host confirms an offered time');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT count(*) FROM public.notifications n WHERE n.type = 'group_showing_confirmed' AND n.user_id IN (pg_temp.uid('a'), pg_temp.uid('c'))) = 2
    AND (SELECT count(*) FROM public.notifications n WHERE n.type = 'group_showing_confirmed' AND n.user_id = pg_temp.uid('h')) = 0, 'T14 both members notified of the confirmed time');
END $$;

SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok((public.cancel_group_showing((SELECT (x.v->>'id')::uuid FROM _v x WHERE x.k = 's')))->>'status' = 'cancelled', 'T15 member a cancels');
  INSERT INTO _v VALUES ('s2', public.request_group_showing(pg_temp.uid('g'), pg_temp.uid('l2'), ARRAY[now() + interval '2 days'], null));
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT count(*) FROM public.notifications n WHERE n.user_id = pg_temp.uid('h') AND n.type = 'group_showing_cancelled') = 1, 'T16 host notified of the cancel');
END $$;
SELECT pg_temp.as_user('h'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok((public.respond_group_showing((SELECT (x.v->>'id')::uuid FROM _v x WHERE x.k = 's2'), null, null))->>'status' = 'declined', 'T17 host declines the second request');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();
DO $$ BEGIN
  PERFORM pg_temp.ok((SELECT count(*) FROM public.notifications n WHERE n.type = 'group_showing_declined') = 2, 'T18 members told it was declined');
END $$;
INSERT INTO public.blocked_users (blocker_id, blocked_id) VALUES (pg_temp.uid('c'), pg_temp.uid('h'));
SELECT pg_temp.as_user('a'); SET LOCAL ROLE authenticated;
DO $$ BEGIN
  PERFORM pg_temp.ok(pg_temp.try(format('select public.request_group_showing(%L, %L, array[now() + interval ''4 days'']::timestamptz[], null)', pg_temp.uid('g'), pg_temp.uid('l'))) LIKE 'ERR:%not available%', 'T19 no booking when a member blocked the host');
END $$;
RESET ROLE; SELECT pg_temp.as_setup();

\i 96_group_showings.rollback.sql
DO $$ BEGIN
  PERFORM pg_temp.ok(to_regclass('public.group_showings') IS NULL AND to_regprocedure('public.list_host_showings()') IS NULL, 'R1 rollback drops table and RPCs');
END $$;

DO $$ DECLARE f int; msg text; BEGIN
  SELECT count(*) FILTER (WHERE NOT ok) INTO f FROM _t;
  SELECT string_agg(CASE WHEN ok THEN 'PASS ' ELSE 'FAIL ' END || what, E'\n' ORDER BY n) INTO msg FROM _t;
  RAISE EXCEPTION '%', CASE WHEN f = 0 THEN 'FIX96_ALL_PASSED ' ELSE 'FIX96_FAILED ' || f || ' ' END || (SELECT count(*) FROM _t) || E' checks\n' || msg;
END $$;
