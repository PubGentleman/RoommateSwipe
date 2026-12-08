-- Draft 72: server-side listing boosts (Errol's go Dec 7 2026 5:39 PM ET; NOT applied until Elon says go).
-- Durations (must match supabase/functions/_shared/boosts.ts): quick 24h $2.99, standard 72h $4.99, extended 168h (7 days) $7.99.
-- Real listing columns: boost_active / boost_expires_at / boost_duration / boost_used_freeboost / boost_includes_featured_badge.
-- Functions:
--   activate_listing_boost(listing, tier, 'credit'|'free')  authenticated: spends 1 credit or 1 free boost and boosts the
--       caller's own listing, in one transaction (row locks), writes boost_history.
--   get_my_boost_balance()                                  authenticated: own credits + free boosts left.
--   apply_paid_listing_boost(...)                           service_role (stripe-webhook): paid Checkout boost, idempotent per Checkout Session.
--   add_boost_credits(...)                                  service_role (stripe-webhook): boost pack credits, idempotent per Checkout Session.
-- Expiry needs no cron: a boost is live only while boost_active AND boost_expires_at > now(); readers filter on that.
BEGIN;

ALTER TABLE public.boost_history ADD COLUMN IF NOT EXISTS stripe_checkout_session_id text;
CREATE UNIQUE INDEX IF NOT EXISTS boost_history_checkout_session_uidx
  ON public.boost_history (stripe_checkout_session_id) WHERE stripe_checkout_session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS listings_boost_live_idx ON public.listings (boost_expires_at) WHERE boost_active;

CREATE OR REPLACE FUNCTION private.boost_tier_hours(p_boost_type text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_boost_type WHEN 'quick' THEN 24 WHEN 'standard' THEN 72 WHEN 'extended' THEN 168 END
$$;

CREATE OR REPLACE FUNCTION private.boost_tier_duration(p_boost_type text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_boost_type WHEN 'quick' THEN '24h' WHEN 'standard' THEN '72h' WHEN 'extended' THEN '7d' END
$$;
REVOKE ALL ON FUNCTION private.boost_tier_hours(text), private.boost_tier_duration(text) FROM PUBLIC, anon, authenticated;

-- Internal: boost one listing (caller already checked ownership and payment). Extends a live boost instead of cutting it short.
CREATE OR REPLACE FUNCTION private.boost_listing_row(
  p_listing_id uuid, p_host_id uuid, p_boost_type text, p_started_at timestamptz,
  p_used_free boolean, p_used_credit boolean, p_price_cents integer, p_checkout_session_id text
) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_hours integer := private.boost_tier_hours(p_boost_type); v_title text; v_until timestamptz; v_exp timestamptz;
BEGIN
  IF v_hours IS NULL THEN RAISE EXCEPTION 'Unknown boost type' USING errcode = '22023'; END IF;
  SELECT l.title, CASE WHEN l.boost_active AND l.boost_expires_at > p_started_at THEN l.boost_expires_at END
    INTO v_title, v_until FROM public.listings l WHERE l.id = p_listing_id FOR UPDATE;
  v_exp := coalesce(v_until, p_started_at) + make_interval(hours => v_hours);
  UPDATE public.listings SET boost_active = true, boost_expires_at = v_exp,
         boost_duration = private.boost_tier_duration(p_boost_type), boost_used_freeboost = p_used_free,
         boost_includes_featured_badge = (p_boost_type <> 'quick'), boost_badge_label = NULL
   WHERE id = p_listing_id;
  INSERT INTO public.boost_history (host_id, listing_id, listing_title, boost_type, duration, started_at, expires_at,
                                    used_free_boost, used_credit, price_paid_cents, stripe_checkout_session_id)
  VALUES (p_host_id, p_listing_id, v_title, p_boost_type, v_hours || 'h', p_started_at, v_exp,
          p_used_free, p_used_credit, coalesce(p_price_cents, 0), p_checkout_session_id);
  RETURN v_exp;
END $$;
REVOKE ALL ON FUNCTION private.boost_listing_row(uuid, uuid, text, timestamptz, boolean, boolean, integer, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.activate_listing_boost(p_listing_id uuid, p_boost_type text, p_source text)
RETURNS TABLE (expires_at timestamptz, credits_remaining integer, free_boosts_remaining integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); v_host uuid; v_credits jsonb; v_have integer; v_free integer; v_exp timestamptz;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF NOT public.is_host_account() THEN RAISE EXCEPTION 'Boosts are for host accounts.' USING errcode = '42501'; END IF;
  IF private.boost_tier_hours(p_boost_type) IS NULL THEN RAISE EXCEPTION 'Unknown boost type' USING errcode = '22023'; END IF;
  IF p_source IS NULL OR p_source NOT IN ('credit', 'free') THEN RAISE EXCEPTION 'Unknown boost source' USING errcode = '22023'; END IF;

  SELECT l.host_id INTO v_host FROM public.listings l WHERE l.id = p_listing_id FOR UPDATE;
  IF NOT FOUND OR v_host IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'You can only boost listings you own.' USING errcode = '42501';
  END IF;

  SELECT h.boost_credits INTO v_credits FROM public.host_subscriptions h WHERE h.user_id = v_uid FOR UPDATE;
  SELECT coalesce(u.host_free_boosts_remaining, 0) INTO v_free FROM public.users u WHERE u.id = v_uid FOR UPDATE;
  v_have := coalesce((v_credits ->> p_boost_type)::integer, 0);

  IF p_source = 'credit' THEN
    IF v_have < 1 THEN RAISE EXCEPTION 'No % boost credits left.', p_boost_type USING errcode = 'P0001'; END IF;
    v_have := v_have - 1;
    UPDATE public.host_subscriptions SET boost_credits = jsonb_set(coalesce(boost_credits, '{}'::jsonb), ARRAY[p_boost_type], to_jsonb(v_have), true),
           updated_at = now()
     WHERE user_id = v_uid;
  ELSE
    IF v_free < 1 THEN RAISE EXCEPTION 'No free boosts left this month.' USING errcode = 'P0001'; END IF;
    v_free := v_free - 1;
    UPDATE public.users SET host_free_boosts_remaining = v_free WHERE id = v_uid;
  END IF;

  v_exp := private.boost_listing_row(p_listing_id, v_uid, p_boost_type, now(), p_source = 'free', p_source = 'credit', 0, NULL);
  RETURN QUERY SELECT v_exp, v_have, v_free;
END $$;
REVOKE ALL ON FUNCTION public.activate_listing_boost(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_listing_boost(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_boost_balance()
RETURNS TABLE (quick integer, standard integer, extended integer, free_boosts_remaining integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((h.boost_credits ->> 'quick')::integer, 0), coalesce((h.boost_credits ->> 'standard')::integer, 0),
         coalesce((h.boost_credits ->> 'extended')::integer, 0), coalesce(u.host_free_boosts_remaining, 0)
    FROM public.users u LEFT JOIN public.host_subscriptions h ON h.user_id = u.id
   WHERE u.id = (SELECT auth.uid())
$$;
REVOKE ALL ON FUNCTION public.get_my_boost_balance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_boost_balance() TO authenticated;

-- stripe-webhook: a paid Checkout boost. Returns 'applied' or 'duplicate'. Raises on bad input / wrong owner.
CREATE OR REPLACE FUNCTION public.apply_paid_listing_boost(
  p_listing_id uuid, p_host_id uuid, p_boost_type text, p_hours integer, p_started_at timestamptz,
  p_price_cents integer, p_checkout_session_id text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_host uuid;
BEGIN
  IF p_checkout_session_id IS NULL OR p_checkout_session_id = '' THEN RAISE EXCEPTION 'checkout session id required' USING errcode = '22023'; END IF;
  IF private.boost_tier_hours(p_boost_type) IS DISTINCT FROM p_hours THEN RAISE EXCEPTION 'boost type and duration do not match' USING errcode = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('boost:' || p_checkout_session_id));
  IF EXISTS (SELECT 1 FROM public.boost_history b WHERE b.stripe_checkout_session_id = p_checkout_session_id) THEN RETURN 'duplicate'; END IF;
  SELECT l.host_id INTO v_host FROM public.listings l WHERE l.id = p_listing_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'listing not found' USING errcode = 'P0002'; END IF;
  IF p_host_id IS NOT NULL AND v_host IS DISTINCT FROM p_host_id THEN RAISE EXCEPTION 'ownership mismatch' USING errcode = '42501'; END IF;
  PERFORM private.boost_listing_row(p_listing_id, v_host, p_boost_type, coalesce(p_started_at, now()), false, false, p_price_cents, p_checkout_session_id);
  RETURN 'applied';
END $$;
REVOKE ALL ON FUNCTION public.apply_paid_listing_boost(uuid, uuid, text, integer, timestamptz, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_paid_listing_boost(uuid, uuid, text, integer, timestamptz, integer, text) TO service_role;

-- stripe-webhook: a paid boost pack. Returns 'applied' or 'duplicate'.
CREATE OR REPLACE FUNCTION public.add_boost_credits(
  p_user_id uuid, p_boost_type text, p_quantity integer, p_amount_cents integer, p_pack_id text, p_checkout_session_id text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_zero jsonb := '{"quick":0,"standard":0,"extended":0}'::jsonb;
BEGIN
  IF p_checkout_session_id IS NULL OR p_checkout_session_id = '' THEN RAISE EXCEPTION 'checkout session id required' USING errcode = '22023'; END IF;
  IF private.boost_tier_hours(p_boost_type) IS NULL THEN RAISE EXCEPTION 'Unknown boost type' USING errcode = '22023'; END IF;
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 50 THEN RAISE EXCEPTION 'bad quantity' USING errcode = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('boostpack:' || p_checkout_session_id));
  IF EXISTS (SELECT 1 FROM public.host_transactions t WHERE t.type = 'boost_purchase' AND t.metadata ->> 'checkout_session_id' = p_checkout_session_id) THEN
    RETURN 'duplicate';
  END IF;
  INSERT INTO public.host_subscriptions AS h (user_id, boost_credits)
  VALUES (p_user_id, jsonb_set(v_zero, ARRAY[p_boost_type], to_jsonb(p_quantity)))
  ON CONFLICT (user_id) DO UPDATE
     SET boost_credits = jsonb_set(v_zero || coalesce(h.boost_credits, '{}'::jsonb), ARRAY[p_boost_type],
                                   to_jsonb(coalesce((h.boost_credits ->> p_boost_type)::integer, 0) + p_quantity)),
         updated_at = now();
  INSERT INTO public.host_transactions (host_id, type, amount_cents, description, metadata)
  VALUES (p_user_id, 'boost_purchase', coalesce(p_amount_cents, 0), 'Boost pack: ' || coalesce(p_pack_id, '') || ' (' || p_quantity || ' x ' || p_boost_type || ')',
          jsonb_build_object('pack_id', p_pack_id, 'boost_type', p_boost_type, 'quantity', p_quantity, 'checkout_session_id', p_checkout_session_id));
  RETURN 'applied';
END $$;
REVOKE ALL ON FUNCTION public.add_boost_credits(uuid, text, integer, integer, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_boost_credits(uuid, text, integer, integer, text, text) TO service_role;

COMMIT;
