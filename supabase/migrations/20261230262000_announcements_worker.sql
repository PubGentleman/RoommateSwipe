-- CTO-246: service-role worker RPCs for the send-announcement Edge Function.
-- Execute is granted to service_role only. Nothing here sends anything.
BEGIN;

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

CREATE OR REPLACE FUNCTION public.announcement_worker_ensure_prefs(p_users uuid[])
RETURNS SETOF public.marketing_preferences
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  INSERT INTO public.marketing_preferences (user_id)
  SELECT u FROM unnest(p_users) u
  WHERE EXISTS (SELECT 1 FROM public.users pu WHERE pu.id = u)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN QUERY SELECT * FROM public.marketing_preferences mp WHERE mp.user_id = ANY (p_users);
END
$fn$;

-- Inserts the in-app notification once per (announcement, user). Returns the notification id.
CREATE OR REPLACE FUNCTION public.announcement_worker_notify(p_delivery uuid)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE d public.announcement_deliveries%ROWTYPE; a public.announcements%ROWTYPE; v_id uuid;
BEGIN
  SELECT * INTO d FROM public.announcement_deliveries WHERE id = p_delivery FOR UPDATE;
  IF NOT FOUND OR d.channel <> 'in_app' THEN RETURN NULL; END IF;
  IF d.notification_id IS NOT NULL THEN RETURN d.notification_id; END IF;
  SELECT n.id INTO v_id FROM public.notifications n
   WHERE n.user_id = d.user_id AND n.type = 'announcement' AND n.data ->> 'announcement_id' = d.announcement_id::text
   LIMIT 1;
  IF v_id IS NULL THEN
    SELECT * INTO a FROM public.announcements WHERE id = d.announcement_id;
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (d.user_id, 'announcement', a.title, left(a.body_markdown, 1000),
            jsonb_build_object('announcement_id', a.id, 'is_test', a.is_test))
    RETURNING id INTO v_id;
  END IF;
  UPDATE public.announcement_deliveries SET notification_id = v_id WHERE id = p_delivery;
  RETURN v_id;
END
$fn$;

CREATE OR REPLACE FUNCTION public.announcement_worker_finish(p_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  PERFORM private.announcement_refresh_counts(p_id);
  UPDATE public.announcements a SET status = 'sent', sent_at = now(), updated_at = now()
   WHERE a.id = p_id AND a.status = 'sending'
     AND NOT EXISTS (SELECT 1 FROM public.announcement_deliveries d
                      WHERE d.announcement_id = p_id AND d.status IN ('queued', 'processing'));
END
$fn$;

REVOKE ALL ON FUNCTION public.announcement_worker_claim(uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.announcement_worker_ensure_prefs(uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.announcement_worker_notify(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.announcement_worker_finish(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.announcement_worker_claim(uuid, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.announcement_worker_ensure_prefs(uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.announcement_worker_notify(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.announcement_worker_finish(uuid) TO service_role;

COMMIT;
