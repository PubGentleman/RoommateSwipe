-- Restore the ACLs saved before 20261230221000, including ACL entry order.
-- Functions without a PUBLIC grant:
--   {postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- Functions with a PUBLIC grant:
--   {=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}

REVOKE ALL ON FUNCTION public._validate_super_message_note(text) FROM anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._validate_super_message_note(text) TO anon;
GRANT EXECUTE ON FUNCTION public._validate_super_message_note(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public._validate_super_message_note(text) TO service_role;

REVOKE ALL ON FUNCTION public.claim_pi_group(uuid, uuid, text, boolean, integer) FROM anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_pi_group(uuid, uuid, text, boolean, integer) TO anon;
GRANT EXECUTE ON FUNCTION public.claim_pi_group(uuid, uuid, text, boolean, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pi_group(uuid, uuid, text, boolean, integer) TO service_role;

REVOKE ALL ON FUNCTION public.get_my_super_message_balance() FROM anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_super_message_balance() TO anon;
GRANT EXECUTE ON FUNCTION public.get_my_super_message_balance() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_super_message_balance() TO service_role;

REVOKE ALL ON FUNCTION public.list_my_sent_super_messages() FROM anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_my_sent_super_messages() TO anon;
GRANT EXECUTE ON FUNCTION public.list_my_sent_super_messages() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_sent_super_messages() TO service_role;

REVOKE ALL ON FUNCTION public.list_my_super_message_requests() FROM anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_my_super_message_requests() TO anon;
GRANT EXECUTE ON FUNCTION public.list_my_super_message_requests() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_super_message_requests() TO service_role;

REVOKE ALL ON FUNCTION public.respond_super_message(uuid, text, text, text) FROM anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.respond_super_message(uuid, text, text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.respond_super_message(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_super_message(uuid, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.send_super_message(uuid, uuid, uuid, text) FROM anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.send_super_message(uuid, uuid, uuid, text) TO anon;
GRANT EXECUTE ON FUNCTION public.send_super_message(uuid, uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_super_message(uuid, uuid, uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.set_accept_super_messages(boolean) FROM anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_accept_super_messages(boolean) TO anon;
GRANT EXECUTE ON FUNCTION public.set_accept_super_messages(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_accept_super_messages(boolean) TO service_role;

REVOKE ALL ON FUNCTION public.increment_host_review_helpful(uuid) FROM PUBLIC, postgres, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.increment_host_review_helpful(uuid) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_host_review_helpful(uuid) TO postgres;
GRANT EXECUTE ON FUNCTION public.increment_host_review_helpful(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.increment_host_review_helpful(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.increment_host_review_helpful(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.join_preformed_group_by_code(text, text) FROM PUBLIC, postgres, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.join_preformed_group_by_code(text, text) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_preformed_group_by_code(text, text) TO postgres;
GRANT EXECUTE ON FUNCTION public.join_preformed_group_by_code(text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.join_preformed_group_by_code(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_preformed_group_by_code(text, text) TO service_role;

REVOKE ALL ON FUNCTION public.pi_vote_on_replacement(uuid, uuid, uuid, text) FROM PUBLIC, postgres, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.pi_vote_on_replacement(uuid, uuid, uuid, text) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.pi_vote_on_replacement(uuid, uuid, uuid, text) TO postgres;
GRANT EXECUTE ON FUNCTION public.pi_vote_on_replacement(uuid, uuid, uuid, text) TO anon;
GRANT EXECUTE ON FUNCTION public.pi_vote_on_replacement(uuid, uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pi_vote_on_replacement(uuid, uuid, uuid, text) TO service_role;
