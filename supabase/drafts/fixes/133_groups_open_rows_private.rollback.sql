-- Rollback for draft 133: restores the three policies exactly as live at 10:45 PM ET Dec 7 2026 and drops the helper.
BEGIN;
DROP POLICY IF EXISTS groups_select_owner_member_open ON public.groups;
CREATE POLICY groups_select_owner_member_open ON public.groups FOR SELECT TO authenticated USING (
  (created_by = (SELECT auth.uid() AS uid)) OR is_group_member(id) OR COALESCE(is_discoverable, false) OR (host_id = (SELECT auth.uid() AS uid))
  OR (created_by_agent = (SELECT auth.uid() AS uid))
  OR (EXISTS (SELECT 1 FROM group_invites i WHERE ((i.group_id = groups.id) AND (i.invitee_id = (SELECT auth.uid() AS uid)) AND (i.status = 'pending'::text)))));
DROP POLICY IF EXISTS group_members_select_visible ON public.group_members;
CREATE POLICY group_members_select_visible ON public.group_members FOR SELECT TO authenticated USING (
  (user_id = (SELECT auth.uid() AS uid)) OR is_group_member(group_id)
  OR (EXISTS (SELECT 1 FROM groups g WHERE ((g.id = group_members.group_id) AND (COALESCE(g.is_discoverable, false) OR (g.host_id = (SELECT auth.uid() AS uid)) OR (g.created_by_agent = (SELECT auth.uid() AS uid)))))));
DROP POLICY IF EXISTS group_likes_insert_own ON public.group_likes;
CREATE POLICY group_likes_insert_own ON public.group_likes FOR INSERT TO authenticated WITH CHECK (
  (user_id = (SELECT auth.uid() AS uid)) AND (admin_liked_back = false) AND (dismissed = false)
  AND (EXISTS (SELECT 1 FROM groups g WHERE ((g.id = group_likes.group_id) AND COALESCE(g.is_discoverable, false) AND (COALESCE(g.is_archived, false) = false))))
  AND (NOT is_group_member(group_id)));
DROP FUNCTION IF EXISTS private.group_is_open_for_like(uuid);
CREATE OR REPLACE FUNCTION public.list_open_groups(p_city text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_out jsonb;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if private.is_restricted(v_uid) and not private.is_staff(v_uid) then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(to_jsonb(t) - 'sort_at' order by t.sort_at desc), '[]'::jsonb) into v_out
  from (
    select g.id, g.name, g.city, g.state, g.budget_min, g.budget_max, g.move_in_date,
           coalesce(g.max_members, 4) as max_members,
           private.group_visible_member_count(g.id) as member_count,
           exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = v_uid and m.status = 'active') as is_member,
           coalesce(g.updated_at, g.created_at) as sort_at
    from public.groups g
    where coalesce(g.is_discoverable, false)
      and not coalesce(g.is_archived, false)
      and coalesce(g.type, 'roommate') <> 'listing_inquiry'
      and not private.is_restricted(g.created_by)
      and (p_city is null or g.city = p_city)
      and not private.group_has_block_with(g.id, v_uid)
    order by coalesce(g.updated_at, g.created_at) desc
    limit 100
  ) t;
  return v_out;
end $function$;
COMMIT;
