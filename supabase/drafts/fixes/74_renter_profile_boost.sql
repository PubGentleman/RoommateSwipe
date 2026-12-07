-- Draft 74: paid renter profile boosts (Errol, Dec 7 2026 6:07 PM ET build; 6:09 PM ET "make renters live").
-- NOT applied until the deploy is started. Apply AFTER 72 and 73 (73 already blocks client writes to public.boosts; unchanged here).
-- Catalog (must match supabase/functions/_shared/renterMonetization.ts PROFILE_BOOST_TIERS):
--   quick 24h $1.99, standard 72h (3 days) $3.99, extended 168h (7 days) $5.99. Renter accounts only.
-- Functions:
--   apply_paid_profile_boost(...)  service_role (stripe-webhook): inserts or extends the renter's boosts row atomically,
--                                  idempotent per Checkout Session, writes profile_boost_purchases (history).
--   get_my_profile_boost()         authenticated: the caller's own live profile boost (is_active AND expires_at > now()).
-- Expiry needs no cron: a profile boost is live only while is_active AND expires_at > now().
BEGIN;

-- boosts.duration_hours only allowed 12/24/48; profile boosts add 72 (3 days) and 168 (7 days).
ALTER TABLE public.boosts DROP CONSTRAINT IF EXISTS boosts_duration_hours_check;
ALTER TABLE public.boosts ADD CONSTRAINT boosts_duration_hours_check
  CHECK (duration_hours IS NULL OR duration_hours = ANY (ARRAY[12, 24, 48, 72, 168]));

CREATE TABLE IF NOT EXISTS public.profile_boost_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  boost_id uuid REFERENCES public.boosts(id) ON DELETE SET NULL,
  boost_type text NOT NULL CHECK (boost_type IN ('quick', 'standard', 'extended')),
  duration_hours integer NOT NULL CHECK (duration_hours IN (24, 72, 168)),
  started_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  price_paid_cents integer NOT NULL DEFAULT 0,
  stripe_checkout_session_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS profile_boost_purchases_user_idx ON public.profile_boost_purchases (user_id, created_at DESC);
ALTER TABLE public.profile_boost_purchases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_boost_purchases FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profile_boost_purchases TO authenticated;
DROP POLICY IF EXISTS profile_boost_purchases_select_own ON public.profile_boost_purchases;
CREATE POLICY profile_boost_purchases_select_own ON public.profile_boost_purchases FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.apply_paid_profile_boost(
  p_user_id uuid, p_boost_type text, p_hours integer, p_started_at timestamptz,
  p_price_cents integer, p_checkout_session_id text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_role text; v_hours integer; v_boost_id uuid; v_until timestamptz; v_exp timestamptz; v_started timestamptz := coalesce(p_started_at, now());
BEGIN
  IF p_checkout_session_id IS NULL OR p_checkout_session_id = '' THEN RAISE EXCEPTION 'checkout session id required' USING errcode = '22023'; END IF;
  v_hours := CASE p_boost_type WHEN 'quick' THEN 24 WHEN 'standard' THEN 72 WHEN 'extended' THEN 168 END;
  IF v_hours IS NULL OR v_hours IS DISTINCT FROM p_hours THEN RAISE EXCEPTION 'boost type and duration do not match' USING errcode = '22023'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('profileboost:' || p_checkout_session_id));
  IF EXISTS (SELECT 1 FROM public.profile_boost_purchases h WHERE h.stripe_checkout_session_id = p_checkout_session_id) THEN
    RETURN 'duplicate';
  END IF;

  -- Renter accounts only (same role rule as public.current_app_role()).
  SELECT CASE
           WHEN u.role IN ('admin', 'support') THEN 'admin'
           WHEN u.host_type = 'company' OR u.role = 'company' THEN 'company'
           WHEN u.host_type = 'agent' OR u.role = 'agent' THEN 'agent'
           WHEN u.role = 'host' THEN 'host'
           ELSE 'renter'
         END
    INTO v_role FROM public.users u WHERE u.id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'user not found' USING errcode = 'P0002'; END IF;
  IF v_role <> 'renter' THEN RAISE EXCEPTION 'profile boosts are for renter accounts' USING errcode = '42501'; END IF;

  -- Serialize per renter; extend the live boost instead of cutting it short. Keep one row per renter.
  PERFORM pg_advisory_xact_lock(hashtext('profileboost:user:' || p_user_id::text));
  SELECT b.id, CASE WHEN b.is_active AND b.expires_at > v_started THEN b.expires_at END
    INTO v_boost_id, v_until
    FROM public.boosts b WHERE b.user_id = p_user_id
   ORDER BY (b.is_active AND b.expires_at > v_started) DESC, b.expires_at DESC
   LIMIT 1 FOR UPDATE;
  v_exp := coalesce(v_until, v_started) + make_interval(hours => v_hours);

  IF v_boost_id IS NULL THEN
    INSERT INTO public.boosts (user_id, is_active, expires_at, duration_hours)
    VALUES (p_user_id, true, v_exp, v_hours) RETURNING id INTO v_boost_id;
  ELSE
    UPDATE public.boosts SET is_active = true, expires_at = v_exp, duration_hours = v_hours WHERE id = v_boost_id;
    UPDATE public.boosts SET is_active = false WHERE user_id = p_user_id AND id <> v_boost_id AND is_active;
  END IF;

  INSERT INTO public.profile_boost_purchases (user_id, boost_id, boost_type, duration_hours, started_at, expires_at, price_paid_cents, stripe_checkout_session_id)
  VALUES (p_user_id, v_boost_id, p_boost_type, v_hours, v_started, v_exp, coalesce(p_price_cents, 0), p_checkout_session_id);
  RETURN 'applied';
END $$;
REVOKE ALL ON FUNCTION public.apply_paid_profile_boost(uuid, text, integer, timestamptz, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_paid_profile_boost(uuid, text, integer, timestamptz, integer, text) TO service_role;

CREATE OR REPLACE FUNCTION public.get_my_profile_boost()
RETURNS TABLE (is_boosted boolean, expires_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(bool_or(b.is_active AND b.expires_at > now()), false),
         max(b.expires_at) FILTER (WHERE b.is_active AND b.expires_at > now())
    FROM public.boosts b WHERE b.user_id = (SELECT auth.uid())
$$;
REVOKE ALL ON FUNCTION public.get_my_profile_boost() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile_boost() TO authenticated;

COMMIT;
