-- Restore the ACLs saved before 20261230220000, including ACL entry order.
-- Before:
-- grant_super_message_pack_credits: {postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- _super_message_weekly_allowance: {postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- PUBLIC did not have EXECUTE on either function.

REVOKE ALL ON FUNCTION public.grant_super_message_pack_credits(uuid, text, integer, integer, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.grant_super_message_pack_credits(uuid, text, integer, integer, text, text) TO anon;
GRANT EXECUTE ON FUNCTION public.grant_super_message_pack_credits(uuid, text, integer, integer, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.grant_super_message_pack_credits(uuid, text, integer, integer, text, text) TO service_role;

REVOKE ALL ON FUNCTION public._super_message_weekly_allowance(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public._super_message_weekly_allowance(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public._super_message_weekly_allowance(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public._super_message_weekly_allowance(uuid) TO service_role;
