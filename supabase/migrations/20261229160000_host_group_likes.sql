-- Host likes on renter groups. Additive. Apply only after approval.
-- Rollback instructions are at the end of this file.
--
-- Group liked listing rule:
-- A group liked a specific listing when at least one active renter member voted
-- 'yes' for that exact listing in public.group_apartment_votes, and the number
-- of active renter members voting 'yes' is greater than those voting 'no'.
-- This is the group's existing Shortlist rule (Yes votes from group chat cards,
-- the save-to-group sheet, and Share all my likes), with a veto when No votes
-- equal or exceed Yes votes. Maybe votes and missing votes are neutral.
-- Only active members count; the host and group-host rows never count.
-- Private saved_listings, algorithmic group_listing_matches, and individual
-- interest_cards are not group decisions and are not used.

begin;

-- Mutual matches always create an invite to apply, whether the host or the group
-- acts first. These invites never consume the host's invite quota, during beta
-- or afterwards. Manual invites keep their existing quota rules.
alter table public.host_group_invites
  add column is_mutual_match boolean not null default false;

create or replace function private.host_invites_used_month(p_host uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  SELECT (SELECT count(*) FROM public.host_invites i WHERE i.host_id = p_host AND i.created_at >= private.invite_month_start())::int
       + (SELECT count(*) FROM public.host_group_invites i WHERE i.host_id = p_host AND i.created_at >= private.invite_month_start()
            AND NOT i.is_mutual_match)::int;
$$;

create table public.host_group_likes (
  host_id uuid not null references public.users(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  mutual_at timestamptz null,
  constraint host_group_likes_host_group_listing_key unique (host_id, group_id, listing_id)
);

create index host_group_likes_group_listing_idx on public.host_group_likes (group_id, listing_id);
create index host_group_likes_listing_idx on public.host_group_likes (listing_id);

alter table public.host_group_likes enable row level security;
revoke all on table public.host_group_likes from public, anon, authenticated, service_role;
grant select, delete on table public.host_group_likes to authenticated;
grant insert (host_id, group_id, listing_id) on table public.host_group_likes to authenticated;

create policy host_group_likes_select_own on public.host_group_likes
  for select to authenticated using (host_id = (select auth.uid()));

create policy host_group_likes_insert_own on public.host_group_likes
  for insert to authenticated
  with check (
    host_id = (select auth.uid())
    and exists (select 1 from public.listings l
      where l.id = host_group_likes.listing_id and l.host_id = (select auth.uid()))
  );

create policy host_group_likes_delete_own on public.host_group_likes
  for delete to authenticated using (host_id = (select auth.uid()));
create function private.host_group_liked_listing(p_group_id uuid, p_listing_id uuid, p_host_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) filter (where v.vote = 'yes') > 0
     and count(*) filter (where v.vote = 'yes') > count(*) filter (where v.vote = 'no')
    from public.group_apartment_votes v
   where v.group_id = p_group_id
     and v.listing_id = p_listing_id
     and v.user_id <> p_host_id
     and exists (
       select 1
         from public.group_members m
         join public.users u on u.id = m.user_id
        where m.group_id = v.group_id
          and m.user_id = v.user_id
          and m.status = 'active'
          and not coalesce(m.is_host, false)
          and not coalesce(u.is_deleted, false)
          and not coalesce(u.account_restricted, false)
     );
$$;

create function private.host_group_is_available(p_group_id uuid, p_host_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.groups g
     where g.id = p_group_id
       and coalesce(g.is_discoverable, false)
       and coalesce(g.is_visible_to_hosts, true)
       and not coalesce(g.is_archived, false)
       and coalesce(g.type, 'roommate') <> 'listing_inquiry'
       and not private.is_restricted(g.created_by)
       and private.group_visible_member_count(g.id) > 0
       and not private.group_has_block_with(g.id, p_host_id)
       and not exists (
         select 1 from public.group_members m
          where m.group_id = g.id and m.user_id = p_host_id and m.status = 'active'
       )
  );
$$;

-- Internal sender shared by the host RPC and the renter vote trigger.
-- The existing host_group_invites notification trigger delivers the invite.
create function private.send_mutual_host_group_invite(p_host_id uuid, p_group_id uuid, p_listing_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.host_group_invites;
begin
  if not exists (
    select 1
      from public.host_group_likes h
      join public.listings l on l.id = h.listing_id and l.host_id = h.host_id
      join public.users u on u.id = h.host_id
     where h.host_id = p_host_id and h.group_id = p_group_id and h.listing_id = p_listing_id
       and u.role = 'host' and not coalesce(u.is_deleted, false)
       and not private.is_restricted(p_host_id)
       and coalesce(l.is_active, false) and not coalesce(l.is_paused, false)
       and not coalesce(l.is_rented, false) and not coalesce(l.is_archived, false)
  ) or not private.host_group_is_available(p_group_id, p_host_id)
    or not private.host_group_liked_listing(p_group_id, p_listing_id, p_host_id) then
    raise exception 'A mutual like is required to send this invite.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('invite:' || p_host_id::text));
  perform private.expire_host_group_invites();

  select * into v_existing
    from public.host_group_invites i
   where i.group_id = p_group_id and i.listing_id = p_listing_id
     and i.status in ('pending', 'accepted')
   order by i.created_at desc
   limit 1;
  if found then
    if v_existing.host_id <> p_host_id then
      raise exception 'Another host already has an invite for this group and listing.' using errcode = '23505';
    end if;
    return true;
  end if;

  insert into public.host_group_invites (host_id, group_id, listing_id, note, is_mutual_match)
  values (p_host_id, p_group_id, p_listing_id, null, true);
  return true;
end;
$$;

create function private.complete_host_group_match(p_host_id uuid, p_group_id uuid, p_listing_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_like public.host_group_likes;
  v_member record;
  v_match uuid;
  v_host_name text;
  v_group_name text;
  v_invited boolean := false;
  v_contacted integer := 0;
begin
  perform pg_advisory_xact_lock(hashtext('host_group_like:' || p_group_id::text || ':' || p_listing_id::text));

  select * into v_like from public.host_group_likes h
   where h.host_id = p_host_id and h.group_id = p_group_id and h.listing_id = p_listing_id
   for update;
  if not found then
    return jsonb_build_object('mutual', false, 'invite_sent', false);
  end if;

  if not private.host_group_liked_listing(p_group_id, p_listing_id, p_host_id) then
    return jsonb_build_object('mutual', false, 'invite_sent', false);
  end if;

  if v_like.mutual_at is not null then
    select exists (
      select 1 from public.host_group_invites i
       where i.host_id = p_host_id and i.group_id = p_group_id and i.listing_id = p_listing_id
         and i.status in ('pending', 'accepted')
    ) into v_invited;
    return jsonb_build_object('mutual', true, 'invite_sent', v_invited);
  end if;

  select coalesce(nullif(btrim(u.display_name), ''), nullif(btrim(u.first_name), ''), 'someone')
    into v_host_name from public.users u where u.id = p_host_id;
  select coalesce(nullif(btrim(g.name), ''), 'the group') into v_group_name
    from public.groups g where g.id = p_group_id;

  for v_member in
    select distinct u.id
      from public.group_members m
      join public.users u on u.id = m.user_id
     where m.group_id = p_group_id
       and m.status = 'active'
       and not coalesce(m.is_host, false)
       and u.id <> p_host_id
       and not coalesce(u.is_deleted, false)
       and not coalesce(u.account_restricted, false)
       and not exists (
         select 1 from public.renter_invite_preferences p
          where p.user_id = u.id and p.allow_invites = false
       )
  loop
    v_match := null;
    select m.id into v_match
      from public.matches m
     where (m.user_id_1 = p_host_id and m.user_id_2 = v_member.id)
        or (m.user_id_1 = v_member.id and m.user_id_2 = p_host_id)
     limit 1;

    if v_match is null then
      insert into public.matches (id, user_id_1, user_id_2, match_type, status, listing_id)
      values (gen_random_uuid(), least(p_host_id, v_member.id), greatest(p_host_id, v_member.id), 'mutual', 'matched', p_listing_id)
      on conflict (user_id_1, user_id_2) do nothing
      returning id into v_match;
      if v_match is null then
        select m.id into v_match from public.matches m
         where m.user_id_1 = least(p_host_id, v_member.id) and m.user_id_2 = greatest(p_host_id, v_member.id);
      end if;
    else
      if exists (select 1 from public.matches m where m.id = v_match and m.status = 'rejected') then
        continue;
      end if;
      update public.matches m
         set status = 'matched',
             match_type = case when m.match_type = 'cold' then 'mutual' else m.match_type end,
             listing_id = coalesce(m.listing_id, p_listing_id)
       where m.id = v_match;
    end if;

    v_contacted := v_contacted + 1;
    insert into public.notifications (user_id, type, title, body, data)
    values (
      v_member.id, 'match', 'New Match!',
      'You matched with ' || coalesce(v_host_name, 'someone') || '!',
      jsonb_build_object('match_id', v_match, 'other_user_id', p_host_id,
                         'other_user_name', coalesce(v_host_name, 'someone'),
                         'listing_id', p_listing_id, 'group_id', p_group_id)
    );
  end loop;

  if v_contacted = 0 then
    return jsonb_build_object('mutual', false, 'invite_sent', false);
  end if;

  insert into public.notifications (user_id, type, title, body, data)
  values (
    p_host_id, 'match', 'New Match!',
    'You matched with ' || v_group_name || '!',
    jsonb_build_object('listing_id', p_listing_id, 'group_id', p_group_id)
  );

  update public.host_group_likes h set mutual_at = now()
   where h.host_id = p_host_id and h.group_id = p_group_id and h.listing_id = p_listing_id;

  -- Always send the invite on a mutual match. Any failure rolls back this match.
  v_invited := private.send_mutual_host_group_invite(p_host_id, p_group_id, p_listing_id);

  return jsonb_build_object('mutual', true, 'invite_sent', v_invited);
end;
$$;
create function public.host_like_group(group_id uuid, listing_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_group uuid := $1;
  v_listing uuid := $2;
begin
  if v_uid is null then
    raise exception 'Please sign in.' using errcode = '42501';
  end if;
  if v_group is null or v_listing is null then
    raise exception 'Choose a group and a listing.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.users u
     where u.id = v_uid and u.role = 'host' and not coalesce(u.is_deleted, false)
  ) or private.is_restricted(v_uid) then
    raise exception 'Only hosts can like groups.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.listings l
     where l.id = v_listing and l.host_id = v_uid
       and coalesce(l.is_active, false)
       and not coalesce(l.is_paused, false)
       and not coalesce(l.is_rented, false)
       and not coalesce(l.is_archived, false)
  ) then
    raise exception 'Pick one of your active listings.' using errcode = '42501';
  end if;
  if not private.host_group_is_available(v_group, v_uid) then
    raise exception 'This group is not open to hosts.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('host_group_like:' || v_group::text || ':' || v_listing::text));

  insert into public.host_group_likes (host_id, group_id, listing_id)
  values (v_uid, v_group, v_listing)
  on conflict on constraint host_group_likes_host_group_listing_key do nothing;

  return private.complete_host_group_match(v_uid, v_group, v_listing);
end;
$$;

-- Host's likes and the group/listing pairs where a visible group liked one of the host's listings.
-- Never returns individual members' votes.
create function public.host_group_likes_state()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  r record;
  v_likes jsonb;
  v_pairs jsonb;
begin
  if v_uid is null then
    raise exception 'Please sign in.' using errcode = '42501';
  end if;

  if exists (select 1 from public.users u where u.id = v_uid and u.role = 'host' and not coalesce(u.is_deleted, false))
     and not private.is_restricted(v_uid) then
    for r in
      select h.group_id, h.listing_id
        from public.host_group_likes h
        join public.listings l on l.id = h.listing_id and l.host_id = v_uid
       where h.host_id = v_uid and h.mutual_at is null
         and coalesce(l.is_active, false) and not coalesce(l.is_paused, false)
         and not coalesce(l.is_rented, false) and not coalesce(l.is_archived, false)
    loop
      if private.host_group_is_available(r.group_id, v_uid)
         and private.host_group_liked_listing(r.group_id, r.listing_id, v_uid) then
        perform private.complete_host_group_match(v_uid, r.group_id, r.listing_id);
      end if;
    end loop;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'group_id', h.group_id, 'listing_id', h.listing_id, 'created_at', h.created_at,
           'mutual', h.mutual_at is not null
         ) order by h.created_at desc), '[]'::jsonb)
    into v_likes
    from public.host_group_likes h
   where h.host_id = v_uid;

  select coalesce(jsonb_agg(jsonb_build_object('group_id', p.group_id, 'listing_id', p.listing_id)), '[]'::jsonb)
    into v_pairs
    from (
      select distinct v.group_id, v.listing_id
        from public.group_apartment_votes v
        join public.listings l on l.id = v.listing_id and l.host_id = v_uid
       where private.host_group_liked_listing(v.group_id, v.listing_id, v_uid)
         and private.host_group_is_available(v.group_id, v_uid)
    ) p;

  return jsonb_build_object('likes', v_likes, 'group_liked', v_pairs);
end;
$$;

-- If the host liked first, complete the match when the group later votes.
create function private.host_group_likes_on_vote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select h.host_id
      from public.host_group_likes h
      join public.listings l on l.id = h.listing_id and l.host_id = h.host_id
      join public.users u on u.id = h.host_id
     where h.group_id = new.group_id and h.listing_id = new.listing_id
       and h.mutual_at is null
       and u.role = 'host' and not coalesce(u.is_deleted, false)
       and not private.is_restricted(h.host_id)
       and coalesce(l.is_active, false) and not coalesce(l.is_paused, false)
       and not coalesce(l.is_rented, false) and not coalesce(l.is_archived, false)
  loop
    -- Save the vote, match, and invite atomically.
    if private.host_group_is_available(new.group_id, r.host_id) then
      perform private.complete_host_group_match(r.host_id, new.group_id, new.listing_id);
    end if;
  end loop;
  return new;
end;
$$;

create trigger host_group_likes_on_vote
after insert or update on public.group_apartment_votes
for each row execute function private.host_group_likes_on_vote();

-- Advertise availability through an existing endpoint so clients do not call
-- missing endpoints (and log 404s) before this migration is applied.
create or replace function public.get_public_feature_flags()
returns table(key text, value boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    k.key,
    case
      when k.key = 'host_group_likes_enabled' then
        to_regclass('public.host_group_likes') is not null
        and to_regprocedure('public.host_like_group(uuid,uuid)') is not null
        and to_regprocedure('public.host_group_likes_state()') is not null
      else coalesce(
        (
          select case
            when f.value_type = 'boolean' and pg_catalog.jsonb_typeof(f.value) = 'boolean'
              then (f.value = 'true'::jsonb)
            else false
          end
          from public.app_feature_flags f
          where f.key = k.key
        ),
        false
      )
    end
  from (values ('paywall_enabled'), ('paid_boosts_enabled'), ('paid_addons_enabled'), ('host_group_likes_enabled')) as k(key)
  order by k.key;
$$;

revoke all on function private.host_group_liked_listing(uuid, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function private.host_group_is_available(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function private.complete_host_group_match(uuid, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function private.send_mutual_host_group_invite(uuid, uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function private.host_group_likes_on_vote() from public, anon, authenticated, service_role;

revoke all on function public.host_like_group(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.host_group_likes_state() from public, anon, authenticated, service_role;
grant execute on function public.host_like_group(uuid, uuid) to authenticated;
grant execute on function public.host_group_likes_state() to authenticated;

notify pgrst, 'reload schema';

commit;

-- ROLLBACK (retains matches, invites and notifications already created):
-- begin;
-- drop trigger if exists host_group_likes_on_vote on public.group_apartment_votes;
-- drop function if exists private.host_group_likes_on_vote();
-- drop function if exists public.host_like_group(uuid, uuid);
-- drop function if exists public.host_group_likes_state();
-- drop function if exists private.complete_host_group_match(uuid, uuid, uuid);
-- drop function if exists private.host_group_is_available(uuid, uuid);
-- drop function if exists private.host_group_liked_listing(uuid, uuid, uuid);
-- drop table if exists public.host_group_likes;
-- drop function if exists private.send_mutual_host_group_invite(uuid, uuid, uuid);
-- CREATE OR REPLACE FUNCTION private.host_invites_used_month(p_host uuid)
--  RETURNS integer
--  LANGUAGE sql
--  STABLE SECURITY DEFINER
--  SET search_path TO ''
-- AS $function$
--   SELECT (SELECT count(*) FROM public.host_invites i WHERE i.host_id = p_host AND i.created_at >= private.invite_month_start())::int
--        + (SELECT count(*) FROM public.host_group_invites i WHERE i.host_id = p_host AND i.created_at >= private.invite_month_start())::int;
-- $function$;
-- alter table public.host_group_invites drop column if exists is_mutual_match;
-- create or replace function public.get_public_feature_flags()
-- returns table(key text, value boolean)
-- language sql stable security definer set search_path = ''
-- as $rollback$
--   select k.key, coalesce(
--     (select case when f.value_type = 'boolean' and pg_catalog.jsonb_typeof(f.value) = 'boolean'
--                  then (f.value = 'true'::jsonb) else false end
--        from public.app_feature_flags f where f.key = k.key), false)
--   from (values ('paywall_enabled'), ('paid_boosts_enabled'), ('paid_addons_enabled')) as k(key)
--   order by k.key;
-- $rollback$;
-- notify pgrst, 'reload schema';
-- commit;
