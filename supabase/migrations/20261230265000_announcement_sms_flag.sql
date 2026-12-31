-- CTO-246: do not collect SMS consent until the Privacy Policy SMS line and Twilio registration are ready.
-- Client flag in public.get_public_app_flags(). Sending SMS also requires the edge function's ANNOUNCEMENT_SMS_ENABLED.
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
  v_test := v_aud = 'self';
  SELECT count(*) INTO v_base FROM private.announcement_base_audience(v_aud, v_self, v_test) b;
  FOREACH c IN ARRAY v_ch LOOP
    v_by_channel := v_by_channel || jsonb_build_object(c, (
      SELECT count(*) FROM private.announcement_base_audience(v_aud, v_self, v_test) b
      WHERE (c <> 'email' OR v_email_ready) AND private.announcement_channel_eligible(b.user_id, b.email, c)));
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'audience', v_aud, 'is_test', v_test,
    'recipients', v_base, 'by_channel', v_by_channel, 'email_ready', v_email_ready,
    'by_role', (SELECT coalesce(jsonb_object_agg(role, n), '{}'::jsonb) FROM (
        SELECT b.role, count(*) n FROM private.announcement_base_audience(v_aud, v_self, v_test) b GROUP BY b.role) r));
END
$fn$;

COMMIT;
