-- CTO-244: pi_vote_on_replacement votes as auth.uid(), rejects a signed-out caller and rejects a p_voter_id that is not the signed-in user.
-- Recreated from the live production definition (pg_get_functiondef, Dec 30, 2026). Signature unchanged.
-- The existing accepted-member check now runs against auth.uid(). CREATE OR REPLACE keeps owner, SECURITY DEFINER, search_path and ACL.
-- Review only; not applied.
CREATE OR REPLACE FUNCTION public.pi_vote_on_replacement(p_group_id uuid, p_replacement_member_id uuid, p_voter_id uuid, p_vote text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_member RECORD; v_accepted_count INT; v_current_approvals JSONB; v_current_passes JSONB; v_majority INT;
  v_voter_id UUID := auth.uid();
BEGIN
  IF v_voter_id IS NULL THEN
    RETURN jsonb_build_object('result', 'error', 'message', 'Authentication required');
  END IF;
  IF p_voter_id IS NOT NULL AND p_voter_id <> v_voter_id THEN
    RETURN jsonb_build_object('result', 'error', 'message', 'Voter must be the signed-in user');
  END IF;
  IF p_vote NOT IN ('approve', 'pass') THEN
    RETURN jsonb_build_object('result', 'error', 'message', 'Invalid vote');
  END IF;

  SELECT * INTO v_member FROM pi_auto_group_members
  WHERE id = p_replacement_member_id AND group_id = p_group_id AND is_replacement = true AND status = 'pending';
  IF NOT FOUND THEN
    RETURN jsonb_build_object('result', 'error', 'message', 'Replacement member not found');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pi_auto_group_members
    WHERE group_id = p_group_id AND user_id = v_voter_id AND status = 'accepted' AND is_replacement = false
  ) THEN
    RETURN jsonb_build_object('result', 'error', 'message', 'Not an accepted group member');
  END IF;

  SELECT COUNT(*) INTO v_accepted_count FROM pi_auto_group_members
  WHERE group_id = p_group_id AND status = 'accepted' AND is_replacement = false;
  v_majority := CEIL(v_accepted_count::NUMERIC / 2);

  IF p_vote = 'approve' THEN
    v_current_approvals := COALESCE(v_member.replacement_approved_by, '[]'::JSONB);
    IF NOT v_current_approvals ? v_voter_id::TEXT THEN
      v_current_approvals := v_current_approvals || to_jsonb(v_voter_id::TEXT);
    END IF;
    UPDATE pi_auto_group_members SET replacement_approved_by = v_current_approvals WHERE id = p_replacement_member_id;
    IF jsonb_array_length(v_current_approvals) >= v_majority THEN
      UPDATE pi_auto_group_members SET status = 'removed'
      WHERE group_id = p_group_id AND is_replacement = true AND id != p_replacement_member_id AND status = 'pending';
      UPDATE pi_auto_groups SET status = 'pending_acceptance', acceptance_deadline = NOW() + INTERVAL '72 hours'
      WHERE id = p_group_id;
      RETURN jsonb_build_object('result', 'approved');
    END IF;
    RETURN jsonb_build_object('result', 'voted');
  ELSE
    v_current_passes := COALESCE(v_member.replacement_passed_by, '[]'::JSONB);
    IF NOT v_current_passes ? v_voter_id::TEXT THEN
      v_current_passes := v_current_passes || to_jsonb(v_voter_id::TEXT);
    END IF;
    UPDATE pi_auto_group_members SET replacement_passed_by = v_current_passes WHERE id = p_replacement_member_id;
    IF jsonb_array_length(v_current_passes) >= v_majority THEN
      UPDATE pi_auto_group_members SET status = 'removed' WHERE id = p_replacement_member_id;
      RETURN jsonb_build_object('result', 'rejected');
    END IF;
    RETURN jsonb_build_object('result', 'voted');
  END IF;
END;
$function$
