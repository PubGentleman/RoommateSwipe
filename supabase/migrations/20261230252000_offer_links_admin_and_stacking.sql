-- CTO-245: offer links step 2. Product defaults for Designer's open questions:
--  1/2. Gift time stacks: grants for the same user + plan chain. A grant starts at its own natural start
--       (claim time, or billing launch for beta gifts) or when the previous grant in the chain ends,
--       whichever is later. Grants never downgrade anyone (effective plan = highest active).
--  4.  "New account" window is a setting: offer_link_settings.new_account_days (default 7). New links copy it.
--  7.  Readable aliases only when max_uses is NULL (unlimited) or > 1. One-person links use the random token.
--  Plus admin actions: set billing_launched_at, revoke a grant, read/update settings.
-- All new/replaced functions: SECURITY DEFINER where public, search_path ''.
BEGIN;

ALTER TABLE public.offer_link_settings
  ADD COLUMN IF NOT EXISTS new_account_days integer NOT NULL DEFAULT 7 CHECK (new_account_days BETWEEN 1 AND 365);

-- Natural start of one grant, before chaining.
CREATE OR REPLACE FUNCTION private.offer_grant_natural_start(p_grant public.user_plan_grants)
RETURNS timestamptz LANGUAGE plpgsql STABLE SET search_path = '' AS $fn$
DECLARE
  s public.offer_link_settings%ROWTYPE;
BEGIN
  IF p_grant.starts_at IS NOT NULL THEN RETURN p_grant.starts_at; END IF;
  SELECT * INTO s FROM public.offer_link_settings WHERE id;
  IF p_grant.start_mode = 'billing_launch' AND s.billing_launched_at IS NOT NULL THEN
    RETURN greatest(s.billing_launched_at, p_grant.created_at);
  END IF;
  IF p_grant.start_mode = 'immediate' THEN RETURN p_grant.created_at; END IF;
  RETURN NULL; -- pending until billing launches
END
$fn$;
REVOKE ALL ON FUNCTION private.offer_grant_natural_start(public.user_plan_grants) FROM PUBLIC, anon, authenticated;

-- Effective window, chained with the user's other non-revoked grants for the same plan.
-- A revoked grant reports its own unchained window. If any earlier grant in the chain is still
-- pending (billing not launched), this grant is pending too.
CREATE OR REPLACE FUNCTION private.offer_grant_window(p_grant public.user_plan_grants)
RETURNS TABLE (starts_at timestamptz, ends_at timestamptz, pending boolean)
LANGUAGE plpgsql STABLE SET search_path = '' AS $fn$
DECLARE
  g public.user_plan_grants%ROWTYPE;
  v_nat timestamptz;
  v_start timestamptz;
  v_end timestamptz;
  v_prev_end timestamptz;
  v_pending boolean := false;
BEGIN
  IF p_grant.id IS NULL THEN
    RETURN QUERY SELECT NULL::timestamptz, NULL::timestamptz, true;
    RETURN;
  END IF;
  IF p_grant.revoked_at IS NOT NULL THEN
    v_nat := private.offer_grant_natural_start(p_grant);
    IF v_nat IS NULL THEN RETURN QUERY SELECT NULL::timestamptz, NULL::timestamptz, true;
    ELSE RETURN QUERY SELECT v_nat, coalesce(p_grant.ends_at, private.offer_link_add_duration(v_nat, p_grant.duration_value, p_grant.duration_unit)), false;
    END IF;
    RETURN;
  END IF;
  FOR g IN
    SELECT * FROM public.user_plan_grants x
     WHERE x.user_id = p_grant.user_id AND x.plan = p_grant.plan AND x.revoked_at IS NULL
     ORDER BY x.created_at, x.id
  LOOP
    v_nat := private.offer_grant_natural_start(g);
    IF v_nat IS NULL THEN
      v_pending := true;
      v_start := NULL; v_end := NULL;
    ELSIF v_pending THEN
      v_start := NULL; v_end := NULL;
    ELSE
      v_start := CASE WHEN v_prev_end IS NOT NULL AND v_prev_end > v_nat THEN v_prev_end ELSE v_nat END;
      v_end := private.offer_link_add_duration(v_start, g.duration_value, g.duration_unit);
      v_prev_end := v_end;
    END IF;
    IF g.id = p_grant.id THEN
      RETURN QUERY SELECT v_start, v_end, (v_start IS NULL);
      RETURN;
    END IF;
  END LOOP;
  RETURN QUERY SELECT NULL::timestamptz, NULL::timestamptz, true;
END
$fn$;
REVOKE ALL ON FUNCTION private.offer_grant_window(public.user_plan_grants) FROM PUBLIC, anon, authenticated;

-- Rule 7: aliases only for multi-person / unlimited links. New links copy the new-account-days setting.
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
  v_days integer;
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
    IF p_max_uses IS NOT NULL AND p_max_uses = 1 THEN
      RETURN jsonb_build_object('status', 'alias_not_allowed', 'field', 'alias');
    END IF;
    IF v_alias !~ '^[A-Za-z0-9][A-Za-z0-9-]{2,31}$' THEN
      RETURN jsonb_build_object('status', 'invalid', 'field', 'alias');
    END IF;
    IF EXISTS (SELECT 1 FROM public.offer_links WHERE lower(alias) = lower(v_alias) OR lower(token) = lower(v_alias)) THEN
      RETURN jsonb_build_object('status', 'alias_taken');
    END IF;
  END IF;
  SELECT new_account_days INTO v_days FROM public.offer_link_settings WHERE id;
  LOOP
    v_token := private.offer_link_new_token();
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.offer_links WHERE token = v_token OR lower(alias) = lower(v_token));
  END LOOP;
  BEGIN
    INSERT INTO public.offer_links (token, alias, label, plan, audience, duration_value, duration_unit,
      max_uses, expires_at, new_accounts_only, new_account_days, created_by)
    VALUES (v_token, v_alias, nullif(btrim(coalesce(p_label, '')), ''), v_plan, v_audience, p_duration_value, v_unit,
      p_max_uses, p_expires_at, coalesce(p_new_accounts_only, false), coalesce(v_days, 7), v_uid)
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

-- Redemptions with grant id (for revoke), new/existing account and platform.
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
      'redemption_id', r.id, 'grant_id', g.id, 'user_id', r.user_id, 'email', u.email, 'display_name', u.display_name,
      'redeemed_at', r.redeemed_at, 'redeemed_via', r.redeemed_via, 'status', r.status,
      'plan', r.plan, 'starts_at', w.starts_at, 'ends_at', w.ends_at, 'pending_start', w.pending,
      'grant_revoked_at', g.revoked_at,
      'is_new_user', (SELECT bool_or(coalesce(e.is_new_user, false)) FROM public.offer_link_events e
                      WHERE e.link_id = r.link_id AND e.user_id = r.user_id AND e.event = 'redeem_success'),
      'platform', (SELECT e.platform FROM public.offer_link_events e
                    WHERE e.link_id = r.link_id AND e.user_id = r.user_id AND e.platform IS NOT NULL
                    ORDER BY e.created_at DESC LIMIT 1)
      ) ORDER BY r.redeemed_at DESC), '[]'::jsonb)
    INTO v_rows
    FROM public.offer_link_redemptions r
    LEFT JOIN public.users u ON u.id = r.user_id
    LEFT JOIN public.user_plan_grants g ON g.redemption_id = r.id
    LEFT JOIN LATERAL private.offer_grant_window(g) w ON g.id IS NOT NULL
   WHERE r.link_id = p_link_id;
  RETURN jsonb_build_object('status', 'ok', 'redemptions', v_rows);
END
$fn$;

-- Settings
CREATE OR REPLACE FUNCTION public.admin_get_offer_link_settings()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  s public.offer_link_settings%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.has_admin_role(v_uid, ARRAY['super_admin']) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO s FROM public.offer_link_settings WHERE id;
  RETURN jsonb_build_object('status', 'ok', 'gift_start_mode', s.gift_start_mode,
    'billing_launched_at', s.billing_launched_at, 'new_account_days', s.new_account_days, 'updated_at', s.updated_at);
END
$fn$;

-- Set (or clear with NULL) the billing launch time. Pending beta gifts start counting from it.
CREATE OR REPLACE FUNCTION public.admin_set_billing_launched_at(p_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  s public.offer_link_settings%ROWTYPE;
BEGIN
  IF v_uid IS NULL OR NOT private.has_admin_role(v_uid, ARRAY['super_admin']) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  UPDATE public.offer_link_settings SET billing_launched_at = p_at, updated_at = now(), updated_by = v_uid
   WHERE id RETURNING * INTO s;
  RETURN jsonb_build_object('status', 'updated', 'billing_launched_at', s.billing_launched_at);
END
$fn$;

CREATE OR REPLACE FUNCTION public.admin_set_offer_new_account_days(p_days integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT private.has_admin_role(v_uid, ARRAY['super_admin']) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF p_days IS NULL OR p_days < 1 OR p_days > 365 THEN
    RETURN jsonb_build_object('status', 'invalid', 'field', 'days');
  END IF;
  UPDATE public.offer_link_settings SET new_account_days = p_days, updated_at = now(), updated_by = v_uid WHERE id;
  RETURN jsonb_build_object('status', 'updated', 'new_account_days', p_days);
END
$fn$;

-- Revoke one gift grant. The redemption is marked revoked; the link's use count is not refunded.
ALTER TABLE public.user_plan_grants
  ADD COLUMN IF NOT EXISTS revoke_note text,
  ADD CONSTRAINT user_plan_grants_revoke_reason_check
    CHECK (revoke_reason IS NULL OR revoke_reason IN ('mistake', 'misuse', 'fraud', 'terms_violation', 'other')),
  ADD CONSTRAINT user_plan_grants_revoke_note_check
    CHECK (revoke_note IS NULL OR (revoke_reason = 'other' AND char_length(revoke_note) <= 500));

-- Internal revocation reasons, notes and the revoking admin are not readable by recipients.
REVOKE SELECT ON public.user_plan_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT (id, user_id, redemption_id, source, audience, plan, duration_value, duration_unit,
  start_mode, starts_at, ends_at, revoked_at, created_at) ON public.user_plan_grants TO authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS notifications_offer_gift_revoked_key
  ON public.notifications ((data ->> 'grant_id'))
  WHERE type = 'account_gift_revoked';

DROP FUNCTION IF EXISTS public.admin_revoke_plan_grant(uuid, text, text);
CREATE OR REPLACE FUNCTION public.admin_revoke_plan_grant(p_grant_id uuid, p_reason text DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  g public.user_plan_grants%ROWTYPE;
  v_note text;
  v_plan text;
BEGIN
  IF v_uid IS NULL OR NOT private.has_admin_role(v_uid, ARRAY['super_admin']) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('mistake', 'misuse', 'fraud', 'terms_violation', 'other') THEN
    RAISE EXCEPTION 'a valid revocation reason is required' USING ERRCODE = '22023';
  END IF;
  IF p_reason = 'other' THEN
    v_note := nullif(btrim(coalesce(p_note, '')), '');
    IF char_length(v_note) > 500 THEN
      RAISE EXCEPTION 'revocation note is too long' USING ERRCODE = '22023';
    END IF;
  END IF;

  SELECT * INTO g FROM public.user_plan_grants WHERE id = p_grant_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'not_found'); END IF;
  IF g.revoked_at IS NOT NULL THEN RETURN jsonb_build_object('status', 'already_revoked', 'grant_id', g.id); END IF;

  UPDATE public.user_plan_grants
     SET revoked_at = now(), revoked_by = v_uid, revoke_reason = p_reason, revoke_note = v_note
   WHERE id = g.id;
  IF g.redemption_id IS NOT NULL THEN
    UPDATE public.offer_link_redemptions SET status = 'revoked', revoked_at = now() WHERE id = g.redemption_id;
  END IF;

  v_plan := CASE g.plan
    WHEN 'plus' THEN 'Rhome Plus'
    WHEN 'elite' THEN 'Rhome Elite'
    WHEN 'starter' THEN 'Host Starter'
    WHEN 'pro' THEN 'Host Pro'
    WHEN 'business' THEN 'Host Business'
    ELSE g.plan END;
  INSERT INTO public.notifications (user_id, type, title, body, data)
  VALUES (
    g.user_id, 'account_gift_revoked', 'Gift removed',
    'Your gift of ' || v_plan || ' was removed from your account. Questions? Contact us at hello@rhomeapp.io.',
    jsonb_build_object('grant_id', g.id, 'plan', g.plan)
  )
  ON CONFLICT DO NOTHING;

  RETURN jsonb_build_object('status', 'revoked', 'grant_id', g.id);
END
$fn$;

-- The user's own gifts, including revoked ones, so Account > Plan can say "This gift link was turned off."
CREATE OR REPLACE FUNCTION public.get_my_offer_gifts()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_rows jsonb;
  s public.offer_link_settings%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RETURN jsonb_build_object('status', 'unauthenticated'); END IF;
  SELECT * INTO s FROM public.offer_link_settings WHERE id;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'grant_id', g.id, 'plan', g.plan, 'audience', g.audience,
      'duration_value', g.duration_value, 'duration_unit', g.duration_unit,
      'starts_at', w.starts_at, 'ends_at', w.ends_at, 'pending', w.pending,
      'revoked_at', g.revoked_at, 'created_at', g.created_at) ORDER BY g.created_at), '[]'::jsonb)
    INTO v_rows
    FROM public.user_plan_grants g CROSS JOIN LATERAL private.offer_grant_window(g) w
   WHERE g.user_id = v_uid;
  RETURN jsonb_build_object('status', 'ok', 'gifts', v_rows, 'gift_start_mode', s.gift_start_mode,
    'billing_launched_at', s.billing_launched_at);
END
$fn$;

REVOKE ALL ON FUNCTION public.admin_get_offer_link_settings() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_set_billing_launched_at(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_set_offer_new_account_days(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_revoke_plan_grant(uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_my_offer_gifts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_offer_link_settings() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_billing_launched_at(timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_offer_new_account_days(integer) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_revoke_plan_grant(uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_offer_gifts() TO authenticated, service_role;

COMMIT;
