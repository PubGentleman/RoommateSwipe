-- Groups for the private beta (create / join with invite code / leave / likes), on the live schema.
-- Live tables were empty (groups 0, group_members 0, group_invites 0) when this was applied.
--
-- 1. Additive: groups.is_visible_to_hosts, group_invite_codes (codes never readable through the API),
--    group_likes, helper functions, SECURITY DEFINER RPCs (create_group, join_group_by_code,
--    join_open_group, manage_group_invite_code, respond_to_group_invite, leave_group,
--    promote_group_member, remove_group_member).
-- 2. Tightening (previously any signed-in user could insert THEMSELVES into ANY group as 'admin',
--    promote themselves via UPDATE, and read every group and every membership):
--      * group_members: no direct INSERT (RPCs only); UPDATE limited to personal columns;
--        SELECT limited to own rows, groups you belong to, open (discoverable) groups.
--      * groups: SELECT limited to creator, members, open groups, host/agent owner.
-- Rollback: /home/box/shared/roommateswipe/p0-fixes-backup/rollback_20261201230000_groups_beta_core.sql

alter table public.groups add column if not exists is_visible_to_hosts boolean not null default true;

-- helpers (SECURITY DEFINER so policies never recurse) -----------------------------------------
create or replace function public.is_group_member(p_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members m
                 where m.group_id = p_group and m.user_id = (select auth.uid()) and m.status = 'active')
$$;
create or replace function public.is_group_admin(p_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members m
                 where m.group_id = p_group and m.user_id = (select auth.uid()) and m.status = 'active' and m.role = 'admin')
$$;

-- invite codes: stored apart from groups so other members/users can never read them ------------
create table if not exists public.group_invite_codes (
  group_id   uuid primary key references public.groups(id) on delete cascade,
  code       text not null unique,
  enabled    boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.group_invite_codes enable row level security;
revoke all on public.group_invite_codes from anon, authenticated;

-- group likes (a renter likes an open group; the group admin can like back / dismiss) ----------
create table if not exists public.group_likes (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid not null references public.groups(id) on delete cascade,
  user_id          uuid not null references public.users(id) on delete cascade,
  admin_liked_back boolean not null default false,
  liked_back_at    timestamptz,
  dismissed        boolean not null default false,
  created_at       timestamptz not null default now(),
  unique (group_id, user_id)
);
create index if not exists idx_group_likes_group on public.group_likes (group_id);
alter table public.group_likes enable row level security;
revoke all on public.group_likes from anon;
revoke all on public.group_likes from authenticated;
grant select, insert, delete on public.group_likes to authenticated;
grant update (admin_liked_back, liked_back_at, dismissed) on public.group_likes to authenticated;
create policy group_likes_insert_own on public.group_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and admin_liked_back = false and dismissed = false
              and exists (select 1 from public.groups g where g.id = group_id and coalesce(g.is_discoverable, false)
                          and coalesce(g.is_archived, false) = false)
              and not public.is_group_member(group_id));
create policy group_likes_select_own_or_admin on public.group_likes for select to authenticated
  using (user_id = (select auth.uid()) or public.is_group_admin(group_id));
create policy group_likes_update_admin on public.group_likes for update to authenticated
  using (public.is_group_admin(group_id)) with check (public.is_group_admin(group_id));
create policy group_likes_delete_own on public.group_likes for delete to authenticated
  using (user_id = (select auth.uid()));

-- RLS tightening: group_members -----------------------------------------------------------------
drop policy if exists "Group members visible to authenticated" on public.group_members;
drop policy if exists "Users can join groups" on public.group_members;
drop policy if exists "Users can update own membership" on public.group_members;
revoke insert on public.group_members from anon, authenticated;
revoke update on public.group_members from anon, authenticated;
grant update (muted, nickname, last_read_message_id, is_couple, partner_user_id) on public.group_members to authenticated;
create policy group_members_select_visible on public.group_members for select to authenticated
  using (user_id = (select auth.uid())
         or public.is_group_member(group_id)
         or exists (select 1 from public.groups g where g.id = group_id
                    and (coalesce(g.is_discoverable, false) or g.host_id = (select auth.uid()) or g.created_by_agent = (select auth.uid()))));
create policy group_members_update_own_personal on public.group_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- (existing "Users can leave groups" DELETE policy stays)

-- RLS tightening: groups ------------------------------------------------------------------------
drop policy if exists "Groups visible to authenticated users" on public.groups;
create policy groups_select_owner_member_open on public.groups for select to authenticated
  using (created_by = (select auth.uid())
         or public.is_group_member(id)
         or coalesce(is_discoverable, false)
         or host_id = (select auth.uid())
         or created_by_agent = (select auth.uid()));

-- RPCs ------------------------------------------------------------------------------------------
create or replace function public.create_group(
  p_name text,
  p_description text default null,
  p_city text default null,
  p_state text default null,
  p_max_members integer default 4,
  p_budget_min integer default null,
  p_budget_max integer default null,
  p_move_in_date date default null,
  p_photo_url text default null,
  p_is_visible_to_hosts boolean default true
) returns public.groups
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text := btrim(coalesce(p_name, ''));
  g public.groups;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.users u where u.id = v_uid) then
    raise exception 'Finish setting up your account before creating a group.';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 100 then
    raise exception 'Group name must be 1 to 100 characters.';
  end if;
  if p_description is not null and char_length(p_description) > 500 then
    raise exception 'Description must be 500 characters or fewer.';
  end if;
  if coalesce(p_max_members, 4) not between 2 and 6 then
    raise exception 'A group can have 2 to 6 members.';
  end if;
  if (select count(*) from public.groups x where x.created_by = v_uid and coalesce(x.is_archived, false) = false) >= 5 then
    raise exception 'You can have up to 5 active groups.';
  end if;
  insert into public.groups (name, description, city, state, max_members, budget_min, budget_max,
                             move_in_date, photo_url, created_by, type, is_visible_to_hosts)
  values (v_name, nullif(btrim(coalesce(p_description, '')), ''), p_city, p_state, coalesce(p_max_members, 4),
          p_budget_min, p_budget_max, p_move_in_date, p_photo_url, v_uid, 'roommate', coalesce(p_is_visible_to_hosts, true))
  returning * into g;
  insert into public.group_members (group_id, user_id, role, status) values (g.id, v_uid, 'admin', 'active');
  return g;
end $$;

create or replace function public.join_group_by_code(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_gid uuid; v_enabled boolean; g public.groups; v_count integer; v_status text;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if char_length(v_code) < 4 or char_length(v_code) > 32 then
    raise exception 'Invalid invite code. Please check and try again.';
  end if;
  select c.group_id, c.enabled into v_gid, v_enabled from public.group_invite_codes c where c.code = v_code;
  if v_gid is null then raise exception 'Invalid invite code. Please check and try again.'; end if;
  if not v_enabled then raise exception 'This invite link has been disabled.'; end if;
  select * into g from public.groups x where x.id = v_gid for update;
  if g.id is null or coalesce(g.is_archived, false) then raise exception 'This group is no longer available.'; end if;
  select m.status into v_status from public.group_members m where m.group_id = v_gid and m.user_id = v_uid;
  if v_status = 'active' then raise exception 'You are already in this group.'; end if;
  select count(*) into v_count from public.group_members m where m.group_id = v_gid and m.status = 'active';
  if v_count >= coalesce(g.max_members, 4) then
    raise exception 'This group is full (% member limit).', coalesce(g.max_members, 4);
  end if;
  insert into public.group_members (group_id, user_id, role, status) values (v_gid, v_uid, 'member', 'active')
  on conflict (group_id, user_id) do update set status = 'active', role = 'member', joined_at = now();
  return jsonb_build_object('group_id', v_gid, 'group_name', g.name);
end $$;

create or replace function public.join_open_group(p_group_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  g public.groups; v_count integer; v_status text;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into g from public.groups x where x.id = p_group_id for update;
  if g.id is null or coalesce(g.is_archived, false) or not coalesce(g.is_discoverable, false) then
    raise exception 'This group is not open to join. Ask a member for an invite link.';
  end if;
  select m.status into v_status from public.group_members m where m.group_id = g.id and m.user_id = v_uid;
  if v_status = 'active' then raise exception 'You are already in this group.'; end if;
  select count(*) into v_count from public.group_members m where m.group_id = g.id and m.status = 'active';
  if v_count >= coalesce(g.max_members, 4) then
    raise exception 'This group is full (% member limit).', coalesce(g.max_members, 4);
  end if;
  insert into public.group_members (group_id, user_id, role, status) values (g.id, v_uid, 'member', 'active')
  on conflict (group_id, user_id) do update set status = 'active', role = 'member', joined_at = now();
  return jsonb_build_object('group_id', g.id, 'group_name', g.name);
end $$;

create or replace function public.manage_group_invite_code(p_group_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  r public.group_invite_codes;
  v_code text;
  v_try integer := 0;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if not public.is_group_admin(p_group_id) then raise exception 'Only group admins can manage the invite code.'; end if;
  if p_action not in ('get', 'regenerate', 'disable') then raise exception 'Unknown action.'; end if;
  select * into r from public.group_invite_codes c where c.group_id = p_group_id;
  if p_action = 'disable' then
    update public.group_invite_codes set enabled = false, updated_at = now() where group_id = p_group_id;
    return jsonb_build_object('code', null, 'enabled', false);
  end if;
  if p_action = 'get' and r.code is not null and r.enabled then
    return jsonb_build_object('code', r.code, 'enabled', true);
  end if;
  loop
    v_try := v_try + 1;
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
    begin
      insert into public.group_invite_codes (group_id, code, enabled, created_by)
      values (p_group_id, v_code, true, v_uid)
      on conflict (group_id) do update set code = excluded.code, enabled = true, updated_at = now();
      exit;
    exception when unique_violation then
      if v_try >= 5 then raise exception 'Could not create an invite code. Please try again.'; end if;
    end;
  end loop;
  return jsonb_build_object('code', v_code, 'enabled', true);
end $$;

create or replace function public.respond_to_group_invite(p_invite_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
  select count(*) into v_count from public.group_members m where m.group_id = g.id and m.status = 'active';
  if v_count >= coalesce(g.max_members, 4) then
    raise exception 'This group is full (% member limit).', coalesce(g.max_members, 4);
  end if;
  insert into public.group_members (group_id, user_id, role, status) values (g.id, v_uid, 'member', 'active')
  on conflict (group_id, user_id) do update set status = 'active', role = 'member', joined_at = now();
  update public.group_invites set status = 'accepted', responded_at = now() where id = inv.id;
  return jsonb_build_object('group_id', g.id, 'accepted', true);
end $$;

create or replace function public.leave_group(p_group_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select m.role into v_role from public.group_members m where m.group_id = p_group_id and m.user_id = v_uid and m.status = 'active';
  if v_role is null then raise exception 'You are not in this group.'; end if;
  if v_role = 'admin' then
    if exists (select 1 from public.group_members m where m.group_id = p_group_id and m.user_id <> v_uid and m.status = 'active') then
      raise exception 'PROMOTE_REQUIRED';
    end if;
    delete from public.groups where id = p_group_id;
    return 'deleted';
  end if;
  delete from public.group_members where group_id = p_group_id and user_id = v_uid;
  return 'left';
end $$;

create or replace function public.promote_group_member(p_group_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if not public.is_group_admin(p_group_id) then raise exception 'Only admins can promote members.'; end if;
  if p_user_id = v_uid then raise exception 'You are already the admin.'; end if;
  if not exists (select 1 from public.group_members m where m.group_id = p_group_id and m.user_id = p_user_id and m.status = 'active') then
    raise exception 'That person is not an active member of this group.';
  end if;
  update public.group_members set role = 'admin' where group_id = p_group_id and user_id = p_user_id;
  update public.group_members set role = 'member' where group_id = p_group_id and user_id = v_uid;
  update public.groups set created_by = p_user_id where id = p_group_id and created_by = v_uid;
  insert into public.notifications (user_id, type, title, body, data, read)
  values (p_user_id, 'group_promoted', 'You are now a group admin', 'You have been made the admin of a group.',
          jsonb_build_object('group_id', p_group_id), false);
end $$;

create or replace function public.remove_group_member(p_group_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_name text;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if not public.is_group_admin(p_group_id) then raise exception 'Only admins can remove members.'; end if;
  if p_user_id = v_uid then raise exception 'Use Leave Group to remove yourself.'; end if;
  delete from public.group_members where group_id = p_group_id and user_id = p_user_id;
  select name into v_name from public.groups where id = p_group_id;
  insert into public.notifications (user_id, type, title, body, data, read)
  values (p_user_id, 'group_removed', 'Removed from group', 'You were removed from "' || coalesce(v_name, 'a group') || '".',
          jsonb_build_object('group_id', p_group_id), false);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.is_group_member(uuid)', 'public.is_group_admin(uuid)',
    'public.create_group(text,text,text,text,integer,integer,integer,date,text,boolean)',
    'public.join_group_by_code(text)', 'public.join_open_group(uuid)',
    'public.manage_group_invite_code(uuid,text)', 'public.respond_to_group_invite(uuid,boolean)',
    'public.leave_group(uuid)', 'public.promote_group_member(uuid,uuid)', 'public.remove_group_member(uuid,uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
