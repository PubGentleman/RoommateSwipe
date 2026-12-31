-- CTO-244: lookup_preformed_group_by_code is only called from the signed-in GroupInviteAccept screen
-- (services/preformedGroupService.ts getGroupByInviteCode). Signed-out invite links (/join/:code, /groups/accept)
-- open WebAcceptGroupInvite, which uses groupService, or are saved until after login.
-- Revoke anonymous execution. authenticated, service_role and postgres keep EXECUTE.
REVOKE EXECUTE ON FUNCTION public.lookup_preformed_group_by_code(text) FROM anon, PUBLIC;
