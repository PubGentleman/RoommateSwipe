-- Draft 98: renter 24-Hour Pass + message credits (Errol, Dec 7 2026 9:02 PM ET "lets go with your suggestion").
-- Catalog (prices live in supabase/functions/_shared/renterMonetization.ts; pass CONTENTS live in private.renter_addon_config below):
--   24-Hour Pass  $2.99 one-time. For 24 hours from purchase: unlimited undos, 5 Super Interests (credited at purchase, unused ones
--                 expire with the pass), and messaging people without matching first, capped at 20 new conversations during the pass.
--   Message credits one-time packs mc_1 1/$0.99, mc_3 3/$1.99, mc_10 10/$4.99. 1 credit = 1 new conversation with someone you
--                 have not matched with. Credits never expire.
--   Pass and credits stack (pass allowances are spent first). A second pass bought while one is active extends it by 24 hours
--   and adds another 5 Super Interests and 20 conversations.
-- Normal block / restriction rules still apply. Recipients of a message request must be renter accounts (hosts are reached
-- for free through listing inquiries).
-- Free undo limit (from the app's existing copy): Basic renters 1 undo per day (America/New_York), Plus 5, Elite unlimited.
--   Before this draft the web undo_last_swipe had no daily limit. Switch: private.renter_addon_config.enforce_free_undo_limit.
--
-- Tables (clients read their own rows only; no client writes, no write policies):
--   message_pack_balances(user_id, credits)             paid message credits (never expire)
--   renter_day_passes(user_id, expires_at, super_interests_left, conversations_left)
--   renter_addon_purchases                               history + idempotency per Stripe Checkout Session
--   renter_undo_usage(user_id, day, count)              free daily undo counter
--   private.message_requests(match_id, sender, recipient) threads opened with a pass or credit
--   private.renter_addon_config                          pass contents and free undo limits (single row)
-- Functions:
--   grant_renter_day_pass(...)        service_role (stripe-webhook): idempotent per Checkout Session
--   add_message_credits(...)          service_role (stripe-webhook): idempotent per Checkout Session
--   send_message_request(recipient, content)  authenticated renter: spends a pass conversation, else 1 credit, opens the thread
--                                     and sends the first message, atomically
--   get_my_renter_addons()            authenticated: credits, pass time left, pass Super Interests / conversations left, undo usage
--   undo_last_swipe()                 replaced: + free daily limit for renters, unlimited with an active pass / Elite
--   send_super_interest(recipient)    replaced: spends free -> pass -> paid
--   can_send_in_match(match)          replaced: + message-request threads (recipient can always reply; sender can send more
--                                     only after the recipient replied)
-- Also drops draft 66's leftover guard function (it would block these grants if its trigger were ever attached).
BEGIN;

CREATE TABLE IF NOT EXISTS private.renter_addon_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  pass_hours integer NOT NULL DEFAULT 24 CHECK (pass_hours BETWEEN 1 AND 168),
  pass_super_interests integer NOT NULL DEFAULT 5 CHECK (pass_super_interests BETWEEN 0 AND 100),
  pass_conversation_cap integer NOT NULL DEFAULT 20 CHECK (pass_conversation_cap BETWEEN 0 AND 500),
  pass_unlimited_undo boolean NOT NULL DEFAULT true,
  enforce_free_undo_limit boolean NOT NULL DEFAULT true,
  basic_daily_undos integer NOT NULL DEFAULT 1 CHECK (basic_daily_undos >= 0),
  plus_daily_undos integer NOT NULL DEFAULT 5 CHECK (plus_daily_undos >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO private.renter_addon_config (id) VALUES (true) ON CONFLICT (id) DO NOTHING;
REVOKE ALL ON private.renter_addon_config FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.message_pack_balances (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  credits integer NOT NULL DEFAULT 0 CHECK (credits >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.message_pack_balances ENABLE ROW LEVEL SECURITY;
DROP TRIGGER IF EXISTS trg_guard_renter_one_off_grants ON public.message_pack_balances;
REVOKE ALL ON public.message_pack_balances FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.message_pack_balances TO authenticated;
DROP POLICY IF EXISTS message_pack_select_own ON public.message_pack_balances;
CREATE POLICY message_pack_select_own ON public.message_pack_balances FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS public.renter_day_passes (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  super_interests_left integer NOT NULL DEFAULT 0 CHECK (super_interests_left >= 0),
  conversations_left integer NOT NULL DEFAULT 0 CHECK (conversations_left >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.renter_day_passes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.renter_day_passes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.renter_day_passes TO authenticated;
DROP POLICY IF EXISTS renter_day_passes_select_own ON public.renter_day_passes;
CREATE POLICY renter_day_passes_select_own ON public.renter_day_passes FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS public.renter_addon_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  item text NOT NULL CHECK (item IN ('day_pass', 'message_credits')),
  pack_id text NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 50),
  pass_hours integer,
  pass_super_interests integer,
  pass_conversations integer,
  amount_cents integer NOT NULL DEFAULT 0,
  stripe_checkout_session_id text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.renter_addon_purchases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.renter_addon_purchases FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.renter_addon_purchases TO authenticated;
DROP POLICY IF EXISTS renter_addon_purchases_select_own ON public.renter_addon_purchases;
CREATE POLICY renter_addon_purchases_select_own ON public.renter_addon_purchases FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS public.renter_undo_usage (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  count integer NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (user_id, day)
);
ALTER TABLE public.renter_undo_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.renter_undo_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.renter_undo_usage TO authenticated;
DROP POLICY IF EXISTS renter_undo_usage_select_own ON public.renter_undo_usage;
CREATE POLICY renter_undo_usage_select_own ON public.renter_undo_usage FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE TABLE IF NOT EXISTS private.message_requests (
  match_id uuid PRIMARY KEY REFERENCES public.matches(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  spent_from text NOT NULL CHECK (spent_from IN ('pass', 'credit')),
  created_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON private.message_requests FROM PUBLIC, anon, authenticated;

-- account kind of any user (same rule as current_app_role, for a given id)
CREATE OR REPLACE FUNCTION private.app_role_of(p_user_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN u.role IN ('admin', 'support') THEN 'admin'
    WHEN u.host_type = 'company' OR u.role = 'company' THEN 'company'
    WHEN u.host_type = 'agent' OR u.role = 'agent' THEN 'agent'
    WHEN u.role = 'host' THEN 'host'
    ELSE 'renter' END
  FROM public.users u WHERE u.id = p_user_id
$$;
REVOKE ALL ON FUNCTION private.app_role_of(uuid) FROM PUBLIC, anon, authenticated;

-- ===== grants (stripe-webhook only) =====
CREATE OR REPLACE FUNCTION public.grant_renter_day_pass(
  p_user_id uuid, p_pass_id text, p_amount_cents integer, p_checkout_session_id text, p_started_at timestamptz DEFAULT NULL
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c private.renter_addon_config%ROWTYPE; v_start timestamptz; v_cur public.renter_day_passes%ROWTYPE;
BEGIN
  IF p_checkout_session_id IS NULL OR p_checkout_session_id = '' THEN RAISE EXCEPTION 'checkout session id required' USING errcode = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('renteraddon:' || p_checkout_session_id));
  IF EXISTS (SELECT 1 FROM public.renter_addon_purchases h WHERE h.stripe_checkout_session_id = p_checkout_session_id) THEN RETURN 'duplicate'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user_id) THEN RAISE EXCEPTION 'user not found' USING errcode = 'P0002'; END IF;
  IF private.app_role_of(p_user_id) <> 'renter' THEN RAISE EXCEPTION 'The 24-Hour Pass is for renter accounts' USING errcode = '42501'; END IF;
  SELECT * INTO c FROM private.renter_addon_config WHERE id;
  v_start := least(coalesce(p_started_at, now()), now());
  PERFORM pg_advisory_xact_lock(hashtext('renterpass:' || p_user_id::text));
  SELECT * INTO v_cur FROM public.renter_day_passes p WHERE p.user_id = p_user_id FOR UPDATE;
  IF FOUND AND v_cur.expires_at > now() THEN
    UPDATE public.renter_day_passes p SET
      expires_at = p.expires_at + make_interval(hours => c.pass_hours),
      super_interests_left = p.super_interests_left + c.pass_super_interests,
      conversations_left = p.conversations_left + c.pass_conversation_cap,
      updated_at = now()
    WHERE p.user_id = p_user_id;
  ELSE
    INSERT INTO public.renter_day_passes (user_id, expires_at, super_interests_left, conversations_left)
    VALUES (p_user_id, v_start + make_interval(hours => c.pass_hours), c.pass_super_interests, c.pass_conversation_cap)
    ON CONFLICT (user_id) DO UPDATE SET expires_at = excluded.expires_at, super_interests_left = excluded.super_interests_left,
      conversations_left = excluded.conversations_left, updated_at = now();
  END IF;
  INSERT INTO public.renter_addon_purchases (user_id, item, pack_id, quantity, pass_hours, pass_super_interests, pass_conversations, amount_cents, stripe_checkout_session_id)
  VALUES (p_user_id, 'day_pass', coalesce(p_pass_id, ''), 1, c.pass_hours, c.pass_super_interests, c.pass_conversation_cap, coalesce(p_amount_cents, 0), p_checkout_session_id);
  RETURN 'applied';
END $$;
REVOKE ALL ON FUNCTION public.grant_renter_day_pass(uuid, text, integer, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_renter_day_pass(uuid, text, integer, text, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.add_message_credits(
  p_user_id uuid, p_pack_id text, p_quantity integer, p_amount_cents integer, p_checkout_session_id text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_checkout_session_id IS NULL OR p_checkout_session_id = '' THEN RAISE EXCEPTION 'checkout session id required' USING errcode = '22023'; END IF;
  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 50 THEN RAISE EXCEPTION 'bad quantity' USING errcode = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('renteraddon:' || p_checkout_session_id));
  IF EXISTS (SELECT 1 FROM public.renter_addon_purchases h WHERE h.stripe_checkout_session_id = p_checkout_session_id) THEN RETURN 'duplicate'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user_id) THEN RAISE EXCEPTION 'user not found' USING errcode = 'P0002'; END IF;
  IF private.app_role_of(p_user_id) <> 'renter' THEN RAISE EXCEPTION 'Message credits are for renter accounts' USING errcode = '42501'; END IF;
  INSERT INTO public.message_pack_balances (user_id, credits) VALUES (p_user_id, p_quantity)
  ON CONFLICT (user_id) DO UPDATE SET credits = public.message_pack_balances.credits + p_quantity, updated_at = now();
  INSERT INTO public.renter_addon_purchases (user_id, item, pack_id, quantity, amount_cents, stripe_checkout_session_id)
  VALUES (p_user_id, 'message_credits', coalesce(p_pack_id, ''), p_quantity, coalesce(p_amount_cents, 0), p_checkout_session_id);
  RETURN 'applied';
END $$;
REVOKE ALL ON FUNCTION public.add_message_credits(uuid, text, integer, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_message_credits(uuid, text, integer, integer, text) TO service_role;

-- ===== read =====
CREATE OR REPLACE FUNCTION public.get_my_renter_addons()
RETURNS TABLE (message_credits integer, pass_active boolean, pass_expires_at timestamptz, pass_seconds_left integer,
               pass_super_interests_left integer, pass_conversations_left integer, pass_unlimited_undo boolean,
               undos_used_today integer, undo_limit integer, undo_unlimited boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); c private.renter_addon_config%ROWTYPE; v_pass public.renter_day_passes%ROWTYPE;
  v_active boolean; v_plan text; v_used integer; v_limit integer; v_unl boolean;
BEGIN
  IF v_uid IS NULL THEN RETURN; END IF;
  SELECT * INTO c FROM private.renter_addon_config WHERE id;
  SELECT * INTO v_pass FROM public.renter_day_passes p WHERE p.user_id = v_uid;
  v_active := coalesce(v_pass.expires_at > now(), false);
  v_plan := private.super_interest_plan(v_uid);
  SELECT coalesce(max(x.count), 0) INTO v_used FROM public.renter_undo_usage x
   WHERE x.user_id = v_uid AND x.day = (now() AT TIME ZONE 'America/New_York')::date;
  v_unl := (NOT c.enforce_free_undo_limit) OR v_plan = 'elite' OR (v_active AND c.pass_unlimited_undo);
  v_limit := CASE WHEN v_unl THEN NULL WHEN v_plan = 'plus' THEN c.plus_daily_undos ELSE c.basic_daily_undos END;
  RETURN QUERY SELECT
    coalesce((SELECT b.credits FROM public.message_pack_balances b WHERE b.user_id = v_uid), 0),
    v_active,
    CASE WHEN v_active THEN v_pass.expires_at END,
    CASE WHEN v_active THEN greatest(0, floor(extract(epoch FROM v_pass.expires_at - now())))::integer ELSE 0 END,
    CASE WHEN v_active THEN v_pass.super_interests_left ELSE 0 END,
    CASE WHEN v_active THEN v_pass.conversations_left ELSE 0 END,
    v_active AND c.pass_unlimited_undo,
    v_used, v_limit, v_unl;
END $$;
REVOKE ALL ON FUNCTION public.get_my_renter_addons() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_renter_addons() TO authenticated;

-- ===== spend: message request (pass conversation first, then a credit) =====
CREATE OR REPLACE FUNCTION public.send_message_request(p_recipient_id uuid, p_content text)
RETURNS TABLE (match_id uuid, message_id uuid, spent_from text, message_credits integer, pass_conversations_left integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); v_text text := btrim(coalesce(p_content, '')); v_existing record;
  v_pass public.renter_day_passes%ROWTYPE; v_credits integer; v_spent text; v_match uuid; v_msg uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF p_recipient_id IS NULL OR p_recipient_id = v_uid THEN RAISE EXCEPTION 'Choose someone else.' USING errcode = '22023'; END IF;
  IF v_text = '' THEN RAISE EXCEPTION 'Write a message first.' USING errcode = '22023'; END IF;
  IF char_length(v_text) > 2000 THEN RAISE EXCEPTION 'Messages can be up to 2000 characters.' USING errcode = '22023'; END IF;
  IF public.current_app_role() <> 'renter' THEN RAISE EXCEPTION 'Message credits are for renter accounts.' USING errcode = '42501'; END IF;
  IF private.is_restricted(v_uid) THEN RAISE EXCEPTION 'This account is paused.' USING errcode = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_recipient_id AND coalesce(u.is_deleted, false) = false)
     OR private.is_restricted(p_recipient_id) THEN
    RAISE EXCEPTION 'That person is not available.' USING errcode = 'P0002';
  END IF;
  IF private.app_role_of(p_recipient_id) <> 'renter' THEN
    RAISE EXCEPTION 'You can message hosts for free from their listing.' USING errcode = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.blocked_users b WHERE (b.blocker_id = v_uid AND b.blocked_id = p_recipient_id)
                                                     OR (b.blocker_id = p_recipient_id AND b.blocked_id = v_uid)) THEN
    RAISE EXCEPTION 'You can''t message this person.' USING errcode = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('msgreq:' || least(v_uid, p_recipient_id)::text || greatest(v_uid, p_recipient_id)::text));
  SELECT m.id, m.status, m.match_type, m.listing_id INTO v_existing FROM public.matches m
   WHERE (m.user_id_1 = v_uid AND m.user_id_2 = p_recipient_id) OR (m.user_id_1 = p_recipient_id AND m.user_id_2 = v_uid)
   ORDER BY m.created_at LIMIT 1;
  IF FOUND THEN
    IF public.can_send_in_match(v_existing.id) THEN
      RAISE EXCEPTION 'You can already message this person. Open your messages.' USING errcode = 'P0003';
    ELSIF EXISTS (SELECT 1 FROM private.message_requests r WHERE r.match_id = v_existing.id AND r.sender_id = v_uid) THEN
      RAISE EXCEPTION 'You already sent this person a message. You can send more once they reply.' USING errcode = 'P0001';
    ELSE
      RAISE EXCEPTION 'You can''t message this person right now.' USING errcode = 'P0001';
    END IF;
  END IF;

  SELECT * INTO v_pass FROM public.renter_day_passes p WHERE p.user_id = v_uid FOR UPDATE;
  IF FOUND AND v_pass.expires_at > now() AND v_pass.conversations_left > 0 THEN
    UPDATE public.renter_day_passes p SET conversations_left = p.conversations_left - 1, updated_at = now() WHERE p.user_id = v_uid;
    v_spent := 'pass';
  ELSE
    UPDATE public.message_pack_balances b SET credits = b.credits - 1, updated_at = now()
     WHERE b.user_id = v_uid AND b.credits > 0 RETURNING b.credits INTO v_credits;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'No message credits left. Buy credits or a 24-Hour Pass to message someone you haven''t matched with.' USING errcode = 'P0001';
    END IF;
    v_spent := 'credit';
  END IF;

  INSERT INTO public.matches (user_id_1, user_id_2, match_type, status) VALUES (v_uid, p_recipient_id, 'cold', 'matched') RETURNING id INTO v_match;
  INSERT INTO private.message_requests (match_id, sender_id, recipient_id, spent_from) VALUES (v_match, v_uid, p_recipient_id, v_spent);
  INSERT INTO public.messages (match_id, sender_id, content) VALUES (v_match, v_uid, v_text) RETURNING id INTO v_msg;

  RETURN QUERY SELECT v_match, v_msg, v_spent,
    coalesce((SELECT b.credits FROM public.message_pack_balances b WHERE b.user_id = v_uid), 0),
    coalesce((SELECT CASE WHEN p.expires_at > now() THEN p.conversations_left ELSE 0 END FROM public.renter_day_passes p WHERE p.user_id = v_uid), 0);
END $$;
REVOKE ALL ON FUNCTION public.send_message_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_message_request(uuid, text) TO authenticated;

-- ===== can_send_in_match: + message-request threads =====
CREATE OR REPLACE FUNCTION public.can_send_in_match(p_match uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.matches m
    where m.id = p_match
      and m.status = 'matched'
      and m.user_id_1 <> m.user_id_2
      and (m.match_type in ('mutual', 'super_interest', 'support')
           or (m.match_type = 'cold' and m.listing_id is not null)
           or (m.match_type = 'cold' and m.listing_id is null and exists (
                 select 1 from private.message_requests r
                 where r.match_id = m.id
                   and (r.recipient_id = (select auth.uid())
                        or exists (select 1 from public.messages x where x.match_id = m.id and x.sender_id = r.recipient_id)))))
      and (select auth.uid()) in (m.user_id_1, m.user_id_2)
      and not exists (
        select 1 from public.blocked_users b
        where b.blocker_id = case when m.user_id_1 = (select auth.uid()) then m.user_id_2 else m.user_id_1 end
          and b.blocked_id = (select auth.uid())
      )
  );
$function$;

-- ===== undo_last_swipe: + free daily limit for renters (unlimited with an active pass / Elite) =====
CREATE OR REPLACE FUNCTION public.undo_last_swipe()
 RETURNS interest_cards
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_card public.interest_cards;
  c private.renter_addon_config%ROWTYPE;
  v_plan text; v_limit integer; v_used integer; v_day date := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF private.is_restricted(v_uid) THEN RAISE EXCEPTION 'This account is paused.' USING errcode = '42501'; END IF;

  SELECT * INTO v_card FROM public.interest_cards ic
   WHERE ic.sender_id = v_uid
   ORDER BY ic.created_at DESC NULLS LAST
   LIMIT 1
   FOR UPDATE;

  IF v_card.id IS NULL THEN RAISE EXCEPTION 'Nothing to undo.' USING errcode = 'P0002'; END IF;
  IF v_card.action = 'super_interest' THEN
    RAISE EXCEPTION 'A Super Interest cannot be undone.' USING errcode = 'P0001';
  END IF;
  IF v_card.created_at < now() - interval '30 minutes' THEN
    RAISE EXCEPTION 'You can only undo your last swipe within 30 minutes.' USING errcode = 'P0001';
  END IF;
  IF v_card.action = 'like' AND EXISTS (
       SELECT 1 FROM public.matches m
        WHERE m.status = 'matched'
          AND ((m.user_id_1 = v_uid AND m.user_id_2 = v_card.recipient_id)
            OR (m.user_id_2 = v_uid AND m.user_id_1 = v_card.recipient_id))) THEN
    RAISE EXCEPTION 'You already matched with this person, so this like cannot be undone.' USING errcode = 'P0001';
  END IF;

  SELECT * INTO c FROM private.renter_addon_config WHERE id;
  IF c.enforce_free_undo_limit AND public.current_app_role() = 'renter' THEN
    v_plan := private.super_interest_plan(v_uid);
    IF v_plan <> 'elite' AND NOT (c.pass_unlimited_undo AND EXISTS (
         SELECT 1 FROM public.renter_day_passes p WHERE p.user_id = v_uid AND p.expires_at > now())) THEN
      v_limit := CASE WHEN v_plan = 'plus' THEN c.plus_daily_undos ELSE c.basic_daily_undos END;
      INSERT INTO public.renter_undo_usage (user_id, day, count) VALUES (v_uid, v_day, 0) ON CONFLICT DO NOTHING;
      SELECT x.count INTO v_used FROM public.renter_undo_usage x WHERE x.user_id = v_uid AND x.day = v_day FOR UPDATE;
      IF v_used >= v_limit THEN
        RAISE EXCEPTION 'You have used your free undo for today. A 24-Hour Pass gives unlimited undos.' USING errcode = 'P0001';
      END IF;
      UPDATE public.renter_undo_usage x SET count = x.count + 1 WHERE x.user_id = v_uid AND x.day = v_day;
    END IF;
  END IF;

  DELETE FROM public.interest_cards WHERE id = v_card.id;
  RETURN v_card;
END $function$;

-- ===== send_super_interest: free -> pass -> paid =====
CREATE OR REPLACE FUNCTION public.send_super_interest(p_recipient_id uuid)
RETURNS TABLE (interest_card_id uuid, spent_from text, free_remaining integer, paid_credits integer, unlimited boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid(); v_plan text; v_bal public.super_interest_balances%ROWTYPE;
  v_week timestamptz := private.super_interest_week_start(now()); v_month timestamptz := private.super_interest_month_start(now());
  v_week_used integer; v_month_used integer; v_card uuid; v_existing record; v_spent text; v_free_left integer; v_unlimited boolean := false;
  v_pass_left integer;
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

  SELECT ic.id, ic.action INTO v_existing FROM public.interest_cards ic WHERE ic.sender_id = v_uid AND ic.recipient_id = p_recipient_id FOR UPDATE;
  IF FOUND AND v_existing.action = 'super_interest' THEN
    RETURN QUERY SELECT v_existing.id, 'already_sent'::text,
      CASE WHEN v_plan = 'elite' THEN NULL WHEN v_plan = 'plus' THEN greatest(0, 5 - v_month_used) ELSE greatest(0, 1 - v_week_used) END,
      v_bal.paid_credits, v_plan = 'elite';
    RETURN;
  END IF;

  SELECT CASE WHEN p.expires_at > now() THEN p.super_interests_left ELSE 0 END INTO v_pass_left
    FROM public.renter_day_passes p WHERE p.user_id = v_uid FOR UPDATE;
  v_pass_left := coalesce(v_pass_left, 0);

  IF v_plan = 'elite' THEN
    v_spent := 'unlimited'; v_unlimited := true;
  ELSIF v_plan = 'plus' AND v_month_used < 5 THEN
    v_month_used := v_month_used + 1; v_spent := 'free_monthly';
  ELSIF v_plan = 'basic' AND v_week_used < 1 THEN
    v_week_used := v_week_used + 1; v_spent := 'free_weekly';
  ELSIF v_pass_left > 0 THEN
    v_spent := 'pass';
  ELSIF v_bal.paid_credits > 0 THEN
    v_spent := 'paid';
  ELSE
    RAISE EXCEPTION 'No Super Interests left. Your free Super Interest resets soon, or buy more.' USING errcode = 'P0001';
  END IF;

  IF v_spent = 'pass' THEN
    UPDATE public.renter_day_passes p SET super_interests_left = p.super_interests_left - 1, updated_at = now() WHERE p.user_id = v_uid;
  END IF;

  UPDATE public.super_interest_balances sib SET
    paid_credits = CASE WHEN v_spent = 'paid' THEN sib.paid_credits - 1 ELSE sib.paid_credits END,
    free_weekly_used = v_week_used, free_weekly_period_start = v_week,
    free_monthly_used = v_month_used, free_monthly_period_start = v_month,
    updated_at = now()
  WHERE sib.user_id = v_uid;

  IF v_existing.id IS NOT NULL THEN
    DELETE FROM public.interest_cards WHERE id = v_existing.id;
  END IF;
  INSERT INTO public.interest_cards (sender_id, recipient_id, action) VALUES (v_uid, p_recipient_id, 'super_interest') RETURNING id INTO v_card;

  v_free_left := CASE WHEN v_plan = 'elite' THEN NULL WHEN v_plan = 'plus' THEN greatest(0, 5 - v_month_used) ELSE greatest(0, 1 - v_week_used) END;
  RETURN QUERY SELECT v_card, v_spent, v_free_left, (SELECT b.paid_credits FROM public.super_interest_balances b WHERE b.user_id = v_uid), v_unlimited;
END $$;
REVOKE ALL ON FUNCTION public.send_super_interest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_super_interest(uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.guard_renter_one_off_grants();

COMMIT;
