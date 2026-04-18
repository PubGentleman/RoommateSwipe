-- Audit trail for voided affiliate payouts. The "Void payout" admin action
-- hard-deletes the source row in affiliate_payouts; this table preserves a
-- snapshot (amount, method, reference, destination, affiliate code) along
-- with who voided it, when, and a required short reason. Used by the admin
-- Affiliate Payouts screen to surface recent voids for ops accountability.

CREATE TABLE IF NOT EXISTS public.affiliate_payout_voids (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_id UUID NOT NULL,
  affiliate_id UUID NOT NULL,
  affiliate_code TEXT,
  voided_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  voided_by_name TEXT,
  reason TEXT NOT NULL CHECK (length(btrim(reason)) > 0),
  amount NUMERIC NOT NULL DEFAULT 0,
  method TEXT,
  reference TEXT NOT NULL,
  destination TEXT,
  notes TEXT,
  referral_count INTEGER NOT NULL DEFAULT 0,
  original_paid_at TIMESTAMPTZ,
  voided_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_affiliate_payout_voids_voided_at
  ON public.affiliate_payout_voids(voided_at DESC);

CREATE INDEX IF NOT EXISTS idx_affiliate_payout_voids_affiliate
  ON public.affiliate_payout_voids(affiliate_id, voided_at DESC);

ALTER TABLE public.affiliate_payout_voids ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "affiliate_payout_voids_admin_read" ON public.affiliate_payout_voids;
CREATE POLICY "affiliate_payout_voids_admin_read"
  ON public.affiliate_payout_voids FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
    OR auth.role() = 'service_role'
  );

DROP POLICY IF EXISTS "affiliate_payout_voids_admin_insert" ON public.affiliate_payout_voids;
CREATE POLICY "affiliate_payout_voids_admin_insert"
  ON public.affiliate_payout_voids FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.id = auth.uid() AND u.role = 'admin'
    )
    OR auth.role() = 'service_role'
  );
