-- CTO-246 follow-up: honest stats. In-app "seen" and "button clicked" are tracked per user through
-- set_my_announcement_state. Email opens need the Resend webhook (not built), so they are not reported.
BEGIN;
ALTER TABLE public.announcement_user_state
  ADD COLUMN IF NOT EXISTS seen_at timestamptz,
  ADD COLUMN IF NOT EXISTS clicked_at timestamptz;

CREATE OR REPLACE FUNCTION public.set_my_announcement_state(p_announcement_id uuid, p_action text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING errcode = '42501'; END IF;
  IF p_action NOT IN ('dismiss_card', 'undo_card', 'dismiss_row', 'read', 'seen', 'click') THEN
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
    seen_at = CASE WHEN p_action IN ('seen', 'click') THEN coalesce(seen_at, now()) ELSE seen_at END,
    clicked_at = CASE WHEN p_action = 'click' THEN coalesce(clicked_at, now()) ELSE clicked_at END,
    read_at = CASE WHEN p_action IN ('read', 'dismiss_card', 'dismiss_row', 'seen', 'click') THEN coalesce(read_at, now()) ELSE read_at END,
    updated_at = now()
  WHERE user_id = v_uid AND announcement_id = p_announcement_id;
  IF p_action IN ('read', 'dismiss_card', 'dismiss_row', 'seen', 'click') THEN
    UPDATE public.notifications SET read = true WHERE user_id = v_uid AND type = 'announcement'
      AND data ->> 'announcement_id' = p_announcement_id::text;
  END IF;
  RETURN jsonb_build_object('ok', true, 'status', 'saved');
END
$fn$;

CREATE OR REPLACE FUNCTION public.admin_get_announcement(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE a public.announcements%ROWTYPE; v_ch jsonb; v_seen integer; v_clicks integer;
BEGIN
  PERFORM public.require_admin_role(ARRAY['super_admin'], false);
  SELECT * INTO a FROM public.announcements WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'status', 'not_found'); END IF;
  SELECT count(*) FILTER (WHERE s.seen_at IS NOT NULL), count(*) FILTER (WHERE s.clicked_at IS NOT NULL)
    INTO v_seen, v_clicks
  FROM public.announcement_user_state s WHERE s.announcement_id = p_id;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'channel', c.channel,
      'queued', c.q, 'sent', c.sent, 'failed', c.failed, 'skipped', c.skipped,
      -- delivered is only claimed when the provider confirms it; nothing confirms it today.
      'delivered', NULL,
      'opened', CASE WHEN c.channel = 'in_app' THEN v_seen ELSE NULL END,
      'clicks', CASE WHEN c.channel = 'in_app' THEN v_clicks ELSE NULL END) ORDER BY c.channel), '[]'::jsonb) INTO v_ch
  FROM (
    SELECT d.channel,
      count(*) FILTER (WHERE d.status IN ('queued', 'processing')) q,
      count(*) FILTER (WHERE d.status = 'sent') sent,
      count(*) FILTER (WHERE d.status = 'failed') failed,
      count(*) FILTER (WHERE d.status IN ('skipped', 'cancelled')) skipped
    FROM public.announcement_deliveries d WHERE d.announcement_id = p_id GROUP BY d.channel) c;
  RETURN jsonb_build_object('ok', true, 'announcement', private.announcement_json(a), 'by_channel', v_ch,
    'in_app_seen', v_seen, 'in_app_clicks', v_clicks, 'opened_tracked', true, 'email_opens_tracked', false);
END
$fn$;

-- History list gains in-app seen / click counts.
CREATE OR REPLACE FUNCTION public.admin_list_announcements(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v jsonb;
BEGIN
  PERFORM public.require_admin_role(ARRAY['super_admin'], false);
  SELECT coalesce(jsonb_agg(private.announcement_json(a) || jsonb_build_object(
      'in_app_seen', (SELECT count(*) FROM public.announcement_user_state s WHERE s.announcement_id = a.id AND s.seen_at IS NOT NULL),
      'in_app_clicks', (SELECT count(*) FROM public.announcement_user_state s WHERE s.announcement_id = a.id AND s.clicked_at IS NOT NULL))
      ORDER BY a.created_at DESC), '[]'::jsonb) INTO v
  FROM (SELECT * FROM public.announcements ORDER BY created_at DESC
        LIMIT least(greatest(coalesce(p_limit, 50), 1), 200) OFFSET greatest(coalesce(p_offset, 0), 0)) a;
  RETURN jsonb_build_object('ok', true, 'items', v, 'total', (SELECT count(*) FROM public.announcements));
END
$fn$;

REVOKE ALL ON FUNCTION public.set_my_announcement_state(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_announcement_state(uuid, text) TO authenticated, service_role;
COMMIT;
