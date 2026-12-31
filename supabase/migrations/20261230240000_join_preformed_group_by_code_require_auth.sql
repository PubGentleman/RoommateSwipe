-- CTO-244: join_preformed_group_by_code rejects callers with no signed-in user.
-- Recreated from the live production definition (pg_get_functiondef, Dec 30, 2026); the only change is the auth.uid() check.
-- CREATE OR REPLACE keeps the owner, SECURITY DEFINER, search_path and ACL unchanged. Review only; not applied.
CREATE OR REPLACE FUNCTION public.join_preformed_group_by_code(p_invite_code text, p_user_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_group RECORD;
  v_existing RECORD;
  v_pending RECORD;
  v_joined_count INT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('success', false, 'message', 'Authentication required');
  END IF;

  SELECT * INTO v_group FROM preformed_groups
  WHERE invite_code = UPPER(p_invite_code) AND status IN ('forming', 'ready', 'searching');
  IF NOT FOUND THEN RETURN jsonb_build_object('success', false, 'message', 'Group not found'); END IF;

  SELECT * INTO v_existing FROM preformed_group_members
  WHERE preformed_group_id = v_group.id AND user_id = auth.uid();
  IF FOUND THEN RETURN jsonb_build_object('success', true, 'group_id', v_group.id); END IF;

  SELECT * INTO v_pending FROM preformed_group_members
  WHERE preformed_group_id = v_group.id AND user_id IS NULL AND status = 'invited' LIMIT 1;

  IF FOUND THEN
    UPDATE preformed_group_members
    SET user_id = auth.uid(), name = p_user_name, status = 'joined', joined_at = NOW()
    WHERE id = v_pending.id;
  ELSE
    INSERT INTO preformed_group_members (preformed_group_id, user_id, name, status, joined_at)
    VALUES (v_group.id, auth.uid(), p_user_name, 'joined', NOW());
  END IF;

  UPDATE profiles SET listing_type_preference = 'any', apartment_search_type = 'have_group'
  WHERE user_id = auth.uid();

  SELECT COUNT(*) INTO v_joined_count FROM preformed_group_members
  WHERE preformed_group_id = v_group.id AND status = 'joined';

  IF v_joined_count >= v_group.group_size THEN
    UPDATE preformed_groups SET status = 'ready' WHERE id = v_group.id;
  END IF;

  RETURN jsonb_build_object('success', true, 'group_id', v_group.id);
END;
$function$
