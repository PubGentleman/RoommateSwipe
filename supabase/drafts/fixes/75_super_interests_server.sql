-- Draft 75: Super Interests on the server (Errol, Dec 7 2026 6:18 PM ET "go"). NOT applied until the deploy is started.
-- Catalog (must match supabase/functions/_shared/renterMonetization.ts SUPER_INTEREST_PACKS):
--   si_1 1 for $0.99, si_3 3 for $1.99, si_10 10 for $4.99. Renter accounts only.
-- Free: every renter 1 per week (week starts Monday 00:00 America/New_York); Plus 5 per month; Elite unlimited.
-- Tables:
--   super_interest_balances(user_id, paid_credits, free_weekly_used, free_weekly_period_start, free_monthly_used, free_monthly_period_start)
--   super_interest_purchases(history + idempotency per Checkout Session)
-- Functions:
--   send_super_interest(recipient)        authenticated renter: spends free (weekly/monthly) first, then a paid credit, and
--                                         inserts the super_interest interest card, atomically. Out of credits -> P0001.
--   get_my_super_interest_balance()       authenticated: free left, resets_at, paid credits, plan tier.
--   add_super_interest_credits(...)       service_role (stripe-webhook): paid pack, idempotent per Checkout Session.
-- Client writes to the balance are impossible: no INSERT/UPDATE/DELETE grants and no write policies.
BEGIN;

CREATE TABLE IF NOT EXISTS public.super_interest_balances (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  paid_credits integer NOT NULL DEFAULT 0 CHECK (paid_credits >= 0),
  free_weekly_used integer NOT NULL DEFAULT 0 CHECK (free_weekly_used >= 0),
  free_weekly_period_start timestamptz,
  free_monthly_used integer NOT NULL DEFAULT 0 CHECK (free_monthly_used >= 0),
  free_monthly_period_start timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.super_interest_balances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.super_interest_balances FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.super_interest_balances TO authenticated;
DROP POLICY IF EXISTS super_interest_balances_select_own ON public.super_interest_balances;
CREATE POLICY super_interest_balances_select_own ON public.super_interest_balances FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS public.super_interest_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  pack_id text NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 50),
  amount_cents integer NOT NULL DEFAULT 0,
  stripe_checkout_session_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.super_interest_purchases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.super_interest_purchases FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.super_interest_purchases TO authenticated;
DROP POLICY IF EXISTS super_interest_purchases_select_own ON public.super_interest_purchases;
CREATE POLICY super_interest_purchases_select_own ON public.super_interest_purchases FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- Renter plan for Super Interests: 'elite' | 'plus' | 'basic' from public.subscriptions (active / trialing / cancelling).
CREATE OR REPLACE FUNCTION private.super_interest_plan(p_user_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = p_user_id AND s.plan = 'elite' AND s.status IN ('active', 'trialing', 'cancelling')) THEN 'elite'
    WHEN EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.user_id = p_user_id AND s.plan = 'plus' AND s.status IN ('active', 'trialing', 'cancelling')) THEN 'plus'
    ELSE 'basic' END
$$;

CREATE OR REPLACE FUNCTION private.super_interest_week_start(p_at timestamptz) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT date_trunc('week', p_at AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York'
$$;
CREATE OR REPLACE FUNCTION private.super_interest_month_start(p_at timestamptz) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT date_trunc('month', p_at AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York'
$$;
REVOKE ALL ON FUNCTION private.super_interest_plan(uuid), private.super_interest_week_start(timestamptz), private.super_interest_month_start(timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.send_super_interest(p_recipient_id uuid)
RETURNS TABLE (interest_card_id uuid, spent_from text, free_remaining integer, paid_credits integer, unlimited boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid(); v_plan text; v_bal public.super_interest_balances%ROWTYPE;
  v_week timestamptz := private.super_interest_week_start(now()); v_month timestamptz := private.super_interest_month_start(now());
  v_week_used integer; v_month_used integer; v_card uuid; v_existing record; v_spent text; v_free_left integer; v_unlimited boolean := false;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF p_recipient_id IS NULL OR p_recipient_id = v_uid THEN RAISE EXCEPTION 'Choose someone else.' USING errcode = '22023'; END IF;
  IF public.current_app_role() <> 'renter' THEN RAISE EXCEPTION 'Super Interests are for renter accounts.' USING errcode = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_recipient_id) THEN RAISE EXCEPTION 'That person is not available.' USING errcode = 'P0002'; END IF;

  INSERT INTO public.super_interest_balances (user_id) VALUES (v_uid) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_bal FROM public.super_interest_balances b WHERE b.user_id = v_uid FOR UPDATE;
  v_plan := private.super_interest_plan(v_uid);
  v_week_used := CASE WHEN v_bal.free_weekly_period_start IS NULL OR v_bal.free_weekly_period_start < v_week THEN 0 ELSE v_bal.free_weekly_used END;
  v_month_used := CASE WHEN v_bal.free_monthly_period_start IS NULL OR v_bal.free_monthly_period_start < v_month THEN 0 ELSE v_bal.free_monthly_used END;

  -- Already sent? Don't charge twice.
  SELECT ic.id, ic.action INTO v_existing FROM public.interest_cards ic WHERE ic.sender_id = v_uid AND ic.recipient_id = p_recipient_id FOR UPDATE;
  IF FOUND AND v_existing.action = 'super_interest' THEN
    RETURN QUERY SELECT v_existing.id, 'already_sent'::text,
      CASE WHEN v_plan = 'elite' THEN NULL WHEN v_plan = 'plus' THEN greatest(0, 5 - v_month_used) ELSE greatest(0, 1 - v_week_used) END,
      v_bal.paid_credits, v_plan = 'elite';
    RETURN;
  END IF;

  IF v_plan = 'elite' THEN
    v_spent := 'unlimited'; v_unlimited := true;
  ELSIF v_plan = 'plus' AND v_month_used < 5 THEN
    v_month_used := v_month_used + 1; v_spent := 'free_monthly';
  ELSIF v_plan = 'basic' AND v_week_used < 1 THEN
    v_week_used := v_week_used + 1; v_spent := 'free_weekly';
  ELSIF v_bal.paid_credits > 0 THEN
    v_spent := 'paid';
  ELSE
    RAISE EXCEPTION 'No Super Interests left. Your free Super Interest resets soon, or buy more.' USING errcode = 'P0001';
  END IF;

  -- aliases: the OUT column paid_credits (RETURNS TABLE) would otherwise be ambiguous with the table column
  UPDATE public.super_interest_balances sib SET
    paid_credits = CASE WHEN v_spent = 'paid' THEN sib.paid_credits - 1 ELSE sib.paid_credits END,
    free_weekly_used = v_week_used, free_weekly_period_start = v_week,
    free_monthly_used = v_month_used, free_monthly_period_start = v_month,
    updated_at = now()
  WHERE sib.user_id = v_uid;

  IF v_existing.id IS NOT NULL THEN
    -- Upgrade an earlier like / pass. The BEFORE UPDATE guard forbids changing action while auth.uid() is set, so
    -- replace the row; the AFTER INSERT triggers (mutual match + super-interest alert) then run.
    DELETE FROM public.interest_cards WHERE id = v_existing.id;
  END IF;
  INSERT INTO public.interest_cards (sender_id, recipient_id, action) VALUES (v_uid, p_recipient_id, 'super_interest') RETURNING id INTO v_card;

  v_free_left := CASE WHEN v_plan = 'elite' THEN NULL WHEN v_plan = 'plus' THEN greatest(0, 5 - v_month_used) ELSE greatest(0, 1 - v_week_used) END;
  RETURN QUERY SELECT v_card, v_spent, v_free_left, (SELECT b.paid_credits FROM public.super_interest_balances b WHERE b.user_id = v_uid), v_unlimited;
END $$;
REVOKE ALL ON FUNCTION public.send_super_interest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_super_interest(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_super_interest_balance()
RETURNS TABLE (plan text, free_remaining integer, free_allowance integer, free_period text, resets_at timestamptz, paid_credits integer, unlimited boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid(); v_plan text; v_bal public.super_interest_balances%ROWTYPE;
  v_week timestamptz := private.super_interest_week_start(now()); v_month timestamptz := private.super_interest_month_start(now());
  v_week_used integer; v_month_used integer;
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  SELECT * INTO v_bal FROM public.super_interest_balances b WHERE b.user_id = v_uid;
  v_plan := private.super_interest_plan(v_uid);
  v_week_used := CASE WHEN v_bal.free_weekly_period_start IS NULL OR v_bal.free_weekly_period_start < v_week THEN 0 ELSE v_bal.free_weekly_used END;
  v_month_used := CASE WHEN v_bal.free_monthly_period_start IS NULL OR v_bal.free_monthly_period_start < v_month THEN 0 ELSE v_bal.free_monthly_used END;
  RETURN QUERY SELECT v_plan,
    CASE WHEN v_plan = 'elite' THEN NULL WHEN v_plan = 'plus' THEN greatest(0, 5 - v_month_used) ELSE greatest(0, 1 - v_week_used) END,
    CASE WHEN v_plan = 'elite' THEN NULL WHEN v_plan = 'plus' THEN 5 ELSE 1 END,
    CASE WHEN v_plan = 'elite' THEN 'unlimited' WHEN v_plan = 'plus' THEN 'month' ELSE 'week' END,
    CASE WHEN v_plan = 'plus' THEN v_month + interval '1 month' ELSE v_week + interval '1 week' END,
    coalesce(v_bal.paid_credits, 0), v_plan = 'elite';
END $$;
REVOKE ALL ON FUNCTION public.get_my_super_interest_balance() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_super_interest_balance() TO authenticated;

CREATE OR REPLACE FUNCTION public.add_super_interest_credits(
  p_user_id uuid, p_pack_id text, p_quantity integer, p_amount_cents integer, p_checkout_session_id text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_role text;
BEGIN
  IF p_checkout_session_id IS NULL OR p_checkout_session_id = '' THEN RAISE EXCEPTION 'checkout session id required' USING errcode = '22023'; END IF;
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 50 THEN RAISE EXCEPTION 'bad quantity' USING errcode = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('superinterest:' || p_checkout_session_id));
  IF EXISTS (SELECT 1 FROM public.super_interest_purchases h WHERE h.stripe_checkout_session_id = p_checkout_session_id) THEN RETURN 'duplicate'; END IF;
  SELECT CASE
           WHEN u.role IN ('admin', 'support') THEN 'admin'
           WHEN u.host_type = 'company' OR u.role = 'company' THEN 'company'
           WHEN u.host_type = 'agent' OR u.role = 'agent' THEN 'agent'
           WHEN u.role = 'host' THEN 'host'
           ELSE 'renter'
         END INTO v_role FROM public.users u WHERE u.id = p_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'user not found' USING errcode = 'P0002'; END IF;
  IF v_role <> 'renter' THEN RAISE EXCEPTION 'Super Interests are for renter accounts' USING errcode = '42501'; END IF;

  INSERT INTO public.super_interest_balances (user_id, paid_credits) VALUES (p_user_id, p_quantity)
  ON CONFLICT (user_id) DO UPDATE SET paid_credits = public.super_interest_balances.paid_credits + p_quantity, updated_at = now();
  INSERT INTO public.super_interest_purchases (user_id, pack_id, quantity, amount_cents, stripe_checkout_session_id)
  VALUES (p_user_id, coalesce(p_pack_id, ''), p_quantity, coalesce(p_amount_cents, 0), p_checkout_session_id);
  RETURN 'applied';
END $$;
REVOKE ALL ON FUNCTION public.add_super_interest_credits(uuid, text, integer, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_super_interest_credits(uuid, text, integer, integer, text) TO service_role;

COMMIT;
