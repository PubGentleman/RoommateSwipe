-- Later additive tables the app already calls, with owner/admin RLS only.
-- Skipped from the source migrations: DROP/UPDATE/DELETE/DROP POLICY, reports
-- (table already exists), listing_demand / area_preference_stats (already exist),
-- seed data, and preference-model clamp trigger.

-- 056 (new tables only)
CREATE TABLE IF NOT EXISTS public.renter_activity_events (
  id BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL,
  city TEXT,
  neighborhood TEXT,
  zip_code TEXT,
  state TEXT,
  listing_id UUID,
  bedrooms INTEGER,
  price NUMERIC,
  filter_data JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  event_date DATE DEFAULT CURRENT_DATE
);
CREATE INDEX IF NOT EXISTS idx_rae_type_date ON public.renter_activity_events(event_type, event_date);
CREATE INDEX IF NOT EXISTS idx_rae_city_date ON public.renter_activity_events(city, event_date);
CREATE INDEX IF NOT EXISTS idx_rae_zip_date ON public.renter_activity_events(zip_code, event_date);
CREATE INDEX IF NOT EXISTS idx_rae_neighborhood ON public.renter_activity_events(neighborhood, event_date);
CREATE INDEX IF NOT EXISTS idx_rae_listing ON public.renter_activity_events(listing_id, event_date);
ALTER TABLE public.renter_activity_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can insert events"
  ON public.renter_activity_events FOR INSERT
  TO authenticated
  WITH CHECK (true);
CREATE POLICY "No direct reads on raw events"
  ON public.renter_activity_events FOR SELECT
  TO authenticated
  USING (false);

CREATE TABLE IF NOT EXISTS public.neighborhood_demand (
  id BIGSERIAL PRIMARY KEY,
  city TEXT NOT NULL,
  neighborhood TEXT,
  zip_code TEXT,
  state TEXT,
  period_type TEXT NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  total_searches INTEGER DEFAULT 0,
  total_listing_views INTEGER DEFAULT 0,
  total_saves INTEGER DEFAULT 0,
  total_interests INTEGER DEFAULT 0,
  unique_listings_viewed INTEGER DEFAULT 0,
  avg_budget_min NUMERIC,
  avg_budget_max NUMERIC,
  median_budget NUMERIC,
  most_wanted_bedrooms INTEGER,
  bedroom_distribution JSONB DEFAULT '{}',
  top_amenities JSONB DEFAULT '[]',
  amenity_demand JSONB DEFAULT '{}',
  active_listings_count INTEGER DEFAULT 0,
  avg_listing_price NUMERIC,
  median_listing_price NUMERIC,
  demand_supply_ratio NUMERIC,
  competition_level TEXT,
  price_gap NUMERIC,
  search_trend NUMERIC,
  price_trend NUMERIC,
  computed_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(city, neighborhood, zip_code, period_type, period_start)
);
CREATE INDEX IF NOT EXISTS idx_nd_city_period ON public.neighborhood_demand(city, period_type, period_start DESC);
CREATE INDEX IF NOT EXISTS idx_nd_zip ON public.neighborhood_demand(zip_code, period_type, period_start DESC);
CREATE INDEX IF NOT EXISTS idx_nd_competition ON public.neighborhood_demand(city, competition_level);
ALTER TABLE public.neighborhood_demand ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read demand data"
  ON public.neighborhood_demand FOR SELECT
  TO authenticated
  USING (true);

-- 109 new tables only
CREATE TABLE IF NOT EXISTS public.app_config (
  key text PRIMARY KEY,
  value boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.users(id)
);
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can manage app_config" ON public.app_config
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'));
CREATE POLICY "Authenticated users can read app_config" ON public.app_config
  FOR SELECT TO authenticated
  USING (auth.role() = 'authenticated');

CREATE TABLE IF NOT EXISTS public.notifications_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL,
  target text NOT NULL DEFAULT 'all',
  target_users uuid[],
  deep_link text,
  scheduled_for timestamptz,
  sent_at timestamptz,
  created_by uuid REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.notifications_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can manage notifications_log" ON public.notifications_log
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'));
CREATE INDEX IF NOT EXISTS idx_notifications_log_created ON public.notifications_log(created_at DESC);

CREATE TABLE IF NOT EXISTS public.photo_moderation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id),
  photo_url text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  rejection_reason text,
  reviewed_by uuid REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
ALTER TABLE public.photo_moderation ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can manage photo_moderation" ON public.photo_moderation
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin'));
CREATE INDEX IF NOT EXISTS idx_photo_moderation_status ON public.photo_moderation(status);
CREATE INDEX IF NOT EXISTS idx_photo_moderation_user ON public.photo_moderation(user_id);

-- 00100
CREATE TABLE IF NOT EXISTS public.match_learning_signals (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  signal_type   text NOT NULL CHECK (signal_type IN
                  ('like','super_like','pass','match','reply','multi_message','moved_in','stated_success','unmatch','block')),
  features      jsonb,
  score         numeric,
  confidence    numeric,
  explore       boolean NOT NULL DEFAULT false,
  model_version text NOT NULL DEFAULT 'smart-v1',
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS match_learning_signals_user_idx ON public.match_learning_signals (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS match_learning_signals_pair_idx ON public.match_learning_signals (user_id, target_user_id);
CREATE UNIQUE INDEX IF NOT EXISTS match_learning_signals_outcome_once
  ON public.match_learning_signals (user_id, target_user_id, signal_type)
  WHERE signal_type IN ('match','reply','multi_message','moved_in','stated_success');
ALTER TABLE public.match_learning_signals ENABLE ROW LEVEL SECURITY;
CREATE POLICY mls_select_own ON public.match_learning_signals
  FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY mls_insert_own ON public.match_learning_signals
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND signal_type IN ('like','super_like','pass','unmatch','block','stated_success'));

CREATE TABLE IF NOT EXISTS public.match_preference_models (
  user_id       uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  adjustments   jsonb NOT NULL,
  signal_count  integer NOT NULL DEFAULT 0,
  model_version text NOT NULL DEFAULT 'smart-v1',
  updated_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.match_preference_models ENABLE ROW LEVEL SECURITY;
CREATE POLICY mpm_rw_own ON public.match_preference_models
  FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.deck_new_match_alerts (
  user_id     uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  enabled     boolean NOT NULL DEFAULT false,
  city        text,
  filters     jsonb NOT NULL DEFAULT '{}'::jsonb,
  min_score   numeric,
  last_notified_at timestamptz,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.deck_new_match_alerts ENABLE ROW LEVEL SECURITY;
CREATE POLICY dnma_rw_own ON public.deck_new_match_alerts
  FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.matching_optin_boost_log (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind         text NOT NULL CHECK (kind IN ('age','zodiac')),
  viewer_id    uuid NOT NULL,
  candidate_id uuid NOT NULL,
  points       numeric NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.matching_optin_boost_log ENABLE ROW LEVEL SECURITY;

-- 00500
CREATE TABLE IF NOT EXISTS public.top_up_purchases (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bundle_id     text NOT NULL CHECK (bundle_id IN ('listings_5','pi_100','shortlist_50','seat_1','pass_7d')),
  grants        jsonb NOT NULL CHECK (NOT (grants ? 'claims')),
  used          jsonb NOT NULL DEFAULT '{}'::jsonb,
  price_cents   integer NOT NULL CHECK (price_cents > 0),
  purchased_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL CHECK (expires_at > purchased_at),
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','refunded')),
  refund_reason text CHECK (refund_reason IS NULL OR refund_reason IN ('unused_balance','billing_error')),
  terms_version text NOT NULL,
  stripe_checkout_session_id text UNIQUE,
  stripe_payment_intent_id   text
);
CREATE INDEX IF NOT EXISTS top_up_purchases_user_idx ON public.top_up_purchases (user_id, purchased_at DESC);
ALTER TABLE public.top_up_purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY tup_select_own ON public.top_up_purchases
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.daily_action_counters (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day     date NOT NULL DEFAULT (now() AT TIME ZONE 'America/New_York')::date,
  kind    text NOT NULL CHECK (kind IN ('claims','outreach')),
  count   integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, kind)
);
ALTER TABLE public.daily_action_counters ENABLE ROW LEVEL SECURITY;
CREATE POLICY dac_select_own ON public.daily_action_counters
  FOR SELECT TO authenticated USING (user_id = auth.uid());

-- 00700
CREATE TABLE IF NOT EXISTS public.license_records (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  state char(2) NOT NULL,
  license_type text NOT NULL CHECK (license_type IN ('salesperson','associate_broker','broker','brokerage')),
  license_number text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','manual_review','rejected','suspended')),
  expires_on date,
  checked_at timestamptz NOT NULL DEFAULT now(),
  provider text NOT NULL DEFAULT 'manual_review'
);
CREATE UNIQUE INDEX IF NOT EXISTS license_records_state_number
  ON public.license_records (state, license_type, upper(license_number));
ALTER TABLE public.license_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY license_records_select_own ON public.license_records
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE TABLE IF NOT EXISTS public.license_review_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  state char(2) NOT NULL,
  license_type text NOT NULL,
  license_number text NOT NULL,
  legal_name text,
  sponsoring_brokerage text,
  representative_broker text,
  reason text,
  failed_checks text[] NOT NULL DEFAULT '{}',
  lookup_url text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid
);
CREATE INDEX IF NOT EXISTS license_review_open ON public.license_review_queue (created_at) WHERE status = 'open';
ALTER TABLE public.license_review_queue ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.license_audit_log (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL,
  event text NOT NULL CHECK (event IN ('signup_check','nightly_check','admin_approve','admin_reject','suspend','restore')),
  provider text NOT NULL,
  outcome text,
  failed_checks text[] NOT NULL DEFAULT '{}',
  source_url text,
  source_updated_at timestamptz,
  actor_id uuid,
  from_status text,
  to_status text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.license_audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY license_audit_select_own ON public.license_audit_log
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- 068 view over existing listing_views
CREATE OR REPLACE VIEW public.listing_view_stats AS
SELECT
  listing_id,
  COUNT(DISTINCT viewer_id) AS unique_viewers,
  SUM(view_count) AS total_impressions,
  MIN(view_date) AS first_view_date,
  MAX(last_viewed_at) AS last_view_at,
  COUNT(DISTINCT viewer_id) FILTER (
    WHERE view_date >= CURRENT_DATE - interval '30 days'
  ) AS viewers_last_30,
  COUNT(DISTINCT viewer_id) FILTER (
    WHERE view_date >= CURRENT_DATE - interval '7 days'
  ) AS viewers_last_7
FROM public.listing_views
GROUP BY listing_id;
GRANT SELECT ON public.listing_view_stats TO authenticated;
REVOKE ALL ON public.listing_view_stats FROM anon;
