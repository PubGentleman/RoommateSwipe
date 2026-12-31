-- CTO-246 step 2: SMS phone + Legal consent evidence, marketing push opt-in, announcement
-- button/image fields, per-user announcement card/row state, hosts = host/agent/company/landlord,
-- retry of one failed channel, and detail stats. Nothing here sends anything.
BEGIN;

-- ---------- marketing preferences ----------
ALTER TABLE public.marketing_preferences
  ADD COLUMN IF NOT EXISTS sms_phone text,
  ADD COLUMN IF NOT EXISTS sms_consent_text text,
  ADD COLUMN IF NOT EXISTS sms_consent_phone text,
  ADD COLUMN IF NOT EXISTS sms_consent_ip text,
  ADD COLUMN IF NOT EXISTS sms_consent_device text,
  ADD COLUMN IF NOT EXISTS push_marketing boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS push_consent_at timestamptz,
  ADD COLUMN IF NOT EXISTS push_consent_source text;

DO $c$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'marketing_preferences_sms_phone_e164') THEN
    ALTER TABLE public.marketing_preferences ADD CONSTRAINT marketing_preferences_sms_phone_e164
      CHECK (sms_phone IS NULL OR sms_phone ~ '^\+[1-9][0-9]{7,14}$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'marketing_preferences_sms_consent_phone_e164') THEN
    ALTER TABLE public.marketing_preferences ADD CONSTRAINT marketing_preferences_sms_consent_phone_e164
      CHECK (sms_consent_phone IS NULL OR sms_consent_phone ~ '^\+[1-9][0-9]{7,14}$');
  END IF;
END
$c$;

COMMENT ON COLUMN public.marketing_preferences.sms_phone IS
  'CTO-246: E.164 mobile number for marketing texts, saved by the owner through set_my_marketing_sms_phone. Readable by the owner (own-row RLS) and service_role only.';
COMMENT ON COLUMN public.marketing_preferences.push_marketing IS
  'CTO-246: marketing push opt-in (Legal, Dec 30 2026). Default false. OS permission alone is not consent.';

-- Append-only consent evidence (phone, exact text, version, time, source screen, IP or device).
CREATE TABLE IF NOT EXISTS public.marketing_consent_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('sms', 'push')),
  action text NOT NULL CHECK (action IN ('opt_in', 'opt_out', 'phone_changed_consent_cleared')),
  phone text,
  consent_text text,
  consent_version text,
  source text,
  ip text,
  device text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.marketing_consent_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketing_consent_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.marketing_consent_log TO service_role;

-- Welcome texts queued after an SMS opt-in. Sent only by the sender when ANNOUNCEMENT_SMS_ENABLED is on
-- (off today) and only between 9 AM and 8 PM America/New_York.
CREATE TABLE IF NOT EXISTS public.marketing_sms_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('welcome')),
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{7,14}$'),
  body text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'skipped', 'failed', 'cancelled')),
  skip_reason text,
  provider_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS marketing_sms_outbox_welcome_once
  ON public.marketing_sms_outbox (user_id, phone, kind) WHERE status = 'queued';
ALTER TABLE public.marketing_sms_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketing_sms_outbox FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.marketing_sms_outbox TO service_role;

-- ---------- announcement content extras ----------
ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS cta_label text CHECK (cta_label IS NULL OR length(cta_label) <= 40),
  ADD COLUMN IF NOT EXISTS cta_url text CHECK (cta_url IS NULL OR length(cta_url) <= 500),
  ADD COLUMN IF NOT EXISTS image_url text CHECK (image_url IS NULL OR length(image_url) <= 1000);

-- ---------- per-user card / row state ----------
CREATE TABLE IF NOT EXISTS public.announcement_user_state (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  announcement_id uuid NOT NULL REFERENCES public.announcements(id) ON DELETE CASCADE,
  card_dismissed_at timestamptz,
  row_dismissed_at timestamptz,
  read_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, announcement_id)
);
ALTER TABLE public.announcement_user_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.announcement_user_state FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.announcement_user_state TO service_role;

-- ---------- hosts audience includes agents, companies and landlords ----------
CREATE OR REPLACE FUNCTION private.announcement_base_audience(p_audience text, p_self uuid, p_include_test boolean)
RETURNS TABLE (user_id uuid, email text, role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
  SELECT u.id, u.email, u.role
  FROM public.users u
  LEFT JOIN auth.users au ON au.id = u.id
  WHERE (CASE p_audience
           WHEN 'all' THEN true
           WHEN 'renters' THEN u.role = 'renter'
           WHEN 'hosts' THEN u.role IN ('host', 'agent', 'company', 'landlord')
           WHEN 'self' THEN u.id = p_self
           ELSE false END)
    AND NOT coalesce(u.is_deleted, false)
    AND u.purged_at IS NULL
    AND NOT coalesce(u.account_restricted, false)
    AND coalesce(u.status, 'active') NOT IN ('banned', 'suspended', 'deleted', 'disabled')
    AND (au.id IS NULL OR (au.deleted_at IS NULL AND (au.banned_until IS NULL OR au.banned_until <= now())))
    AND (p_include_test OR NOT private.announcement_is_test_email(u.email))
$fn$;
REVOKE ALL ON FUNCTION private.announcement_base_audience(text, uuid, boolean) FROM PUBLIC, anon, authenticated;

-- push now also requires the marketing push opt-in; sms also requires a saved phone that matches the consented phone.
CREATE OR REPLACE FUNCTION private.announcement_channel_eligible(p_user uuid, p_email text, p_channel text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
  SELECT CASE p_channel
    WHEN 'email' THEN coalesce(p_email, '') <> '' AND coalesce((
        SELECT mp.email_marketing AND mp.unsubscribed_at IS NULL
        FROM public.marketing_preferences mp WHERE mp.user_id = p_user), true)
    WHEN 'sms' THEN coalesce((
        SELECT mp.sms_marketing AND mp.sms_consent_at IS NOT NULL AND mp.sms_phone IS NOT NULL
           AND (mp.sms_consent_phone IS NULL OR mp.sms_consent_phone = mp.sms_phone)
        FROM public.marketing_preferences mp WHERE mp.user_id = p_user), false)
    WHEN 'push' THEN EXISTS (SELECT 1 FROM public.push_tokens pt WHERE pt.user_id = p_user)
      AND coalesce((SELECT mp.push_marketing FROM public.marketing_preferences mp WHERE mp.user_id = p_user), false)
    WHEN 'in_app' THEN true
    ELSE false END
$fn$;
REVOKE ALL ON FUNCTION private.announcement_channel_eligible(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- announcement_json gains the button and image fields.
CREATE OR REPLACE FUNCTION private.announcement_json(a public.announcements)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $fn$
  SELECT jsonb_build_object(
    'id', a.id, 'title', a.title, 'body_markdown', a.body_markdown, 'audience', a.audience,
    'channels', to_jsonb(a.channels), 'status', a.status, 'is_test', a.is_test,
    'created_by', a.created_by, 'created_at', a.created_at, 'updated_at', a.updated_at,
    'send_requested_at', a.send_requested_at, 'sent_at', a.sent_at, 'cancelled_at', a.cancelled_at,
    'recipient_count', a.recipient_count, 'queued_count', a.queued_count, 'sent_count', a.sent_count,
    'failed_count', a.failed_count, 'skipped_count', a.skipped_count,
    'cta_label', a.cta_label, 'cta_url', a.cta_url, 'image_url', a.image_url)
$fn$;
REVOKE ALL ON FUNCTION private.announcement_json(public.announcements) FROM PUBLIC, anon, authenticated;

-- Only rhomeapp.io pages (or a path on rhomeapp.io) may be used as the button link.
CREATE OR REPLACE FUNCTION private.announcement_cta_url_ok(p_url text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $fn$
  SELECT p_url IS NULL OR btrim(p_url) = ''
    OR btrim(p_url) ~ '^(/[A-Za-z0-9/_?=&.%#-]*|(https://)?(www\.)?rhomeapp\.io(/[A-Za-z0-9/_?=&.%#-]*)?)$'
$fn$;
REVOKE ALL ON FUNCTION private.announcement_cta_url_ok(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_announcement_extras(
  p_id uuid, p_cta_label text DEFAULT NULL, p_cta_url text DEFAULT NULL, p_image_url text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE a public.announcements%ROWTYPE;
BEGIN
  PERFORM public.require_admin_role(ARRAY['super_admin'], false);
  SELECT * INTO a FROM public.announcements WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'status', 'not_found'); END IF;
  IF a.status <> 'draft' THEN RETURN jsonb_build_object('ok', false, 'status', 'not_draft'); END IF;
  IF NOT private.announcement_cta_url_ok(p_cta_url) THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_link');
  END IF;
  IF p_image_url IS NOT NULL AND btrim(p_image_url) <> '' AND btrim(p_image_url) !~ '^https://' THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_image');
  END IF;
  UPDATE public.announcements SET
    cta_label = nullif(btrim(coalesce(p_cta_label, '')), ''),
    cta_url = nullif(btrim(coalesce(p_cta_url, '')), ''),
    image_url = nullif(btrim(coalesce(p_image_url, '')), ''),
    updated_at = now()
  WHERE id = p_id RETURNING * INTO a;
  RETURN jsonb_build_object('ok', true, 'status', 'updated', 'announcement', private.announcement_json(a));
END
$fn$;

-- Detail: announcement plus per-channel counts. Delivered = sent (provider accepted); opened and
-- button clicks are not tracked yet and are returned as NULL.
CREATE OR REPLACE FUNCTION public.admin_get_announcement(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE a public.announcements%ROWTYPE; v_ch jsonb;
BEGIN
  PERFORM public.require_admin_role(ARRAY['super_admin'], false);
  SELECT * INTO a FROM public.announcements WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'status', 'not_found'); END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'channel', c.channel,
      'queued', c.q, 'sent', c.sent, 'delivered', c.sent, 'failed', c.failed, 'skipped', c.skipped,
      'opened', NULL, 'clicks', NULL) ORDER BY c.channel), '[]'::jsonb) INTO v_ch
  FROM (
    SELECT d.channel,
      count(*) FILTER (WHERE d.status IN ('queued', 'processing')) q,
      count(*) FILTER (WHERE d.status = 'sent') sent,
      count(*) FILTER (WHERE d.status = 'failed') failed,
      count(*) FILTER (WHERE d.status IN ('skipped', 'cancelled')) skipped
    FROM public.announcement_deliveries d WHERE d.announcement_id = p_id GROUP BY d.channel) c;
  RETURN jsonb_build_object('ok', true, 'announcement', private.announcement_json(a), 'by_channel', v_ch,
    'opened_tracked', false);
END
$fn$;

-- Retry: re-queue ONLY the failed deliveries of one channel, and move a finished announcement back to
-- 'sending' so the send-announcement function can process it. Nothing is sent by this function.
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

-- ---------- preferences: read ----------
CREATE OR REPLACE FUNCTION public.get_my_marketing_preferences()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_uid uuid := (SELECT auth.uid()); r public.marketing_preferences%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode = '42501'; END IF;
  SELECT * INTO r FROM public.marketing_preferences WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('email_marketing', true, 'sms_marketing', false, 'unsubscribed_at', NULL,
      'sms_consent_at', NULL, 'sms_consent_text_version', NULL, 'sms_phone', NULL,
      'push_marketing', false, 'push_consent_at', NULL);
  END IF;
  RETURN jsonb_build_object('email_marketing', r.email_marketing AND r.unsubscribed_at IS NULL,
    'sms_marketing', r.sms_marketing, 'unsubscribed_at', r.unsubscribed_at,
    'sms_consent_at', r.sms_consent_at, 'sms_consent_text_version', r.sms_consent_text_version,
    'sms_phone', r.sms_phone, 'push_marketing', r.push_marketing, 'push_consent_at', r.push_consent_at);
END
$fn$;

CREATE OR REPLACE FUNCTION private.marketing_request_ip()
RETURNS text LANGUAGE plpgsql STABLE SET search_path = '' AS $fn$
DECLARE h json;
BEGIN
  h := nullif(current_setting('request.headers', true), '')::json;
  RETURN left(coalesce(h ->> 'cf-connecting-ip', split_part(h ->> 'x-forwarded-for', ',', 1), h ->> 'x-real-ip'), 64);
EXCEPTION WHEN others THEN RETURN NULL;
END
$fn$;
REVOKE ALL ON FUNCTION private.marketing_request_ip() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.marketing_request_device()
RETURNS text LANGUAGE plpgsql STABLE SET search_path = '' AS $fn$
DECLARE h json;
BEGIN
  h := nullif(current_setting('request.headers', true), '')::json;
  RETURN left(h ->> 'user-agent', 300);
EXCEPTION WHEN others THEN RETURN NULL;
END
$fn$;
REVOKE ALL ON FUNCTION private.marketing_request_device() FROM PUBLIC, anon, authenticated;

-- Save (or clear) the owner's mobile number. Accepts US 10-digit, 1+10, or +E.164.
-- Changing the number clears any SMS consent, cancels queued welcome texts, and asks again.
CREATE OR REPLACE FUNCTION public.set_my_marketing_sms_phone(p_phone text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_uid uuid := (SELECT auth.uid()); v_raw text := btrim(coalesce(p_phone, '')); v_digits text; v_e164 text; r public.marketing_preferences%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode = '42501'; END IF;
  PERFORM private.marketing_prefs_ensure(v_uid);
  SELECT * INTO r FROM public.marketing_preferences WHERE user_id = v_uid FOR UPDATE;
  IF v_raw = '' THEN
    v_e164 := NULL;
  ELSE
    v_digits := regexp_replace(v_raw, '[^0-9]', '', 'g');
    IF left(v_raw, 1) = '+' THEN v_e164 := '+' || v_digits;
    ELSIF length(v_digits) = 10 THEN v_e164 := '+1' || v_digits;
    ELSIF length(v_digits) = 11 AND left(v_digits, 1) = '1' THEN v_e164 := '+' || v_digits;
    ELSE RETURN jsonb_build_object('ok', false, 'status', 'invalid_phone');
    END IF;
    IF v_e164 !~ '^\+[1-9][0-9]{7,14}$' THEN RETURN jsonb_build_object('ok', false, 'status', 'invalid_phone'); END IF;
  END IF;
  IF v_e164 IS DISTINCT FROM r.sms_phone THEN
    IF r.sms_marketing THEN
      INSERT INTO public.marketing_consent_log (user_id, channel, action, phone, consent_text, consent_version, source, ip, device)
      VALUES (v_uid, 'sms', 'phone_changed_consent_cleared', r.sms_phone, r.sms_consent_text, r.sms_consent_text_version, 'phone_change',
              private.marketing_request_ip(), private.marketing_request_device());
    END IF;
    UPDATE public.marketing_sms_outbox SET status = 'cancelled', skip_reason = 'phone_changed' WHERE user_id = v_uid AND status = 'queued';
    UPDATE public.marketing_preferences SET sms_phone = v_e164, sms_marketing = false,
      sms_consent_at = NULL, sms_consent_text = NULL, sms_consent_text_version = NULL, sms_consent_phone = NULL,
      sms_consent_source = NULL, sms_consent_ip = NULL, sms_consent_device = NULL, updated_at = now()
    WHERE user_id = v_uid;
  END IF;
  RETURN jsonb_build_object('ok', true, 'status', 'saved') || public.get_my_marketing_preferences();
END
$fn$;

-- Turning SMS on requires the consent version AND a saved phone; records exact text, phone, time, source, IP, device.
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
  SELECT * INTO r FROM public.marketing_preferences WHERE user_id = v_uid FOR UPDATE;
  IF p_sms_marketing IS TRUE AND r.sms_phone IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 'sms_phone_required') || public.get_my_marketing_preferences();
  END IF;
  UPDATE public.marketing_preferences SET
    email_marketing = coalesce(p_email_marketing, email_marketing),
    unsubscribed_at = CASE WHEN p_email_marketing IS TRUE THEN NULL
                           WHEN p_email_marketing IS FALSE THEN coalesce(unsubscribed_at, now())
                           ELSE unsubscribed_at END,
    sms_marketing = coalesce(p_sms_marketing, sms_marketing),
    sms_consent_at = CASE WHEN p_sms_marketing IS TRUE THEN now() ELSE sms_consent_at END,
    sms_consent_source = CASE WHEN p_sms_marketing IS TRUE THEN left(coalesce(p_sms_consent_source, 'settings'), 80) ELSE sms_consent_source END,
    sms_consent_text_version = CASE WHEN p_sms_marketing IS TRUE THEN left(btrim(p_sms_consent_text_version), 40) ELSE sms_consent_text_version END,
    sms_consent_text = CASE WHEN p_sms_marketing IS TRUE THEN private.marketing_sms_consent_text() ELSE sms_consent_text END,
    sms_consent_phone = CASE WHEN p_sms_marketing IS TRUE THEN sms_phone ELSE sms_consent_phone END,
    sms_consent_ip = CASE WHEN p_sms_marketing IS TRUE THEN private.marketing_request_ip() ELSE sms_consent_ip END,
    sms_consent_device = CASE WHEN p_sms_marketing IS TRUE THEN private.marketing_request_device() ELSE sms_consent_device END,
    sms_opt_out_at = CASE WHEN p_sms_marketing IS FALSE THEN now() WHEN p_sms_marketing IS TRUE THEN NULL ELSE sms_opt_out_at END,
    updated_at = now()
  WHERE user_id = v_uid RETURNING * INTO r;
  IF p_sms_marketing IS NOT NULL THEN
    INSERT INTO public.marketing_consent_log (user_id, channel, action, phone, consent_text, consent_version, source, ip, device)
    VALUES (v_uid, 'sms', CASE WHEN p_sms_marketing THEN 'opt_in' ELSE 'opt_out' END, r.sms_phone,
            CASE WHEN p_sms_marketing THEN r.sms_consent_text END, CASE WHEN p_sms_marketing THEN r.sms_consent_text_version END,
            left(coalesce(p_sms_consent_source, 'settings'), 80), private.marketing_request_ip(), private.marketing_request_device());
  END IF;
  IF p_sms_marketing IS TRUE THEN
    INSERT INTO public.marketing_sms_outbox (user_id, kind, phone, body)
    VALUES (v_uid, 'welcome', r.sms_phone, private.marketing_sms_welcome_text())
    ON CONFLICT DO NOTHING;
  ELSIF p_sms_marketing IS FALSE THEN
    UPDATE public.marketing_sms_outbox SET status = 'cancelled', skip_reason = 'opted_out' WHERE user_id = v_uid AND status = 'queued';
  END IF;
  RETURN jsonb_build_object('ok', true, 'status', 'saved') || public.get_my_marketing_preferences();
END
$fn$;

CREATE OR REPLACE FUNCTION private.marketing_sms_consent_text()
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $fn$
  SELECT 'Text me Rhome updates and offers. I agree Always Rhome Inc. may send marketing texts to this number, including by automated means. Consent isn''t required to use Rhome or buy anything. Message frequency varies. Msg & data rates may apply. Reply STOP to cancel, HELP for help. Terms · Privacy'
$fn$;
REVOKE ALL ON FUNCTION private.marketing_sms_consent_text() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.marketing_sms_welcome_text()
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $fn$
  SELECT 'Rhome: You''re subscribed to Rhome updates. Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to cancel.'
$fn$;
REVOKE ALL ON FUNCTION private.marketing_sms_welcome_text() FROM PUBLIC, anon, authenticated;

-- Marketing push opt-in, separate from email and SMS.
CREATE OR REPLACE FUNCTION public.set_my_marketing_push(p_enabled boolean, p_source text DEFAULT 'settings')
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode = '42501'; END IF;
  IF p_enabled IS NULL THEN RETURN jsonb_build_object('ok', false, 'status', 'invalid'); END IF;
  PERFORM private.marketing_prefs_ensure(v_uid);
  UPDATE public.marketing_preferences SET push_marketing = p_enabled,
    push_consent_at = CASE WHEN p_enabled THEN now() ELSE push_consent_at END,
    push_consent_source = left(coalesce(p_source, 'settings'), 80), updated_at = now()
  WHERE user_id = v_uid;
  INSERT INTO public.marketing_consent_log (user_id, channel, action, source, ip, device)
  VALUES (v_uid, 'push', CASE WHEN p_enabled THEN 'opt_in' ELSE 'opt_out' END, left(coalesce(p_source, 'settings'), 80),
          private.marketing_request_ip(), private.marketing_request_device());
  RETURN jsonb_build_object('ok', true, 'status', 'saved') || public.get_my_marketing_preferences();
END
$fn$;

-- ---------- user side: announcements I received in the app ----------
CREATE OR REPLACE FUNCTION public.get_my_announcements()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_uid uuid := (SELECT auth.uid()); v jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode = '42501'; END IF;
  SELECT coalesce(jsonb_agg(x ORDER BY x_created DESC), '[]'::jsonb) INTO v FROM (
    SELECT jsonb_build_object(
      'id', a.id, 'title', a.title, 'body', a.body_markdown, 'cta_label', a.cta_label, 'cta_url', a.cta_url,
      'image_url', a.image_url, 'is_test', a.is_test, 'notification_id', n.id, 'created_at', n.created_at,
      'read', (s.read_at IS NOT NULL OR coalesce(n.read, false)),
      'card_dismissed', s.card_dismissed_at IS NOT NULL,
      'row_dismissed', s.row_dismissed_at IS NOT NULL) AS x, n.created_at AS x_created
    FROM public.notifications n
    JOIN public.announcements a ON a.id::text = n.data ->> 'announcement_id'
    LEFT JOIN public.announcement_user_state s ON s.user_id = v_uid AND s.announcement_id = a.id
    WHERE n.user_id = v_uid AND n.type = 'announcement' AND a.status <> 'cancelled'
    ORDER BY n.created_at DESC LIMIT 50) q;
  RETURN jsonb_build_object('ok', true, 'items', v);
END
$fn$;

CREATE OR REPLACE FUNCTION public.set_my_announcement_state(p_announcement_id uuid, p_action text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode = '42501'; END IF;
  IF p_action NOT IN ('dismiss_card', 'undo_card', 'dismiss_row', 'read') THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_action');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = v_uid AND n.type = 'announcement'
                   AND n.data ->> 'announcement_id' = p_announcement_id::text) THEN
    RETURN jsonb_build_object('ok', false, 'status', 'not_found');
  END IF;
  INSERT INTO public.announcement_user_state (user_id, announcement_id) VALUES (v_uid, p_announcement_id)
  ON CONFLICT (user_id, announcement_id) DO NOTHING;
  UPDATE public.announcement_user_state SET
    card_dismissed_at = CASE p_action WHEN 'dismiss_card' THEN now() WHEN 'undo_card' THEN NULL ELSE card_dismissed_at END,
    row_dismissed_at = CASE WHEN p_action = 'dismiss_row' THEN now() ELSE row_dismissed_at END,
    read_at = CASE WHEN p_action IN ('read', 'dismiss_card', 'dismiss_row') THEN coalesce(read_at, now()) ELSE read_at END,
    updated_at = now()
  WHERE user_id = v_uid AND announcement_id = p_announcement_id;
  IF p_action IN ('read', 'dismiss_card', 'dismiss_row') THEN
    UPDATE public.notifications SET read = true WHERE user_id = v_uid AND type = 'announcement'
      AND data ->> 'announcement_id' = p_announcement_id::text;
  END IF;
  RETURN jsonb_build_object('ok', true, 'status', 'saved');
END
$fn$;

-- ---------- grants ----------
DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.admin_set_announcement_extras(uuid,text,text,text)',
    'public.admin_get_announcement(uuid)',
    'public.admin_retry_announcement_channel(uuid,text)',
    'public.set_my_marketing_sms_phone(text)',
    'public.set_my_marketing_push(boolean,text)',
    'public.get_my_announcements()',
    'public.set_my_announcement_state(uuid,text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END
$g$;
REVOKE ALL ON FUNCTION public.set_my_marketing_preferences(boolean,boolean,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_marketing_preferences(boolean,boolean,text,text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_my_marketing_preferences() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_marketing_preferences() TO authenticated, service_role;

COMMIT;
