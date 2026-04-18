-- Affiliate payouts: persisted lump-sum payouts so history is reconcilable
-- and method/reference at time of payout are preserved even if the
-- affiliate later changes their payout settings.

CREATE TABLE IF NOT EXISTS public.affiliate_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id UUID NOT NULL REFERENCES public.affiliates(id) ON DELETE CASCADE,
  amount NUMERIC NOT NULL CHECK (amount >= 0),
  method TEXT NOT NULL CHECK (method IN ('paypal', 'bank_transfer', 'in_app_credit')),
  reference TEXT NOT NULL,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(affiliate_id, reference)
);

CREATE INDEX IF NOT EXISTS affiliate_payouts_affiliate_paid_at_idx
  ON public.affiliate_payouts (affiliate_id, paid_at DESC);

-- Link individual referral commissions to the payout that settled them.
ALTER TABLE public.affiliate_referrals
  ADD COLUMN IF NOT EXISTS payout_id UUID REFERENCES public.affiliate_payouts(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS affiliate_referrals_payout_id_idx
  ON public.affiliate_referrals (payout_id);

ALTER TABLE public.affiliate_payouts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Affiliates can view their own payouts" ON public.affiliate_payouts;
CREATE POLICY "Affiliates can view their own payouts"
  ON public.affiliate_payouts FOR SELECT
  USING (
    affiliate_id IN (
      SELECT id FROM public.affiliates WHERE user_id = auth.uid()
    )
  );
