-- Captures two production patches applied during the migration backfill on
-- 2026-04-19:
--   1. Adds the affiliates.payout_method column that migration 110 assumed
--      existed but was never actually created by an earlier migration.
--   2. Closes RLS holes on public.affiliates and public.affiliate_referrals
--      (both contain financial PII and were the only public tables without
--      RLS after the 055-121 backfill).

ALTER TABLE public.affiliates
  ADD COLUMN IF NOT EXISTS payout_method TEXT NOT NULL DEFAULT 'paypal'
  CHECK (payout_method IN ('paypal', 'bank_transfer', 'in_app_credit'));

ALTER TABLE public.affiliates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "affiliates_select_own" ON public.affiliates;
CREATE POLICY "affiliates_select_own"
  ON public.affiliates FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "affiliates_insert_self" ON public.affiliates;
CREATE POLICY "affiliates_insert_self"
  ON public.affiliates FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "affiliates_update_own" ON public.affiliates;
CREATE POLICY "affiliates_update_own"
  ON public.affiliates FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "affiliates_service_role" ON public.affiliates;
CREATE POLICY "affiliates_service_role"
  ON public.affiliates FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

ALTER TABLE public.affiliate_referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "affiliate_referrals_select_own" ON public.affiliate_referrals;
CREATE POLICY "affiliate_referrals_select_own"
  ON public.affiliate_referrals FOR SELECT
  USING (
    affiliate_id IN (
      SELECT id FROM public.affiliates WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "affiliate_referrals_service_role" ON public.affiliate_referrals;
CREATE POLICY "affiliate_referrals_service_role"
  ON public.affiliate_referrals FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');
