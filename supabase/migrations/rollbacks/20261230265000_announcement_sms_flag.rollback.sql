BEGIN;
DROP TRIGGER IF EXISTS guard_marketing_sms_collection ON public.marketing_preferences;
DROP FUNCTION IF EXISTS private.guard_marketing_sms_collection();
DELETE FROM public.app_feature_flags WHERE key = 'announcement_sms_enabled';
COMMIT;
