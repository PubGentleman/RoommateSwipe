-- Draft 94 (fix for live finding SW3: likes notify nobody; APPLIED Dec 7 2026 ~8:40 PM ET as migration draft94_group_like_notifications): group swiping notifications (Errol, Dec 7 2026 8:18 PM ET: web group swiping).
-- Live finding SW3 (Dec 7 2026 ET): liking a group (native deck, now also the web deck) writes group_likes but nobody is told,
-- so a like never turns into anything. This adds:
--   * AFTER INSERT on group_likes  -> each ACTIVE admin of the group gets a 'group_like' notification ("Someone liked <group>").
--     The liker's name is not put in the notification; admins see likers on the group page (existing RLS: admin reads group_likes).
--   * AFTER UPDATE OF admin_liked_back (false -> true) -> the liker gets 'group_like_back' ("<group> liked you back — you can join").
--   * BEFORE INSERT guard: no like when the liker and any active member have blocked each other (same rule as draft 92's
--     list_open_groups / join_open_group), and no like on a full group (it can never be joined).
-- Nothing else changes: group_likes RLS/grants, list_open_groups, join_open_group, host swiping and Pi ranking are untouched.
-- Depends on draft 92 (applied as draft90_groups_search_privacy): private.group_has_block_with, private.group_visible_member_count.
-- Rollback: 94_group_like_notifications.rollback.sql   Test: 94_group_like_notifications.test_always_aborts.sql
BEGIN;

CREATE OR REPLACE FUNCTION private.group_likes_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE g public.groups;
BEGIN
  SELECT * INTO g FROM public.groups WHERE id = NEW.group_id;
  IF g.id IS NULL THEN RAISE EXCEPTION 'This group is not available.' USING errcode = 'P0002'; END IF;
  IF private.group_has_block_with(NEW.group_id, NEW.user_id) THEN
    RAISE EXCEPTION 'This group is not available.' USING errcode = '42501';
  END IF;
  IF private.group_visible_member_count(NEW.group_id) >= coalesce(g.max_members, 4) THEN
    RAISE EXCEPTION 'This group is full.' USING errcode = 'P0001';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.group_likes_guard() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.group_likes_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_name text;
BEGIN
  SELECT coalesce(nullif(btrim(g.name), ''), 'your group') INTO v_name FROM public.groups g WHERE g.id = NEW.group_id;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    SELECT m.user_id, 'group_like', 'Someone liked your group',
           'Someone wants to join ' || v_name || '. Open the group to see who and like them back.',
           jsonb_build_object('group_id', NEW.group_id, 'like_id', NEW.id)
      FROM public.group_members m
     WHERE m.group_id = NEW.group_id AND m.role = 'admin' AND m.status = 'active'
       AND m.user_id <> NEW.user_id
       AND NOT private.is_restricted(m.user_id);
  ELSIF TG_OP = 'UPDATE' AND coalesce(NEW.admin_liked_back, false) AND NOT coalesce(OLD.admin_liked_back, false)
        AND NOT coalesce(NEW.dismissed, false) THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (NEW.user_id, 'group_like_back', v_name || ' liked you back',
            v_name || ' liked you back. You can join the group now.',
            jsonb_build_object('group_id', NEW.group_id, 'like_id', NEW.id));
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.group_likes_notify() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS group_likes_guard ON public.group_likes;
CREATE TRIGGER group_likes_guard BEFORE INSERT ON public.group_likes
  FOR EACH ROW EXECUTE FUNCTION private.group_likes_guard();
DROP TRIGGER IF EXISTS group_likes_notify ON public.group_likes;
CREATE TRIGGER group_likes_notify AFTER INSERT OR UPDATE OF admin_liked_back ON public.group_likes
  FOR EACH ROW EXECUTE FUNCTION private.group_likes_notify();

COMMIT;
