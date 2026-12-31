-- Rollback for 20261230263000_announcements_step2.sql (CTO-246 step 2).
BEGIN;
DROP FUNCTION IF EXISTS public.set_my_announcement_state(uuid, text);
DROP FUNCTION IF EXISTS public.get_my_announcements();
DROP FUNCTION IF EXISTS public.set_my_marketing_push(boolean, text);
DROP FUNCTION IF EXISTS public.set_my_marketing_sms_phone(text);
DROP FUNCTION IF EXISTS public.admin_retry_announcement_channel(uuid, text);
DROP FUNCTION IF EXISTS public.admin_get_announcement(uuid);
DROP FUNCTION IF EXISTS public.admin_set_announcement_extras(uuid, text, text, text);
DROP FUNCTION IF EXISTS private.announcement_cta_url_ok(text);
DROP FUNCTION IF EXISTS private.marketing_request_ip();
DROP FUNCTION IF EXISTS private.marketing_request_device();
DROP TABLE IF EXISTS public.announcement_user_state;
DROP TABLE IF EXISTS public.marketing_sms_outbox;
DROP TABLE IF EXISTS public.marketing_consent_log;

-- Restore step-1 definitions.
CREATE OR REPLACE FUNCTION public.get_my_marketing_preferences()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_uid uuid := (SELECT auth.uid()); r public.marketing_preferences%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode = '42501'; END IF;
  SELECT * INTO r FROM public.marketing_preferences WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('email_marketing', true, 'sms_marketing', false, 'unsubscribed_at', NULL,
      'sms_consent_at', NULL, 'sms_consent_text_version', NULL);
  END IF;
  RETURN jsonb_build_object('email_marketing', r.email_marketing AND r.unsubscribed_at IS NULL,
    'sms_marketing', r.sms_marketing, 'unsubscribed_at', r.unsubscribed_at,
    'sms_consent_at', r.sms_consent_at, 'sms_consent_text_version', r.sms_consent_text_version);
END
$fn$;

CREATE OR REPLACE FUNCTION public.set_my_marketing_preferences(
  p_email_marketing boolean DEFAULT NULL, p_sms_marketing boolean DEFAULT NULL,
  p_sms_consent_source text DEFAULT NULL, p_sms_consent_text_version text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_uid uuid := (SELECT auth.uid()); r public.marketing_preferences%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode = '42501'; END IF;
  IF p_sms_marketing IS TRUE AND length(btrim(coalesce(p_sms_consent_text_version, ''))) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'status', 'sms_consent_required');
  END IF;
  PERFORM private.marketing_prefs_ensure(v_uid);
  UPDATE public.marketing_preferences SET
    email_marketing = coalesce(p_email_marketing, email_marketing),
    unsubscribed_at = CASE WHEN p_email_marketing IS TRUE THEN NULL
                           WHEN p_email_marketing IS FALSE THEN coalesce(unsubscribed_at, now())
                           ELSE unsubscribed_at END,
    sms_marketing = coalesce(p_sms_marketing, sms_marketing),
    sms_consent_at = CASE WHEN p_sms_marketing IS TRUE THEN now() ELSE sms_consent_at END,
    sms_consent_source = CASE WHEN p_sms_marketing IS TRUE THEN left(coalesce(p_sms_consent_source, 'settings'), 80) ELSE sms_consent_source END,
    sms_consent_text_version = CASE WHEN p_sms_marketing IS TRUE THEN left(btrim(p_sms_consent_text_version), 40) ELSE sms_consent_text_version END,
    sms_opt_out_at = CASE WHEN p_sms_marketing IS FALSE THEN now() WHEN p_sms_marketing IS TRUE THEN NULL ELSE sms_opt_out_at END,
    updated_at = now()
  WHERE user_id = v_uid;
  RETURN jsonb_build_object('ok', true, 'status', 'saved') || public.get_my_marketing_preferences();
END
$fn$;

CREATE OR REPLACE FUNCTION private.announcement_base_audience(p_audience text, p_self uuid, p_include_test boolean)
RETURNS TABLE (user_id uuid, email text, role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
  SELECT u.id, u.email, u.role
  FROM public.users u
  LEFT JOIN auth.users au ON au.id = u.id
  WHERE (CASE p_audience
           WHEN 'all' THEN true
           WHEN 'renters' THEN u.role = 'renter'
           WHEN 'hosts' THEN u.role = 'host'
           WHEN 'self' THEN u.id = p_self
           ELSE false END)
    AND NOT coalesce(u.is_deleted, false)
    AND u.purged_at IS NULL
    AND NOT coalesce(u.account_restricted, false)
    AND coalesce(u.status, 'active') NOT IN ('banned', 'suspended', 'deleted', 'disabled')
    AND (au.id IS NULL OR (au.deleted_at IS NULL AND (au.banned_until IS NULL OR au.banned_until <= now())))
    AND (p_include_test OR NOT private.announcement_is_test_email(u.email))
$fn$;

CREATE OR REPLACE FUNCTION private.announcement_channel_eligible(p_user uuid, p_email text, p_channel text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
  SELECT CASE p_channel
    WHEN 'email' THEN coalesce(p_email, '') <> '' AND coalesce((
        SELECT mp.email_marketing AND mp.unsubscribed_at IS NULL
        FROM public.marketing_preferences mp WHERE mp.user_id = p_user), true)
    WHEN 'sms' THEN coalesce((
        SELECT mp.sms_marketing AND mp.sms_consent_at IS NOT NULL
        FROM public.marketing_preferences mp WHERE mp.user_id = p_user), false)
    WHEN 'push' THEN EXISTS (SELECT 1 FROM public.push_tokens pt WHERE pt.user_id = p_user)
    WHEN 'in_app' THEN true
    ELSE false END
$fn$;

CREATE OR REPLACE FUNCTION private.announcement_json(a public.announcements)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $fn$
  SELECT jsonb_build_object(
    'id', a.id, 'title', a.title, 'body_markdown', a.body_markdown, 'audience', a.audience,
    'channels', to_jsonb(a.channels), 'status', a.status, 'is_test', a.is_test,
    'created_by', a.created_by, 'created_at', a.created_at, 'updated_at', a.updated_at,
    'send_requested_at', a.send_requested_at, 'sent_at', a.sent_at, 'cancelled_at', a.cancelled_at,
    'recipient_count', a.recipient_count, 'queued_count', a.queued_count, 'sent_count', a.sent_count,
    'failed_count', a.failed_count, 'skipped_count', a.skipped_count)
$fn$;

DROP FUNCTION IF EXISTS private.marketing_sms_consent_text();
DROP FUNCTION IF EXISTS private.marketing_sms_welcome_text();

ALTER TABLE public.announcements DROP COLUMN IF EXISTS cta_label, DROP COLUMN IF EXISTS cta_url, DROP COLUMN IF EXISTS image_url;
ALTER TABLE public.marketing_preferences
  DROP COLUMN IF EXISTS sms_phone, DROP COLUMN IF EXISTS sms_consent_text, DROP COLUMN IF EXISTS sms_consent_phone,
  DROP COLUMN IF EXISTS sms_consent_ip, DROP COLUMN IF EXISTS sms_consent_device,
  DROP COLUMN IF EXISTS push_marketing, DROP COLUMN IF EXISTS push_consent_at, DROP COLUMN IF EXISTS push_consent_source;
COMMIT;
