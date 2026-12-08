-- Always-aborting check that the rollbacks of 73 then 72 restore today's state exactly. Ends in RAISE EXCEPTION.
BEGIN;
\i 72_listing_boost_server_functions.sql
\i 73_lock_boost_client_writes.sql
\i 73_lock_boost_client_writes.rollback.sql
\i 72_listing_boost_server_functions.rollback.sql
DO $$
DECLARE fns int; pols int; col int; trg int; g text;
BEGIN
  SELECT count(*) INTO fns FROM pg_proc WHERE proname IN ('activate_listing_boost','apply_paid_listing_boost','add_boost_credits','get_my_boost_balance','listings_boost_columns_guard','boost_tier_hours','boost_tier_duration','boost_listing_row');
  SELECT count(*) INTO pols FROM pg_policies WHERE (tablename, policyname) IN (('boosts','Users can create boosts'),('boosts','Users can update own boosts'),('boost_history','Hosts can insert own boost history'));
  SELECT count(*) INTO col FROM information_schema.columns WHERE table_name = 'boost_history' AND column_name = 'stripe_checkout_session_id';
  SELECT count(*) INTO trg FROM pg_trigger WHERE tgname = 'listings_boost_columns_guard';
  SELECT string_agg(table_name || ':' || grantee || ':' || privilege_type, ',' ORDER BY 1) INTO g FROM information_schema.role_table_grants
   WHERE table_name IN ('boosts','boost_history','auto_boost_schedules') AND grantee IN ('anon','authenticated') AND privilege_type IN ('INSERT','UPDATE','DELETE');
  IF fns = 0 AND pols = 3 AND col = 0 AND trg = 0 AND g LIKE '%auto_boost_schedules:anon:INSERT%' AND g LIKE '%boost_history:authenticated:INSERT%' AND g LIKE '%boosts:authenticated:UPDATE%' THEN
    RAISE EXCEPTION 'BOOST_ROLLBACK_OK (aborting on purpose)';
  END IF;
  RAISE EXCEPTION 'BOOST_ROLLBACK_MISMATCH fns=% pols=% col=% trg=% grants=%', fns, pols, col, trg, g;
END $$;
ROLLBACK;
