# retry-affiliate-payout-emails

Self-healing job that re-sends affiliate payout receipt emails that are
still in `queued` or `failed` state in the `affiliate_payout_emails`
table. Each row's `attempts` counter is incremented on every try and
rows that have hit `MAX_ATTEMPTS` (5) are skipped so a permanently
broken address can't burn through provider quota forever.

## Schedule

The function is invoked automatically every **5 minutes** by a Postgres
`pg_cron` job named `retry-affiliate-payout-emails-every-5min`,
installed by migration `112_schedule_affiliate_payout_email_retry.sql`.

The cron job calls the deployed edge function over HTTPS via the
`pg_net` extension, using credentials read from database GUCs.

## One-time setup (per environment)

After deploying the migration, set these settings once so `pg_cron`
knows how to reach the edge function:

```sql
ALTER DATABASE postgres
  SET app.settings.supabase_url = 'https://<project-ref>.supabase.co';
ALTER DATABASE postgres
  SET app.settings.service_role_key = '<service-role-jwt>';
```

Make sure `RESEND_API_KEY` is configured as an edge-function secret —
without it, the function exits early and leaves rows queued.

## Change the cadence

Run in the SQL editor (no migration needed for ops tweaks):

```sql
SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job
             WHERE jobname = 'retry-affiliate-payout-emails-every-5min'),
  schedule := '*/2 * * * *'  -- e.g. every 2 minutes
);
```

## Disable / re-enable

```sql
-- Pause
SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job
             WHERE jobname = 'retry-affiliate-payout-emails-every-5min'),
  active := false
);

-- Resume
SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job
             WHERE jobname = 'retry-affiliate-payout-emails-every-5min'),
  active := true
);

-- Remove entirely
SELECT cron.unschedule('retry-affiliate-payout-emails-every-5min');
```

## Manually invoke (for debugging)

```bash
curl -X POST \
  -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  https://<project-ref>.supabase.co/functions/v1/retry-affiliate-payout-emails
```

The response includes `{ processed, sent, failed, results }` so you can
confirm a stuck row recovered. You can verify end-to-end by inserting a
synthetic `failed` row, invoking the function, and checking that
`status` flipped to `sent` and `sent_at` is populated.

## Inspect run history

```sql
SELECT start_time, status, return_message
FROM cron.job_run_details
WHERE jobid = (SELECT jobid FROM cron.job
               WHERE jobname = 'retry-affiliate-payout-emails-every-5min')
ORDER BY start_time DESC
LIMIT 20;
```
