-- Draft 183 (Wave 2, Dec 14 2026): host analytics tiers. NOT APPLIED.
-- Errol approved the tiers (Brainstorm split):
--   Host Free: per-listing views, saves, inquiries, last 7 days.
--   Starter: same metrics, up to 90 days, per-listing daily series, weekly email (draft job, flag off).
--   Pro / Business: + trends, anonymous comparison with similar listings, response times, view->save->inquiry->match funnel,
--   rent of rented listings, CSV export (client, from this payload), multi-listing rollups.
-- Guardrails: no renter demographics or protected-class data (this file reads users only for the caller's plan), no predictions,
-- no made-up numbers. Viewer/actor ids are stored only to de-duplicate and are never returned.
--
-- 1) One server-written event log. Clients cannot read or write it; the only way in is SECURITY DEFINER code:
--      view    record_listing_view() (phone Explore + web listing page), one per viewer per listing per New York day
--      save    trigger on saved_listings insert, once per renter per listing
--      inquiry triggers on interest_cards (listing like), apartment_inquiries, listing_inquiry groups
--      match   host accepted: interest_cards.status -> accepted, groups.inquiry_status -> accepted, apartment tour scheduled
--    The host's own activity on their listing is never counted. Tracking never blocks the user's action.
-- 2) Inquiries/matches are backfilled from their source tables (complete). Saves are backfilled from current saved rows.
--    Views were only ever kept as one row per viewer (first-view day), so they are NOT backfilled: analytics_meta records
--    when view/save tracking started and the app shows "Collecting data since <date>".
-- 3) Gating is server side: get_host_analytics(p_days) clamps the window to the caller's tier (Free 7 days, paid 90) and only
--    returns the daily series to Starter+ and the Pro block to Pro/Business. Tier comes from users.host_plan / agent_plan,
--    which only apply_provider_subscription writes.
-- Rollback: 183_host_analytics_tiers.rollback.sql (restores record_listing_view exactly as live on Dec 14).

begin;

create table if not exists public.listing_analytics_events (
  id bigint generated always as identity primary key,
  listing_id uuid not null references public.listings(id) on delete cascade,
  host_id uuid not null,
  event_type text not null check (event_type in ('view', 'save', 'inquiry', 'match')),
  actor_id uuid,
  source text not null,
  source_id uuid,
  day date not null default ((now() at time zone 'America/New_York')::date),
  created_at timestamptz not null default now()
);
create unique index if not exists lae_view_daily on public.listing_analytics_events (listing_id, actor_id, day) where event_type = 'view';
create unique index if not exists lae_save_once on public.listing_analytics_events (listing_id, actor_id) where event_type = 'save';
create unique index if not exists lae_source_once on public.listing_analytics_events (event_type, source, source_id) where source_id is not null;
create index if not exists lae_host_day on public.listing_analytics_events (host_id, day);
create index if not exists lae_listing_day on public.listing_analytics_events (listing_id, event_type, day);
alter table public.listing_analytics_events enable row level security;
revoke all on public.listing_analytics_events from public, anon, authenticated;

create table if not exists public.analytics_meta (key text primary key, at timestamptz not null);
alter table public.analytics_meta enable row level security;
revoke all on public.analytics_meta from public, anon, authenticated;
insert into public.analytics_meta (key, at) values ('listing_events_since', now()) on conflict (key) do nothing;

create or replace function private.log_listing_event(p_listing uuid, p_type text, p_actor uuid, p_source text, p_source_id uuid,
                                                     p_at timestamptz default now())
returns void language plpgsql security definer set search_path = '' as $$
declare v_host uuid;
begin
  select l.host_id into v_host from public.listings l where l.id = p_listing;
  if v_host is null then return; end if;
  if p_actor is not null and p_actor = v_host then return; end if;
  insert into public.listing_analytics_events (listing_id, host_id, event_type, actor_id, source, source_id, day, created_at)
  values (p_listing, v_host, p_type, p_actor, p_source, p_source_id, (coalesce(p_at, now()) at time zone 'America/New_York')::date,
          coalesce(p_at, now()))
  on conflict do nothing;
exception when others then
  return; -- analytics must never break a view, save or inquiry
end $$;
revoke all on function private.log_listing_event(uuid, text, uuid, text, uuid, timestamptz) from public, anon, authenticated;

-- record_listing_view: same as live, plus the daily view event.
create or replace function public.record_listing_view(p_listing_id uuid, p_viewer_id uuid default null::uuid)
returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if auth.uid() is null then return; end if;
  if p_viewer_id is not null and p_viewer_id <> auth.uid() then return; end if; -- you can only record your own view
  if exists (select 1 from public.listings l where l.id = p_listing_id and l.host_id = auth.uid()) then return; end if; -- own listing
  insert into public.listing_views (listing_id, viewer_id, view_date, last_viewed_at, view_count)
  values (p_listing_id, auth.uid(), current_date, now(), 1)
  on conflict (listing_id, viewer_id)
  do update set last_viewed_at = now(), view_count = public.listing_views.view_count + 1;
  perform private.log_listing_event(p_listing_id, 'view', auth.uid(), 'listing_view', null);
end $function$;

create or replace function private.trg_lae_saved() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.listing_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    perform private.log_listing_event(new.listing_id::uuid, 'save', new.user_id, 'saved_listings', null, coalesce(new.created_at, now()));
  end if;
  return null;
end $$;

create or replace function private.trg_lae_interest() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.listing_id is null then return null; end if;
  if tg_op = 'INSERT' and new.action = 'like' then
    perform private.log_listing_event(new.listing_id, 'inquiry', new.sender_id, 'interest_card', new.id, coalesce(new.created_at, now()));
  end if;
  if new.status = 'accepted' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    perform private.log_listing_event(new.listing_id, 'match', new.sender_id, 'interest_card', new.id, coalesce(new.responded_at, now()));
  end if;
  return null;
end $$;

create or replace function private.trg_lae_apartment() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.log_listing_event(new.listing_id, 'inquiry', new.renter_id, 'apartment_inquiry', new.id, coalesce(new.created_at, now()));
  end if;
  if new.status = 'tour_scheduled' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    perform private.log_listing_event(new.listing_id, 'match', new.renter_id, 'apartment_inquiry', new.id, now());
  end if;
  return null;
end $$;

create or replace function private.trg_lae_group_inquiry() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.type is distinct from 'listing_inquiry' or new.listing_id is null then return null; end if;
  if tg_op = 'INSERT' then
    perform private.log_listing_event(new.listing_id, 'inquiry', new.created_by, 'group_inquiry', new.id, coalesce(new.created_at, now()));
  end if;
  if new.inquiry_status = 'accepted' and (tg_op = 'INSERT' or old.inquiry_status is distinct from new.inquiry_status) then
    perform private.log_listing_event(new.listing_id, 'match', new.created_by, 'group_inquiry', new.id, now());
  end if;
  return null;
end $$;

revoke all on function private.trg_lae_saved() from public, anon, authenticated;
revoke all on function private.trg_lae_interest() from public, anon, authenticated;
revoke all on function private.trg_lae_apartment() from public, anon, authenticated;
revoke all on function private.trg_lae_group_inquiry() from public, anon, authenticated;

drop trigger if exists lae_saved on public.saved_listings;
create trigger lae_saved after insert on public.saved_listings for each row execute function private.trg_lae_saved();
drop trigger if exists lae_interest on public.interest_cards;
create trigger lae_interest after insert or update of status on public.interest_cards for each row execute function private.trg_lae_interest();
drop trigger if exists lae_apartment on public.apartment_inquiries;
create trigger lae_apartment after insert or update of status on public.apartment_inquiries for each row execute function private.trg_lae_apartment();
drop trigger if exists lae_group_inquiry on public.groups;
create trigger lae_group_inquiry after insert or update of inquiry_status on public.groups for each row execute function private.trg_lae_group_inquiry();

-- Backfill from real rows (idempotent: unique indexes + on conflict do nothing).
select private.log_listing_event(c.listing_id, 'inquiry', c.sender_id, 'interest_card', c.id, c.created_at)
  from public.interest_cards c where c.listing_id is not null and c.action = 'like';
select private.log_listing_event(c.listing_id, 'match', c.sender_id, 'interest_card', c.id, coalesce(c.responded_at, c.created_at))
  from public.interest_cards c where c.listing_id is not null and c.status = 'accepted';
select private.log_listing_event(a.listing_id, 'inquiry', a.renter_id, 'apartment_inquiry', a.id, a.created_at) from public.apartment_inquiries a;
select private.log_listing_event(a.listing_id, 'match', a.renter_id, 'apartment_inquiry', a.id, a.updated_at)
  from public.apartment_inquiries a where a.status = 'tour_scheduled';
select private.log_listing_event(g.listing_id, 'inquiry', g.created_by, 'group_inquiry', g.id, g.created_at)
  from public.groups g where g.type = 'listing_inquiry' and g.listing_id is not null;
select private.log_listing_event(g.listing_id, 'match', g.created_by, 'group_inquiry', g.id, g.updated_at)
  from public.groups g where g.type = 'listing_inquiry' and g.listing_id is not null and g.inquiry_status = 'accepted';
select private.log_listing_event(s.listing_id::uuid, 'save', s.user_id, 'saved_listings', null, s.created_at)
  from public.saved_listings s where s.listing_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

-- Tier of the caller, from the plan fields only apply_provider_subscription writes.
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

create or replace function private.host_analytics_payload(p_uid uuid, p_days integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
end $$;
revoke all on function private.host_analytics_payload(uuid, integer) from public, anon, authenticated;

create or replace function public.get_host_analytics(p_days integer default 7) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode = '42501'; end if;
  return private.host_analytics_payload(auth.uid(), p_days);
end $$;
revoke all on function public.get_host_analytics(integer) from public, anon;
grant execute on function public.get_host_analytics(integer) to authenticated;

-- For the weekly summary job only (service role). Never granted to app roles.
create or replace function public.host_analytics_for(p_uid uuid, p_days integer default 7) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.host_analytics_payload(p_uid, p_days)
$$;
revoke all on function public.host_analytics_for(uuid, integer) from public, anon, authenticated;
grant execute on function public.host_analytics_for(uuid, integer) to service_role;

commit;
