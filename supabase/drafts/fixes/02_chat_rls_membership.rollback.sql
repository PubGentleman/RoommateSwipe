-- ROLLBACK for 02_chat_rls_membership.sql (restores the previous, weaker policies).
drop trigger if exists trg_group_messages_guard_update on public.group_messages;
drop function if exists public.group_messages_guard_update();
drop policy if exists "Group members can update group messages" on public.group_messages;
drop trigger if exists trg_messages_guard_update on public.messages;
drop function if exists public.messages_guard_update();
drop policy if exists "Match participants can send messages" on public.messages;
create policy "Match participants can send messages" on public.messages
  for insert to public with check (auth.uid() = sender_id);
drop function if exists public.can_send_in_match(uuid);
