-- Revoke anonymous execution of member-only functions.
-- authenticated, service_role and postgres keep EXECUTE.

REVOKE EXECUTE ON FUNCTION public._validate_super_message_note(text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.claim_pi_group(uuid, uuid, text, boolean, integer) FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_my_super_message_balance() FROM anon;
REVOKE EXECUTE ON FUNCTION public.increment_host_review_helpful(uuid) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.join_preformed_group_by_code(text, text) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.list_my_sent_super_messages() FROM anon;
REVOKE EXECUTE ON FUNCTION public.list_my_super_message_requests() FROM anon;
REVOKE EXECUTE ON FUNCTION public.pi_vote_on_replacement(uuid, uuid, uuid, text) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.respond_super_message(uuid, text, text, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.send_super_message(uuid, uuid, uuid, text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.set_accept_super_messages(boolean) FROM anon;
