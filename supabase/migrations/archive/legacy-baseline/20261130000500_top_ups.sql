-- Top-ups for agents/companies (topUps.enabled). Legal Addendum B §B6. FILE ONLY — not run.
-- Fixed-price prepaid bundles; nothing per claim/group/renter/lease; no renter purchases.

CREATE TABLE IF NOT EXISTS public.top_up_purchases (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  bundle_id     text NOT NULL CHECK (bundle_id IN ('listings_5','pi_100','shortlist_50','seat_1','pass_7d')), -- claims_5 dropped (Errol 7:02 PM ET)
  grants        jsonb NOT NULL CHECK (NOT (grants ? 'claims')), -- claims never sold as top-ups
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
DROP POLICY IF EXISTS tup_select_own ON public.top_up_purchases;
CREATE POLICY tup_select_own ON public.top_up_purchases FOR SELECT USING (user_id = auth.uid());
-- No client INSERT/UPDATE/DELETE: only Edge Functions (service role) write.

-- Buyers must be agents or companies (never renters / individual hosts).
CREATE OR REPLACE FUNCTION public.top_up_buyer_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r text; ht text; n_month int; n_day int;
BEGIN
  SELECT role, host_type INTO r, ht FROM users WHERE id = NEW.user_id;
  IF coalesce(r,'') <> 'host' OR coalesce(ht,'') NOT IN ('agent','company') THEN
    RAISE EXCEPTION 'top-ups are for agents and companies only';
  END IF;
  SELECT count(*) FILTER (WHERE purchased_at >= date_trunc('month', now())),
         count(*) FILTER (WHERE purchased_at >= now() - interval '1 day')
    INTO n_month, n_day FROM top_up_purchases WHERE user_id = NEW.user_id AND status <> 'refunded';
  IF n_month >= 10 OR n_day >= 3 THEN RAISE EXCEPTION 'top-up purchase cap reached'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_top_up_buyer_guard ON public.top_up_purchases;
CREATE TRIGGER trg_top_up_buyer_guard BEFORE INSERT ON public.top_up_purchases
  FOR EACH ROW EXECUTE FUNCTION public.top_up_buyer_guard();

-- Per-day action limits (claims 10/day, outreach 40/day). Not raised by any top-up or plan.
CREATE TABLE IF NOT EXISTS public.daily_action_counters (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day     date NOT NULL DEFAULT (now() AT TIME ZONE 'America/New_York')::date,
  kind    text NOT NULL CHECK (kind IN ('claims','outreach')),
  count   integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, kind)
);
ALTER TABLE public.daily_action_counters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS dac_select_own ON public.daily_action_counters;
CREATE POLICY dac_select_own ON public.daily_action_counters FOR SELECT USING (user_id = auth.uid());

-- Atomically consume one action; returns false when today's limit is reached.
CREATE OR REPLACE FUNCTION public.consume_daily_action(p_kind text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE lim int := CASE p_kind WHEN 'claims' THEN 10 WHEN 'outreach' THEN 40 ELSE 0 END; c int;
BEGIN
  IF auth.uid() IS NULL OR lim = 0 THEN RETURN false; END IF;
  INSERT INTO daily_action_counters (user_id, kind, count) VALUES (auth.uid(), p_kind, 1)
  ON CONFLICT (user_id, day, kind) DO UPDATE SET count = daily_action_counters.count + 1
    WHERE daily_action_counters.count < lim
  RETURNING count INTO c;
  RETURN c IS NOT NULL;
END $$;
REVOKE ALL ON FUNCTION public.consume_daily_action(text) FROM public;
GRANT EXECUTE ON FUNCTION public.consume_daily_action(text) TO authenticated;
