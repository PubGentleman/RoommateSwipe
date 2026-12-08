-- Rollback for draft 88 (granted free-boost balances are kept; set them back with UPDATE users SET host_free_boosts_remaining = 0 if wanted).
BEGIN;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'grant-monthly-free-boosts') THEN PERFORM cron.unschedule('grant-monthly-free-boosts'); END IF;
END $$;
DROP TRIGGER IF EXISTS listings_boost_cap ON public.listings;
DROP FUNCTION IF EXISTS private.listings_boost_cap();
DROP TRIGGER IF EXISTS users_plan_free_boost_topup ON public.users;
DROP FUNCTION IF EXISTS private.users_plan_free_boost_topup();
DROP FUNCTION IF EXISTS private.grant_monthly_free_boosts();
DROP FUNCTION IF EXISTS private.host_boost_quota(uuid);
COMMIT;
