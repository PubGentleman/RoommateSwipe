-- rollback 01 (run 03 and 02 rollbacks first if rolling back everything; order 03 -> 02 -> 01).
drop function if exists public.list_group_suggestions(uuid);
drop function if exists public.respond_to_group_suggestion(uuid, boolean);
drop function if exists public.suggest_group_member(uuid, uuid);
drop table if exists public.group_member_suggestions;   -- only suggestion rows created by this batch
drop function if exists public.list_my_group_invites();
drop function if exists public.list_group_invites(uuid);
drop function if exists public.cancel_group_invite(uuid);
drop policy if exists group_invites_insert_admin_external on public.group_invites;
drop policy if exists group_invites_insert_by_member on public.group_invites;
create policy group_invites_insert_by_member on public.group_invites for insert to authenticated
  with check ((inviter_id = ( SELECT auth.uid() AS uid)) AND is_group_member(group_id));
CREATE OR REPLACE FUNCTION public.invite_to_group(p_group_id uuid, p_invitee_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid()); g public.groups; v_count integer; v_inv public.group_invites; v_name text;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_invitee_id is null or p_invitee_id = v_uid then raise exception 'You cannot invite yourself.'; end if;
  if private.is_restricted(v_uid) and not private.is_staff(v_uid) then raise exception 'This account is paused.' using errcode = '42501'; end if;
  if not public.is_group_member(p_group_id) then raise exception 'Only group members can invite.' using errcode = '42501'; end if;
  select * into g from public.groups where id = p_group_id for update;
  if g.id is null or coalesce(g.is_archived, false) then raise exception 'This group is no longer available.'; end if;
  if not exists (select 1 from public.users u where u.id = p_invitee_id and coalesce(u.is_deleted, false) = false)
     or private.is_restricted(p_invitee_id) then raise exception 'This action is not available.' using errcode = '42501'; end if;
  if exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = p_invitee_id and m.status = 'active') then
    raise exception 'That person is already in the group.'; end if;
  select count(*) into v_count from public.group_members m where m.group_id = g.id and m.status = 'active';
  if v_count >= coalesce(g.max_members, 4) then raise exception 'This group has reached its member limit of %.', coalesce(g.max_members, 4); end if;
  select * into v_inv from public.group_invites i where i.group_id = g.id and i.invitee_id = p_invitee_id for update;
  if v_inv.id is null then
    insert into public.group_invites (group_id, inviter_id, invitee_id, status) values (g.id, v_uid, p_invitee_id, 'pending') returning * into v_inv;
  elsif v_inv.status = 'pending' then
    return jsonb_build_object('invite_id', v_inv.id, 'status', 'already_pending');
  else
    update public.group_invites set status = 'pending', inviter_id = v_uid, created_at = now(), responded_at = null where id = v_inv.id returning * into v_inv;
  end if;
  select coalesce(nullif(u.display_name, ''), u.first_name, 'Someone') into v_name from public.users u where u.id = v_uid;
  insert into public.notifications (user_id, type, title, body, data, read)
  values (p_invitee_id, 'group_invite', 'Group invite', coalesce(v_name, 'Someone') || ' invited you to join "' || g.name || '"',
          jsonb_build_object('groupId', g.id, 'inviterId', v_uid, 'inviteId', v_inv.id), false);
  return jsonb_build_object('invite_id', v_inv.id, 'status', 'pending');
end $function$
;;
CREATE OR REPLACE FUNCTION public.respond_to_group_invite(p_invite_id uuid, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := (select auth.uid());
  inv public.group_invites; g public.groups; v_count integer;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into inv from public.group_invites i where i.id = p_invite_id and i.invitee_id = v_uid and i.status = 'pending' for update;
  if inv.id is null then raise exception 'Invite not found or already answered.'; end if;
  if not p_accept then
    update public.group_invites set status = 'declined', responded_at = now() where id = inv.id;
    return jsonb_build_object('group_id', inv.group_id, 'accepted', false);
  end if;
  select * into g from public.groups x where x.id = inv.group_id for update;
  if g.id is null or coalesce(g.is_archived, false) then raise exception 'This group is no longer available.'; end if;
  -- NEW: already an active member (e.g. someone invited the admin, or a self-invite): close the invite, change NOTHING else.
  if exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = v_uid and m.status = 'active') then
    update public.group_invites set status = 'accepted', responded_at = now() where id = inv.id;
    return jsonb_build_object('group_id', g.id, 'accepted', true, 'already_member', true);
  end if;
  select count(*) into v_count from public.group_members m where m.group_id = g.id and m.status = 'active';
  if v_count >= coalesce(g.max_members, 4) then
    raise exception 'This group is full (% member limit).', coalesce(g.max_members, 4);
  end if;
  insert into public.group_members (group_id, user_id, role, status) values (g.id, v_uid, 'member', 'active')
  on conflict (group_id, user_id) do update set status = 'active', role = 'member', joined_at = now()
    where public.group_members.status <> 'active';
  update public.group_invites set status = 'accepted', responded_at = now() where id = inv.id;
  return jsonb_build_object('group_id', g.id, 'accepted', true);
end $function$
;;
drop function if exists private.gi_send_invite(uuid, uuid, uuid, uuid);
drop function if exists private.renter_dm_match(uuid, uuid);
-- invite rows / chat cards (messages.message_type = 'group_invite') created by this batch stay; old clients show the text.
