-- Allow the 'abandoned' status on affiliate payout receipt emails. We mark a
-- row 'abandoned' once the retry job stops trying to deliver it, so admins can
-- triage and manually resend.

ALTER TABLE public.affiliate_payout_emails
  DROP CONSTRAINT IF EXISTS affiliate_payout_emails_status_check;

ALTER TABLE public.affiliate_payout_emails
  ADD CONSTRAINT affiliate_payout_emails_status_check
  CHECK (status IN ('queued', 'sent', 'failed', 'abandoned'));

CREATE INDEX IF NOT EXISTS idx_affiliate_payout_emails_status_attention
  ON public.affiliate_payout_emails(status, created_at DESC)
  WHERE status IN ('failed', 'abandoned', 'queued');
