-- NOT APPLIED. Prepared Dec 1 2026 for Errol's approval. Do not run without his yes.
-- Holds the affiliate (70% of first month) program until counsel clears it (Legal memo
-- legal-platform-limits-no-license.md, row 12). All affiliate tables are empty (0 rows) at preparation time.
--
-- 1. anon and authenticated lose every table privilege on the affiliate tables except SELECT for signed-in users
--    (row-level security still limits SELECT to your own rows, and admin read policies stay). Before this, both roles
--    held INSERT/UPDATE/DELETE/TRUNCATE; the only thing stopping a self-made affiliate row was a policy.
-- 2. The self-service policies that let a user create or edit their own affiliates row are dropped.
-- 3. The two cron jobs that call affiliate Edge Functions are removed (retry every 5 minutes, yearly summary each January).
--    Neither Edge Function is deployed, so the 5-minute job only produces 404s today.
-- Rollback: pre-no-license-limits-backup/rollback.sql (shared folder).

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['affiliates','affiliate_referrals','affiliate_payouts','affiliate_payout_emails','affiliate_payout_summary_emails','affiliate_payout_voids']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
      EXECUTE format('REVOKE ALL ON public.%I FROM authenticated', t);
      EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
      EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    END IF;
  END LOOP;
END $$;

DROP POLICY IF EXISTS "affiliates_insert_self" ON public.affiliates;
DROP POLICY IF EXISTS "affiliates_update_own" ON public.affiliates;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'retry-affiliate-payout-emails-every-5min') THEN
    PERFORM cron.unschedule('retry-affiliate-payout-emails-every-5min');
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'send-affiliate-yearly-summary-january') THEN
    PERFORM cron.unschedule('send-affiliate-yearly-summary-january');
  END IF;
END $$;

COMMENT ON TABLE public.affiliates IS 'Affiliate program ON HOLD until counsel clears it (Dec 1 2026). Client writes revoked; service role only.';
