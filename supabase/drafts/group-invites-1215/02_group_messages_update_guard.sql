-- group-invites-1215 / 02: group_messages UPDATE hardening.
-- Live state: the UPDATE policy lets any active member update rows (needed: members add themselves to read_by), and the
-- BEFORE UPDATE trigger limits non-senders to read_by, except a group admin could rewrite content. Now:
--   * sender: may edit / delete own message (unchanged);
--   * group admin (non-sender): may only remove a message (deleted_at null -> set, content = 'This message was removed by an admin');
--   * other members: read_by += own id only (unchanged).
-- DELETE: no DELETE policy exists on group_messages, so client deletes are refused (unchanged; checked).
CREATE OR REPLACE FUNCTION public.group_messages_guard_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare uid uuid := (select auth.uid());
begin
  if uid is null then return new; end if; -- service role / SQL editor
  if new.group_id is distinct from old.group_id or new.sender_id is distinct from old.sender_id or new.created_at is distinct from old.created_at then
    raise exception 'group_messages: group_id, sender_id and created_at cannot be changed' using errcode = '42501';
  end if;
  if uid is distinct from old.sender_id then
    if new.content is distinct from old.content or new.deleted_at is distinct from old.deleted_at then
      if not public.is_group_admin(old.group_id) then
        raise exception 'group_messages: only the sender or a group admin can change content' using errcode = '42501';
      end if;
      -- group-invites-1215: admin moderation is remove-only (soft delete with the standard notice), never a rewrite.
      if old.deleted_at is not null or new.deleted_at is null or new.content is distinct from 'This message was removed by an admin' then
        raise exception 'group_messages: a group admin can remove a message but not edit it' using errcode = '42501';
      end if;
    end if;
    if new.message_type is distinct from old.message_type or new.reply_to_id is distinct from old.reply_to_id or new.edited_at is distinct from old.edited_at
       or new.metadata is distinct from old.metadata then                                   -- NEW: metadata (attachment path/url) is sender-only
      raise exception 'group_messages: only the sender can change this message' using errcode = '42501';
    end if;
    if new.read_by is distinct from old.read_by then
      if exists (select 1 from unnest(coalesce(new.read_by, '{}')) u(id) where u.id <> uid and not (u.id = any (coalesce(old.read_by, '{}'))))
         or exists (select 1 from unnest(coalesce(old.read_by, '{}')) u(id) where not (u.id = any (coalesce(new.read_by, '{}')))) then
        raise exception 'group_messages: read_by may only gain your own id' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$function$
;;
