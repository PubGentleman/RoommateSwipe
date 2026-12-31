-- CTO-246: admin announcements, step 1 RPCs.
-- All SECURITY DEFINER with search_path ''. Admin RPCs call the existing
-- public.require_admin_role(array['super_admin'], false) helper (admin_users + MFA aal2 when enrolled).
BEGIN;

-- Make sure a preferences row (and unsubscribe token) exists for a user.
CREATE OR REPLACE FUNCTION private.marketing_prefs_ensure(p_user uuid)
RETURNS public.marketing_preferences LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE r public.marketing_preferences%ROWTYPE;
BEGIN
  INSERT INTO public.marketing_preferences (user_id) VALUES (p_user) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO r FROM public.marketing_preferences WHERE user_id = p_user;
  RETURN r;
END
$fn$;
REVOKE ALL ON FUNCTION private.marketing_prefs_ensure(uuid) FROM PUBLIC, anon, authenticated;

-- Test accounts used by automated checks.
CREATE OR REPLACE FUNCTION private.announcement_is_test_email(p_email text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $fn$
  SELECT coalesce(p_email, '') ILIKE '%+xplat2-%' OR coalesce(p_email, '') ILIKE '%@mail.grokbot.com'
$fn$;
REVOKE ALL ON FUNCTION private.announcement_is_test_email(text) FROM PUBLIC, anon, authenticated;

-- Base audience: users matching the audience and not deleted / banned / restricted.
-- p_include_test keeps test accounts (only used for test-to-self).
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
REVOKE ALL ON FUNCTION private.announcement_base_audience(text, uuid, boolean) FROM PUBLIC, anon, authenticated;

-- Channel eligibility on top of the base audience.
-- email: has an email, email_marketing on (default true), not unsubscribed.
-- sms: sms_marketing on with recorded consent.
-- push: has at least one push token.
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
REVOKE ALL ON FUNCTION private.announcement_channel_eligible(uuid, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.announcement_refresh_counts(p_id uuid)
RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
  UPDATE public.announcements a SET
    queued_count = s.q, sent_count = s.sent, failed_count = s.failed, skipped_count = s.skipped,
    updated_at = now()
  FROM (
    SELECT count(*) FILTER (WHERE d.status IN ('queued', 'processing')) q,
           count(*) FILTER (WHERE d.status = 'sent') sent,
           count(*) FILTER (WHERE d.status = 'failed') failed,
           count(*) FILTER (WHERE d.status IN ('skipped', 'cancelled')) skipped
    FROM public.announcement_deliveries d WHERE d.announcement_id = p_id
  ) s
  WHERE a.id = p_id
$fn$;
REVOKE ALL ON FUNCTION private.announcement_refresh_counts(uuid) FROM PUBLIC, anon, authenticated;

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
REVOKE ALL ON FUNCTION private.announcement_json(public.announcements) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.announcement_channels_ok(p_channels text[])
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $fn$
  SELECT p_channels IS NOT NULL AND cardinality(p_channels) BETWEEN 1 AND 4
     AND p_channels <@ ARRAY['email', 'in_app', 'push', 'sms']::text[]
     AND cardinality(p_channels) = (SELECT count(DISTINCT c) FROM unnest(p_channels) c)
$fn$;
REVOKE ALL ON FUNCTION private.announcement_channels_ok(text[]) FROM PUBLIC, anon, authenticated;

-- ---------- admin RPCs ----------

CREATE OR REPLACE FUNCTION public.admin_create_announcement(
  p_title text, p_body_markdown text, p_audience text, p_channels text[])
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE a public.announcements%ROWTYPE;
BEGIN
  PERFORM public.require_admin_role(ARRAY['super_admin'], false);
  IF p_audience IS NULL OR p_audience NOT IN ('all', 'renters', 'hosts', 'self') THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_audience');
  END IF;
  IF NOT private.announcement_channels_ok(p_channels) THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_channels');
  END IF;
  IF length(btrim(coalesce(p_title, ''))) NOT BETWEEN 1 AND 200
     OR length(btrim(coalesce(p_body_markdown, ''))) NOT BETWEEN 1 AND 20000 THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_content');
  END IF;
  INSERT INTO public.announcements (title, body_markdown, audience, channels, is_test, created_by)
  VALUES (btrim(p_title), p_body_markdown, p_audience, p_channels, p_audience = 'self', (SELECT auth.uid()))
  RETURNING * INTO a;
  RETURN jsonb_build_object('ok', true, 'status', 'created', 'announcement', private.announcement_json(a));
END
$fn$;

CREATE OR REPLACE FUNCTION public.admin_update_announcement(
  p_id uuid, p_title text DEFAULT NULL, p_body_markdown text DEFAULT NULL,
  p_audience text DEFAULT NULL, p_channels text[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE a public.announcements%ROWTYPE;
BEGIN
  PERFORM public.require_admin_role(ARRAY['super_admin'], false);
  SELECT * INTO a FROM public.announcements WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'status', 'not_found'); END IF;
  IF a.status <> 'draft' THEN RETURN jsonb_build_object('ok', false, 'status', 'not_draft'); END IF;
  IF p_audience IS NOT NULL AND p_audience NOT IN ('all', 'renters', 'hosts', 'self') THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_audience');
  END IF;
  IF p_channels IS NOT NULL AND NOT private.announcement_channels_ok(p_channels) THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_channels');
  END IF;
  IF (p_title IS NOT NULL AND length(btrim(p_title)) NOT BETWEEN 1 AND 200)
     OR (p_body_markdown IS NOT NULL AND length(btrim(p_body_markdown)) NOT BETWEEN 1 AND 20000) THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_content');
  END IF;
  UPDATE public.announcements SET
    title = coalesce(btrim(p_title), title),
    body_markdown = coalesce(p_body_markdown, body_markdown),
    audience = coalesce(p_audience, audience),
    is_test = coalesce(p_audience, audience) = 'self',
    channels = coalesce(p_channels, channels),
    updated_at = now()
  WHERE id = p_id RETURNING * INTO a;
  RETURN jsonb_build_object('ok', true, 'status', 'updated', 'announcement', private.announcement_json(a));
END
$fn$;

CREATE OR REPLACE FUNCTION public.admin_list_announcements(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v jsonb;
BEGIN
  PERFORM public.require_admin_role(ARRAY['super_admin'], false);
  SELECT coalesce(jsonb_agg(private.announcement_json(a) ORDER BY a.created_at DESC), '[]'::jsonb) INTO v
  FROM (SELECT * FROM public.announcements ORDER BY created_at DESC
        LIMIT least(greatest(coalesce(p_limit, 50), 1), 200) OFFSET greatest(coalesce(p_offset, 0), 0)) a;
  RETURN jsonb_build_object('ok', true, 'items', v, 'total', (SELECT count(*) FROM public.announcements));
END
$fn$;

-- Audience preview. Pass p_id to preview a saved draft, or the audience directly.
-- Returns base recipients and, per channel, how many would be queued.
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

-- Marks the announcement 'sending' and enqueues one delivery per eligible (user, channel).
-- Idempotent: calling again on a 'sending' announcement does not enqueue duplicates.
-- Does NOT send anything by itself; the send-announcement Edge Function processes the queue.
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

-- Cancels a draft or a sending announcement. Queued / processing deliveries become cancelled.
CREATE OR REPLACE FUNCTION public.admin_cancel_announcement(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE a public.announcements%ROWTYPE;
BEGIN
  PERFORM public.require_admin_role(ARRAY['super_admin'], false);
  SELECT * INTO a FROM public.announcements WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'status', 'not_found'); END IF;
  IF a.status IN ('sent', 'cancelled') THEN
    RETURN jsonb_build_object('ok', false, 'status', 'not_cancellable', 'current', a.status);
  END IF;
  UPDATE public.announcement_deliveries SET status = 'cancelled', skip_reason = 'cancelled', updated_at = now()
  WHERE announcement_id = p_id AND status IN ('queued', 'processing');
  UPDATE public.announcements SET status = 'cancelled', cancelled_at = now(), cancelled_by = (SELECT auth.uid()), updated_at = now()
  WHERE id = p_id;
  PERFORM private.announcement_refresh_counts(p_id);
  SELECT * INTO a FROM public.announcements WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'status', 'cancelled', 'announcement', private.announcement_json(a));
END
$fn$;

-- ---------- user preferences ----------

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

-- p_sms_marketing = true requires the consent text version the user agreed to (recorded with time and source).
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

-- ---------- public one-click unsubscribe ----------
-- Always returns the same response, whatever the token, so it reveals nothing.
CREATE OR REPLACE FUNCTION public.unsubscribe_by_token(token text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  IF token IS NOT NULL AND token ~ '^[0-9a-f]{48}$' THEN
    UPDATE public.marketing_preferences mp
      SET email_marketing = false, unsubscribed_at = coalesce(mp.unsubscribed_at, now()), updated_at = now()
      WHERE mp.unsubscribe_token = token;
  END IF;
  RETURN jsonb_build_object('ok', true, 'status', 'unsubscribed');
END
$fn$;

-- ---------- grants ----------
DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.admin_create_announcement(text,text,text,text[])',
    'public.admin_update_announcement(uuid,text,text,text,text[])',
    'public.admin_list_announcements(integer,integer)',
    'public.admin_preview_audience_count(text,text[],uuid)',
    'public.admin_send_announcement(uuid)',
    'public.admin_cancel_announcement(uuid)',
    'public.get_my_marketing_preferences()',
    'public.set_my_marketing_preferences(boolean,boolean,text,text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END
$g$;
REVOKE ALL ON FUNCTION public.unsubscribe_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unsubscribe_by_token(text) TO anon, authenticated, service_role;

COMMIT;
