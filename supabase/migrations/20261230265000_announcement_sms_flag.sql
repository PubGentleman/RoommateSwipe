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
COMMIT;
