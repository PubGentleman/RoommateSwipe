-- DRAFT 02 - NOT APPLIED. Fixes (security): any signed-in user could INSERT into `messages` with any match_id
-- (policy only checked sender_id = auth.uid()); participants could rewrite ANY column of ANY message in a match;
-- `group_messages` had no UPDATE policy at all, so edit / delete / "mark read" silently did nothing.
-- Verified read-only against the live DB on Dec 2 2026:
--   messages policies: INSERT "Match participants can send messages" WITH CHECK (auth.uid() = sender_id) only;
--                      UPDATE "Recipients can update messages (mark read)" USING participant, no column limits;
--   group_messages policies: INSERT/SELECT by membership only; no UPDATE/DELETE policy.
--   matches(user_id_1, user_id_2, ...), blocked_users(blocker_id, blocked_id), is_group_member(uuid), is_group_admin(uuid) exist.
-- Additive + idempotent. Rollback: 02_chat_rls_membership.rollback.sql
-- Service role (Edge Functions, SQL editor) has auth.uid() = NULL and is never restricted by the guards below.

-- 1) Helper: may the signed-in user post in this 1:1 match? (participant AND not blocked by the other person)
create or replace function public.can_send_in_match(p_match uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.matches m
    where m.id = p_match
      and (select auth.uid()) in (m.user_id_1, m.user_id_2)
      and not exists (
        select 1 from public.blocked_users b
        where b.blocker_id = case when m.user_id_1 = (select auth.uid()) then m.user_id_2 else m.user_id_1 end
          and b.blocked_id = (select auth.uid())
      )
  );
$$;
revoke all on function public.can_send_in_match(uuid) from public, anon;
grant execute on function public.can_send_in_match(uuid) to authenticated;

-- 2) messages INSERT: must be the sender AND a participant of the match (and not blocked by the other side)
drop policy if exists "Match participants can send messages" on public.messages;
create policy "Match participants can send messages" on public.messages
  for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.can_send_in_match(match_id));

-- 3) messages UPDATE guard: ids/time are immutable; a non-sender may only change read state and response metadata
--    (client: markMessagesRead -> read/read_at; updateMessageMetadata -> metadata; edit/delete are sender-only).
create or replace function public.messages_guard_update()
returns trigger
language plpgsql
set search_path = public
as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then return new; end if; -- service role / SQL editor
  if new.match_id is distinct from old.match_id
     or new.sender_id is distinct from old.sender_id
     or new.created_at is distinct from old.created_at then
    raise exception 'messages: match_id, sender_id and created_at cannot be changed' using errcode = '42501';
  end if;
  if uid is distinct from old.sender_id then
    if new.content is distinct from old.content
       or new.message_type is distinct from old.message_type
       or new.reply_to_id is distinct from old.reply_to_id
       or new.edited_at is distinct from old.edited_at
       or new.deleted_at is distinct from old.deleted_at then
      raise exception 'messages: only the sender can change message content' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_messages_guard_update on public.messages;
create trigger trg_messages_guard_update before update on public.messages
  for each row execute function public.messages_guard_update();

-- 4) group_messages: members may update (edit/delete own, mark read); guard limits what can change
drop policy if exists "Group members can update group messages" on public.group_messages;
create policy "Group members can update group messages" on public.group_messages
  for update to authenticated
  using (public.is_group_member(group_id))
  with check (public.is_group_member(group_id));

create or replace function public.group_messages_guard_update()
returns trigger
language plpgsql
set search_path = public
as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then return new; end if; -- service role / SQL editor
  if new.group_id is distinct from old.group_id
     or new.sender_id is distinct from old.sender_id
     or new.created_at is distinct from old.created_at then
    raise exception 'group_messages: group_id, sender_id and created_at cannot be changed' using errcode = '42501';
  end if;
  if uid is distinct from old.sender_id then
    -- other members: read receipts (may only add their own id) ; group admins may also remove a message
    if new.content is distinct from old.content or new.deleted_at is distinct from old.deleted_at then
      if not public.is_group_admin(old.group_id) then
        raise exception 'group_messages: only the sender or a group admin can change content' using errcode = '42501';
      end if;
    end if;
    if new.message_type is distinct from old.message_type
       or new.reply_to_id is distinct from old.reply_to_id
       or new.edited_at is distinct from old.edited_at then
      raise exception 'group_messages: only the sender can change this message' using errcode = '42501';
    end if;
    if new.read_by is distinct from old.read_by then
      if exists (
        select 1 from unnest(coalesce(new.read_by, '{}')) u(id)
        where u.id <> uid and not (u.id = any (coalesce(old.read_by, '{}')))
      ) or exists (
        select 1 from unnest(coalesce(old.read_by, '{}')) u(id)
        where not (u.id = any (coalesce(new.read_by, '{}')))
      ) then
        raise exception 'group_messages: read_by may only gain your own id' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists trg_group_messages_guard_update on public.group_messages;
create trigger trg_group_messages_guard_update before update on public.group_messages
  for each row execute function public.group_messages_guard_update();
