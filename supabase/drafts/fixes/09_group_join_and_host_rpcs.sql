-- 09_group_join_and_host_rpcs.sql  (DRAFT - not applied)
-- Feature: group join requests (agent/host groups) and host-initiated conversation reassignment.
-- Why: clients can no longer insert into group_members (no INSERT policy, by design) and group_join_requests can only be UPDATEd by the
-- requester, so approveAgentGroupRequest / declineAgentGroupRequest / reassignConversation silently failed. These RPCs do the same work
-- server-side with explicit authorization, like join_open_group / create_listing_inquiry_group already do.
-- Adds: approve_group_join_request(uuid), decline_group_join_request(uuid), reassign_group_host(uuid, uuid, uuid default null)
-- Who may act: the group's host (groups.host_id), the agent who created it (groups.created_by_agent), or a group admin (is_group_admin).
--   reassign_group_host also allows an active company 'admin' (team_members) when the current host is in the same company.
-- Additive/idempotent (CREATE OR REPLACE). Risk: LOW-MEDIUM (new functions only; nothing changes until the new client build calls them).

create or replace function public.approve_group_join_request(p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  r public.group_join_requests;
  g public.groups;
  v_count integer;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into r from public.group_join_requests where id = p_request_id for update;
  if r.id is null or r.agent_group_id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  select * into g from public.groups where id = r.agent_group_id for update;
  if g.id is null then raise exception 'Group not found' using errcode = 'P0002'; end if;
  if not (g.host_id = v_uid or g.created_by_agent = v_uid or public.is_group_admin(g.id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if r.status <> 'pending' then raise exception 'This request was already decided.'; end if;
  select count(*) into v_count from public.group_members m where m.group_id = g.id and m.status = 'active';
  if v_count >= coalesce(g.max_members, 4) then raise exception 'This group is full.'; end if;

  update public.group_join_requests set status = 'approved', decided_by = v_uid, decided_at = now() where id = r.id;
  insert into public.group_members (group_id, user_id, role, status) values (g.id, r.requester_id, 'member', 'active')
  on conflict (group_id, user_id) do update set status = 'active', joined_at = now();

  if v_count + 1 >= coalesce(g.max_members, 4) then
    update public.groups set is_discoverable = false where id = g.id;
    update public.group_join_requests set status = 'declined', decided_by = v_uid, decided_at = now()
     where agent_group_id = g.id and status = 'pending' and id <> r.id;
  end if;
  return jsonb_build_object('group_id', g.id, 'user_id', r.requester_id, 'members', v_count + 1);
end $$;

create or replace function public.decline_group_join_request(p_request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  r public.group_join_requests;
  g public.groups;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into r from public.group_join_requests where id = p_request_id for update;
  if r.id is null or r.agent_group_id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  select * into g from public.groups where id = r.agent_group_id;
  if g.id is null or not (g.host_id = v_uid or g.created_by_agent = v_uid or public.is_group_admin(g.id)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if r.status <> 'pending' then raise exception 'This request was already decided.'; end if;
  update public.group_join_requests set status = 'declined', decided_by = v_uid, decided_at = now() where id = r.id;
  return jsonb_build_object('request_id', r.id, 'status', 'declined');
end $$;

create or replace function public.reassign_group_host(p_group_id uuid, p_new_host_id uuid, p_listing_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  g public.groups;
  v_ok boolean := false;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_new_host_id is null then raise exception 'New host required' using errcode = '22023'; end if;
  select * into g from public.groups where id = p_group_id for update;
  if g.id is null then raise exception 'Group not found' using errcode = 'P0002'; end if;
  if g.host_id = v_uid then
    v_ok := true;
  else
    -- active company admin whose company also contains the current host AND the new host
    v_ok := exists (
      select 1 from public.team_members c
       where c.member_id = v_uid and c.status = 'active' and c.role = 'admin'
         and exists (select 1 from public.team_members h where h.company_id = c.company_id and h.member_id = g.host_id and h.status = 'active')
         and exists (select 1 from public.team_members n where n.company_id = c.company_id and n.member_id = p_new_host_id and n.status = 'active'));
  end if;
  if not v_ok then raise exception 'Not allowed' using errcode = '42501'; end if;

  update public.groups set host_id = p_new_host_id where id = g.id;
  delete from public.group_members where group_id = g.id and is_host = true;
  insert into public.group_members (group_id, user_id, role, is_host, status) values (g.id, p_new_host_id, 'member', true, 'active')
  on conflict (group_id, user_id) do update set is_host = true, status = 'active';
  if p_listing_id is not null then
    update public.listings set assigned_agent_id = p_new_host_id where id = p_listing_id and (host_id = g.host_id or assigned_agent_id = g.host_id or host_id = v_uid);
  end if;
  return jsonb_build_object('group_id', g.id, 'host_id', p_new_host_id);
end $$;

revoke all on function public.approve_group_join_request(uuid) from public, anon;
revoke all on function public.decline_group_join_request(uuid) from public, anon;
revoke all on function public.reassign_group_host(uuid, uuid, uuid) from public, anon;
grant execute on function public.approve_group_join_request(uuid) to authenticated;
grant execute on function public.decline_group_join_request(uuid) to authenticated;
grant execute on function public.reassign_group_host(uuid, uuid, uuid) to authenticated;
