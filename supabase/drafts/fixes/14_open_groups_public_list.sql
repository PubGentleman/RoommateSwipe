-- DRAFT 14 - NOT APPLIED. Platform-wide "open groups" list with MINIMAL public info (role-separation branch, Dec 2 2026).
-- Why: the Groups tab browse list used getGroups() = select('*, members:group_members(user_id, role, status)') on `groups`.
-- Any signed-in user could read every column of every discoverable group (free-text description, created_by, target listing,
-- photo, ...) and the user_id of every member. This RPC returns ONLY: id, name, city, state, budget range, move-in date,
-- max members, member count. No member ids, no description (free text can contain a phone/email), no photo, no street address.
-- The web client calls it through services/groupService.ts getOpenGroupsPublic() (branch `role-separation`).
-- DEPLOY ORDER: apply this BEFORE deploying the web build from branch role-separation (the build calls list_open_groups).
-- Verify names against the live schema first: columns used: groups(id, name, city, state, budget_min, budget_max,
-- move_in_date, max_members, is_discoverable, is_archived, created_at, updated_at); group_members(group_id, status).
-- Additive + idempotent. Rollback: 14_open_groups_public_list.rollback.sql

create or replace function public.list_open_groups(p_city text default null)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_out jsonb;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t.sort_at desc), '[]'::jsonb) into v_out
  from (
    select g.id, g.name, g.city, g.state, g.budget_min, g.budget_max, g.move_in_date,
           coalesce(g.max_members, 4) as max_members,
           (select count(*)::int from public.group_members m where m.group_id = g.id and m.status = 'active') as member_count,
           coalesce(g.updated_at, g.created_at) as sort_at
    from public.groups g
    where coalesce(g.is_discoverable, false)
      and not coalesce(g.is_archived, false)
      and (p_city is null or g.city = p_city)
    order by coalesce(g.updated_at, g.created_at) desc
    limit 100
  ) t;
  return v_out;
end $$;

revoke all on function public.list_open_groups(text) from public, anon;
grant execute on function public.list_open_groups(text) to authenticated;

-- OPTIONAL follow-up (do NOT apply with the block above; needs a client audit first):
-- once every browse screen uses list_open_groups, outsiders no longer need to read other groups' member rows. The current policy
-- group_members_select_visible (20261201230000_groups_beta_core.sql) lets any signed-in user read members of every discoverable group.
-- Tightening it to members/self/host/agent only would hide member user_ids from outsiders. Check first: WebGroupInfo, GroupInfo,
-- WebRequestJoinGroup and the invite-accept screens, which may read members of a group the viewer has not joined yet.
--   drop policy if exists group_members_select_visible on public.group_members;
--   create policy group_members_select_visible on public.group_members for select to authenticated
--     using (user_id = (select auth.uid()) or public.is_group_member(group_id)
--            or exists (select 1 from public.groups g where g.id = group_id
--                       and (g.host_id = (select auth.uid()) or g.created_by_agent = (select auth.uid()))));
