-- Schedule the retry-affiliate-payout-emails edge function to run every
-- 5 minutes so any payout receipt stuck in `queued` or `failed` will be
-- automatically retried without manual action. Uses Supabase's pg_cron
-- and pg_net extensions (both pre-enabled on managed Supabase projects).
--
-- Required GUCs (set once per environment via psql or the Supabase
-- dashboard SQL editor; they are read at job-fire time, not at migration
-- time, so they can be configured after this migration runs):
--
--   ALTER DATABASE postgres SET app.settings.supabase_url = 'https://<project>.supabase.co';
--   ALTER DATABASE postgres SET app.settings.service_role_key = '<service-role-jwt>';
--
-- See supabase/functions/retry-affiliate-payout-emails/README.md for the
-- runbook (disable, change cadence, manual invocation).

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Drop any prior schedule so re-running this migration is idempotent and
-- so the cadence can be changed by editing this file.
DO $$
BEGIN
  PERFORM cron.unschedule('retry-affiliate-payout-emails-every-5min');
EXCEPTION WHEN OTHERS THEN
  -- Job did not exist; nothing to do.
  NULL;
END $$;

SELECT cron.schedule(
  'retry-affiliate-payout-emails-every-5min',
  '*/5 * * * *',
  $cron$
  SELECT net.http_post(
    url := current_setting('app.settings.supabase_url', true)
           || '/functions/v1/retry-affiliate-payout-emails',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
  $cron$
);
