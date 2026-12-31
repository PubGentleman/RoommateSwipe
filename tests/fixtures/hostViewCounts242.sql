do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
create schema private;
create table public.users (id uuid primary key, role text, host_type text, host_plan text, agent_plan text);
create table public.analytics_meta (key text primary key, at timestamptz);
alter table public.listings
  add column title text, add column rent integer, add column bedrooms integer, add column city text,
  add column listing_type text, add column is_active boolean default true,
  add column is_paused boolean default false, add column is_rented boolean default false,
  add column rented_date date;
create table public.interest_cards (id uuid primary key default gen_random_uuid(), sender_id uuid, recipient_id uuid, action text, created_at timestamptz default now(), status text, responded_at timestamptz, listing_id uuid);
create table public.apartment_inquiries (id uuid primary key default gen_random_uuid(), listing_id uuid, renter_id uuid, host_id uuid, status text, created_at timestamptz default now(), replied_at timestamptz);
create table public.groups (id uuid primary key default gen_random_uuid(), name text, type text, listing_id uuid, created_by uuid, inquiry_status text, created_at timestamptz default now());
create table public.group_messages (id uuid primary key default gen_random_uuid(), group_id uuid, sender_id uuid, content text, message_type text, created_at timestamptz default now());

create or replace function private.host_analytics_tier(p_uid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
           when u.host_type = 'agent' then
             case when u.agent_plan in ('starter', 'solo') then 'starter' when u.agent_plan in ('pro', 'business') then u.agent_plan else 'free' end
           when u.role = 'host' or u.host_type is not null then
             case when u.host_plan in ('starter', 'pro', 'business') then u.host_plan else 'free' end
           else null
         end
    from public.users u where u.id = p_uid
$$;
revoke all on function private.host_analytics_tier(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION private.host_analytics_payload(p_uid uuid, p_days integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tier text := private.host_analytics_tier(p_uid);
  v_max integer;
  v_days integer;
  v_today date := (now() at time zone 'America/New_York')::date;
  v_from date;
  v_prev_from date;
  v_since timestamptz;
  v_pro boolean;
  v_daily boolean;
  v_listings jsonb;
  v_pro_block jsonb := null;
begin
  if v_tier is null then raise exception 'Analytics are for host accounts.' using errcode = '42501'; end if;
  v_max := case when v_tier = 'free' then 7 else 90 end;
  v_days := least(greatest(coalesce(p_days, 7), 1), v_max);
  v_from := v_today - (v_days - 1);
  v_prev_from := v_from - v_days;
  v_pro := v_tier in ('pro', 'business');
  v_daily := v_tier <> 'free';
  select m.at into v_since from public.analytics_meta m where m.key = 'listing_events_since';

  select coalesce(jsonb_agg(x.obj order by x.title, x.id), '[]'::jsonb) into v_listings from (
    select l.id, coalesce(l.title, 'Untitled') as title, jsonb_strip_nulls(jsonb_build_object(
      'id', l.id,
      'title', coalesce(l.title, 'Untitled'),
      'status', case when coalesce(l.is_rented, false) then 'rented' when coalesce(l.is_paused, false) then 'paused'
                     when coalesce(l.is_active, true) then 'active' else 'draft' end,
      'views', (select count(*) from public.listing_analytics_events e where e.listing_id = l.id and e.event_type = 'view' and e.day >= v_from),
      'saves', (select count(*) from public.listing_analytics_events e where e.listing_id = l.id and e.event_type = 'save' and e.day >= v_from),
      'inquiries', (select count(*) from public.listing_analytics_events e where e.listing_id = l.id and e.event_type = 'inquiry' and e.day >= v_from),
      'matches', case when v_pro then (select count(*) from public.listing_analytics_events e where e.listing_id = l.id and e.event_type = 'match' and e.day >= v_from) end,
      'daily', case when v_daily then (
        select jsonb_agg(jsonb_build_object(
                 'day', d.day,
                 'views', (select count(*) from public.listing_analytics_events e where e.listing_id = l.id and e.event_type = 'view' and e.day = d.day),
                 'saves', (select count(*) from public.listing_analytics_events e where e.listing_id = l.id and e.event_type = 'save' and e.day = d.day),
                 'inquiries', (select count(*) from public.listing_analytics_events e where e.listing_id = l.id and e.event_type = 'inquiry' and e.day = d.day))
               order by d.day)
          from (select generate_series(v_from, v_today, interval '1 day')::date as day) d) end
    )) as obj
    from public.listings l where l.host_id = p_uid
  ) x;

  if v_pro then
    with ev as (
      select e.* from public.listing_analytics_events e where e.host_id = p_uid and e.day >= v_prev_from
    ), resp as (
      select extract(epoch from (c.responded_at - c.created_at)) / 3600.0 as h
        from public.interest_cards c join public.listings l on l.id = c.listing_id
       where l.host_id = p_uid and c.action = 'like' and c.responded_at is not null
         and (c.created_at at time zone 'America/New_York')::date >= v_from
      union all
      select extract(epoch from (a.replied_at - a.created_at)) / 3600.0
        from public.apartment_inquiries a join public.listings l on l.id = a.listing_id
       where l.host_id = p_uid and a.replied_at is not null and (a.created_at at time zone 'America/New_York')::date >= v_from
      union all
      select extract(epoch from (fm.first_at - g.created_at)) / 3600.0
        from public.groups g join public.listings l on l.id = g.listing_id
        cross join lateral (select min(m.created_at) as first_at from public.group_messages m
                             where m.group_id = g.id and m.sender_id = p_uid and coalesce(m.message_type, 'text') <> 'system') fm
       where l.host_id = p_uid and g.type = 'listing_inquiry' and fm.first_at is not null
         and (g.created_at at time zone 'America/New_York')::date >= v_from
    ), asked as (
      select
        (select count(*) from public.interest_cards c join public.listings l on l.id = c.listing_id
          where l.host_id = p_uid and c.action = 'like' and (c.created_at at time zone 'America/New_York')::date >= v_from)
      + (select count(*) from public.apartment_inquiries a join public.listings l on l.id = a.listing_id
          where l.host_id = p_uid and (a.created_at at time zone 'America/New_York')::date >= v_from)
      + (select count(*) from public.groups g join public.listings l on l.id = g.listing_id
          where l.host_id = p_uid and g.type = 'listing_inquiry' and (g.created_at at time zone 'America/New_York')::date >= v_from) as n
    )
    select jsonb_build_object(
      'totals', jsonb_build_object(
        'views', (select count(*) from ev where event_type = 'view' and day >= v_from),
        'saves', (select count(*) from ev where event_type = 'save' and day >= v_from),
        'inquiries', (select count(*) from ev where event_type = 'inquiry' and day >= v_from),
        'matches', (select count(*) from ev where event_type = 'match' and day >= v_from)),
      'previous', jsonb_build_object(
        'views', (select count(*) from ev where event_type = 'view' and day < v_from),
        'saves', (select count(*) from ev where event_type = 'save' and day < v_from),
        'inquiries', (select count(*) from ev where event_type = 'inquiry' and day < v_from),
        'matches', (select count(*) from ev where event_type = 'match' and day < v_from)),
      'funnel', jsonb_build_object(
        'viewers', (select count(distinct actor_id) from ev where event_type = 'view' and day >= v_from),
        'savers', (select count(distinct actor_id) from ev where event_type = 'save' and day >= v_from),
        'inquirers', (select count(distinct actor_id) from ev where event_type = 'inquiry' and day >= v_from),
        'matched', (select count(distinct actor_id) from ev where event_type = 'match' and day >= v_from)),
      'response', jsonb_build_object(
        'inquiries', (select n from asked),
        'answered', (select count(*) from resp),
        'median_hours', (select round((percentile_cont(0.5) within group (order by h))::numeric, 1) from resp),
        'within_24h', (select count(*) from resp where h <= 24)),
      'revenue', jsonb_build_object(
        'rented_listings', (select count(*) from public.listings l where l.host_id = p_uid and coalesce(l.is_rented, false)),
        'monthly_rent', (select coalesce(sum(l.rent), 0) from public.listings l where l.host_id = p_uid and coalesce(l.is_rented, false)),
        'rented_in_window', (select count(*) from public.listings l where l.host_id = p_uid and coalesce(l.is_rented, false)
                               and l.rented_date >= v_from)),
      'compare', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'id', me.id,
                 'peers', pc.n,
                 'peer_median_views', case when pc.n >= 5 then pc.mv end,
                 'peer_median_saves', case when pc.n >= 5 then pc.ms end,
                 'peer_median_inquiries', case when pc.n >= 5 then pc.mi end)), '[]'::jsonb)
          from public.listings me
          cross join lateral (
            select count(*) as n,
                   percentile_cont(0.5) within group (order by s.v) as mv,
                   percentile_cont(0.5) within group (order by s.s) as ms,
                   percentile_cont(0.5) within group (order by s.i) as mi
              from (
                select
                  (select count(*) from public.listing_analytics_events e where e.listing_id = p.id and e.event_type = 'view' and e.day >= v_from) as v,
                  (select count(*) from public.listing_analytics_events e where e.listing_id = p.id and e.event_type = 'save' and e.day >= v_from) as s,
                  (select count(*) from public.listing_analytics_events e where e.listing_id = p.id and e.event_type = 'inquiry' and e.day >= v_from) as i
                  from public.listings p
                 where p.id <> me.id and p.host_id is distinct from p_uid
                   and coalesce(p.is_active, true) and not coalesce(p.is_paused, false) and not coalesce(p.is_rented, false)
                   and lower(coalesce(p.city, '')) = lower(coalesce(me.city, ''))
                   and p.bedrooms is not distinct from me.bedrooms
                   and p.listing_type is not distinct from me.listing_type
                   and (me.rent is null or p.rent between me.rent * 0.75 and me.rent * 1.25)
              ) s
          ) pc
         where me.host_id = p_uid and coalesce(me.is_active, true) and not coalesce(me.is_rented, false))
    ) into v_pro_block;
  end if;

  return jsonb_strip_nulls(jsonb_build_object(
    'tier', v_tier,
    'days', v_days,
    'max_days', v_max,
    'from', v_from,
    'to', v_today,
    'events_since', v_since,
    'features', jsonb_build_object('daily', v_daily, 'weekly_email', v_daily, 'trends', v_pro, 'compare', v_pro, 'response', v_pro,
                                   'funnel', v_pro, 'revenue', v_pro, 'csv', v_pro, 'rollup', v_pro),
    'listings', v_listings,
    'pro', v_pro_block
  ));
end $function$;
revoke all on function private.host_analytics_payload(uuid, integer) from public, anon, authenticated;
CREATE OR REPLACE FUNCTION public.get_host_analytics(p_days integer DEFAULT 7)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode = '42501'; end if;
  return private.host_analytics_payload(auth.uid(), p_days);
end $function$;
