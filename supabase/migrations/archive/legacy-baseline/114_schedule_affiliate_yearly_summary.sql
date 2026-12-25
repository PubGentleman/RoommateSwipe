-- Schedule the send-affiliate-yearly-summary edge function to fire once a
-- year, on January 5th at 14:00 UTC (~9am ET). The function itself defaults
-- to "prior calendar year", so when this fires in early January it will
-- email each active affiliate their previous year's 1099-style payout
-- summary. Idempotent: the function's unique partial index on
-- (affiliate_id, summary_year) prevents duplicate sends if the cron is
-- accidentally invoked twice.
--
-- Required GUCs (set once per environment via psql or the Supabase
-- dashboard SQL editor):
--   ALTER DATABASE postgres SET app.settings.supabase_url = 'https://<project>.supabase.co';
--   ALTER DATABASE postgres SET app.settings.service_role_key = '<service-role-jwt>';

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Drop any prior schedule so re-running this migration is idempotent and so
-- the cadence can be changed by editing this file.
DO $$
BEGIN
  PERFORM cron.unschedule('send-affiliate-yearly-summary-january');
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

SELECT cron.schedule(
  'send-affiliate-yearly-summary-january',
  '0 14 5 1 *',
  $cron$
  SELECT net.http_post(
    url := current_setting('app.settings.supabase_url', true)
           || '/functions/v1/send-affiliate-yearly-summary',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $cron$
);
