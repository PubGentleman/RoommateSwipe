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

DELETE FROM public.app_feature_flags WHERE key IN ('announcement_sms_enabled', 'announcement_email_ready');
COMMIT;
