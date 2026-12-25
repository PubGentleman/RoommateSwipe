-- Track affiliate payouts individually so history is faithful even if the
-- affiliate later changes their payout method or PayPal email. Each payout
-- captures the method, destination snapshot, real reference/transaction id,
-- amount, and timestamp at the moment of payout.

CREATE TABLE IF NOT EXISTS public.affiliate_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id UUID NOT NULL REFERENCES public.affiliates(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('paypal', 'bank_transfer', 'in_app_credit')),
  destination TEXT,
  reference TEXT NOT NULL,
  amount NUMERIC NOT NULL DEFAULT 0 CHECK (amount >= 0),
  notes TEXT,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(affiliate_id, reference)
);

CREATE INDEX IF NOT EXISTS idx_affiliate_payouts_affiliate
  ON public.affiliate_payouts(affiliate_id, paid_at DESC);

ALTER TABLE public.affiliate_referrals
  ADD COLUMN IF NOT EXISTS payout_id UUID REFERENCES public.affiliate_payouts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_affiliate_referrals_payout
  ON public.affiliate_referrals(payout_id);

ALTER TABLE public.affiliate_payouts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "affiliate_payouts_select_own" ON public.affiliate_payouts;
DROP POLICY IF EXISTS "Affiliates can view their own payouts" ON public.affiliate_payouts;
CREATE POLICY "affiliate_payouts_select_own"
  ON public.affiliate_payouts FOR SELECT
  USING (
    affiliate_id IN (
      SELECT id FROM public.affiliates WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "affiliate_payouts_service_role" ON public.affiliate_payouts;
CREATE POLICY "affiliate_payouts_service_role"
  ON public.affiliate_payouts FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- Backfill: for each affiliate with paid referrals that have not yet been
-- linked to a payout row, group them by paid date and create a synthetic
-- payout entry that captures the affiliate's currently-known method. This is
-- the best we can do for legacy data; the reference is marked LEGACY so it is
-- distinguishable from real transaction ids going forward.
DO $$
DECLARE
  rec RECORD;
  new_payout_id UUID;
BEGIN
  FOR rec IN
    SELECT
      r.affiliate_id,
      DATE(r.paid_at) AS paid_date,
      MIN(r.paid_at) AS first_paid_at,
      SUM(r.commission) AS total_amount,
      a.payout_method AS method,
      a.paypal_email AS destination
    FROM public.affiliate_referrals r
    JOIN public.affiliates a ON a.id = r.affiliate_id
    WHERE r.status = 'paid'
      AND r.paid_at IS NOT NULL
      AND r.payout_id IS NULL
    GROUP BY r.affiliate_id, DATE(r.paid_at), a.payout_method, a.paypal_email
  LOOP
    INSERT INTO public.affiliate_payouts (
      affiliate_id, method, destination, reference, amount, paid_at, notes
    ) VALUES (
      rec.affiliate_id,
      COALESCE(rec.method, 'paypal'),
      rec.destination,
      'LEGACY-' || to_char(rec.paid_date, 'YYYYMMDD') || '-' || substr(rec.affiliate_id::text, 1, 8),
      rec.total_amount,
      rec.first_paid_at,
      'Backfilled from legacy aggregated payout history'
    )
    RETURNING id INTO new_payout_id;

    UPDATE public.affiliate_referrals
       SET payout_id = new_payout_id
     WHERE affiliate_id = rec.affiliate_id
       AND status = 'paid'
       AND payout_id IS NULL
       AND DATE(paid_at) = rec.paid_date;
  END LOOP;
END $$;
