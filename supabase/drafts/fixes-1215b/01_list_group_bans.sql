-- fixes-1215b 01: let a group admin see who was removed from the group and allow them back.
-- Additive only: one new SECURITY DEFINER function. group_member_bans keeps RLS on with no client policies.
-- remove_group_member already bans + rotates the invite code; unban_group_member (admin-only) already exists.
create or replace function public.list_group_bans(p_group_id uuid)
returns table (user_id uuid, display_name text, banned_at timestamptz)
language plpgsql
stable
security definer
set search_path to ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if not public.is_group_admin(p_group_id) then raise exception 'Only admins can do this.'; end if;
  return query
    select b.user_id, coalesce(nullif(btrim(u.display_name), ''), 'Member')::text, b.banned_at
      from public.group_member_bans b
      left join public.users u on u.id = b.user_id
     where b.group_id = p_group_id
     order by b.banned_at desc
     limit 100;
end $$;

revoke all on function public.list_group_bans(uuid) from public, anon;
grant execute on function public.list_group_bans(uuid) to authenticated;
