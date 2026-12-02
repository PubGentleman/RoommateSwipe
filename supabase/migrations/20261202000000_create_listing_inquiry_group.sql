-- Listing inquiry groups: one server function replaces the client's direct groups + group_members inserts
-- (direct member inserts are revoked since 20261201230000).
-- Additive: one new SECURITY DEFINER function. Rollback: drop function public.create_listing_inquiry_group(uuid, uuid, text);

create or replace function public.create_listing_inquiry_group(
  p_listing_id uuid,
  p_source_group_id uuid default null,
  p_group_name text default null
) returns public.groups
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  l public.listings;
  sg public.groups;
  ex public.groups;
  g public.groups;
  v_host uuid;
  v_host_type text;
  v_is_host boolean;
  v_name text;
  v_count integer;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.users u where u.id = v_uid and coalesce(u.is_deleted, false) = false) then
    raise exception 'Finish setting up your account first.';
  end if;

  select * into l from public.listings x where x.id = p_listing_id;
  if l.id is null or coalesce(l.is_active, true) = false then
    raise exception 'This listing is not available.';
  end if;
  v_host := coalesce(l.assigned_agent_id, l.host_id);
  if v_host is null then raise exception 'This listing has no host yet.'; end if;
  select case when l.assigned_agent_id is not null then 'agent'
              when u.host_type in ('individual', 'company', 'agent') then u.host_type
              else 'individual' end
    into v_host_type from public.users u where u.id = v_host;
  v_host_type := coalesce(v_host_type, 'individual');
  v_is_host := v_uid = v_host or v_uid = l.host_id;

  if p_source_group_id is not null then
    select * into sg from public.groups x where x.id = p_source_group_id;
    if sg.id is null or coalesce(sg.is_archived, false) or sg.type = 'listing_inquiry' then
      raise exception 'That group is not available.';
    end if;
    if v_is_host then
      -- A host can only contact groups that opted in to being found by hosts.
      if not (coalesce(sg.is_discoverable, false) and coalesce(sg.is_visible_to_hosts, true)) then
        raise exception 'That group is not open to hosts.';
      end if;
    elsif not public.is_group_member(p_source_group_id) then
      raise exception 'You can only inquire as a group you belong to.';
    end if;
  elsif v_is_host then
    raise exception 'Pick a renter group to contact.';
  end if;

  -- One open inquiry per listing and source group (or per renter when no source group).
  select * into ex from public.groups x
   where x.type = 'listing_inquiry' and x.listing_id = p_listing_id and coalesce(x.is_archived, false) = false
     and ((p_source_group_id is not null and x.source_group_id = p_source_group_id)
          or (p_source_group_id is null and x.source_group_id is null and x.created_by = v_uid))
   order by x.created_at limit 1;
  if ex.id is not null then return ex; end if;

  v_name := left(coalesce(nullif(btrim(coalesce(p_group_name, '')), ''), 'Inquiry — ' || coalesce(l.title, l.address, 'listing')), 100);

  insert into public.groups (name, type, listing_id, host_id, host_type, listing_address, source_group_id,
                             created_by, is_archived, max_members)
  values (v_name, 'listing_inquiry', l.id, v_host, v_host_type, l.address, p_source_group_id,
          v_uid, false, 4)
  returning * into g;

  if p_source_group_id is not null then
    insert into public.group_members (group_id, user_id, role, status)
    select g.id, m.user_id, 'member', 'active' from public.group_members m
     where m.group_id = p_source_group_id and m.status = 'active' and m.user_id <> v_host
    on conflict do nothing;
  else
    insert into public.group_members (group_id, user_id, role, status) values (g.id, v_uid, 'member', 'active')
    on conflict do nothing;
  end if;
  insert into public.group_members (group_id, user_id, role, status, is_host) values (g.id, v_host, 'member', 'active', true)
  on conflict do nothing;
  if v_is_host and v_uid <> v_host then
    insert into public.group_members (group_id, user_id, role, status, is_host) values (g.id, v_uid, 'member', 'active', true)
    on conflict do nothing;
  end if;

  select count(*) into v_count from public.group_members m where m.group_id = g.id and m.status = 'active';
  update public.groups set max_members = greatest(4, v_count) where id = g.id returning * into g;
  return g;
end $$;

revoke all on function public.create_listing_inquiry_group(uuid, uuid, text) from public, anon;
grant execute on function public.create_listing_inquiry_group(uuid, uuid, text) to authenticated;
