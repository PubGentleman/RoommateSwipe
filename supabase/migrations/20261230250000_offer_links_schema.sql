-- CTO-245: admin offer links, step 1 schema.
-- New tables (the legacy promo_codes / promo_code_redemptions / promotions stay untouched except for
-- removing client write paths). Free time is stored as a gift grant in user_plan_grants, never in the
-- billing tables, so Stripe / RevenueCat webhooks cannot overwrite a gift.
BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Single server setting row: when gifted time starts counting.
CREATE TABLE public.offer_link_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  gift_start_mode text NOT NULL DEFAULT 'billing_launch'
    CHECK (gift_start_mode IN ('billing_launch', 'immediate')),
  billing_launched_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
INSERT INTO public.offer_link_settings (id) VALUES (true);
COMMENT ON TABLE public.offer_link_settings IS
  'CTO-245: offer_gift_start_mode (gift_start_mode) and the billing launch timestamp. Server-only.';

CREATE TABLE public.offer_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE CHECK (token ~ '^[0-9A-Za-z]{20,32}$'),
  alias text CHECK (alias IS NULL OR alias ~ '^[A-Za-z0-9][A-Za-z0-9-]{2,31}$'),
  label text CHECK (label IS NULL OR length(label) <= 120),
  plan text NOT NULL CHECK (plan IN ('plus', 'elite', 'starter', 'pro', 'business')),
  audience text NOT NULL CHECK (audience IN ('renter', 'host')),
  duration_value integer NOT NULL CHECK (duration_value BETWEEN 1 AND 3650),
  duration_unit text NOT NULL CHECK (duration_unit IN ('day', 'week', 'month')),
  max_uses integer CHECK (max_uses IS NULL OR max_uses >= 1),
  current_uses integer NOT NULL DEFAULT 0 CHECK (current_uses >= 0),
  expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  new_accounts_only boolean NOT NULL DEFAULT false,
  new_account_days integer NOT NULL DEFAULT 7 CHECK (new_account_days BETWEEN 1 AND 365),
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  disabled_at timestamptz,
  disabled_by uuid,
  CONSTRAINT offer_links_audience_plan CHECK (
    (audience = 'renter' AND plan IN ('plus', 'elite')) OR
    (audience = 'host' AND plan IN ('starter', 'pro', 'business'))),
  CONSTRAINT offer_links_uses_within_cap CHECK (max_uses IS NULL OR current_uses <= max_uses)
);
CREATE UNIQUE INDEX offer_links_alias_lower_key ON public.offer_links (lower(alias)) WHERE alias IS NOT NULL;
CREATE INDEX offer_links_created_at_idx ON public.offer_links (created_at DESC);
COMMENT ON COLUMN public.offer_links.max_uses IS 'NULL = unlimited; 1 = one-time; N = limited.';

CREATE TABLE public.offer_link_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id uuid NOT NULL REFERENCES public.offer_links(id) ON DELETE RESTRICT,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'granted' CHECK (status IN ('granted', 'revoked')),
  plan text NOT NULL,
  audience text NOT NULL,
  duration_value integer NOT NULL,
  duration_unit text NOT NULL,
  redeemed_via text NOT NULL CHECK (redeemed_via IN ('token', 'alias')),
  redeemed_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CONSTRAINT offer_link_redemptions_link_user_key UNIQUE (link_id, user_id)
);
CREATE INDEX offer_link_redemptions_user_idx ON public.offer_link_redemptions (user_id);

CREATE TABLE public.user_plan_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  redemption_id uuid UNIQUE REFERENCES public.offer_link_redemptions(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'offer_link' CHECK (source IN ('offer_link', 'admin')),
  audience text NOT NULL CHECK (audience IN ('renter', 'host')),
  plan text NOT NULL CHECK (plan IN ('plus', 'elite', 'starter', 'pro', 'business')),
  duration_value integer NOT NULL CHECK (duration_value >= 1),
  duration_unit text NOT NULL CHECK (duration_unit IN ('day', 'week', 'month')),
  start_mode text NOT NULL CHECK (start_mode IN ('billing_launch', 'immediate')),
  starts_at timestamptz,
  ends_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid,
  revoke_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_plan_grants_audience_plan CHECK (
    (audience = 'renter' AND plan IN ('plus', 'elite')) OR
    (audience = 'host' AND plan IN ('starter', 'pro', 'business'))),
  CONSTRAINT user_plan_grants_window CHECK (ends_at IS NULL OR (starts_at IS NOT NULL AND ends_at > starts_at))
);
CREATE INDEX user_plan_grants_user_idx ON public.user_plan_grants (user_id, audience);

-- Click / analytics events. Stores the link id, never the token.
CREATE TABLE public.offer_link_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  link_id uuid NOT NULL REFERENCES public.offer_links(id) ON DELETE CASCADE,
  event text NOT NULL CHECK (event IN ('click', 'preview', 'signup', 'redeem_success', 'redeem_failed')),
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  visitor_hash text,
  platform text CHECK (platform IS NULL OR platform IN ('web', 'ios', 'android')),
  is_new_user boolean,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX offer_link_events_link_idx ON public.offer_link_events (link_id, event, created_at DESC);
CREATE INDEX offer_link_events_dedupe_idx ON public.offer_link_events (link_id, event, visitor_hash, created_at DESC);

-- Failed redemption attempts per user (rate limiting).
CREATE TABLE public.offer_link_attempts (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  window_start timestamptz NOT NULL DEFAULT now(),
  failed_count integer NOT NULL DEFAULT 0
);

-- RLS: admins read links through admin RPCs; users read only their own grants and redemptions.
ALTER TABLE public.offer_link_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offer_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offer_link_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_plan_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offer_link_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offer_link_attempts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.offer_link_settings, public.offer_links, public.offer_link_redemptions,
  public.user_plan_grants, public.offer_link_events, public.offer_link_attempts
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.offer_link_redemptions, public.user_plan_grants TO authenticated;
GRANT ALL ON public.offer_link_settings, public.offer_links, public.offer_link_redemptions,
  public.user_plan_grants, public.offer_link_events, public.offer_link_attempts TO service_role;

CREATE POLICY "Users read own offer redemptions" ON public.offer_link_redemptions
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "Users read own plan grants" ON public.user_plan_grants
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- Legacy promo tables: remove client write paths. Any signed-in user could insert their own
-- redemption rows ("Users can insert own redemptions"). Admin/staff policies are unchanged.
DROP POLICY IF EXISTS "Users can insert own redemptions" ON public.promo_code_redemptions;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.promo_code_redemptions FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.promo_codes FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.promotions FROM PUBLIC, anon, authenticated;

COMMIT;
