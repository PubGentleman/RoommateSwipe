-- Track receipt emails sent to affiliates for each payout. Storing them lets
-- the dashboard show "last sent" status and allows the affiliate to re-send a
-- copy without us having to rebuild the body from scratch.

CREATE TABLE IF NOT EXISTS public.affiliate_payout_emails (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_id UUID NOT NULL REFERENCES public.affiliate_payouts(id) ON DELETE CASCADE,
  affiliate_id UUID NOT NULL REFERENCES public.affiliates(id) ON DELETE CASCADE,
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  html_body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  provider_message_id TEXT,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_affiliate_payout_emails_payout
  ON public.affiliate_payout_emails(payout_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_affiliate_payout_emails_affiliate
  ON public.affiliate_payout_emails(affiliate_id, created_at DESC);

ALTER TABLE public.affiliate_payout_emails ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "affiliate_payout_emails_select_own" ON public.affiliate_payout_emails;
CREATE POLICY "affiliate_payout_emails_select_own"
  ON public.affiliate_payout_emails FOR SELECT
  USING (
    affiliate_id IN (
      SELECT id FROM public.affiliates WHERE user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "affiliate_payout_emails_service_role" ON public.affiliate_payout_emails;
CREATE POLICY "affiliate_payout_emails_service_role"
  ON public.affiliate_payout_emails FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');
