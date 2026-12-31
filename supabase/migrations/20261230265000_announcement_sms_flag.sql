-- CTO-246: server-side holds for SMS and Email until Privacy Policy/Twilio and Postal Address/opt-out are ready.
-- Client flags in public.get_public_app_flags(). Enforced in RPCs, worker claim, trigger, and Edge Function.
BEGIN;
INSERT INTO public.app_feature_flags (key, category, value_type, value, label, description, high_risk)
VALUES ('announcement_sms_enabled', 'kill_switch', 'boolean', 'false'::jsonb, 'Rhome marketing text opt-in',
        'Shows the marketing text opt-in at sign-up and in Settings. Keep off until Privacy Policy and Twilio registration are complete.', true)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION private.guard_marketing_sms_collection()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_collect boolean;
BEGIN
  v_collect := (NEW.sms_marketing AND (TG_OP = 'INSERT' OR NOT OLD.sms_marketing))
    OR (NEW.sms_phone IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.sms_phone IS DISTINCT FROM OLD.sms_phone));
  IF v_collect AND NOT EXISTS (
    SELECT 1 FROM public.app_feature_flags f
    WHERE f.key = 'announcement_sms_enabled' AND f.value_type = 'boolean' AND f.value = 'true'::jsonb
  ) THEN
    RAISE EXCEPTION 'sms_disabled' USING errcode = '42501';
  END IF;
  RETURN NEW;
END
$fn$;
REVOKE ALL ON FUNCTION private.guard_marketing_sms_collection() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_marketing_sms_collection ON public.marketing_preferences;
CREATE TRIGGER guard_marketing_sms_collection BEFORE INSERT OR UPDATE ON public.marketing_preferences
FOR EACH ROW EXECUTE FUNCTION private.guard_marketing_sms_collection();

INSERT INTO public.app_feature_flags (key, category, value_type, value, label, description, high_risk)
VALUES ('announcement_email_ready', 'kill_switch', 'boolean', 'false'::jsonb, 'Announcement email ready',
        'Shows Email as available in admin announcements. Turn on only after the postal address and email opt-out check are ready.', true)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.admin_preview_audience_count(
  p_audience text DEFAULT NULL, p_channels text[] DEFAULT NULL, p_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  v_email_ready boolean;
  v_sms_enabled boolean;
  a public.announcements%ROWTYPE;
  v_aud text := p_audience;
  v_ch text[] := p_channels;
  v_self uuid := (SELECT auth.uid());
  v_test boolean;
  v_base integer;
  v_by_channel jsonb := '{}'::jsonb;
  c text;
BEGIN
  PERFORM public.require_admin_role(ARRAY['super_admin'], false);
  IF p_id IS NOT NULL THEN
    SELECT * INTO a FROM public.announcements WHERE id = p_id;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'status', 'not_found'); END IF;
    v_aud := coalesce(p_audience, a.audience);
    v_ch := coalesce(p_channels, a.channels);
    v_self := coalesce(a.created_by, v_self);
  END IF;
  IF v_aud IS NULL OR v_aud NOT IN ('all', 'renters', 'hosts', 'self') THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_audience');
  END IF;
  v_ch := coalesce(v_ch, ARRAY['email', 'in_app', 'push']);
  IF NOT private.announcement_channels_ok(v_ch) THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_channels');
  END IF;
  v_email_ready := EXISTS (
    SELECT 1 FROM public.app_feature_flags f
    WHERE f.key = 'announcement_email_ready' AND f.value_type = 'boolean' AND f.value = 'true'::jsonb);
  v_sms_enabled := EXISTS (
    SELECT 1 FROM public.app_feature_flags f
    WHERE f.key = 'announcement_sms_enabled' AND f.value_type = 'boolean' AND f.value = 'true'::jsonb);
  v_test := v_aud = 'self';
  SELECT count(*) INTO v_base FROM private.announcement_base_audience(v_aud, v_self, v_test) b;
  FOREACH c IN ARRAY v_ch LOOP
    v_by_channel := v_by_channel || jsonb_build_object(c, (
      SELECT count(*) FROM private.announcement_base_audience(v_aud, v_self, v_test) b
      WHERE (c <> 'email' OR v_email_ready)
        AND (c <> 'sms' OR v_sms_enabled)
        AND private.announcement_channel_eligible(b.user_id, b.email, c)));
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'audience', v_aud, 'is_test', v_test,
    'recipients', v_base, 'by_channel', v_by_channel, 'email_ready', v_email_ready, 'sms_enabled', v_sms_enabled,
    'by_role', (SELECT coalesce(jsonb_object_agg(role, n), '{}'::jsonb) FROM (
        SELECT b.role, count(*) n FROM private.announcement_base_audience(v_aud, v_self, v_test) b GROUP BY b.role) r));
END
$fn$;

-- Server-side hold: refuse to send or queue email/SMS while their feature flags are off.
CREATE OR REPLACE FUNCTION public.admin_send_announcement(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  a public.announcements%ROWTYPE;
  v_inserted integer := 0;
  v_base integer;
  v_email_ready boolean;
  v_sms_enabled boolean;
BEGIN
  PERFORM public.require_admin_role(ARRAY['super_admin'], false);
  SELECT * INTO a FROM public.announcements WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'status', 'not_found'); END IF;
  IF a.status = 'sending' THEN
    RETURN jsonb_build_object('ok', true, 'status', 'already_sending', 'announcement', private.announcement_json(a));
  END IF;
  IF a.status <> 'draft' THEN RETURN jsonb_build_object('ok', false, 'status', 'not_draft', 'current', a.status); END IF;

  v_email_ready := EXISTS (
    SELECT 1 FROM public.app_feature_flags f
    WHERE f.key = 'announcement_email_ready' AND f.value_type = 'boolean' AND f.value = 'true'::jsonb);
  v_sms_enabled := EXISTS (
    SELECT 1 FROM public.app_feature_flags f
    WHERE f.key = 'announcement_sms_enabled' AND f.value_type = 'boolean' AND f.value = 'true'::jsonb);

  IF 'email' = ANY (a.channels) AND NOT v_email_ready THEN
    RETURN jsonb_build_object('ok', false, 'status', 'email_not_ready');
  END IF;
  IF 'sms' = ANY (a.channels) AND NOT v_sms_enabled THEN
    RETURN jsonb_build_object('ok', false, 'status', 'sms_disabled');
  END IF;

  SELECT count(*) INTO v_base FROM private.announcement_base_audience(a.audience, a.created_by, a.is_test) b;

  INSERT INTO public.announcement_deliveries (announcement_id, user_id, channel)
  SELECT a.id, b.user_id, c
  FROM private.announcement_base_audience(a.audience, a.created_by, a.is_test) b
  CROSS JOIN unnest(a.channels) c
  WHERE (c <> 'email' OR v_email_ready)
    AND (c <> 'sms' OR v_sms_enabled)
    AND private.announcement_channel_eligible(b.user_id, b.email, c)
  ON CONFLICT (announcement_id, user_id, channel) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  UPDATE public.announcements SET status = 'sending', send_requested_at = now(),
    send_requested_by = (SELECT auth.uid()), recipient_count = v_base, updated_at = now()
  WHERE id = p_id RETURNING * INTO a;
  PERFORM private.announcement_refresh_counts(p_id);
  SELECT * INTO a FROM public.announcements WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'status', 'sending', 'enqueued', v_inserted, 'announcement', private.announcement_json(a));
END
$fn$;

-- Server-side hold: refuse to retry email/SMS while their feature flags are off.
CREATE OR REPLACE FUNCTION public.admin_retry_announcement_channel(p_id uuid, p_channel text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  a public.announcements%ROWTYPE;
  v_n integer;
  v_email_ready boolean;
  v_sms_enabled boolean;
BEGIN
  PERFORM public.require_admin_role(ARRAY['super_admin'], false);
  SELECT * INTO a FROM public.announcements WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'status', 'not_found'); END IF;
  IF a.status NOT IN ('sending', 'sent') THEN RETURN jsonb_build_object('ok', false, 'status', 'not_sent', 'current', a.status); END IF;
  IF NOT (p_channel = ANY (a.channels)) THEN RETURN jsonb_build_object('ok', false, 'status', 'invalid_channel'); END IF;

  IF p_channel = 'email' THEN
    v_email_ready := EXISTS (
      SELECT 1 FROM public.app_feature_flags f
      WHERE f.key = 'announcement_email_ready' AND f.value_type = 'boolean' AND f.value = 'true'::jsonb);
    IF NOT v_email_ready THEN RETURN jsonb_build_object('ok', false, 'status', 'email_not_ready'); END IF;
  ELSIF p_channel = 'sms' THEN
    v_sms_enabled := EXISTS (
      SELECT 1 FROM public.app_feature_flags f
      WHERE f.key = 'announcement_sms_enabled' AND f.value_type = 'boolean' AND f.value = 'true'::jsonb);
    IF NOT v_sms_enabled THEN RETURN jsonb_build_object('ok', false, 'status', 'sms_disabled'); END IF;
  END IF;

  UPDATE public.announcement_deliveries SET status = 'queued', last_error = NULL, claimed_at = NULL, updated_at = now()
   WHERE announcement_id = p_id AND channel = p_channel AND status = 'failed';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n = 0 THEN RETURN jsonb_build_object('ok', false, 'status', 'nothing_to_retry'); END IF;
  UPDATE public.announcements SET status = 'sending', sent_at = NULL, updated_at = now() WHERE id = p_id RETURNING * INTO a;
  PERFORM private.announcement_refresh_counts(p_id);
  SELECT * INTO a FROM public.announcements WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'status', 'sending', 'requeued', v_n, 'announcement', private.announcement_json(a));
END
$fn$;

-- Server-side hold: worker must never claim email or SMS deliveries while their flags are off.
CREATE OR REPLACE FUNCTION public.announcement_worker_claim(p_id uuid, p_channel text, p_limit integer DEFAULT 100)
RETURNS TABLE (id uuid, announcement_id uuid, user_id uuid, channel text, attempts integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.announcements a WHERE a.id = p_id AND a.status = 'sending') THEN
    RETURN;
  END IF;
  IF p_channel = 'email' AND NOT EXISTS (
    SELECT 1 FROM public.app_feature_flags f
    WHERE f.key = 'announcement_email_ready' AND f.value_type = 'boolean' AND f.value = 'true'::jsonb
  ) THEN
    RETURN;
  END IF;
  IF p_channel = 'sms' AND NOT EXISTS (
    SELECT 1 FROM public.app_feature_flags f
    WHERE f.key = 'announcement_sms_enabled' AND f.value_type = 'boolean' AND f.value = 'true'::jsonb
  ) THEN
    RETURN;
  END IF;
  RETURN QUERY
  UPDATE public.announcement_deliveries d
     SET status = 'processing', attempts = d.attempts + 1, claimed_at = now(), updated_at = now()
   WHERE d.id IN (
     SELECT x.id FROM public.announcement_deliveries x
      WHERE x.announcement_id = p_id AND x.channel = p_channel
        AND (x.status = 'queued'
             OR (x.status = 'processing' AND x.claimed_at < now() - interval '10 minutes'))
      ORDER BY x.created_at, x.id
      LIMIT least(greatest(coalesce(p_limit, 100), 1), 100)
      FOR UPDATE SKIP LOCKED)
  RETURNING d.id, d.announcement_id, d.user_id, d.channel, d.attempts;
END
$fn$;
REVOKE ALL ON FUNCTION public.announcement_worker_claim(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.announcement_worker_claim(uuid, text, integer) TO service_role;

COMMIT;
