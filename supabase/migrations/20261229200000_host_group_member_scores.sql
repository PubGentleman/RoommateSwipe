-- Per-member scores on the host group detail page (host Groups swipe deck -> View group).
-- Additive only: two new private helpers + one public RPC. Nothing existing is altered.
-- Scores are display-only and never feed ranking.
--
-- Returns one row per active renter member of the group: (user_id, score, kind).
-- kind 'pi'          : the listing is a live-in host listing (private.hgs_is_live_in, fails closed:
--                      NULL / unknown host_type => listing_fit). score = Pi Match between the host's
--                      own profile and that member (private.hgs_pi_pair). NULL when the host or the
--                      member has answered fewer than 12 of the 24 Pi Matchmaker questions.
-- kind 'listing_fit' : every other listing. Uses ONLY that member's own budget vs the listing's rent
--                      per person, that member's own move-in vs availability, and that member's own
--                      preferred areas vs the listing area. The rooms factor is group-level and is
--                      left out. NULL when fewer than 2 of the 3 factors are known.
-- No gender, age, birthday, zodiac, occupation or other protected trait is read or returned.
--
-- listing_id: a listing the caller owns -> score against that listing.
--             null ("All my listings") -> the same listing public.host_group_scores picks for the
--             group (best group score), so the member pills line up with the group badge. If the
--             group has no badge, the first active listing (by id) that yields any member score.

begin;

-- Per-member Listing fit (no rooms factor).
create or replace function private.hgs_member_listing_fit(p_member uuid, p_group uuid, p_listing uuid)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare
  l public.listings;
  g public.groups;
  p public.profiles;
  u public.users;
  rooms int;
  per_person numeric;
  bmax numeric; b_nolimit boolean;
  mv date;
  areas text[];
  s_budget numeric; s_move numeric; s_area numeric;
  known int := 0; total numeric := 0;
  over_by numeric; late int; avail date;
  hood text;
begin
  select * into l from public.listings where id = p_listing;
  select * into g from public.groups where id = p_group;
  if l.id is null or g.id is null then return null; end if;
  select * into u from public.users where id = p_member;
  select * into p from public.profiles where user_id = p_member order by created_at nulls last limit 1;

  -- member's own budget vs rent per person (same rent-per-person rule as private.hgs_listing_fit)
  bmax := coalesce(p.budget_per_person_max, p.budget_max);
  b_nolimit := coalesce(p.budget_no_limit, false);
  rooms := coalesce(nullif(l.rooms_available, 0), nullif(l.open_rooms_count, 0), nullif(l.bedrooms, 0));
  if lower(coalesce(l.room_type, '')) in ('room', 'private', 'private_room', 'shared', 'shared_room') then
    per_person := coalesce(nullif(l.rooms_from_rent, 0), nullif(l.rent, 0), nullif(l.price, 0));
  else
    per_person := coalesce(nullif(l.rent, 0), nullif(l.price, 0))::numeric / greatest(coalesce(rooms, 1), 1);
  end if;
  if per_person is not null and per_person > 0 then
    if b_nolimit and bmax is null then s_budget := 1;
    elsif bmax is not null and bmax > 0 then
      over_by := (per_person - bmax) / bmax;
      s_budget := case when over_by <= 0 then 1 when over_by <= 0.05 then 0.7 when over_by <= 0.1 then 0.45 when over_by <= 0.2 then 0.2 else 0 end;
    end if;
  end if;

  -- member's own move-in vs availability (same curve as private.hgs_listing_fit)
  mv := p.move_in_date;
  if mv is not null then
    avail := coalesce(l.rooms_next_available, l.available_date);
    if avail is null or avail < current_date then avail := current_date; end if;
    late := avail - mv;
    if abs(late) <= 14 then s_move := 1;
    elsif late > 0 then s_move := case when late <= 30 then 0.6 when late <= 60 then 0.3 else 0.1 end;
    elsif -late <= 30 then s_move := 1;
    else s_move := case when -late <= 60 then 0.75 when -late <= 90 then 0.5 else 0.3 end;
    end if;
  end if;

  -- member's own preferred areas vs listing area (same rule as private.hgs_listing_fit)
  select array_agg(distinct lower(btrim(x))) into areas
    from unnest(coalesce(p.preferred_neighborhoods, '{}'::text[]) || coalesce(u.preferred_neighborhoods, '{}'::text[])) x
   where btrim(coalesce(x, '')) <> '';
  hood := lower(btrim(coalesce(l.neighborhood, '')));
  if hood <> '' and coalesce(array_length(areas, 1), 0) > 0 then
    if exists (select 1 from unnest(areas) x where x = hood or x like '%' || hood || '%' or hood like '%' || x || '%') then s_area := 1;
    else s_area := 0.2; end if;
  elsif coalesce(array_length(areas, 1), 0) = 0 and nullif(btrim(coalesce(g.city, '')), '') is not null and nullif(btrim(coalesce(l.city, '')), '') is not null then
    s_area := case when lower(btrim(g.city)) = lower(btrim(l.city))
                    or (lower(btrim(g.city)) in ('new york', 'nyc', 'new york city') and lower(btrim(l.city)) in ('new york', 'nyc', 'new york city', 'brooklyn', 'queens', 'bronx', 'manhattan', 'staten island'))
                   then 0.6 else 0.2 end;
  end if;

  if s_budget is not null then known := known + 1; total := total + s_budget; end if;
  if s_move is not null then known := known + 1; total := total + s_move; end if;
  if s_area is not null then known := known + 1; total := total + s_area; end if;
  if known < 2 then return null; end if;
  return round(total * 100 / known);
end $$;

-- Pi Match between the host and one member. NULL when either side has < 12 answers.
create or replace function private.hgs_pi_member(p_host uuid, p_member uuid)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare
  h jsonb := private.hgs_lifestyle(p_host);
  mp jsonb;
begin
  if coalesce((h->>'answered')::int, 0) < 12 then return null; end if;
  mp := private.hgs_lifestyle(p_member);
  if coalesce((mp->>'answered')::int, 0) < 12 then return null; end if;
  return private.hgs_pi_pair(h, mp);
end $$;

create or replace function public.host_group_member_scores(group_id uuid, listing_id uuid default null)
returns table(user_id uuid, score integer, kind text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_group uuid := $1;
  v_listing uuid;
begin
  perform private.hgs_guard($2);
  if v_group is null then return; end if;
  if not exists (
    select 1 from public.groups g
     where g.id = v_group
       and coalesce(g.is_discoverable, false)
       and not coalesce(g.is_archived, false)
       and coalesce(g.type, 'roommate') = 'roommate'
       and not private.group_has_block_with(g.id, v_uid)
  ) then
    return;
  end if;

  if $2 is not null then
    v_listing := $2;
  else
    select s.listing_id into v_listing from public.host_group_scores(null) s where s.group_id = v_group;
    if v_listing is null then
      select l.id into v_listing
        from public.listings l
       where l.host_id = v_uid
         and not coalesce(l.is_archived, false) and not coalesce(l.is_rented, false) and l.rented_date is null
         and not coalesce(l.is_paused, false) and l.is_active is not false
         and exists (
           select 1 from public.group_members gm join public.users mu on mu.id = gm.user_id
            where gm.group_id = v_group and gm.status = 'active' and not coalesce(gm.is_host, false)
              and gm.user_id <> v_uid
              and not coalesce(mu.is_deleted, false) and not coalesce(mu.account_restricted, false)
              and (case when private.hgs_is_live_in(l.host_lives_in, l.room_type, (select hu.host_type from public.users hu where hu.id = l.host_id))
                        then private.hgs_pi_member(v_uid, gm.user_id)
                        else private.hgs_member_listing_fit(gm.user_id, v_group, l.id) end) is not null)
       order by l.id
       limit 1;
    end if;
    if v_listing is null then
      select l.id into v_listing
        from public.listings l
       where l.host_id = v_uid
         and not coalesce(l.is_archived, false) and not coalesce(l.is_rented, false) and l.rented_date is null
         and not coalesce(l.is_paused, false) and l.is_active is not false
       order by l.id
       limit 1;
    end if;
  end if;
  if v_listing is null then return; end if;

  return query
  with li as (
    select private.hgs_is_live_in(l.host_lives_in, l.room_type, (select hu.host_type from public.users hu where hu.id = l.host_id)) as live_in
      from public.listings l where l.id = v_listing and l.host_id = v_uid
  ),
  mem as (
    select distinct gm.user_id as uid
      from public.group_members gm join public.users mu on mu.id = gm.user_id
     where gm.group_id = v_group and gm.status = 'active' and not coalesce(gm.is_host, false)
       and gm.user_id <> v_uid
       and not coalesce(mu.is_deleted, false) and not coalesce(mu.account_restricted, false)
  )
  select m.uid,
         (case when li.live_in then private.hgs_pi_member(v_uid, m.uid)
               else private.hgs_member_listing_fit(m.uid, v_group, v_listing) end)::int as sc,
         case when li.live_in then 'pi' else 'listing_fit' end
    from mem m cross join li
   order by m.uid;
end $$;

revoke all on function public.host_group_member_scores(uuid, uuid) from public, anon;
grant execute on function public.host_group_member_scores(uuid, uuid) to authenticated, service_role;
revoke all on function private.hgs_member_listing_fit(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function private.hgs_pi_member(uuid, uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
