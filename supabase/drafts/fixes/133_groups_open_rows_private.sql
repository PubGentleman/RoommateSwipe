-- Draft 133 (Dec 7 2026, fix-everything item 5) = held draft 93 (B-3), plus the one policy that depended on the broad read.
-- Before: any signed-in user could read full groups rows (creator id, description, listing ids...) and the member user ids of
-- every OPEN (discoverable) group through REST. After: open groups are visible to non-members only through the existing
-- least-privilege SECURITY DEFINER RPCs from draft 92: list_open_groups (browse, group deck, host browse/invite),
-- get_open_group_public (group page preview), list_listing_groups (groups on a listing), join_open_group (join).
-- Those return name, city/state, budget range, move-in date, size, visible member count and is_member only.
-- group_likes_insert_own read groups under the caller's RLS to check "open and not archived"; after the narrowing a
-- non-member could not see the group, so liking from the deck would fail. It now uses private.group_is_open_for_like()
-- (SECURITY DEFINER, boolean only). Unchanged: members/creator/host/agent/pending-invitee reads, the restrictive restricted_*
-- policies, groups_address_visibility. Clients changed with it: web getGroups() (host Group matches / Outreach screens and the
-- native Groups deck) now reads list_open_groups instead of the table. Installed April-era phone builds read the table and
-- will show only their own groups in Discover until the native update (they have been broken against the live DB since Dec 1).
BEGIN;

CREATE OR REPLACE FUNCTION private.group_is_open_for_like(p_group_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.groups g
                  WHERE g.id = p_group_id AND coalesce(g.is_discoverable, false) AND NOT coalesce(g.is_archived, false)
                    AND coalesce(g.type, 'roommate') <> 'listing_inquiry');
$function$;
REVOKE ALL ON FUNCTION private.group_is_open_for_like(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.group_is_open_for_like(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS group_likes_insert_own ON public.group_likes;
CREATE POLICY group_likes_insert_own ON public.group_likes FOR INSERT TO authenticated WITH CHECK (
  user_id = (SELECT auth.uid()) AND admin_liked_back = false AND dismissed = false
  AND private.group_is_open_for_like(group_id) AND NOT is_group_member(group_id));

DROP POLICY IF EXISTS groups_select_owner_member_open ON public.groups;
CREATE POLICY groups_select_owner_member_open ON public.groups FOR SELECT TO authenticated USING (
  created_by = (SELECT auth.uid()) OR is_group_member(id) OR host_id = (SELECT auth.uid()) OR created_by_agent = (SELECT auth.uid())
  OR EXISTS (SELECT 1 FROM public.group_invites i WHERE i.group_id = groups.id AND i.invitee_id = (SELECT auth.uid()) AND i.status = 'pending'));

DROP POLICY IF EXISTS group_members_select_visible ON public.group_members;
CREATE POLICY group_members_select_visible ON public.group_members FOR SELECT TO authenticated USING (
  user_id = (SELECT auth.uid()) OR is_group_member(group_id)
  OR EXISTS (SELECT 1 FROM public.groups g WHERE g.id = group_members.group_id AND (g.host_id = (SELECT auth.uid()) OR g.created_by_agent = (SELECT auth.uid()))));

-- list_open_groups (draft 92 body, read live): also return type and last_activity_at so getGroups() keeps its roommate-type
-- filter and 30-day activity cutoff when it switches from the table to this RPC. Nothing else changes.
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
           coalesce(g.type, 'roommate') as type,
           coalesce(g.updated_at, g.created_at) as last_activity_at,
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
