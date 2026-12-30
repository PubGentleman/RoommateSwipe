-- Rollback for 20261229230000_chat_cleanup_super_message_rules.sql (DRAFT, NOT APPLIED)
drop trigger if exists trg_agent_cold_outbound on public.messages;
drop trigger if exists trg_agent_cold_outbound on public.group_messages;
drop trigger if exists trg_super_message_outreach on public.super_messages;
drop function if exists public.enforce_agent_cold_outbound();
drop function if exists public.enforce_super_message_outreach();
drop function if exists public.is_accepted_super_message_seed(uuid, text, jsonb);
drop function if exists public.leave_inquiry(uuid);
drop function if exists public.my_unread_message_count();
drop function if exists public.inquiry_started_by_renter(uuid);
drop function if exists public.agent_free_unlock_matches(uuid, text);
drop function if exists public.is_in_renter_mode(uuid);
drop function if exists public.agent_company_has_paid_plan(uuid);
drop function if exists public.is_agent_or_company(uuid);

-- Restore can_send_in_match as it was on prod before this draft (without 'super_message').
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
      and (m.match_type in ('mutual', 'super_interest', 'support')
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

-- Restore enforce_host_cold_message as it was on prod before this draft.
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
  if tg_table_name = 'messages' then
    v_cold := not exists (select 1 from public.messages m where m.match_id = new.match_id and m.sender_id <> new.sender_id);
  else
    v_cold := not exists (select 1 from public.group_messages g where g.group_id = new.group_id and g.sender_id <> new.sender_id
                           and coalesce(g.message_type, 'text') <> 'system');
  end if;
  if v_cold then
    raise exception 'Post a listing to message renters first.' using errcode = 'P0001', hint = 'host_no_listing';
  end if;
  return new;
end $function$;
