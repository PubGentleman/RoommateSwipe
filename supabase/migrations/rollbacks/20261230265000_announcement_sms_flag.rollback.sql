BEGIN;
DROP TRIGGER IF EXISTS guard_marketing_sms_collection ON public.marketing_preferences;
DROP FUNCTION IF EXISTS private.guard_marketing_sms_collection();

CREATE OR REPLACE FUNCTION public.admin_preview_audience_count(
  p_audience text DEFAULT NULL, p_channels text[] DEFAULT NULL, p_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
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
  v_test := v_aud = 'self';
  SELECT count(*) INTO v_base FROM private.announcement_base_audience(v_aud, v_self, v_test) b;
  FOREACH c IN ARRAY v_ch LOOP
    v_by_channel := v_by_channel || jsonb_build_object(c, (
      SELECT count(*) FROM private.announcement_base_audience(v_aud, v_self, v_test) b
      WHERE private.announcement_channel_eligible(b.user_id, b.email, c)));
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'audience', v_aud, 'is_test', v_test,
    'recipients', v_base, 'by_channel', v_by_channel,
    'by_role', (SELECT coalesce(jsonb_object_agg(role, n), '{}'::jsonb) FROM (
        SELECT b.role, count(*) n FROM private.announcement_base_audience(v_aud, v_self, v_test) b GROUP BY b.role) r));
END
$fn$;

CREATE OR REPLACE FUNCTION public.admin_send_announcement(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE a public.announcements%ROWTYPE; v_inserted integer := 0; v_base integer;
BEGIN
  PERFORM public.require_admin_role(ARRAY['super_admin'], false);
  SELECT * INTO a FROM public.announcements WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'status', 'not_found'); END IF;
  IF a.status = 'sending' THEN
    RETURN jsonb_build_object('ok', true, 'status', 'already_sending', 'announcement', private.announcement_json(a));
  END IF;
  IF a.status <> 'draft' THEN RETURN jsonb_build_object('ok', false, 'status', 'not_draft', 'current', a.status); END IF;
  SELECT count(*) INTO v_base FROM private.announcement_base_audience(a.audience, a.created_by, a.is_test) b;
  INSERT INTO public.announcement_deliveries (announcement_id, user_id, channel)
  SELECT a.id, b.user_id, c
  FROM private.announcement_base_audience(a.audience, a.created_by, a.is_test) b
  CROSS JOIN unnest(a.channels) c
  WHERE private.announcement_channel_eligible(b.user_id, b.email, c)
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

CREATE OR REPLACE FUNCTION public.admin_retry_announcement_channel(p_id uuid, p_channel text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE a public.announcements%ROWTYPE; v_n integer;
BEGIN
  PERFORM public.require_admin_role(ARRAY['super_admin'], false);
  SELECT * INTO a FROM public.announcements WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'status', 'not_found'); END IF;
  IF a.status NOT IN ('sending', 'sent') THEN RETURN jsonb_build_object('ok', false, 'status', 'not_sent', 'current', a.status); END IF;
  IF NOT (p_channel = ANY (a.channels)) THEN RETURN jsonb_build_object('ok', false, 'status', 'invalid_channel'); END IF;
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

CREATE OR REPLACE FUNCTION public.announcement_worker_claim(p_id uuid, p_channel text, p_limit integer DEFAULT 100)
RETURNS TABLE (id uuid, announcement_id uuid, user_id uuid, channel text, attempts integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.announcements a WHERE a.id = p_id AND a.status = 'sending') THEN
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

DELETE FROM public.app_feature_flags WHERE key IN ('announcement_sms_enabled', 'announcement_email_ready');
COMMIT;
