-- Rollback for 20261229240000_chat_leave_conversation.sql
-- Restores my_unread_message_count() to the Phase A definition.

drop function if exists public.chat_leave_capabilities();
drop function if exists public.my_hidden_conversations();
drop function if exists public.leave_conversation(uuid);
drop table if exists public.conversation_hides;

create or replace function public.my_unread_message_count()
returns integer
language sql
stable
security definer
set search_path = ''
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
