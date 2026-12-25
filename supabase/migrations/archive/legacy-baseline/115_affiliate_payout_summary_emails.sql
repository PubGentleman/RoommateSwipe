-- Track yearly payout-summary emails that affiliates send themselves (or that
-- admins send on their behalf via the cron blast). This is separate from
-- affiliate_payout_emails (which is per-payout receipts) because a summary
-- email is scoped to a calendar year, not to a single payout row.

CREATE TABLE IF NOT EXISTS public.affiliate_payout_summary_emails (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id UUID NOT NULL REFERENCES public.affiliates(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  recipient_email TEXT NOT NULL,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_affiliate_payout_summary_emails_affiliate_year
  ON public.affiliate_payout_summary_emails(affiliate_id, year, sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_affiliate_payout_summary_emails_sent_at
  ON public.affiliate_payout_summary_emails(sent_at DESC);

ALTER TABLE public.affiliate_payout_summary_emails ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "affiliate_payout_summary_emails_select_own"
  ON public.affiliate_payout_summary_emails;
CREATE POLICY "affiliate_payout_summary_emails_select_own"
  ON public.affiliate_payout_summary_emails FOR SELECT
  USING (
    affiliate_id IN (
      SELECT id FROM public.affiliates WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "affiliate_payout_summary_emails_admin_select"
  ON public.affiliate_payout_summary_emails;
CREATE POLICY "affiliate_payout_summary_emails_admin_select"
  ON public.affiliate_payout_summary_emails FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.users
      WHERE users.id = auth.uid() AND users.role = 'admin'
    )
  );

DROP POLICY IF EXISTS "affiliate_payout_summary_emails_service_role"
  ON public.affiliate_payout_summary_emails;
CREATE POLICY "affiliate_payout_summary_emails_service_role"
  ON public.affiliate_payout_summary_emails FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');
