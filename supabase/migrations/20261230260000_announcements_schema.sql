-- CTO-246: admin announcements, step 1 schema.
-- Nothing here sends anything. Sending only happens when a super admin presses Send
-- (admin_send_announcement) and the send-announcement Edge Function is invoked for that announcement.
BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 128+ bit random token, hex (32 chars = 128 bits).
CREATE OR REPLACE FUNCTION private.announcement_new_token()
RETURNS text LANGUAGE sql VOLATILE SET search_path = '' AS $fn$
  SELECT encode(extensions.gen_random_bytes(24), 'hex')
$fn$;
REVOKE ALL ON FUNCTION private.announcement_new_token() FROM PUBLIC, anon, authenticated;

CREATE TABLE public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  body_markdown text NOT NULL CHECK (length(btrim(body_markdown)) BETWEEN 1 AND 20000),
  audience text NOT NULL CHECK (audience IN ('all', 'renters', 'hosts', 'self')),
  channels text[] NOT NULL CHECK (
    cardinality(channels) BETWEEN 1 AND 4
    AND channels <@ ARRAY['email', 'in_app', 'push', 'sms']::text[]),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sending', 'sent', 'cancelled')),
  is_test boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  send_requested_at timestamptz,
  send_requested_by uuid,
  sent_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid,
  recipient_count integer NOT NULL DEFAULT 0,
  queued_count integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  skipped_count integer NOT NULL DEFAULT 0,
  -- audience 'self' is always a test send, and a test send is always to self.
  CONSTRAINT announcements_test_is_self CHECK (is_test = (audience = 'self'))
);
CREATE INDEX announcements_created_at_idx ON public.announcements (created_at DESC);
COMMENT ON TABLE public.announcements IS 'CTO-246: admin announcements. Admin-only through RPCs; no client table access.';

CREATE TABLE public.announcement_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  announcement_id uuid NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email', 'in_app', 'push', 'sms')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'sent', 'failed', 'skipped', 'cancelled')),
  skip_reason text,
  provider_id text,
  notification_id uuid,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT announcement_deliveries_unique UNIQUE (announcement_id, user_id, channel)
);
CREATE INDEX announcement_deliveries_queue_idx ON public.announcement_deliveries (announcement_id, status, channel);

CREATE TABLE public.marketing_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  -- Default true: the in-app Privacy Policy (section 4) gives users the right to "Opt out of
  -- marketing emails or notifications", i.e. an opt-out model, and US CAN-SPAM is opt-out.
  email_marketing boolean NOT NULL DEFAULT true,
  -- Default false: marketing texts need prior express written consent (TCPA).
  sms_marketing boolean NOT NULL DEFAULT false,
  sms_consent_at timestamptz,
  sms_consent_source text CHECK (sms_consent_source IS NULL OR length(sms_consent_source) <= 80),
  sms_consent_text_version text CHECK (sms_consent_text_version IS NULL OR length(sms_consent_text_version) <= 40),
  sms_opt_out_at timestamptz,
  unsubscribed_at timestamptz,
  unsubscribe_token text NOT NULL UNIQUE DEFAULT private.announcement_new_token()
    CHECK (unsubscribe_token ~ '^[0-9a-f]{48}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT marketing_preferences_sms_consent CHECK (
    NOT sms_marketing OR (sms_consent_at IS NOT NULL AND sms_consent_text_version IS NOT NULL))
);
COMMENT ON TABLE public.marketing_preferences IS
  'CTO-246: per-user marketing preferences and one-click email unsubscribe token. Missing row = defaults (email on, sms off).';

-- RLS
ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.announcement_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_preferences ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.announcements, public.announcement_deliveries, public.marketing_preferences
  FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.announcements, public.announcement_deliveries, public.marketing_preferences TO service_role;

-- Users read only their own preferences. Writes go through set_my_marketing_preferences only,
-- so the unsubscribe token and consent evidence cannot be forged or rotated by the client.
GRANT SELECT ON public.marketing_preferences TO authenticated;
CREATE POLICY "Users read own marketing preferences" ON public.marketing_preferences
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
-- announcements / announcement_deliveries: no policies for anon or authenticated (deny all).

COMMIT;
