-- Revoke public execution of Super message credit grant and weekly allowance helper.
-- service_role and postgres keep EXECUTE. Do not record this in schema_migrations via this file's apply path.

REVOKE EXECUTE ON FUNCTION public.grant_super_message_pack_credits(uuid, text, integer, integer, text, text) FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public._super_message_weekly_allowance(uuid) FROM anon, authenticated, PUBLIC;
