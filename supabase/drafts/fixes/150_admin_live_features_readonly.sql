-- Draft 150: read-only admin views for the features that went live on Dec 7, 2026:
--   day passes + message credit purchases (renter_addon_purchases, renter_day_passes),
--   groups, host "invite to apply" (host_invites = renter, host_group_invites = group).
-- Reports already have admin_list_reports / admin_resolve_report (verified working).
-- Every function: _admin_gate(false) = any admin or read-only admin, audited read, SECURITY DEFINER, search_path ''.
-- Never returns commute data (renter_commute_prefs is not referenced) and never returns street addresses
-- (groups.listing_address / listings.address are not selected).
-- Rollback: 150_admin_live_features_readonly.rollback.sql

-- 1. Day passes + message credit purchases (one row per purchase) -----------------------------------------
create or replace function public.admin_list_addon_purchases(
  p_item text default 'all', p_limit integer default 25, p_offset integer default 0
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_rows jsonb;
  v_summary jsonb;
begin
  perform public._admin_gate(false);
  if p_item is null or p_item not in ('all', 'day_pass', 'message_credits') then
    raise exception 'bad_filter' using errcode = '22023';
  end if;
  select count(*) into v_total from public.renter_addon_purchases a where p_item = 'all' or a.item = p_item;
  select coalesce(jsonb_agg(to_jsonb(t) - 'sort_at' order by t.sort_at desc), '[]'::jsonb) into v_rows from (
    select a.id, a.created_at as sort_at, a.created_at, a.user_id,
           (select u.full_name from public.users u where u.id = a.user_id) as user_name,
           a.item, a.pack_id, a.quantity, a.pass_hours, a.pass_super_interests, a.pass_conversations, a.amount_cents,
           (a.stripe_checkout_session_id is not null) as has_checkout_session,
           dp.expires_at as pass_expires_at, dp.super_interests_left, dp.conversations_left,
           coalesce(dp.expires_at > now(), false) as pass_active
      from public.renter_addon_purchases a
      left join public.renter_day_passes dp on dp.user_id = a.user_id
     where p_item = 'all' or a.item = p_item
     order by a.created_at desc limit v_limit offset v_offset) t;
  select jsonb_build_object(
    'day_pass_purchases', (select count(*) from public.renter_addon_purchases where item = 'day_pass'),
    'message_credit_purchases', (select count(*) from public.renter_addon_purchases where item = 'message_credits'),
    'revenue_cents', (select coalesce(sum(amount_cents), 0) from public.renter_addon_purchases),
    'active_day_passes', (select count(*) from public.renter_day_passes where expires_at > now())
  ) into v_summary;
  perform public._admin_audit('purchases.view', 'renter_addon_purchases', null, null, null, null,
    jsonb_build_object('item', p_item, 'limit', v_limit, 'offset', v_offset, 'returned', jsonb_array_length(v_rows)));
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'summary', v_summary, 'limit', v_limit, 'offset', v_offset);
end $$;

-- 2. Groups ---------------------------------------------------------------------------------------------
create or replace function public.admin_list_groups(
  p_search text default null, p_limit integer default 25, p_offset integer default 0
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_q text := nullif(lower(btrim(coalesce(p_search, ''))), '');
  v_id uuid;
  v_total bigint;
  v_rows jsonb;
begin
  perform public._admin_gate(false);
  if v_q ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then v_id := v_q::uuid; end if;
  select count(*) into v_total from public.groups g
   where v_q is null or g.id = v_id or position(v_q in lower(coalesce(g.name, '') || ' ' || coalesce(g.city, ''))) > 0;
  select coalesce(jsonb_agg(to_jsonb(t) - 'sort_at' order by t.sort_at desc), '[]'::jsonb) into v_rows from (
    select g.id, g.created_at as sort_at, g.created_at, g.name, g.city, g.state, g.type, g.host_type,
           g.group_status, coalesce(g.is_archived, false) as is_archived,
           coalesce(g.is_discoverable, false) as is_discoverable, g.max_members,
           g.created_by, (select u.full_name from public.users u where u.id = g.created_by) as creator_name,
           (select count(*) from public.group_members m where m.group_id = g.id and m.status = 'active') as active_members,
           (select count(*) from public.group_members m where m.group_id = g.id and m.status = 'pending') as pending_members,
           (select count(*) from public.reports r where r.reported_type = 'group' and r.reported_id = g.id) as report_count,
           (select count(*) from public.host_group_invites h where h.group_id = g.id) as host_invites
      from public.groups g
     where v_q is null or g.id = v_id or position(v_q in lower(coalesce(g.name, '') || ' ' || coalesce(g.city, ''))) > 0
     order by g.created_at desc limit v_limit offset v_offset) t;
  perform public._admin_audit('groups.view', 'group', null, null, null, null,
    jsonb_build_object('search', v_q, 'limit', v_limit, 'offset', v_offset, 'returned', jsonb_array_length(v_rows)));
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'limit', v_limit, 'offset', v_offset);
end $$;

-- 3. Host "invite to apply" (to a renter, or to a whole group) ------------------------------------------
create or replace function public.admin_list_host_invites(
  p_kind text default 'all', p_status text default 'all', p_limit integer default 25, p_offset integer default 0
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total bigint;
  v_rows jsonb;
begin
  perform public._admin_gate(false);
  if p_kind is null or p_kind not in ('all', 'renter', 'group') then raise exception 'bad_kind' using errcode = '22023'; end if;
  if p_status is null or p_status not in ('all', 'pending', 'accepted', 'declined', 'expired') then raise exception 'bad_filter' using errcode = '22023'; end if;
  with all_invites as (
    select 'renter'::text as kind, i.id, i.created_at, i.host_id, i.renter_id as target_id, null::uuid as group_id,
           i.listing_id, i.status, i.expires_at, i.responded_at
      from public.host_invites i
    union all
    select 'group'::text, h.id, h.created_at, h.host_id, h.group_id, h.group_id,
           h.listing_id, h.status, h.expires_at, h.responded_at
      from public.host_group_invites h
  ), filtered as (
    select * from all_invites
     where (p_kind = 'all' or kind = p_kind) and (p_status = 'all' or status = p_status)
  )
  select count(*) into v_total from filtered;
  with all_invites as (
    select 'renter'::text as kind, i.id, i.created_at, i.host_id, i.renter_id as target_id, null::uuid as group_id,
           i.listing_id, i.status, i.expires_at, i.responded_at
      from public.host_invites i
    union all
    select 'group'::text, h.id, h.created_at, h.host_id, h.group_id, h.group_id,
           h.listing_id, h.status, h.expires_at, h.responded_at
      from public.host_group_invites h
  ), filtered as (
    select * from all_invites
     where (p_kind = 'all' or kind = p_kind) and (p_status = 'all' or status = p_status)
  ), page as (
    select f.*, (select u.full_name from public.users u where u.id = f.host_id) as host_name,
           case when f.kind = 'renter' then (select u.full_name from public.users u where u.id = f.target_id)
                else (select g.name from public.groups g where g.id = f.group_id) end as target_name,
           (select l.title from public.listings l where l.id = f.listing_id) as listing_title
      from filtered f order by f.created_at desc limit v_limit offset v_offset
  )
  select coalesce(jsonb_agg(to_jsonb(page) order by page.created_at desc), '[]'::jsonb) into v_rows from page;
  perform public._admin_audit('invites.view', 'host_invite', null, null, null, null,
    jsonb_build_object('kind', p_kind, 'status', p_status, 'limit', v_limit, 'offset', v_offset, 'returned', jsonb_array_length(v_rows)));
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'limit', v_limit, 'offset', v_offset);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.admin_list_addon_purchases(text,integer,integer)',
    'public.admin_list_groups(text,integer,integer)',
    'public.admin_list_host_invites(text,text,integer,integer)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
