-- CTO-63 chat cleanup (Dec 29, 2026). DRAFT, NOT APPLIED.
-- Additive. Nothing is dropped except re-creating two functions in place and one trigger replaced by itself.
--
-- 1) P1 live bug: new Super message conversations get match_type 'super_message' (respond_super_message), but
--    can_send_in_match only allowed mutual / super_interest / support / cold, so every follow-up message in a new
--    Super message thread was rejected by the messages INSERT policy. Adds 'super_message'.
-- 2) Dec 11: free agents / companies may reply once the other side has written; only cold outbound is blocked.
--    Enforced server side on messages, group_messages and super_messages.
-- 3) Dec 11: 0-listing hosts may reply in chats a renter started (including a renter-created listing inquiry that has
--    no message yet) but cannot start outreach. Paused / rented / inactive listings do not count. A host in renter mode
--    is never blocked. Super messages from a 0-listing host or with a paused / rented listing are outreach and blocked.
-- 4) Leave Inquiry: leave_inquiry(group) marks the caller 'left'; when no renter is left, or the admin is the sole
--    remaining member, the inquiry is archived (never deleted).
-- 5) One unread-count source for the Messages badge: my_unread_message_count().

-- ---------------------------------------------------------------------------
-- 1) Super message threads can continue
-- ---------------------------------------------------------------------------
create or replace function public.can_send_in_match(p_match uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select exists (
    select 1 from public.matches m
    where m.id = p_match
      and m.status = 'matched'
      and m.user_id_1 <> m.user_id_2
      and (m.match_type in ('mutual', 'super_interest', 'support', 'super_message')
           or (m.match_type = 'cold' and m.listing_id is not null)
           or (m.match_type = 'cold' and m.listing_id is null and exists (
                 select 1 from private.message_requests r
                 where r.match_id = m.id
                   and (r.recipient_id = (select auth.uid())
                        or exists (select 1 from public.messages x where x.match_id = m.id and x.sender_id = r.recipient_id)))))
      and (select auth.uid()) in (m.user_id_1, m.user_id_2)
      and not exists (
        select 1 from public.blocked_users b
        where b.blocker_id = case when m.user_id_1 = (select auth.uid()) then m.user_id_2 else m.user_id_1 end
          and b.blocked_id = (select auth.uid())
      )
  );
$function$;

-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------
-- Agent or company account (host_type agent/company, or legacy role agent/company).
create or replace function public.is_agent_or_company(p_uid uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select exists (
    select 1 from public.users u
     where u.id = p_uid
       and (coalesce(u.host_type, '') in ('agent', 'company') or coalesce(u.role, '') in ('agent', 'company'))
  );
$function$;

-- Paid agent/company plan: starter, pro, business, enterprise (optionally prefixed agent_ / company_).
-- NULL, 'free' and 'pay_per_use' are free. Company plans live in host_plan.
create or replace function public.agent_company_has_paid_plan(p_uid uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select exists (
    select 1 from public.users u
     where u.id = p_uid
       and (regexp_replace(lower(coalesce(u.agent_plan, '')), '^(agent_|company_)', '') in ('starter', 'pro', 'business', 'enterprise')
         or regexp_replace(lower(coalesce(u.host_plan, '')), '^(agent_|company_)', '') in ('starter', 'pro', 'business', 'enterprise'))
  );
$function$;

create or replace function public.is_in_renter_mode(p_uid uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select coalesce((select p.active_mode from public.profiles p where p.user_id = p_uid limit 1), 'host') = 'renter';
$function$;

-- The free one-conversation unlock an agent/company may already hold.
create or replace function public.agent_free_unlock_matches(p_uid uuid, p_conversation text)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select exists (
    select 1 from public.users u
     where u.id = p_uid
       and coalesce(u.free_message_unlock_used, false)
       and u.free_message_unlock_conversation_id = p_conversation
  );
$function$;

-- A listing inquiry a renter started: the creator is not the host side of the inquiry.
create or replace function public.inquiry_started_by_renter(p_group uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select exists (
    select 1 from public.groups g
     where g.id = p_group
       and g.type = 'listing_inquiry'
       and g.created_by is not null
       and g.created_by is distinct from g.host_id
       and not exists (select 1 from public.group_members hm
                        where hm.group_id = g.id and hm.user_id = g.created_by and coalesce(hm.is_host, false))
  );
$function$;

-- True only for the original Super message that respond_super_message seeds when its recipient replies.
-- A sender cannot bypass cold-outreach rules by labeling their own message 'super_message'.
create or replace function public.is_accepted_super_message_seed(p_sender uuid, p_type text, p_metadata jsonb)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select coalesce(p_type = 'super_message', false) and exists (
    select 1 from public.super_messages sm
     where sm.id::text = p_metadata ->> 'super_message_id'
       and sm.sender_id = p_sender
       and sm.status <> 'replied'
       and (select auth.uid()) is distinct from p_sender
       and (sm.recipient_user_id = (select auth.uid())
            or exists (select 1 from public.group_members gm
                        where gm.group_id = sm.recipient_group_id
                          and gm.user_id = (select auth.uid())
                          and coalesce(gm.status, 'active') in ('active', 'approved', 'accepted')))
  );
$function$;

revoke all on function public.is_accepted_super_message_seed(uuid, text, jsonb) from public, anon, authenticated;

revoke all on function public.is_agent_or_company(uuid) from public, anon, authenticated;
revoke all on function public.agent_company_has_paid_plan(uuid) from public, anon, authenticated;
revoke all on function public.is_in_renter_mode(uuid) from public, anon, authenticated;
revoke all on function public.agent_free_unlock_matches(uuid, text) from public, anon, authenticated;
revoke all on function public.inquiry_started_by_renter(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2) Free agents / companies: replies allowed, cold outbound blocked
-- ---------------------------------------------------------------------------
create or replace function public.enforce_agent_cold_outbound()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_cold boolean;
  v_conv text;
begin
  if new.sender_id is null then return new; end if;
  if not public.is_agent_or_company(new.sender_id) then return new; end if;
  if public.agent_company_has_paid_plan(new.sender_id) then return new; end if;
  -- Agent and company accounts are host-only (utils/roleAccess.ts). profiles.active_mode defaults to 'renter',
  -- so it must not exempt them from the cold-outbound rule.
  if tg_table_name = 'messages' then
    if public.is_accepted_super_message_seed(new.sender_id, new.message_type, new.metadata) then return new; end if;
  end if;
  if tg_table_name = 'messages' then
    if exists (select 1 from public.matches m where m.id = new.match_id
                and (m.match_type = 'support' or coalesce(m.is_support_thread, false))) then
      return new;
    end if;
    v_conv := new.match_id::text;
    v_cold := not exists (select 1 from public.messages m
                           where m.match_id = new.match_id and m.sender_id <> new.sender_id);
  else
    if coalesce(new.message_type, 'text') = 'system' then return new; end if;
    v_conv := new.group_id::text;
    -- Someone outside the host side wrote in this group.
    v_cold := not exists (
      select 1 from public.group_messages g
       where g.group_id = new.group_id
         and g.sender_id <> new.sender_id
         and coalesce(g.message_type, 'text') <> 'system'
         and not exists (select 1 from public.group_members hm
                          where hm.group_id = g.group_id and hm.user_id = g.sender_id and coalesce(hm.is_host, false))
         and not exists (select 1 from public.groups gg where gg.id = g.group_id and gg.host_id = g.sender_id)
    ) and not public.inquiry_started_by_renter(new.group_id);
  end if;
  if v_cold and public.agent_free_unlock_matches(new.sender_id, v_conv) then
    return new;
  end if;
  if v_cold then
    raise exception 'You can reply once they message you. Upgrade your plan to start new conversations.'
      using errcode = 'P0001', hint = 'agent_cold_outbound';
  end if;
  return new;
end $function$;

revoke all on function public.enforce_agent_cold_outbound() from public, anon, authenticated;

drop trigger if exists trg_agent_cold_outbound on public.messages;
create trigger trg_agent_cold_outbound before insert on public.messages
  for each row execute function public.enforce_agent_cold_outbound();

drop trigger if exists trg_agent_cold_outbound on public.group_messages;
create trigger trg_agent_cold_outbound before insert on public.group_messages
  for each row execute function public.enforce_agent_cold_outbound();

-- ---------------------------------------------------------------------------
-- 3) 0-listing hosts: reply in renter-started chats, no new outreach
-- ---------------------------------------------------------------------------
create or replace function public.enforce_host_cold_message()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_cold boolean;
begin
  if not public.is_acting_host(new.sender_id) then return new; end if;
  if public.host_live_listing_count(new.sender_id) > 0 then return new; end if;
  -- The Super message seeded into a thread when the recipient replies is written as the original sender.
  if tg_table_name = 'messages' then
    if public.is_accepted_super_message_seed(new.sender_id, new.message_type, new.metadata) then return new; end if;
  end if;
  if tg_table_name = 'messages' then
    if exists (select 1 from public.matches m where m.id = new.match_id
                and (m.match_type = 'support' or coalesce(m.is_support_thread, false))) then
      return new;
    end if;
    v_cold := not exists (select 1 from public.messages m where m.match_id = new.match_id and m.sender_id <> new.sender_id);
  else
    v_cold := not exists (
      select 1 from public.group_messages g
       where g.group_id = new.group_id
         and g.sender_id <> new.sender_id
         and coalesce(g.message_type, 'text') <> 'system'
         and not exists (select 1 from public.group_members hm
                          where hm.group_id = g.group_id and hm.user_id = g.sender_id and coalesce(hm.is_host, false))
         and not exists (select 1 from public.groups gg where gg.id = g.group_id and gg.host_id = g.sender_id)
    ) and not (public.inquiry_started_by_renter(new.group_id)
               and exists (select 1 from public.group_members me
                            where me.group_id = new.group_id and me.user_id = new.sender_id and me.status = 'active'));
  end if;
  if v_cold then
    raise exception 'Post a listing to message renters first.' using errcode = 'P0001', hint = 'host_no_listing';
  end if;
  return new;
end $function$;

-- Super messages are outreach: block a host with no live listing, a paused/rented/inactive listing, and cold
-- outbound from a free agent/company. Hosts in renter mode are never blocked.
create or replace function public.enforce_super_message_outreach()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare v_role text;
begin
  if new.sender_id is null then return new; end if;
  select u.role into v_role from public.users u where u.id = new.sender_id;
  if public.is_in_renter_mode(new.sender_id) and not public.is_agent_or_company(new.sender_id) then
    return new;
  end if;
  if public.is_acting_host(new.sender_id) or public.is_agent_or_company(new.sender_id)
     or coalesce(v_role, '') in ('host', 'agent', 'company', 'landlord') then
    if public.host_live_listing_count(new.sender_id) = 0 then
      raise exception 'Post a listing to message renters first.' using errcode = 'P0001', hint = 'host_no_listing';
    end if;
    if new.listing_id is not null and not exists (
      select 1 from public.listings l
       where l.id = new.listing_id
         and coalesce(l.is_active, true) and not coalesce(l.is_paused, false) and not coalesce(l.is_rented, false)
    ) then
      raise exception 'Choose one of your active listings.' using errcode = 'P0001', hint = 'listing_not_live';
    end if;
  end if;
  if public.is_agent_or_company(new.sender_id)
     and not public.agent_company_has_paid_plan(new.sender_id) then
    raise exception 'You can reply once they message you. Upgrade your plan to start new conversations.'
      using errcode = 'P0001', hint = 'agent_cold_outbound';
  end if;
  return new;
end $function$;

revoke all on function public.enforce_super_message_outreach() from public, anon, authenticated;

drop trigger if exists trg_super_message_outreach on public.super_messages;
create trigger trg_super_message_outreach before insert on public.super_messages
  for each row execute function public.enforce_super_message_outreach();

-- ---------------------------------------------------------------------------
-- 4) Leave Inquiry
-- ---------------------------------------------------------------------------
create or replace function public.leave_inquiry(p_group_id uuid)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_group public.groups;
  v_role text;
  v_renters_left integer;
  v_members_left integer;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into v_group from public.groups g where g.id = p_group_id;
  if v_group.id is null or v_group.type is distinct from 'listing_inquiry' then
    raise exception 'This is not an inquiry.' using errcode = 'P0002', hint = 'not_inquiry';
  end if;
  select m.role into v_role from public.group_members m
   where m.group_id = p_group_id and m.user_id = v_uid and m.status = 'active';
  if v_role is null then raise exception 'You are not in this inquiry.'; end if;

  update public.group_members set status = 'left'
   where group_id = p_group_id and user_id = v_uid;

  select count(*) into v_members_left from public.group_members m
   where m.group_id = p_group_id and m.status = 'active';
  select count(*) into v_renters_left from public.group_members m
   where m.group_id = p_group_id and m.status = 'active'
     and not coalesce(m.is_host, false)
     and m.user_id is distinct from v_group.host_id;

  -- Archive, never delete: no renter left, nobody left, or the admin is the only member left.
  if v_renters_left = 0 or v_members_left = 0 or (v_role = 'admin' and v_members_left <= 1) then
    update public.groups set is_archived = true, updated_at = now() where id = p_group_id;
    return 'archived';
  end if;
  return 'left';
end $function$;

revoke all on function public.leave_inquiry(uuid) from public, anon;
grant execute on function public.leave_inquiry(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5) Messages badge = unread messages
-- ---------------------------------------------------------------------------
create or replace function public.my_unread_message_count()
 returns integer
 language sql
 stable security definer
 set search_path to ''
as $function$
  with me as (select (select auth.uid()) as uid)
  select (
    select count(*)
      from public.messages m
      join public.matches mt on mt.id = m.match_id
      cross join me
     where me.uid is not null
       and me.uid in (mt.user_id_1, mt.user_id_2)
       and mt.status = 'matched'
       and m.sender_id is distinct from me.uid
       and coalesce(m.read, false) = false
       and m.deleted_at is null
       and not exists (
         select 1 from public.direct_chat_reads r
          where r.match_id = m.match_id and r.user_id = me.uid and m.created_at <= r.read_through)
       and not exists (
         select 1 from public.blocked_users b
          where b.blocker_id = me.uid
            and b.blocked_id = case when mt.user_id_1 = me.uid then mt.user_id_2 else mt.user_id_1 end)
  ) + (
    select count(*)
      from public.group_messages gm
      join public.group_members mem on mem.group_id = gm.group_id and mem.status = 'active'
      join public.groups g on g.id = gm.group_id
      cross join me
     where me.uid is not null
       and mem.user_id = me.uid
       and not coalesce(g.is_archived, false)
       and gm.sender_id is distinct from me.uid
       and coalesce(gm.message_type, 'text') <> 'system'
       and gm.deleted_at is null
       and not (coalesce(gm.read_by, '{}'::uuid[]) @> array[me.uid])
       and (mem.joined_at is null or gm.created_at >= mem.joined_at)
       and not exists (select 1 from public.blocked_users b where b.blocker_id = me.uid and b.blocked_id = gm.sender_id)
  );
$function$;

revoke all on function public.my_unread_message_count() from public, anon;
grant execute on function public.my_unread_message_count() to authenticated, service_role;
