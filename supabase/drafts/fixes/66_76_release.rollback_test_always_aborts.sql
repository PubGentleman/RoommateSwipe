-- Always-aborting check that applying 66..76 and then rolling back 76, 75, 74, 73, 72, 66 restores today's state. Ends in RAISE EXCEPTION.
BEGIN;
\i 66_refuse_renter_one_off_purchases.sql
\i 72_listing_boost_server_functions.sql
\i 73_lock_boost_client_writes.sql
\i 74_renter_profile_boost.sql
\i 75_super_interests_server.sql
\i 76_super_interest_alert_trigger.sql

CREATE TEMP TABLE _t (n serial, ok boolean, what text) ON COMMIT DROP;
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
   WHERE (s.nspname, p.proname) IN (('public','apply_paid_profile_boost'),('public','get_my_profile_boost'),('public','send_super_interest'),
         ('public','get_my_super_interest_balance'),('public','add_super_interest_credits'),('private','super_interest_plan'));
  INSERT INTO _t(ok, what) VALUES (n = 6, 'after apply: 6 new functions present');
  SELECT count(*) INTO n FROM pg_trigger WHERE tgname IN ('interest_cards_super_interest_guard','interest_cards_super_interest_alert');
  INSERT INTO _t(ok, what) VALUES (n = 2, 'after apply: 2 super interest triggers present');
END $$;

\i 76_super_interest_alert_trigger.rollback.sql
\i 75_super_interests_server.rollback.sql
\i 74_renter_profile_boost.rollback.sql
\i 73_lock_boost_client_writes.rollback.sql
\i 72_listing_boost_server_functions.rollback.sql
\i 66_refuse_renter_one_off_purchases.rollback.sql

DO $$
DECLARE fns int; newfns int; tabs int; trg int; chk text; pols int; g text; boost_fns int;
BEGIN
  SELECT count(*) INTO boost_fns FROM pg_proc WHERE proname IN ('activate_listing_boost','apply_paid_listing_boost','add_boost_credits','get_my_boost_balance','listings_boost_columns_guard','boost_tier_hours','boost_tier_duration','boost_listing_row');
  SELECT count(*) INTO newfns FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
   WHERE p.proname IN ('apply_paid_profile_boost','get_my_profile_boost','send_super_interest','get_my_super_interest_balance','add_super_interest_credits',
                       'super_interest_plan','super_interest_week_start','super_interest_month_start','interest_cards_super_interest_guard','interest_cards_super_interest_alert');
  SELECT count(*) INTO tabs FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('profile_boost_purchases','super_interest_balances','super_interest_purchases');
  SELECT count(*) INTO trg FROM pg_trigger WHERE tgname IN ('interest_cards_super_interest_guard','interest_cards_super_interest_alert','listings_boost_columns_guard');
  SELECT pg_get_constraintdef(oid) INTO chk FROM pg_constraint WHERE conname = 'boosts_duration_hours_check';
  SELECT count(*) INTO pols FROM pg_policies WHERE (tablename, policyname) IN (('boosts','Users can create boosts'),('boosts','Users can update own boosts'),('boost_history','Hosts can insert own boost history'));
  SELECT string_agg(table_name || ':' || grantee || ':' || privilege_type, ',' ORDER BY 1) INTO g FROM information_schema.role_table_grants
   WHERE table_name IN ('boosts','boost_history','auto_boost_schedules') AND grantee IN ('anon','authenticated') AND privilege_type IN ('INSERT','UPDATE','DELETE');
  INSERT INTO _t(ok, what) VALUES (boost_fns = 0, 'rollback: 72 functions gone');
  INSERT INTO _t(ok, what) VALUES (newfns = 0, 'rollback: 74/75/76 functions gone');
  INSERT INTO _t(ok, what) VALUES (tabs = 0, 'rollback: 74/75 tables gone');
  INSERT INTO _t(ok, what) VALUES (trg = 0, 'rollback: new triggers gone');
  INSERT INTO _t(ok, what) VALUES (chk LIKE '%12%' AND chk LIKE '%24%' AND chk LIKE '%48%' AND chk NOT LIKE '%72%' AND chk NOT LIKE '%168%', 'rollback: boosts duration check back to 12/24/48: ' || chk);
  INSERT INTO _t(ok, what) VALUES (pols = 3, 'rollback: original boost policies back');
  INSERT INTO _t(ok, what) VALUES (g LIKE '%auto_boost_schedules:anon:INSERT%' AND g LIKE '%boost_history:authenticated:INSERT%' AND g LIKE '%boosts:authenticated:UPDATE%', 'rollback: original boost client grants back');
END $$;

DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM pg_proc WHERE proname = 'guard_renter_one_off_grants';
  INSERT INTO _t(ok, what) VALUES (n = 0, 'rollback: 66 guard function gone');
END $$;

DO $$
DECLARE f text; c int; t int;
BEGIN
  SELECT count(*) FILTER (WHERE NOT ok), count(*), string_agg(CASE WHEN NOT ok THEN what END, '; ') INTO c, t, f FROM _t;
  IF c > 0 THEN RAISE EXCEPTION 'R66_76_ROLLBACK_MISMATCH % of %: %', c, t, f; END IF;
  RAISE EXCEPTION 'R66_76_ROLLBACK_OK % checks (aborting on purpose)', t;
END $$;
ROLLBACK;
