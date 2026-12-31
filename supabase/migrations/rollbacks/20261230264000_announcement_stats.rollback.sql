-- Rollback for 20261230264000_announcement_stats.sql: restores the 263000 definitions.
BEGIN;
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

ALTER TABLE public.announcement_user_state DROP COLUMN IF EXISTS seen_at, DROP COLUMN IF EXISTS clicked_at;
COMMIT;
