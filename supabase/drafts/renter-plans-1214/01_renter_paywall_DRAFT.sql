-- DRAFT ONLY. NOT APPLIED. NOT DEPLOYED. Apply only with Errol's go-ahead (Legal review skipped by Errol on Dec 14 2026; Legal had rated paid NY renter match/contact access RED; noted as a risk).
-- renter-plans-1214 / 01: paid renter plans, server-side enforcement. Branch renter-plans-1214.
--
-- Applying this file changes NOTHING for anyone: it inserts the master switch as OFF
--   public.app_config (key 'renter_paywall_enabled', value false)
-- and every trigger below returns immediately while the switch is OFF.
--
-- Owner's rule (Errol, Dec 14 2026 11:21 PM ET): browsing apartments and ALL renter-to-host contact stay free for every renter
-- ("I'm Interested" on any listing, host inquiry chats, listing-inquiry groups, anti-spam limits only). When the switch is ON,
-- a renter needs Plus or Elite for the roommate-matching tools only:
--   roommate_swipe : interest_cards with no listing sent to a renter (like / pass / super_interest), super_interests to a renter
--   roommate_chat  : messages (insert or content edit) in a 1:1 chat with no listing, not support, where the other side is a renter
--   groups         : creating a roommate group, joining one (group_members), liking one (group_likes), inviting to one
--                    (group_invites), requesting to join (group_join_requests), and group chat (group_messages) in roommate groups
--   contact_share  : covered by roommate_chat + groups (a free renter cannot send in a roommate chat at all)
--   pi             : enforced in the Edge Functions (repo, not deployed), not here
-- Roommate group = host_id is null AND created_by_agent is null AND not agent_assembled AND type <> 'listing_inquiry'
-- (host / agent / listing-inquiry groups are host contact and are never gated).
-- FINAL split (Errol, Dec 14 2026 11:31 PM ET). Enforced here: Plus = 50 roommate swipes a day and 1 active roommate group;
-- Elite = unlimited swipes and groups. Pi caps (Plus 25/day, Elite 200/day) are enforced in the Edge Functions.
--
-- Entitlement = REAL stored plan, never BETA_MODE: subscriptions.plan in (plus, elite) AND (status in (active, trialing)
-- OR (status = 'cancelling' AND current_period_end in the future)). Exempt: staff (public.admin_users via private.is_staff)
-- and every non-renter account (hosts / agents / companies). The DB cannot see BETA_MODE (a client constant) at all.
-- Renter = users.role 'renter' OR (role 'host' AND users.roommate_profile_visible = true): hosts who opted into a roommate profile
-- (draft 191, branch host-roommate-profile-1214, NOT applied) count as renters for every roommate gate. Until draft 191 adds the
-- column, private.is_renter() reads it through to_jsonb(row) ->> 'roommate_profile_visible', which is simply NULL (= not opted
-- in), so this file applies and works with or without that column. Integration point: private.is_renter().
--
-- Errors: SQLSTATE P0001, message starts with 'rhome_renter_plan_required' (or 'rhome_renter_group_limit'), hint = the marker.
-- The app recognizes the marker (supabase/functions/_shared/renterPaywall.ts isRenterPlanRequiredError) and opens the paywall.

begin;

insert into public.app_config (key, value, updated_at) values ('renter_paywall_enabled', false, now())
on conflict (key) do nothing;

create or replace function private.renter_paywall_on()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select c.value from public.app_config c where c.key = 'renter_paywall_enabled'), false);
$$;

-- Renter for the roommate gates: role 'renter', or a host who opted into a roommate profile (draft 191). The column is read
-- through to_jsonb so this compiles and runs before draft 191 adds it (missing column = NULL = not opted in).
create or replace function private.is_renter(p_uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.users u
     where u.id = p_uid
       and (lower(coalesce(u.role, '')) = 'renter'
            or (lower(coalesce(u.role, '')) = 'host'
                and coalesce((to_jsonb(u) ->> 'roommate_profile_visible')::boolean, false)))
  );
$$;

-- 'exempt' | 'free' | 'plus' | 'elite'
create or replace function private.renter_tier(p_uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when p_uid is null then 'exempt'
    when private.is_staff(p_uid) then 'exempt'
    when exists (select 1 from public.users u where u.id = p_uid) and not private.is_renter(p_uid) then 'exempt'
    else coalesce((
      select case when lower(s.plan) in ('elite', 'renter_elite') then 'elite' else 'plus' end
        from public.subscriptions s
       where s.user_id = p_uid
         and lower(s.plan) in ('plus', 'elite', 'renter_plus', 'renter_elite')
         and (lower(coalesce(s.status, '')) in ('active', 'trialing')
              or (lower(coalesce(s.status, '')) = 'cancelling' and (s.current_period_end is null or s.current_period_end > now())))
       limit 1), 'free')
  end;
$$;

create or replace function private.assert_renter_plan(p_uid uuid, p_feature text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.renter_paywall_on() then return; end if;
  if private.renter_tier(p_uid) <> 'free' then return; end if;
  raise exception 'rhome_renter_plan_required: % needs a Rhome Plus or Elite plan. Browsing apartments and messaging hosts stay free.', p_feature
    using errcode = 'P0001', hint = 'rhome_renter_plan_required';
end $$;

create or replace function private.is_roommate_group(p_group uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.groups g
     where g.id = p_group
       and g.host_id is null
       and g.created_by_agent is null
       and not coalesce(g.agent_assembled, false)
       and coalesce(g.type, 'roommate') <> 'listing_inquiry'
  );
$$;

-- Roommate swipes today (New York day): the Plus 50/day cap and the app's swipe counter use the same count.
create or replace function private.renter_swipes_today(p_uid uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.interest_cards ic
   where ic.sender_id = p_uid and ic.listing_id is null
     and ic.created_at >= (date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York');
$$;

-- 1) roommate swiping / matching -------------------------------------------------------------------------------------
create or replace function private.renter_paywall_interest_cards()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_today int;
begin
  if not private.renter_paywall_on() then return new; end if;
  if new.listing_id is null and private.is_renter(new.recipient_id) then
    perform private.assert_renter_plan(new.sender_id, 'Roommate swiping and matching');
    -- Plus: 50 roommate swipes a day (New York day). Elite: unlimited.
    if private.renter_tier(new.sender_id) = 'plus' then
      v_today := private.renter_swipes_today(new.sender_id);
      if v_today >= 50 then
        raise exception 'rhome_renter_swipe_limit: Rhome Plus includes 50 roommate swipes a day. Elite is unlimited.'
          using errcode = 'P0001', hint = 'rhome_renter_swipe_limit';
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists renter_paywall_guard on public.interest_cards;
create trigger renter_paywall_guard before insert on public.interest_cards
  for each row execute function private.renter_paywall_interest_cards();

create or replace function private.renter_paywall_super_interests()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.renter_paywall_on() then return new; end if;
  if private.is_renter(new.recipient_id) then
    perform private.assert_renter_plan(new.sender_id, 'Roommate swiping and matching');
  end if;
  return new;
end $$;
drop trigger if exists renter_paywall_guard on public.super_interests;
create trigger renter_paywall_guard before insert on public.super_interests
  for each row execute function private.renter_paywall_super_interests();

-- 2) roommate 1:1 chats (never listing / host / support chats) -------------------------------------------------------
create or replace function private.renter_paywall_messages()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_m record; v_other uuid; v_other_ht text; v_host_side boolean;
begin
  if not private.renter_paywall_on() then return new; end if;
  if tg_op = 'UPDATE' and new.content is not distinct from old.content then return new; end if;
  select m.user_id_1, m.user_id_2, m.listing_id, m.is_support_thread, m.match_type into v_m from public.matches m where m.id = new.match_id;
  if not found then return new; end if;
  if v_m.listing_id is not null or coalesce(v_m.is_support_thread, false) then return new; end if;
  v_other := case when v_m.user_id_1 = new.sender_id then v_m.user_id_2 else v_m.user_id_1 end;
  if not private.is_renter(v_other) then return new; end if;                              -- talking to a host / agent: free
  select u.host_type into v_other_ht from public.users u where u.id = v_other;
  if coalesce(v_other_ht, 'individual') not in ('individual', 'none') then return new; end if;
  -- A host with a roommate profile counts as a renter only in roommate matches (from the deck: 'mutual' / 'super_interest').
  -- A cold thread with a host (match_type 'cold') is host contact and stays free, whichever side writes.
  select bool_or(lower(coalesce(u.role, '')) = 'host') into v_host_side from public.users u where u.id in (new.sender_id, v_other);
  if coalesce(v_host_side, false) and coalesce(v_m.match_type, 'cold') not in ('mutual', 'super_interest') then return new; end if;
  perform private.assert_renter_plan(new.sender_id, 'Roommate chats');
  return new;
end $$;
drop trigger if exists renter_paywall_guard on public.messages;
create trigger renter_paywall_guard before insert or update of content on public.messages
  for each row execute function private.renter_paywall_messages();

-- 3) roommate groups ---------------------------------------------------------------------------------------------------
create or replace function private.renter_paywall_groups()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.renter_paywall_on() then return new; end if;
  if new.host_id is not null or new.created_by_agent is not null or coalesce(new.agent_assembled, false)
     or coalesce(new.type, 'roommate') = 'listing_inquiry' then return new; end if;
  perform private.assert_renter_plan(coalesce(auth.uid(), new.created_by), 'Roommate groups');
  return new;
end $$;
drop trigger if exists renter_paywall_guard on public.groups;
create trigger renter_paywall_guard before insert on public.groups
  for each row execute function private.renter_paywall_groups();

create or replace function private.renter_paywall_group_members()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_tier text; v_active int;
begin
  if not private.renter_paywall_on() then return new; end if;
  if coalesce(new.is_host, false) or not private.is_roommate_group(new.group_id) then return new; end if;
  perform private.assert_renter_plan(new.user_id, 'Roommate groups');
  v_tier := private.renter_tier(new.user_id);
  if v_tier = 'plus' then
    select count(*) into v_active
      from public.group_members gm
     where gm.user_id = new.user_id and gm.group_id <> new.group_id
       and coalesce(gm.status, 'active') = 'active'
       and private.is_roommate_group(gm.group_id);
    if v_active >= 1 then
      raise exception 'rhome_renter_group_limit: Rhome Plus includes 1 active roommate group. Elite has no limit.'
        using errcode = 'P0001', hint = 'rhome_renter_group_limit';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists renter_paywall_guard on public.group_members;
create trigger renter_paywall_guard before insert on public.group_members
  for each row execute function private.renter_paywall_group_members();

create or replace function private.renter_paywall_group_messages()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.renter_paywall_on() then return new; end if;
  if tg_op = 'UPDATE' and new.content is not distinct from old.content then return new; end if;
  if coalesce(new.message_type, 'text') = 'system' then return new; end if;
  if not private.is_roommate_group(new.group_id) then return new; end if;
  perform private.assert_renter_plan(new.sender_id, 'Roommate groups');
  return new;
end $$;
drop trigger if exists renter_paywall_guard on public.group_messages;
create trigger renter_paywall_guard before insert or update of content on public.group_messages
  for each row execute function private.renter_paywall_group_messages();

create or replace function private.renter_paywall_group_likes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.renter_paywall_on() then return new; end if;
  if not private.is_roommate_group(new.group_id) then return new; end if;
  perform private.assert_renter_plan(new.user_id, 'Roommate groups');
  return new;
end $$;
drop trigger if exists renter_paywall_guard on public.group_likes;
create trigger renter_paywall_guard before insert on public.group_likes
  for each row execute function private.renter_paywall_group_likes();

create or replace function private.renter_paywall_group_invites()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.renter_paywall_on() then return new; end if;
  if not private.is_roommate_group(new.group_id) then return new; end if;
  perform private.assert_renter_plan(new.inviter_id, 'Roommate groups');
  return new;
end $$;
drop trigger if exists renter_paywall_guard on public.group_invites;
create trigger renter_paywall_guard before insert on public.group_invites
  for each row execute function private.renter_paywall_group_invites();

create or replace function private.renter_paywall_group_join_requests()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not private.renter_paywall_on() then return new; end if;
  if new.agent_group_id is not null then return new; end if;   -- asking to join an agent-run (host-side) group stays free
  perform private.assert_renter_plan(new.requester_id, 'Roommate groups');
  return new;
end $$;
drop trigger if exists renter_paywall_guard on public.group_join_requests;
create trigger renter_paywall_guard before insert on public.group_join_requests
  for each row execute function private.renter_paywall_group_join_requests();

-- The app may read its own tier (one round trip, same rule as the triggers). Returns 'exempt' | 'free' | 'plus' | 'elite'.
-- Also returns today's roommate swipe count and the cap (Plus 50, Elite/exempt null = unlimited) for the app's swipe counter.
create or replace function public.my_renter_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  with me as (select (select auth.uid()) as uid), t as (select private.renter_tier(me.uid) as tier, me.uid from me)
  select jsonb_build_object(
    'enabled', private.renter_paywall_on(),
    'tier', t.tier,
    'swipes_today', case when private.renter_paywall_on() and t.tier in ('plus', 'elite') then private.renter_swipes_today(t.uid) else 0 end,
    'swipe_limit', case when private.renter_paywall_on() and t.tier = 'plus' then 50 end)
  from t;
$$;
revoke all on function public.my_renter_access() from public, anon;
grant execute on function public.my_renter_access() to authenticated;

revoke all on function private.renter_paywall_on(), private.renter_tier(uuid), private.assert_renter_plan(uuid, text),
  private.is_roommate_group(uuid), private.is_renter(uuid), private.renter_swipes_today(uuid) from public, anon, authenticated;

commit;

-- TURN ON (after Errol's go-ahead; the Apple / RevenueCat / Stripe plans must exist first, see README.md):
--   update public.app_config set value = true,  updated_at = now() where key = 'renter_paywall_enabled';
-- TURN OFF instantly (no deploy needed):
--   update public.app_config set value = false, updated_at = now() where key = 'renter_paywall_enabled';
-- FULL REMOVAL: 01_renter_paywall_DRAFT.rollback.sql
