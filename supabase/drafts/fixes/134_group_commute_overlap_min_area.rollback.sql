-- Rollback for draft 134: the draft-130 definition, read live 10:40 PM ET Dec 7 2026.
BEGIN;
DROP FUNCTION IF EXISTS public.group_commute_overlap(uuid);
CREATE OR REPLACE FUNCTION public.group_commute_overlap(p_group_id uuid)
 RETURNS TABLE(members_with_commute integer, member_count integer, shared smallint[])
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_uid uuid := (SELECT auth.uid()); v_total integer; v_n integer; v_shared smallint[];
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.group_members gm WHERE gm.group_id = p_group_id AND gm.user_id = v_uid) THEN
    RAISE EXCEPTION 'Not a member of this group.' USING errcode = '42501';
  END IF;
  SELECT count(*) INTO v_total FROM public.group_members gm WHERE gm.group_id = p_group_id;
  SELECT count(*) INTO v_n FROM public.renter_commute_prefs p JOIN public.group_members gm ON gm.user_id = p.user_id
   WHERE gm.group_id = p_group_id AND cardinality(p.area_stations) > 0;
  IF v_n > 0 THEN
    SELECT array_agg(t.x ORDER BY t.x) INTO v_shared FROM (
      SELECT u.x FROM public.renter_commute_prefs p
        JOIN public.group_members gm ON gm.user_id = p.user_id AND gm.group_id = p_group_id
        CROSS JOIN LATERAL unnest(p.area_stations) AS u(x)
       WHERE cardinality(p.area_stations) > 0
       GROUP BY u.x HAVING count(DISTINCT p.user_id) = v_n
    ) t;
  END IF;
  RETURN QUERY SELECT v_n, v_total, COALESCE(v_shared, '{}'::smallint[]);
END $function$;

REVOKE ALL ON FUNCTION public.group_commute_overlap(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.group_commute_overlap(uuid) TO authenticated, service_role;
COMMIT;
