-- Allow affiliate_payout_emails to also represent a yearly 1099-style payout
-- summary email. Each affiliate should receive at most one summary per tax
-- year, so we add a partial unique index keyed on (affiliate_id, summary_year)
-- that only applies to rows tagged as the yearly summary kind.

ALTER TABLE public.affiliate_payout_emails
  ADD COLUMN IF NOT EXISTS email_kind TEXT NOT NULL DEFAULT 'receipt';

ALTER TABLE public.affiliate_payout_emails
  ADD COLUMN IF NOT EXISTS summary_year INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.constraint_column_usage
    WHERE table_name = 'affiliate_payout_emails'
      AND constraint_name = 'affiliate_payout_emails_email_kind_check'
  ) THEN
    ALTER TABLE public.affiliate_payout_emails
      ADD CONSTRAINT affiliate_payout_emails_email_kind_check
      CHECK (email_kind IN ('receipt', 'yearly_summary'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uniq_affiliate_yearly_summary
  ON public.affiliate_payout_emails (affiliate_id, summary_year)
  WHERE email_kind = 'yearly_summary';

-- Ensure the column the scheduled summary job reads is present. The mobile
-- client persists notification toggles into this jsonb column so users can
-- opt out of yearly summaries from the notification preferences screen.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS notification_preferences JSONB NOT NULL DEFAULT '{}'::jsonb;
