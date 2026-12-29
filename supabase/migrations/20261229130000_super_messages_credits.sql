-- Rhome Super message + Credits model (additive only, zero data drops)
-- Approved by Errol Brown on Dec 29, 2026.
-- Ships with super_message_enabled = true and super_message_charging_enabled = false (free during beta).

-- 1) Opt-out & host-outreach columns on public.users
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS accept_super_messages boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS open_to_host_messages boolean NOT NULL DEFAULT false;

-- 2) Allow 'super_message' match_type alongside existing values on public.matches
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.matches'::regclass
      AND conname = 'matches_match_type_check'
  ) THEN
    ALTER TABLE public.matches DROP CONSTRAINT matches_match_type_check;
  END IF;
  ALTER TABLE public.matches
    ADD CONSTRAINT matches_match_type_check
    CHECK (match_type = ANY (ARRAY['mutual'::text, 'super_interest'::text, 'super_message'::text, 'cold'::text, 'support'::text]));
END $$;

-- 3) Feature flags: super_message_enabled (ON) and super_message_charging_enabled (OFF)
INSERT INTO public.app_feature_flags (key, category, value_type, value, label, description, high_risk)
VALUES
  ('super_message_enabled', 'kill_switch', 'boolean', 'true'::jsonb, 'Super messages', 'Enable Super message composer, Requests inbox, and opt-out settings.', false),
  ('super_message_charging_enabled', 'monetization', 'boolean', 'false'::jsonb, 'Super message charging', 'Keep OFF for free beta. Turns on Super message credit balances, plan allowances, and pack purchases.', true)
ON CONFLICT (key) DO UPDATE
  SET label = EXCLUDED.label,
      description = EXCLUDED.description,
      updated_at = now();

-- 4) Update get_public_feature_flags() to expose super_message_enabled and super_message_charging_enabled
CREATE OR REPLACE FUNCTION public.get_public_feature_flags()
 RETURNS TABLE(key text, value boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT
    k.key,
    CASE
      WHEN k.key = 'host_group_likes_enabled' THEN
        to_regclass('public.host_group_likes') IS NOT NULL
        AND to_regprocedure('public.host_like_group(uuid,uuid)') IS NOT NULL
        AND to_regprocedure('public.host_group_likes_state()') IS NOT NULL
      ELSE coalesce(
        (
          SELECT CASE
            WHEN f.value_type = 'boolean' AND pg_catalog.jsonb_typeof(f.value) = 'boolean'
              THEN (f.value = 'true'::jsonb)
            ELSE false
          END
          FROM public.app_feature_flags f
          WHERE f.key = k.key
        ),
        false
      )
    END
  FROM (
    VALUES
      ('paywall_enabled'),
      ('paid_boosts_enabled'),
      ('paid_addons_enabled'),
      ('host_group_likes_enabled'),
      ('super_message_enabled'),
      ('super_message_charging_enabled')
  ) AS k(key)
  ORDER BY k.key;
$function$;

REVOKE ALL ON FUNCTION public.get_public_feature_flags() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_feature_flags() TO anon, authenticated;

-- 5) Core super_messages table
CREATE TABLE IF NOT EXISTS public.super_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  recipient_user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
  recipient_group_id uuid REFERENCES public.groups(id) ON DELETE CASCADE,
  listing_id uuid REFERENCES public.listings(id) ON DELETE SET NULL,
  note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'delivered'
    CHECK (status IN ('sent', 'delivered', 'undelivered', 'replied', 'ignored')),
  credit_source text CHECK (credit_source IN ('free_beta', 'weekly', 'pack')),
  credit_returned boolean NOT NULL DEFAULT false,
  match_id uuid REFERENCES public.matches(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_at timestamptz,
  responded_at timestamptz,
  CONSTRAINT super_messages_note_len CHECK (char_length(note) <= 300),
  CONSTRAINT super_messages_one_recipient CHECK (
    (recipient_user_id IS NOT NULL AND recipient_group_id IS NULL)
    OR (recipient_user_id IS NULL AND recipient_group_id IS NOT NULL)
  ),
  CONSTRAINT super_messages_no_self CHECK (recipient_user_id IS NULL OR sender_id <> recipient_user_id)
);

CREATE INDEX IF NOT EXISTS idx_super_messages_sender_created
  ON public.super_messages (sender_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_super_messages_recipient_user
  ON public.super_messages (recipient_user_id, status, created_at DESC)
  WHERE recipient_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_super_messages_recipient_group
  ON public.super_messages (recipient_group_id, status, created_at DESC)
  WHERE recipient_group_id IS NOT NULL;

ALTER TABLE public.super_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "super_messages_select_own" ON public.super_messages;
CREATE POLICY "super_messages_select_own" ON public.super_messages
  FOR SELECT TO authenticated
  USING (
    sender_id = (SELECT auth.uid())
    OR recipient_user_id = (SELECT auth.uid())
    OR (
      recipient_group_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.group_members gm
        WHERE gm.group_id = super_messages.recipient_group_id
          AND gm.user_id = (SELECT auth.uid())
          AND coalesce(gm.status, 'active') IN ('active', 'approved', 'accepted')
      )
    )
  );

-- 6) Super message credit balances table
CREATE TABLE IF NOT EXISTS public.super_message_credit_balances (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  pack_credits integer NOT NULL DEFAULT 0 CHECK (pack_credits >= 0),
  weekly_used integer NOT NULL DEFAULT 0 CHECK (weekly_used >= 0),
  weekly_period_start timestamptz NOT NULL DEFAULT (
    date_trunc('week', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York'
  ),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.super_message_credit_balances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "super_message_credit_balances_select_own" ON public.super_message_credit_balances;
CREATE POLICY "super_message_credit_balances_select_own" ON public.super_message_credit_balances
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

-- 7) Super message credit ledger (with idempotency_key)
CREATE TABLE IF NOT EXISTS public.super_message_credit_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  delta integer NOT NULL,
  bucket text NOT NULL CHECK (bucket IN ('weekly', 'pack', 'free_beta')),
  reason text NOT NULL CHECK (reason IN ('send', 'return', 'pack_purchase', 'migration', 'admin_adjustment')),
  super_message_id uuid REFERENCES public.super_messages(id) ON DELETE SET NULL,
  pack_id text,
  amount_cents integer,
  provider text CHECK (provider IS NULL OR provider IN ('stripe', 'apple', 'google', 'revenuecat', 'system')),
  idempotency_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_super_message_credit_ledger_user
  ON public.super_message_credit_ledger (user_id, created_at DESC);

ALTER TABLE public.super_message_credit_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "super_message_credit_ledger_select_own" ON public.super_message_credit_ledger;
CREATE POLICY "super_message_credit_ledger_select_own" ON public.super_message_credit_ledger
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

GRANT SELECT ON public.super_messages, public.super_message_credit_balances, public.super_message_credit_ledger TO authenticated;

-- 8) Migrate any existing super_interest_balances.paid_credits (additive, idempotent)
DO $$
BEGIN
  IF to_regclass('public.super_interest_balances') IS NOT NULL THEN
    INSERT INTO public.super_message_credit_balances (user_id, pack_credits, updated_at)
    SELECT sib.user_id, GREATEST(0, COALESCE(sib.paid_credits, 0)), now()
    FROM public.super_interest_balances sib
    WHERE COALESCE(sib.paid_credits, 0) > 0
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO public.super_message_credit_ledger (user_id, delta, bucket, reason, provider, idempotency_key)
    SELECT sib.user_id, sib.paid_credits, 'pack', 'migration', 'system', 'migrate-si-' || sib.user_id::text
    FROM public.super_interest_balances sib
    WHERE COALESCE(sib.paid_credits, 0) > 0
    ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;
END $$;

-- 9) Helper: resolve weekly allowance for a user (renter or host)
-- Renter: Free 0, Plus 3, Elite 7
-- Host: Host Free 0, Starter 3, Pro 7, Business 15
CREATE OR REPLACE FUNCTION public._super_message_weekly_allowance(p_user_id uuid)
 RETURNS TABLE(plan_id text, user_role text, weekly_allowance integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_role text;
  v_host_plan text;
  v_agent_plan text;
  v_sub_plan text;
  v_host_sub_plan text;
  v_effective_plan text;
  v_allowance integer := 0;
BEGIN
  SELECT coalesce(u.role, 'renter'), lower(coalesce(u.host_plan, '')), lower(coalesce(u.agent_plan, ''))
  INTO v_role, v_host_plan, v_agent_plan
  FROM public.users u
  WHERE u.id = p_user_id;

  SELECT lower(s.plan) INTO v_sub_plan
  FROM public.subscriptions s
  WHERE s.user_id = p_user_id
    AND s.status IN ('active', 'trialing')
    AND (s.current_period_end IS NULL OR s.current_period_end > now())
  ORDER BY s.updated_at DESC NULLS LAST
  LIMIT 1;

  SELECT lower(hs.plan) INTO v_host_sub_plan
  FROM public.host_subscriptions hs
  WHERE hs.user_id = p_user_id
    AND hs.status IN ('active', 'trialing')
    AND (hs.expires_at IS NULL OR hs.expires_at > now())
  ORDER BY hs.updated_at DESC NULLS LAST
  LIMIT 1;

  IF v_role IN ('host', 'agent', 'company', 'landlord') THEN
    v_effective_plan := coalesce(nullif(v_host_sub_plan, ''), nullif(v_host_plan, ''), nullif(v_agent_plan, ''), 'host-free');
    IF v_effective_plan IN ('business', 'host_business', 'agent_business', 'company_enterprise', 'enterprise') THEN
      v_allowance := 15;
    ELSIF v_effective_plan IN ('pro', 'host_pro', 'agent_pro', 'company_pro') THEN
      v_allowance := 7;
    ELSIF v_effective_plan IN ('starter', 'host_starter', 'agent_starter', 'company_starter') THEN
      v_allowance := 3;
    ELSE
      v_allowance := 0;
    END IF;
  ELSE
    v_effective_plan := coalesce(nullif(v_sub_plan, ''), 'free');
    IF v_effective_plan = 'elite' THEN
      v_allowance := 7;
    ELSIF v_effective_plan = 'plus' THEN
      v_allowance := 3;
    ELSE
      v_allowance := 0;
    END IF;
  END IF;

  RETURN QUERY SELECT v_effective_plan, coalesce(v_role, 'renter'), v_allowance;
END;
$function$;

REVOKE ALL ON FUNCTION public._super_message_weekly_allowance(uuid) FROM PUBLIC;

-- 10) Helper: server-side note validation (links, emails, phones, payment requests, discriminatory language)
CREATE OR REPLACE FUNCTION public._validate_super_message_note(p_note text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_note text := coalesce(p_note, '');
BEGIN
  IF char_length(v_note) > 300 THEN
    RETURN 'Keep your note to 300 characters or fewer.';
  END IF;

  IF btrim(v_note) = '' THEN
    RETURN NULL;
  END IF;

  -- Block URLs / links
  IF v_note ~* '(https?://|www\.|[a-z0-9-]+\.(com|net|org|io|co|me|app|gg|ly|link|info|biz)(/|\y))' THEN
    RETURN 'Remove links from your message before sending.';
  END IF;

  -- Block email addresses
  IF v_note ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}' THEN
    RETURN 'Remove email addresses from your message before sending.';
  END IF;

  -- Block phone numbers (7+ digits with optional separators)
  IF v_note ~ '([+]?1[[:space:].-]?)?([(]?[0-9]{3}[)]?[[:space:].-]?[0-9]{3}[[:space:].-]?[0-9]{4}|[0-9]{3}[[:space:].-][0-9]{4})' THEN
    RETURN 'Remove phone numbers from your message before sending.';
  END IF;

  -- Block payment requests
  IF v_note ~* '\y(venmo|cash[[:space:]]*app|cashapp|zelle|paypal|wire[[:space:]]+transfer|crypto|bitcoin|send[[:space:]]+deposit|pay[[:space:]]+me[[:space:]]+directly)\y' THEN
    RETURN 'Payment requests are not allowed in Super messages.';
  END IF;

  -- Fair Housing discriminatory-language check (exclusionary phrasing targeting protected traits)
  IF v_note ~* '\y(no[[:space:]]+(kids|children|families|babies|vouchers|section[[:space:]]*8|hud|assistance|service[[:space:]]+animals|wheelchairs|disabled|blacks|whites|hispanics|latinos|asians|jews|muslims|christians|immigrants|men|women|males|females|seniors|elderly)|only[[:space:]]+(christian|muslim|jewish|white|black|asian|male|female|men|women|young|single|students|professionals)|must[[:space:]]+be[[:space:]]+(christian|muslim|jewish|white|black|asian|young|under[[:space:]]+[0-9]+|over[[:space:]]+[0-9]+|female|male|married|single)|voucher[[:space:]]+not[[:space:]]+accepted|prefer[[:space:]]+(christian|muslim|jewish|white|black|asian|female|male|young))\y' THEN
    RETURN 'Messages that exclude people because of a protected trait are not allowed.';
  END IF;

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public._validate_super_message_note(text) FROM PUBLIC;

-- 11) RPC: get_my_super_message_balance()
CREATE OR REPLACE FUNCTION public.get_my_super_message_balance()
 RETURNS TABLE(
   plan text,
   role text,
   weekly_allowance integer,
   weekly_used integer,
   weekly_remaining integer,
   pack_credits integer,
   total_remaining integer,
   daily_used integer,
   daily_limit integer,
   daily_remaining integer,
   weekly_resets_at timestamptz,
   daily_resets_at timestamptz,
   charging_enabled boolean,
   enabled boolean,
   accept_super_messages boolean
 )
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_plan text;
  v_role text;
  v_weekly_allowance integer;
  v_week_start timestamptz := date_trunc('week', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York';
  v_day_start timestamptz := date_trunc('day', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York';
  v_next_week timestamptz := (date_trunc('week', now() AT TIME ZONE 'America/New_York') + interval '7 days') AT TIME ZONE 'America/New_York';
  v_next_day timestamptz := (date_trunc('day', now() AT TIME ZONE 'America/New_York') + interval '1 day') AT TIME ZONE 'America/New_York';
  v_weekly_used integer := 0;
  v_pack_credits integer := 0;
  v_daily_used integer := 0;
  v_daily_limit integer := 5;
  v_created_at timestamptz;
  v_accept boolean := true;
  v_enabled boolean := true;
  v_charging boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT a.plan_id, a.user_role, a.weekly_allowance
  INTO v_plan, v_role, v_weekly_allowance
  FROM public._super_message_weekly_allowance(v_uid) a;

  SELECT u.created_at, coalesce(u.accept_super_messages, true)
  INTO v_created_at, v_accept
  FROM public.users u WHERE u.id = v_uid;

  -- New-account rate limit: accounts < 24h old capped at 2/day (still <= 5/day ceiling)
  IF v_created_at IS NOT NULL AND v_created_at > (now() - interval '24 hours') THEN
    v_daily_limit := 2;
  END IF;

  SELECT coalesce((f.value = 'true'::jsonb), true) INTO v_enabled
  FROM public.app_feature_flags f WHERE f.key = 'super_message_enabled';
  SELECT coalesce((f.value = 'true'::jsonb), false) INTO v_charging
  FROM public.app_feature_flags f WHERE f.key = 'super_message_charging_enabled';

  INSERT INTO public.super_message_credit_balances (user_id, pack_credits, weekly_used, weekly_period_start)
  VALUES (v_uid, 0, 0, v_week_start)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT
    CASE WHEN b.weekly_period_start < v_week_start THEN 0 ELSE b.weekly_used END,
    b.pack_credits
  INTO v_weekly_used, v_pack_credits
  FROM public.super_message_credit_balances b
  WHERE b.user_id = v_uid;

  -- Only delivered/replied/ignored count toward daily cap; undelivered (credit returned) do NOT count
  SELECT count(*)::integer INTO v_daily_used
  FROM public.super_messages sm
  WHERE sm.sender_id = v_uid
    AND sm.status IN ('delivered', 'replied', 'ignored')
    AND sm.created_at >= v_day_start;

  RETURN QUERY SELECT
    v_plan,
    v_role,
    v_weekly_allowance,
    v_weekly_used,
    GREATEST(0, v_weekly_allowance - v_weekly_used),
    v_pack_credits,
    GREATEST(0, v_weekly_allowance - v_weekly_used) + v_pack_credits,
    v_daily_used,
    v_daily_limit,
    GREATEST(0, v_daily_limit - v_daily_used),
    v_next_week,
    v_next_day,
    coalesce(v_charging, false),
    coalesce(v_enabled, true),
    v_accept;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_my_super_message_balance() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_super_message_balance() TO authenticated;

-- 12) RPC: set_accept_super_messages(p_accept boolean)
CREATE OR REPLACE FUNCTION public.set_accept_super_messages(p_accept boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  UPDATE public.users
  SET accept_super_messages = coalesce(p_accept, true),
      updated_at = now()
  WHERE id = v_uid;
  RETURN coalesce(p_accept, true);
END;
$function$;

REVOKE ALL ON FUNCTION public.set_accept_super_messages(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_accept_super_messages(boolean) TO authenticated;

-- 13) RPC: send_super_message(...)
CREATE OR REPLACE FUNCTION public.send_super_message(
  p_recipient_user_id uuid DEFAULT NULL,
  p_recipient_group_id uuid DEFAULT NULL,
  p_listing_id uuid DEFAULT NULL,
  p_note text DEFAULT ''
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_sender record;
  v_recipient record;
  v_group record;
  v_note text := coalesce(p_note, '');
  v_note_err text;
  v_enabled boolean := true;
  v_charging boolean := false;
  v_week_start timestamptz := date_trunc('week', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York';
  v_day_start timestamptz := date_trunc('day', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York';
  v_daily_limit integer := 5;
  v_daily_used integer := 0;
  v_already_sent boolean := false;
  v_is_host boolean := false;
  v_host_eligible boolean := false;
  v_plan text;
  v_role text;
  v_weekly_allowance integer := 0;
  v_bal record;
  v_weekly_used integer := 0;
  v_pack_credits integer := 0;
  v_credit_source text := 'free_beta';
  v_can_deliver boolean := true;
  v_sm_id uuid;
  v_sender_display text;
  v_member record;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated', 'message', 'Please sign in to send a Super message.');
  END IF;

  SELECT coalesce((f.value = 'true'::jsonb), true) INTO v_enabled
  FROM public.app_feature_flags f WHERE f.key = 'super_message_enabled';
  IF NOT coalesce(v_enabled, true) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'disabled', 'message', 'Super messages are currently unavailable.');
  END IF;

  SELECT coalesce((f.value = 'true'::jsonb), false) INTO v_charging
  FROM public.app_feature_flags f WHERE f.key = 'super_message_charging_enabled';

  SELECT id, role, account_restricted, status, is_deleted, created_at,
         coalesce(nullif(display_name, ''), nullif(first_name, ''), nullif(full_name, ''), 'Someone') AS sname
  INTO v_sender
  FROM public.users WHERE id = v_uid;

  IF NOT FOUND OR coalesce(v_sender.is_deleted, false) OR coalesce(v_sender.account_restricted, false)
     OR coalesce(v_sender.status, 'active') IN ('suspended', 'banned', 'restricted') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'sender_restricted', 'message', 'Your account cannot send Super messages right now.');
  END IF;

  -- Exactly one recipient target
  IF (p_recipient_user_id IS NULL AND p_recipient_group_id IS NULL)
     OR (p_recipient_user_id IS NOT NULL AND p_recipient_group_id IS NOT NULL) THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_recipient', 'message', 'Choose one recipient.');
  END IF;

  IF p_recipient_user_id IS NOT NULL AND p_recipient_user_id = v_uid THEN
    RETURN jsonb_build_object('ok', false, 'code', 'self_recipient', 'message', 'You cannot send a Super message to yourself.');
  END IF;

  -- Validate note content server-side
  v_note_err := public._validate_super_message_note(v_note);
  IF v_note_err IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_note', 'message', v_note_err);
  END IF;

  -- New-account rate limit (< 24h old -> 2/day, else 5/day)
  IF v_sender.created_at IS NOT NULL AND v_sender.created_at > (now() - interval '24 hours') THEN
    v_daily_limit := 2;
  END IF;

  -- Daily cap check (5/day ceiling, midnight America/New_York)
  SELECT count(*)::integer INTO v_daily_used
  FROM public.super_messages sm
  WHERE sm.sender_id = v_uid
    AND sm.status IN ('delivered', 'replied', 'ignored')
    AND sm.created_at >= v_day_start;

  IF v_daily_used >= v_daily_limit THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'daily_limit',
      'daily_used', v_daily_used,
      'daily_limit', v_daily_limit,
      'daily_remaining', 0,
      'message', '0 of ' || v_daily_limit || ' left today'
    );
  END IF;

  -- One Super per recipient until they reply (ignored stays silent and still blocks resend)
  SELECT EXISTS (
    SELECT 1 FROM public.super_messages sm
    WHERE sm.sender_id = v_uid
      AND sm.status IN ('delivered', 'ignored')
      AND (
        (p_recipient_user_id IS NOT NULL AND sm.recipient_user_id = p_recipient_user_id)
        OR (p_recipient_group_id IS NOT NULL AND sm.recipient_group_id = p_recipient_group_id)
      )
  ) INTO v_already_sent;

  IF v_already_sent THEN
    RETURN jsonb_build_object('ok', false, 'code', 'already_sent', 'message', 'Super sent. Waiting for a reply.');
  END IF;

  -- Host rules: must attach an owned listing AND recipient must be eligible
  v_is_host := coalesce(v_sender.role, 'renter') IN ('host', 'agent', 'company', 'landlord');
  IF v_is_host THEN
    IF p_listing_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'code', 'listing_required', 'message', 'Choose a listing to include with your Super message.');
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.id = p_listing_id
        AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
        AND NOT coalesce(l.is_archived, false)
    ) THEN
      RETURN jsonb_build_object('ok', false, 'code', 'invalid_listing', 'message', 'Choose one of your active listings.');
    END IF;

    IF p_recipient_user_id IS NOT NULL THEN
      SELECT (
        EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_recipient_user_id AND coalesce(u.open_to_host_messages, false))
        OR EXISTS (
          SELECT 1 FROM public.interest_cards ic
          JOIN public.listings l ON l.id = ic.listing_id
          WHERE ic.sender_id = p_recipient_user_id
            AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
        )
        OR EXISTS (
          SELECT 1 FROM public.listing_room_interests lri
          JOIN public.listings l ON l.id = lri.listing_id
          WHERE lri.user_id = p_recipient_user_id
            AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
        )
        OR EXISTS (
          SELECT 1 FROM public.listing_interactions li
          JOIN public.listings l ON l.id = li.listing_id
          WHERE li.user_id = p_recipient_user_id
            AND li.action IN ('like', 'save', 'super_interest', 'inquire')
            AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
        )
      ) INTO v_host_eligible;
    ELSE
      SELECT (
        EXISTS (SELECT 1 FROM public.groups g WHERE g.id = p_recipient_group_id AND coalesce(g.is_visible_to_hosts, false))
        OR EXISTS (
          SELECT 1 FROM public.group_members gm
          JOIN public.interest_cards ic ON ic.sender_id = gm.user_id
          JOIN public.listings l ON l.id = ic.listing_id
          WHERE gm.group_id = p_recipient_group_id
            AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
        )
        OR EXISTS (
          SELECT 1 FROM public.group_members gm
          JOIN public.listing_interactions li ON li.user_id = gm.user_id
          JOIN public.listings l ON l.id = li.listing_id
          WHERE gm.group_id = p_recipient_group_id
            AND li.action IN ('like', 'save', 'super_interest', 'inquire')
            AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
        )
      ) INTO v_host_eligible;
    END IF;

    IF NOT coalesce(v_host_eligible, false) THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'not_eligible',
        'message', 'You can only send a Super message to renters or groups who showed interest in your listing or opted in to host messages.'
      );
    END IF;
  END IF;

  -- Check recipient delivery eligibility (opt-out / block / restricted)
  -- Never disclose a block; return the same undelivered/returned-credit result.
  IF p_recipient_user_id IS NOT NULL THEN
    SELECT id, accept_super_messages, account_restricted, status, is_deleted
    INTO v_recipient
    FROM public.users WHERE id = p_recipient_user_id;

    IF NOT FOUND
       OR NOT coalesce(v_recipient.accept_super_messages, true)
       OR coalesce(v_recipient.is_deleted, false)
       OR coalesce(v_recipient.account_restricted, false)
       OR coalesce(v_recipient.status, 'active') IN ('suspended', 'banned', 'restricted')
       OR EXISTS (
         SELECT 1 FROM public.blocked_users bu
         WHERE (bu.blocker_id = p_recipient_user_id AND bu.blocked_id = v_uid)
            OR (bu.blocker_id = v_uid AND bu.blocked_id = p_recipient_user_id)
       ) THEN
      v_can_deliver := false;
    END IF;
  ELSE
    SELECT id, is_archived INTO v_group FROM public.groups WHERE id = p_recipient_group_id;
    IF NOT FOUND OR coalesce(v_group.is_archived, false) THEN
      v_can_deliver := false;
    ELSIF NOT EXISTS (
      SELECT 1 FROM public.group_members gm
      JOIN public.users u ON u.id = gm.user_id
      WHERE gm.group_id = p_recipient_group_id
        AND coalesce(gm.status, 'active') IN ('active', 'approved', 'accepted')
        AND coalesce(u.accept_super_messages, true)
        AND NOT coalesce(u.is_deleted, false)
        AND NOT coalesce(u.account_restricted, false)
        AND NOT EXISTS (
          SELECT 1 FROM public.blocked_users bu
          WHERE (bu.blocker_id = u.id AND bu.blocked_id = v_uid)
             OR (bu.blocker_id = v_uid AND bu.blocked_id = u.id)
        )
    ) THEN
      v_can_deliver := false;
    END IF;
  END IF;

  -- Lock & check credits when charging is enabled
  SELECT a.plan_id, a.user_role, a.weekly_allowance
  INTO v_plan, v_role, v_weekly_allowance
  FROM public._super_message_weekly_allowance(v_uid) a;

  INSERT INTO public.super_message_credit_balances (user_id, pack_credits, weekly_used, weekly_period_start)
  VALUES (v_uid, 0, 0, v_week_start)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_bal
  FROM public.super_message_credit_balances
  WHERE user_id = v_uid
  FOR UPDATE;

  IF v_bal.weekly_period_start < v_week_start THEN
    v_weekly_used := 0;
    UPDATE public.super_message_credit_balances
    SET weekly_used = 0, weekly_period_start = v_week_start, updated_at = now()
    WHERE user_id = v_uid;
  ELSE
    v_weekly_used := v_bal.weekly_used;
  END IF;
  v_pack_credits := v_bal.pack_credits;

  IF v_charging THEN
    IF GREATEST(0, v_weekly_allowance - v_weekly_used) > 0 THEN
      v_credit_source := 'weekly';
    ELSIF v_pack_credits > 0 THEN
      v_credit_source := 'pack';
    ELSE
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'out_of_credits',
        'weekly_remaining', 0,
        'pack_credits', 0,
        'total_remaining', 0,
        'message', 'You''re out of Super messages.'
      );
    END IF;
  ELSE
    v_credit_source := 'free_beta';
  END IF;

  -- Undelivered path: record undelivered, return credit (net 0 debit), do not count toward daily cap
  IF NOT v_can_deliver THEN
    INSERT INTO public.super_messages (
      sender_id, recipient_user_id, recipient_group_id, listing_id, note,
      status, credit_source, credit_returned, delivered_at
    ) VALUES (
      v_uid, p_recipient_user_id, p_recipient_group_id, p_listing_id, v_note,
      'undelivered', v_credit_source, true, NULL
    ) RETURNING id INTO v_sm_id;

    IF v_charging THEN
      INSERT INTO public.super_message_credit_ledger (user_id, delta, bucket, reason, super_message_id, provider, idempotency_key)
      VALUES
        (v_uid, -1, v_credit_source, 'send', v_sm_id, 'system', 'sm-send-' || v_sm_id::text),
        (v_uid, 1, v_credit_source, 'return', v_sm_id, 'system', 'sm-return-' || v_sm_id::text);
    END IF;

    RETURN jsonb_build_object(
      'ok', true,
      'delivered', false,
      'status', 'undelivered',
      'super_message_id', v_sm_id,
      'credit_returned', true,
      'daily_used', v_daily_used,
      'daily_limit', v_daily_limit,
      'daily_remaining', GREATEST(0, v_daily_limit - v_daily_used),
      'weekly_remaining', GREATEST(0, v_weekly_allowance - v_weekly_used),
      'pack_credits', v_pack_credits,
      'total_remaining', GREATEST(0, v_weekly_allowance - v_weekly_used) + v_pack_credits,
      'message', 'Not delivered · 1 Super message returned to your balance'
    );
  END IF;

  -- Delivered path: atomic insert + debit
  INSERT INTO public.super_messages (
    sender_id, recipient_user_id, recipient_group_id, listing_id, note,
    status, credit_source, credit_returned, delivered_at
  ) VALUES (
    v_uid, p_recipient_user_id, p_recipient_group_id, p_listing_id, v_note,
    'delivered', v_credit_source, false, now()
  ) RETURNING id INTO v_sm_id;

  IF v_charging THEN
    IF v_credit_source = 'weekly' THEN
      v_weekly_used := v_weekly_used + 1;
      UPDATE public.super_message_credit_balances
      SET weekly_used = v_weekly_used, updated_at = now()
      WHERE user_id = v_uid;
    ELSE
      v_pack_credits := v_pack_credits - 1;
      UPDATE public.super_message_credit_balances
      SET pack_credits = v_pack_credits, updated_at = now()
      WHERE user_id = v_uid;
    END IF;

    INSERT INTO public.super_message_credit_ledger (user_id, delta, bucket, reason, super_message_id, provider, idempotency_key)
    VALUES (v_uid, -1, v_credit_source, 'send', v_sm_id, 'system', 'sm-send-' || v_sm_id::text);
  END IF;

  v_daily_used := v_daily_used + 1;

  -- Format sender display name (First Name + Last Initial)
  v_sender_display := v_sender.sname;

  -- Notify recipient(s)
  IF p_recipient_user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (
      p_recipient_user_id,
      'super_message',
      'New Super message',
      'Super message from ' || v_sender_display || CASE WHEN right(v_sender_display, 1) = '.' THEN '' ELSE '.' END || ' You can reply, ignore, block or report.',
      jsonb_build_object('super_message_id', v_sm_id, 'sender_id', v_uid, 'listing_id', p_listing_id)
    );
  ELSE
    FOR v_member IN
      SELECT gm.user_id FROM public.group_members gm
      JOIN public.users u ON u.id = gm.user_id
      WHERE gm.group_id = p_recipient_group_id
        AND coalesce(gm.status, 'active') IN ('active', 'approved', 'accepted')
        AND coalesce(u.accept_super_messages, true)
    LOOP
      INSERT INTO public.notifications (user_id, type, title, body, data)
      VALUES (
        v_member.user_id,
        'super_message',
        'New Super message',
        'Super message from ' || v_sender_display || CASE WHEN right(v_sender_display, 1) = '.' THEN '' ELSE '.' END || ' You can reply, ignore, block or report.',
        jsonb_build_object('super_message_id', v_sm_id, 'sender_id', v_uid, 'group_id', p_recipient_group_id, 'listing_id', p_listing_id)
      );
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'delivered', true,
    'status', 'delivered',
    'super_message_id', v_sm_id,
    'credit_source', v_credit_source,
    'credit_returned', false,
    'daily_used', v_daily_used,
    'daily_limit', v_daily_limit,
    'daily_remaining', GREATEST(0, v_daily_limit - v_daily_used),
    'weekly_remaining', GREATEST(0, v_weekly_allowance - v_weekly_used),
    'pack_credits', v_pack_credits,
    'total_remaining', GREATEST(0, v_weekly_allowance - v_weekly_used) + v_pack_credits
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.send_super_message(uuid, uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.send_super_message(uuid, uuid, uuid, text) TO authenticated;

-- 14) RPC: respond_super_message(p_super_message_id, p_action, p_report_reason, p_report_details)
CREATE OR REPLACE FUNCTION public.respond_super_message(
  p_super_message_id uuid,
  p_action text,
  p_report_reason text DEFAULT NULL,
  p_report_details text DEFAULT NULL
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_sm record;
  v_is_recipient boolean := false;
  v_match_id uuid;
  v_u1 uuid;
  v_u2 uuid;
  v_msg_body text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'code', 'unauthenticated', 'message', 'Authentication required.');
  END IF;

  IF p_action NOT IN ('reply', 'ignore', 'block', 'report') THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_action', 'message', 'Invalid action.');
  END IF;

  SELECT * INTO v_sm FROM public.super_messages WHERE id = p_super_message_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'Super message not found.');
  END IF;

  IF v_sm.recipient_user_id = v_uid THEN
    v_is_recipient := true;
  ELSIF v_sm.recipient_group_id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.group_id = v_sm.recipient_group_id
        AND gm.user_id = v_uid
        AND coalesce(gm.status, 'active') IN ('active', 'approved', 'accepted')
    ) INTO v_is_recipient;
  END IF;

  IF NOT v_is_recipient THEN
    RETURN jsonb_build_object('ok', false, 'code', 'forbidden', 'message', 'Not authorized.');
  END IF;

  IF p_action = 'reply' THEN
    -- Create or reuse a normal match/chat thread (no mutual like needed)
    IF v_sm.sender_id < v_uid THEN
      v_u1 := v_sm.sender_id; v_u2 := v_uid;
    ELSE
      v_u1 := v_uid; v_u2 := v_sm.sender_id;
    END IF;

    SELECT m.id INTO v_match_id
    FROM public.matches m
    WHERE (m.user_id_1 = v_u1 AND m.user_id_2 = v_u2)
       OR (m.user_id_1 = v_u2 AND m.user_id_2 = v_u1)
    LIMIT 1;

    IF v_match_id IS NULL THEN
      INSERT INTO public.matches (user_id_1, user_id_2, match_type, status, listing_id)
      VALUES (v_u1, v_u2, 'super_message', 'matched', v_sm.listing_id)
      RETURNING id INTO v_match_id;
    ELSE
      UPDATE public.matches
      SET status = 'matched',
          listing_id = coalesce(listing_id, v_sm.listing_id)
      WHERE id = v_match_id;
    END IF;

    -- Seed the original Super message into the chat if not already replied
    IF v_sm.status <> 'replied' THEN
      v_msg_body := CASE WHEN btrim(coalesce(v_sm.note, '')) = '' THEN 'Sent without a note' ELSE v_sm.note END;
      INSERT INTO public.messages (match_id, sender_id, content, message_type, metadata)
      VALUES (
        v_match_id,
        v_sm.sender_id,
        v_msg_body,
        'super_message',
        jsonb_build_object(
          'super_message_id', v_sm.id,
          'listing_id', v_sm.listing_id,
          'without_note', (btrim(coalesce(v_sm.note, '')) = '')
        )
      );
    END IF;

    UPDATE public.super_messages
    SET status = 'replied', responded_at = now(), match_id = v_match_id
    WHERE id = v_sm.id;

    RETURN jsonb_build_object('ok', true, 'action', 'reply', 'match_id', v_match_id);
  END IF;

  IF p_action = 'ignore' THEN
    -- Silent ignore: no notification to sender
    UPDATE public.super_messages
    SET status = 'ignored', responded_at = now()
    WHERE id = v_sm.id;
    RETURN jsonb_build_object('ok', true, 'action', 'ignore');
  END IF;

  IF p_action = 'block' THEN
    -- Silent block: add to blocked_users and remove from inbox
    INSERT INTO public.blocked_users (blocker_id, blocked_id)
    VALUES (v_uid, v_sm.sender_id)
    ON CONFLICT DO NOTHING;

    UPDATE public.super_messages
    SET status = 'ignored', responded_at = now()
    WHERE id = v_sm.id;
    RETURN jsonb_build_object('ok', true, 'action', 'block');
  END IF;

  -- Report: route into existing public.reports moderation queue, silent to sender
  INSERT INTO public.reports (reporter_id, reported_id, reported_type, reason, details, status, severity)
  VALUES (
    v_uid,
    v_sm.sender_id,
    'user',
    coalesce(nullif(btrim(p_report_reason), ''), 'Inappropriate Super message'),
    left(coalesce(p_report_details, '') || CASE WHEN btrim(v_sm.note) <> '' THEN E'
[Super message]: ' || v_sm.note ELSE '' END, 2000),
    'pending',
    'medium'
  );

  UPDATE public.super_messages
  SET status = 'ignored', responded_at = now()
  WHERE id = v_sm.id;

  RETURN jsonb_build_object('ok', true, 'action', 'report');
END;
$function$;

REVOKE ALL ON FUNCTION public.respond_super_message(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.respond_super_message(uuid, text, text, text) TO authenticated;

-- 15) RPC: grant_super_message_pack_credits (service_role only, idempotent)
CREATE OR REPLACE FUNCTION public.grant_super_message_pack_credits(
  p_user_id uuid,
  p_pack_id text,
  p_quantity integer,
  p_amount_cents integer,
  p_provider text,
  p_idempotency_key text
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_existing integer;
  v_new_pack integer;
BEGIN
  IF p_user_id IS NULL OR p_quantity IS NULL OR p_quantity <= 0 OR p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RETURN jsonb_build_object('ok', false, 'code', 'invalid_args');
  END IF;

  SELECT count(*) INTO v_existing
  FROM public.super_message_credit_ledger
  WHERE idempotency_key = p_idempotency_key;

  IF v_existing > 0 THEN
    SELECT pack_credits INTO v_new_pack FROM public.super_message_credit_balances WHERE user_id = p_user_id;
    RETURN jsonb_build_object('ok', true, 'duplicate', true, 'pack_credits', coalesce(v_new_pack, 0));
  END IF;

  INSERT INTO public.super_message_credit_balances (user_id, pack_credits, updated_at)
  VALUES (p_user_id, p_quantity, now())
  ON CONFLICT (user_id) DO UPDATE
    SET pack_credits = public.super_message_credit_balances.pack_credits + EXCLUDED.pack_credits,
        updated_at = now()
  RETURNING pack_credits INTO v_new_pack;

  INSERT INTO public.super_message_credit_ledger (
    user_id, delta, bucket, reason, pack_id, amount_cents, provider, idempotency_key
  ) VALUES (
    p_user_id, p_quantity, 'pack', 'pack_purchase', p_pack_id, p_amount_cents, coalesce(p_provider, 'stripe'), p_idempotency_key
  );

  RETURN jsonb_build_object('ok', true, 'duplicate', false, 'pack_credits', v_new_pack);
END;
$function$;

REVOKE ALL ON FUNCTION public.grant_super_message_pack_credits(uuid, text, integer, integer, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.grant_super_message_pack_credits(uuid, text, integer, integer, text, text) TO service_role;

-- 16) RPC: list_my_super_message_requests (Fair Housing safe: never returns age/gender/occupation/birthday/zodiac)
CREATE OR REPLACE FUNCTION public.list_my_super_message_requests()
 RETURNS TABLE(
   id uuid,
   sender_id uuid,
   sender_name text,
   sender_avatar text,
   sender_role text,
   sender_neighborhood text,
   sender_move_in text,
   recipient_user_id uuid,
   recipient_group_id uuid,
   recipient_group_name text,
   listing_id uuid,
   listing_title text,
   listing_rent integer,
   listing_neighborhood text,
   listing_photo text,
   note text,
   created_at timestamptz
 )
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT
    sm.id,
    sm.sender_id,
    coalesce(
      nullif(u.display_name, ''),
      CASE
        WHEN nullif(u.first_name, '') IS NOT NULL AND nullif(u.last_name, '') IS NOT NULL
          THEN u.first_name || ' ' || left(u.last_name, 1) || '.'
        WHEN nullif(u.first_name, '') IS NOT NULL THEN u.first_name
        ELSE coalesce(nullif(u.full_name, ''), 'Member')
      END
    ) AS sender_name,
    u.avatar_url AS sender_avatar,
    coalesce(u.role, 'renter') AS sender_role,
    coalesce(nullif(u.neighborhood, ''), nullif(u.city, '')) AS sender_neighborhood,
    u.move_in_timeline AS sender_move_in,
    sm.recipient_user_id,
    sm.recipient_group_id,
    g.name AS recipient_group_name,
    sm.listing_id,
    l.title AS listing_title,
    coalesce(l.rent, l.price) AS listing_rent,
    coalesce(nullif(l.neighborhood, ''), nullif(l.city, '')) AS listing_neighborhood,
    CASE WHEN array_length(l.photos, 1) > 0 THEN l.photos[1] ELSE NULL END AS listing_photo,
    sm.note,
    sm.created_at
  FROM public.super_messages sm
  JOIN public.users u ON u.id = sm.sender_id
  LEFT JOIN public.groups g ON g.id = sm.recipient_group_id
  LEFT JOIN public.listings l ON l.id = sm.listing_id
  WHERE sm.status = 'delivered'
    AND (
      sm.recipient_user_id = (SELECT auth.uid())
      OR (
        sm.recipient_group_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.group_members gm
          WHERE gm.group_id = sm.recipient_group_id
            AND gm.user_id = (SELECT auth.uid())
            AND coalesce(gm.status, 'active') IN ('active', 'approved', 'accepted')
        )
      )
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.blocked_users bu
      WHERE bu.blocker_id = (SELECT auth.uid()) AND bu.blocked_id = sm.sender_id
    )
  ORDER BY sm.created_at DESC;
$function$;

REVOKE ALL ON FUNCTION public.list_my_super_message_requests() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_my_super_message_requests() TO authenticated;

-- 17) RPC: list_my_sent_super_messages (masks ignored as delivered so Ignore stays silent)
CREATE OR REPLACE FUNCTION public.list_my_sent_super_messages()
 RETURNS TABLE(
   id uuid,
   recipient_user_id uuid,
   recipient_group_id uuid,
   listing_id uuid,
   note text,
   status text,
   credit_returned boolean,
   match_id uuid,
   created_at timestamptz
 )
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT
    sm.id,
    sm.recipient_user_id,
    sm.recipient_group_id,
    sm.listing_id,
    sm.note,
    CASE WHEN sm.status = 'ignored' THEN 'delivered' ELSE sm.status END AS status,
    sm.credit_returned,
    sm.match_id,
    sm.created_at
  FROM public.super_messages sm
  WHERE sm.sender_id = (SELECT auth.uid())
  ORDER BY sm.created_at DESC;
$function$;

REVOKE ALL ON FUNCTION public.list_my_sent_super_messages() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_my_sent_super_messages() TO authenticated;
