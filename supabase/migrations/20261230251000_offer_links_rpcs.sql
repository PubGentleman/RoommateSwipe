-- CTO-245: admin offer links, step 1 RPCs.
-- All SECURITY DEFINER, search_path '', schema-qualified. Business failures are returned as a
-- status (never raised) so rate-limit counters are not rolled back.
BEGIN;

-- 128 random bits as base62 (22 chars).
CREATE OR REPLACE FUNCTION private.offer_link_new_token()
RETURNS text LANGUAGE plpgsql VOLATILE SET search_path = '' AS $fn$
DECLARE
  b bytea := extensions.gen_random_bytes(16);
  n numeric := 0;
  alphabet constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
  out text := '';
  i int;
BEGIN
  FOR i IN 0..15 LOOP
    n := n * 256 + get_byte(b, i);
  END LOOP;
  WHILE n > 0 LOOP
    out := substr(alphabet, (mod(n, 62))::int + 1, 1) || out;
    n := div(n, 62);
  END LOOP;
  RETURN lpad(out, 22, '0');
END
$fn$;
REVOKE ALL ON FUNCTION private.offer_link_new_token() FROM PUBLIC, anon, authenticated;

-- Calendar-safe addition in America/New_York (session-independent).
CREATE OR REPLACE FUNCTION private.offer_link_add_duration(p_start timestamptz, p_value integer, p_unit text)
RETURNS timestamptz LANGUAGE sql IMMUTABLE SET search_path = '' AS $fn$
  SELECT CASE
    WHEN p_start IS NULL THEN NULL
    WHEN p_unit = 'day' THEN ((p_start AT TIME ZONE 'America/New_York') + make_interval(days => p_value)) AT TIME ZONE 'America/New_York'
    WHEN p_unit = 'week' THEN ((p_start AT TIME ZONE 'America/New_York') + make_interval(days => 7 * p_value)) AT TIME ZONE 'America/New_York'
    WHEN p_unit = 'month' THEN ((p_start AT TIME ZONE 'America/New_York') + make_interval(months => p_value)) AT TIME ZONE 'America/New_York'
  END
$fn$;
REVOKE ALL ON FUNCTION private.offer_link_add_duration(timestamptz, integer, text) FROM PUBLIC, anon, authenticated;

-- Effective window of a grant. A billing_launch gift has starts_at NULL until billing launches;
-- once offer_link_settings.billing_launched_at is set it starts then (or at creation if later).
CREATE OR REPLACE FUNCTION private.offer_grant_window(p_grant public.user_plan_grants)
RETURNS TABLE (starts_at timestamptz, ends_at timestamptz, pending boolean)
LANGUAGE plpgsql STABLE SET search_path = '' AS $fn$
DECLARE
  s public.offer_link_settings%ROWTYPE;
  v_start timestamptz;
BEGIN
  IF p_grant.starts_at IS NOT NULL THEN
    RETURN QUERY SELECT p_grant.starts_at, p_grant.ends_at, false;
    RETURN;
  END IF;
  SELECT * INTO s FROM public.offer_link_settings WHERE id;
  IF p_grant.start_mode = 'billing_launch' AND s.billing_launched_at IS NOT NULL THEN
    v_start := greatest(s.billing_launched_at, p_grant.created_at);
    RETURN QUERY SELECT v_start, private.offer_link_add_duration(v_start, p_grant.duration_value, p_grant.duration_unit), false;
    RETURN;
  END IF;
  RETURN QUERY SELECT NULL::timestamptz, NULL::timestamptz, true;
END
$fn$;
REVOKE ALL ON FUNCTION private.offer_grant_window(public.user_plan_grants) FROM PUBLIC, anon, authenticated;

-- Find a link by token (exact, case-sensitive) or alias (case-insensitive).
CREATE OR REPLACE FUNCTION private.offer_link_find(p_code text)
RETURNS public.offer_links LANGUAGE plpgsql STABLE SET search_path = '' AS $fn$
DECLARE
  v text := btrim(coalesce(p_code, ''));
  l public.offer_links%ROWTYPE;
BEGIN
  IF v = '' OR length(v) > 64 THEN RETURN NULL; END IF;
  SELECT * INTO l FROM public.offer_links WHERE token = v;
  IF FOUND THEN RETURN l; END IF;
  SELECT * INTO l FROM public.offer_links WHERE alias IS NOT NULL AND lower(alias) = lower(v);
  IF FOUND THEN RETURN l; END IF;
  RETURN NULL;
END
$fn$;
REVOKE ALL ON FUNCTION private.offer_link_find(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.offer_link_state(p_link public.offer_links)
RETURNS text LANGUAGE sql STABLE SET search_path = '' AS $fn$
  SELECT CASE
    WHEN p_link.id IS NULL THEN 'not_found'
    WHEN NOT p_link.is_active THEN 'off'
    WHEN p_link.expires_at IS NOT NULL AND p_link.expires_at <= now() THEN 'expired'
    WHEN p_link.max_uses IS NOT NULL AND p_link.current_uses >= p_link.max_uses THEN 'used_up'
    ELSE 'valid'
  END
$fn$;
REVOKE ALL ON FUNCTION private.offer_link_state(public.offer_links) FROM PUBLIC, anon, authenticated;

-- ---------- Admin ----------
CREATE OR REPLACE FUNCTION public.admin_create_offer_link(
  p_plan text,
  p_duration_value integer,
  p_duration_unit text,
  p_max_uses integer DEFAULT 1,
  p_expires_at timestamptz DEFAULT NULL,
  p_new_accounts_only boolean DEFAULT false,
  p_alias text DEFAULT NULL,
  p_label text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_plan text := lower(btrim(coalesce(p_plan, '')));
  v_unit text := lower(btrim(coalesce(p_duration_unit, '')));
  v_alias text := nullif(btrim(coalesce(p_alias, '')), '');
  v_audience text;
  v_token text;
  l public.offer_links%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.has_admin_role(v_uid, ARRAY['super_admin']) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF v_plan NOT IN ('plus', 'elite', 'starter', 'pro', 'business') THEN
    RETURN jsonb_build_object('status', 'invalid', 'field', 'plan');
  END IF;
  v_audience := CASE WHEN v_plan IN ('plus', 'elite') THEN 'renter' ELSE 'host' END;
  IF v_unit NOT IN ('day', 'week', 'month') THEN
    RETURN jsonb_build_object('status', 'invalid', 'field', 'duration_unit');
  END IF;
  IF p_duration_value IS NULL OR p_duration_value < 1
     OR (v_unit = 'day' AND p_duration_value > 3650)
     OR (v_unit = 'week' AND p_duration_value > 520)
     OR (v_unit = 'month' AND p_duration_value > 120) THEN
    RETURN jsonb_build_object('status', 'invalid', 'field', 'duration_value');
  END IF;
  IF p_max_uses IS NOT NULL AND p_max_uses < 1 THEN
    RETURN jsonb_build_object('status', 'invalid', 'field', 'max_uses');
  END IF;
  IF p_expires_at IS NOT NULL AND p_expires_at <= now() THEN
    RETURN jsonb_build_object('status', 'invalid', 'field', 'expires_at');
  END IF;
  IF v_alias IS NOT NULL THEN
    IF v_alias !~ '^[A-Za-z0-9][A-Za-z0-9-]{2,31}$' THEN
      RETURN jsonb_build_object('status', 'invalid', 'field', 'alias');
    END IF;
    IF EXISTS (SELECT 1 FROM public.offer_links WHERE lower(alias) = lower(v_alias) OR lower(token) = lower(v_alias)) THEN
      RETURN jsonb_build_object('status', 'alias_taken');
    END IF;
  END IF;
  LOOP
    v_token := private.offer_link_new_token();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.offer_links WHERE token = v_token OR lower(alias) = lower(v_token));
  END LOOP;
  BEGIN
    INSERT INTO public.offer_links (token, alias, label, plan, audience, duration_value, duration_unit,
      max_uses, expires_at, new_accounts_only, created_by)
    VALUES (v_token, v_alias, nullif(btrim(coalesce(p_label, '')), ''), v_plan, v_audience, p_duration_value, v_unit,
      p_max_uses, p_expires_at, coalesce(p_new_accounts_only, false), v_uid)
    RETURNING * INTO l;
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('status', 'alias_taken');
  END;
  RETURN jsonb_build_object('status', 'created', 'id', l.id, 'token', l.token, 'alias', l.alias,
    'path', '/offer/' || coalesce(l.alias, l.token), 'plan', l.plan, 'audience', l.audience,
    'duration_value', l.duration_value, 'duration_unit', l.duration_unit, 'max_uses', l.max_uses,
    'expires_at', l.expires_at, 'new_accounts_only', l.new_accounts_only, 'is_active', l.is_active);
END
$fn$;

CREATE OR REPLACE FUNCTION public.admin_set_offer_link_active(p_link_id uuid, p_active boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  l public.offer_links%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.has_admin_role(v_uid, ARRAY['super_admin']) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF p_active IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid', 'field', 'active');
  END IF;
  UPDATE public.offer_links
     SET is_active = p_active,
         updated_at = now(),
         disabled_at = CASE WHEN p_active THEN NULL ELSE now() END,
         disabled_by = CASE WHEN p_active THEN NULL ELSE v_uid END
   WHERE id = p_link_id
  RETURNING * INTO l;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'not_found'); END IF;
  RETURN jsonb_build_object('status', 'updated', 'id', l.id, 'is_active', l.is_active);
END
$fn$;

CREATE OR REPLACE FUNCTION public.admin_list_offer_links(p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL OR NOT private.has_admin_role(v_uid, ARRAY['super_admin']) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY x.created_at DESC), '[]'::jsonb) INTO v_rows
  FROM (
    SELECT l.id, l.token, l.alias, l.label, l.plan, l.audience, l.duration_value, l.duration_unit,
           l.max_uses, l.current_uses, l.expires_at, l.is_active, l.new_accounts_only, l.created_at,
           l.created_by, l.disabled_at,
           private.offer_link_state(l) AS state,
           '/offer/' || coalesce(l.alias, l.token) AS path,
           (SELECT count(*) FROM public.offer_link_events e WHERE e.link_id = l.id AND e.event = 'click') AS clicks,
           (SELECT count(DISTINCT e.visitor_hash) FROM public.offer_link_events e WHERE e.link_id = l.id AND e.event = 'click' AND e.visitor_hash IS NOT NULL) AS unique_clicks,
           (SELECT count(*) FROM public.offer_link_events e WHERE e.link_id = l.id AND e.event = 'signup') AS signups,
           (SELECT count(*) FROM public.offer_link_redemptions r WHERE r.link_id = l.id) AS redemptions
      FROM public.offer_links l
     ORDER BY l.created_at DESC
     LIMIT greatest(1, least(coalesce(p_limit, 100), 500)) OFFSET greatest(0, coalesce(p_offset, 0))
  ) x;
  RETURN jsonb_build_object('status', 'ok', 'links', v_rows,
    'total', (SELECT count(*) FROM public.offer_links),
    'gift_start_mode', (SELECT gift_start_mode FROM public.offer_link_settings WHERE id),
    'billing_launched_at', (SELECT billing_launched_at FROM public.offer_link_settings WHERE id));
END
$fn$;

CREATE OR REPLACE FUNCTION public.admin_offer_link_redemptions(p_link_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_rows jsonb;
BEGIN
  IF v_uid IS NULL OR NOT private.has_admin_role(v_uid, ARRAY['super_admin']) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.offer_links WHERE id = p_link_id) THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'redemption_id', r.id, 'user_id', r.user_id, 'email', u.email, 'display_name', u.display_name,
      'redeemed_at', r.redeemed_at, 'redeemed_via', r.redeemed_via, 'status', r.status,
      'plan', r.plan, 'starts_at', w.starts_at, 'ends_at', w.ends_at, 'pending_start', w.pending,
      'grant_revoked_at', g.revoked_at) ORDER BY r.redeemed_at DESC), '[]'::jsonb)
    INTO v_rows
    FROM public.offer_link_redemptions r
    LEFT JOIN public.users u ON u.id = r.user_id
    LEFT JOIN public.user_plan_grants g ON g.redemption_id = r.id
    LEFT JOIN LATERAL private.offer_grant_window(g) w ON g.id IS NOT NULL
   WHERE r.link_id = p_link_id;
  RETURN jsonb_build_object('status', 'ok', 'redemptions', v_rows);
END
$fn$;

-- ---------- Public preview (anon-safe) ----------
CREATE OR REPLACE FUNCTION public.get_offer_link_preview(p_code text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  l public.offer_links%ROWTYPE;
  v_state text;
BEGIN
  l := private.offer_link_find(p_code);
  v_state := private.offer_link_state(l);
  IF v_state = 'not_found' THEN
    RETURN jsonb_build_object('state', 'not_found');
  END IF;
  RETURN jsonb_build_object('state', v_state, 'plan', l.plan, 'audience', l.audience,
    'duration_value', l.duration_value, 'duration_unit', l.duration_unit,
    'new_accounts_only', l.new_accounts_only, 'expires_at', l.expires_at);
END
$fn$;

-- ---------- Redeem ----------
CREATE OR REPLACE FUNCTION public.redeem_offer_link(p_code text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_found public.offer_links%ROWTYPE;
  l public.offer_links%ROWTYPE;
  a record;
  u record;
  s public.offer_link_settings%ROWTYPE;
  v_state text;
  v_via text;
  v_is_new boolean := false;
  v_start timestamptz;
  v_end timestamptz;
  v_red uuid;
  v_prev record;
  v_fail text;
  v_attempts integer;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;

  -- Serialize redemptions per user (double clicks).
  PERFORM pg_advisory_xact_lock(hashtextextended('offer_link:' || v_uid::text, 0));

  SELECT au.created_at, au.email_confirmed_at, au.phone_confirmed_at, au.is_anonymous, au.deleted_at,
         au.banned_until, pu.role, pu.is_deleted, pu.account_restricted
    INTO a
    FROM auth.users au LEFT JOIN public.users pu ON pu.id = au.id
   WHERE au.id = v_uid;
  IF NOT FOUND OR a.role IS NULL THEN
    RETURN jsonb_build_object('status', 'account_ineligible');
  END IF;
  IF coalesce(a.is_anonymous, false) OR a.deleted_at IS NOT NULL OR coalesce(a.is_deleted, false)
     OR coalesce(a.account_restricted, false) OR (a.banned_until IS NOT NULL AND a.banned_until > now()) THEN
    RETURN jsonb_build_object('status', 'account_ineligible');
  END IF;

  -- Rate limit: 10 failed attempts per user per hour.
  SELECT failed_count, window_start INTO v_attempts, v_start FROM public.offer_link_attempts WHERE user_id = v_uid;
  IF v_attempts IS NOT NULL AND v_start > now() - interval '1 hour' AND v_attempts >= 10 THEN
    RETURN jsonb_build_object('status', 'rate_limited');
  END IF;

  v_found := private.offer_link_find(p_code);
  IF v_found.id IS NOT NULL THEN
    SELECT * INTO l FROM public.offer_links WHERE id = v_found.id FOR UPDATE;
    v_via := CASE WHEN l.token = btrim(p_code) THEN 'token' ELSE 'alias' END;
  END IF;

  IF l.id IS NOT NULL THEN
    -- Idempotent retry: same user, same link returns the original grant.
    SELECT r.id, r.status, g.id AS grant_id, g.starts_at, g.ends_at, g.start_mode, g.plan, g.audience,
           g.duration_value, g.duration_unit
      INTO v_prev
      FROM public.offer_link_redemptions r LEFT JOIN public.user_plan_grants g ON g.redemption_id = r.id
     WHERE r.link_id = l.id AND r.user_id = v_uid;
    IF FOUND THEN
      RETURN jsonb_build_object('status', 'already_redeemed', 'plan', v_prev.plan, 'audience', v_prev.audience,
        'duration_value', v_prev.duration_value, 'duration_unit', v_prev.duration_unit,
        'starts_at', v_prev.starts_at, 'ends_at', v_prev.ends_at, 'start_mode', v_prev.start_mode);
    END IF;
  END IF;

  v_state := private.offer_link_state(l);
  IF v_state <> 'valid' THEN
    v_fail := v_state;
  ELSIF a.email_confirmed_at IS NULL AND a.phone_confirmed_at IS NULL THEN
    v_fail := 'unverified';
  ELSIF (l.audience = 'renter' AND a.role <> 'renter') OR (l.audience = 'host' AND a.role <> 'host') THEN
    v_fail := 'wrong_audience';
  ELSIF l.new_accounts_only AND (a.created_at IS NULL OR a.created_at < now() - make_interval(days => l.new_account_days)) THEN
    v_fail := 'new_accounts_only';
  END IF;

  IF v_fail IS NOT NULL THEN
    INSERT INTO public.offer_link_attempts (user_id, window_start, failed_count) VALUES (v_uid, now(), 1)
    ON CONFLICT (user_id) DO UPDATE SET
      failed_count = CASE WHEN public.offer_link_attempts.window_start > now() - interval '1 hour'
                          THEN public.offer_link_attempts.failed_count + 1 ELSE 1 END,
      window_start = CASE WHEN public.offer_link_attempts.window_start > now() - interval '1 hour'
                          THEN public.offer_link_attempts.window_start ELSE now() END;
    IF l.id IS NOT NULL THEN
      INSERT INTO public.offer_link_events (link_id, event, user_id) VALUES (l.id, 'redeem_failed', v_uid);
    END IF;
    RETURN jsonb_build_object('status', v_fail);
  END IF;

  SELECT * INTO s FROM public.offer_link_settings WHERE id;
  IF s.gift_start_mode = 'immediate' OR (s.billing_launched_at IS NOT NULL AND s.billing_launched_at <= now()) THEN
    v_start := now();
    v_end := private.offer_link_add_duration(v_start, l.duration_value, l.duration_unit);
  ELSE
    v_start := NULL;
    v_end := NULL;
  END IF;

  v_is_new := a.created_at IS NOT NULL AND a.created_at > now() - interval '7 days';
  INSERT INTO public.offer_link_redemptions (link_id, user_id, plan, audience, duration_value, duration_unit, redeemed_via)
  VALUES (l.id, v_uid, l.plan, l.audience, l.duration_value, l.duration_unit, v_via)
  RETURNING id INTO v_red;
  INSERT INTO public.user_plan_grants (user_id, redemption_id, source, audience, plan, duration_value, duration_unit,
    start_mode, starts_at, ends_at)
  VALUES (v_uid, v_red, 'offer_link', l.audience, l.plan, l.duration_value, l.duration_unit,
    CASE WHEN v_start IS NULL THEN 'billing_launch' ELSE coalesce(s.gift_start_mode, 'billing_launch') END, v_start, v_end);
  UPDATE public.offer_links SET current_uses = current_uses + 1, updated_at = now() WHERE id = l.id;
  INSERT INTO public.offer_link_events (link_id, event, user_id, is_new_user) VALUES (l.id, 'redeem_success', v_uid, v_is_new);
  IF v_is_new THEN
    INSERT INTO public.offer_link_events (link_id, event, user_id, is_new_user) VALUES (l.id, 'signup', v_uid, true);
  END IF;

  RETURN jsonb_build_object('status', 'granted', 'plan', l.plan, 'audience', l.audience,
    'duration_value', l.duration_value, 'duration_unit', l.duration_unit,
    'starts_at', v_start, 'ends_at', v_end, 'pending_start', v_start IS NULL,
    'start_mode', CASE WHEN v_start IS NULL THEN 'billing_launch' ELSE coalesce(s.gift_start_mode, 'billing_launch') END);
END
$fn$;

-- ---------- Tracking ----------
CREATE OR REPLACE FUNCTION public.track_offer_link_event(p_code text, p_event text, p_visitor_id text DEFAULT NULL, p_platform text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  l public.offer_links%ROWTYPE;
  v_event text := lower(btrim(coalesce(p_event, '')));
  v_hash text;
  v_uid uuid := auth.uid();
BEGIN
  IF v_event NOT IN ('click', 'preview') THEN
    RETURN jsonb_build_object('status', 'invalid_event');
  END IF;
  l := private.offer_link_find(p_code);
  IF l.id IS NULL THEN
    RETURN jsonb_build_object('status', 'ignored');
  END IF;
  v_hash := CASE WHEN nullif(btrim(coalesce(p_visitor_id, '')), '') IS NOT NULL
                 THEN encode(extensions.digest(left(btrim(p_visitor_id), 128), 'sha256'), 'hex')
                 WHEN v_uid IS NOT NULL THEN encode(extensions.digest(v_uid::text, 'sha256'), 'hex') END;
  -- Dedupe: one row per link + event + visitor (or signed-in user) per 30 minutes.
  IF v_hash IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.offer_link_events e
       WHERE e.link_id = l.id AND e.event = v_event AND e.visitor_hash = v_hash
         AND e.created_at > now() - interval '30 minutes') THEN
    RETURN jsonb_build_object('status', 'duplicate');
  END IF;
  -- Anonymous flood guard without a visitor id: at most 600 unkeyed events per link per hour.
  IF v_hash IS NULL AND (SELECT count(*) FROM public.offer_link_events e
       WHERE e.link_id = l.id AND e.event = v_event AND e.visitor_hash IS NULL
         AND e.created_at > now() - interval '1 hour') >= 600 THEN
    RETURN jsonb_build_object('status', 'rate_limited');
  END IF;
  INSERT INTO public.offer_link_events (link_id, event, user_id, visitor_hash, platform)
  VALUES (l.id, v_event, v_uid, v_hash,
    CASE WHEN lower(coalesce(p_platform, '')) IN ('web', 'ios', 'android') THEN lower(p_platform) END);
  RETURN jsonb_build_object('status', 'recorded');
END
$fn$;

-- ---------- Effective plan ----------
CREATE OR REPLACE FUNCTION public.get_my_effective_plan()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  u record;
  v_renter_paid text := 'free';
  v_host_paid text := 'free';
  v_renter_gift text;
  v_renter_gift_end timestamptz;
  v_renter_pending jsonb;
  v_host_gift text;
  v_host_gift_end timestamptz;
  v_host_pending jsonb;
  renter_rank constant jsonb := '{"free":0,"plus":1,"elite":2}';
  host_rank constant jsonb := '{"free":0,"starter":1,"pro":2,"business":3}';
  v_renter text;
  v_host text;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('status', 'unauthenticated');
  END IF;
  SELECT role, host_type, host_plan, agent_plan INTO u FROM public.users WHERE id = v_uid;

  SELECT coalesce((
    SELECT case when bool_or(x.plan = 'elite') then 'elite' else 'plus' end
      FROM (
        SELECT lower(r.plan) AS plan FROM public.renter_plan_subscriptions r
         WHERE r.user_id = v_uid
           AND (r.status IN ('active', 'trialing')
                OR (r.status = 'cancelling' AND (r.current_period_end IS NULL OR r.current_period_end > now())))
        UNION ALL
        SELECT CASE WHEN lower(s.plan) IN ('elite', 'renter_elite') THEN 'elite' ELSE 'plus' END
          FROM public.subscriptions s
         WHERE s.user_id = v_uid
           AND lower(s.plan) IN ('plus', 'elite', 'renter_plus', 'renter_elite')
           AND (lower(coalesce(s.status, '')) IN ('active', 'trialing')
                OR (lower(coalesce(s.status, '')) = 'cancelling' AND (s.current_period_end IS NULL OR s.current_period_end > now())))
      ) x HAVING count(*) > 0), 'free') INTO v_renter_paid;

  v_host_paid := coalesce(CASE
      WHEN u.host_type = 'agent' THEN
        CASE WHEN u.agent_plan IN ('starter', 'solo') THEN 'starter' WHEN u.agent_plan IN ('pro', 'business') THEN u.agent_plan ELSE 'free' END
      ELSE CASE WHEN u.host_plan IN ('starter', 'pro', 'business') THEN u.host_plan ELSE 'free' END
    END, 'free');
  IF v_host_paid = 'free' THEN
    SELECT CASE WHEN hs.plan IN ('starter', 'pro', 'business') THEN hs.plan ELSE 'free' END INTO v_host_paid
      FROM public.host_subscriptions hs
     WHERE hs.user_id = v_uid AND hs.status IN ('active', 'trialing') AND (hs.expires_at IS NULL OR hs.expires_at > now());
    v_host_paid := coalesce(v_host_paid, 'free');
  END IF;

  SELECT g.plan, w.ends_at INTO v_renter_gift, v_renter_gift_end
    FROM public.user_plan_grants g CROSS JOIN LATERAL private.offer_grant_window(g) w
   WHERE g.user_id = v_uid AND g.audience = 'renter' AND g.revoked_at IS NULL
     AND NOT w.pending AND w.starts_at <= now() AND w.ends_at > now()
   ORDER BY (renter_rank ->> g.plan)::int DESC, w.ends_at DESC LIMIT 1;

  SELECT g.plan, w.ends_at INTO v_host_gift, v_host_gift_end
    FROM public.user_plan_grants g CROSS JOIN LATERAL private.offer_grant_window(g) w
   WHERE g.user_id = v_uid AND g.audience = 'host' AND g.revoked_at IS NULL
     AND NOT w.pending AND w.starts_at <= now() AND w.ends_at > now()
   ORDER BY (host_rank ->> g.plan)::int DESC, w.ends_at DESC LIMIT 1;

  SELECT coalesce(jsonb_agg(jsonb_build_object('plan', g.plan, 'audience', g.audience,
           'duration_value', g.duration_value, 'duration_unit', g.duration_unit) ORDER BY g.created_at), '[]'::jsonb)
    INTO v_renter_pending
    FROM public.user_plan_grants g CROSS JOIN LATERAL private.offer_grant_window(g) w
   WHERE g.user_id = v_uid AND g.revoked_at IS NULL AND w.pending;

  v_renter := CASE WHEN v_renter_gift IS NOT NULL AND (renter_rank ->> v_renter_gift)::int > (renter_rank ->> v_renter_paid)::int
                   THEN v_renter_gift ELSE v_renter_paid END;
  v_host := CASE WHEN v_host_gift IS NOT NULL AND (host_rank ->> v_host_gift)::int > (host_rank ->> v_host_paid)::int
                 THEN v_host_gift ELSE v_host_paid END;

  RETURN jsonb_build_object('status', 'ok',
    'renter', jsonb_build_object('plan', v_renter,
       'source', CASE WHEN v_renter <> v_renter_paid THEN 'gift' WHEN v_renter_paid <> 'free' THEN 'paid' ELSE 'none' END,
       'paid_plan', v_renter_paid, 'gift_plan', v_renter_gift, 'gift_ends_at', v_renter_gift_end),
    'host', jsonb_build_object('plan', v_host,
       'source', CASE WHEN v_host <> v_host_paid THEN 'gift' WHEN v_host_paid <> 'free' THEN 'paid' ELSE 'none' END,
       'paid_plan', v_host_paid, 'gift_plan', v_host_gift, 'gift_ends_at', v_host_gift_end),
    'pending_gifts', v_renter_pending,
    'gift_start_mode', (SELECT gift_start_mode FROM public.offer_link_settings WHERE id),
    'billing_launched_at', (SELECT billing_launched_at FROM public.offer_link_settings WHERE id));
END
$fn$;

-- Grants
REVOKE ALL ON FUNCTION public.admin_create_offer_link(text, integer, text, integer, timestamptz, boolean, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_set_offer_link_active(uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_list_offer_links(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_offer_link_redemptions(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_offer_link_preview(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.redeem_offer_link(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.track_offer_link_event(text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_my_effective_plan() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.admin_create_offer_link(text, integer, text, integer, timestamptz, boolean, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_offer_link_active(uuid, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_offer_links(integer, integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_offer_link_redemptions(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_offer_link_preview(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.redeem_offer_link(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.track_offer_link_event(text, text, text, text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_effective_plan() TO authenticated, service_role;

COMMIT;
