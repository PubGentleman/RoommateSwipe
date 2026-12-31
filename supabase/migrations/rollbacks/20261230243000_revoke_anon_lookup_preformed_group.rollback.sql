-- Restore the ACL saved before 20261230243000, including ACL entry order.
-- Before: {=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}
REVOKE ALL ON FUNCTION public.lookup_preformed_group_by_code(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lookup_preformed_group_by_code(text) TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_preformed_group_by_code(text) TO anon;
GRANT EXECUTE ON FUNCTION public.lookup_preformed_group_by_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lookup_preformed_group_by_code(text) TO service_role;
