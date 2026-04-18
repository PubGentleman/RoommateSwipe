-- Migration 115: Marketing form submissions
-- Stores submissions from public marketing pages: contact form and SMS download link requests.

-- 1. Contact inquiries from the marketing Contact page
CREATE TABLE IF NOT EXISTS public.marketing_contact_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  subject text NOT NULL,
  message text NOT NULL,
  user_agent text,
  status text NOT NULL DEFAULT 'new',
  email_sent boolean NOT NULL DEFAULT false,
  email_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES public.users(id)
);

ALTER TABLE public.marketing_contact_inquiries DROP CONSTRAINT IF EXISTS marketing_contact_inquiries_status_check;
ALTER TABLE public.marketing_contact_inquiries ADD CONSTRAINT marketing_contact_inquiries_status_check
  CHECK (status IN ('new', 'in_progress', 'resolved', 'spam'));

CREATE INDEX IF NOT EXISTS idx_marketing_contact_inquiries_created_at
  ON public.marketing_contact_inquiries (created_at DESC);

-- 2. SMS download link requests from the marketing Download page
CREATE TABLE IF NOT EXISTS public.marketing_sms_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL,
  user_agent text,
  sms_sent boolean NOT NULL DEFAULT false,
  sms_error text,
  twilio_message_sid text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_marketing_sms_requests_created_at
  ON public.marketing_sms_requests (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_marketing_sms_requests_phone
  ON public.marketing_sms_requests (phone);

-- 3. RLS: tables are written only by the service role (edge functions),
-- read only by admins. Lock down everything else.
ALTER TABLE public.marketing_contact_inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_sms_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "marketing_contact_inquiries admin read" ON public.marketing_contact_inquiries;
CREATE POLICY "marketing_contact_inquiries admin read"
  ON public.marketing_contact_inquiries
  FOR SELECT
  TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() AND u.role = 'admin'
  ));

DROP POLICY IF EXISTS "marketing_sms_requests admin read" ON public.marketing_sms_requests;
CREATE POLICY "marketing_sms_requests admin read"
  ON public.marketing_sms_requests
  FOR SELECT
  TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid() AND u.role = 'admin'
  ));
