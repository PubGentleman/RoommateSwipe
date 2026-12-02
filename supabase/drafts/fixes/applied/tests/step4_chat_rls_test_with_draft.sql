
do $outer$
declare
  u1 uuid; u2 uuid; u3 uuid; u4 uuid;
  m uuid; m2 uuid; g uuid; msg1 uuid; msg2 uuid; gm1 uuid; gm2 uuid;
  out text := ''; r text;
  c_before text;
begin
  create or replace function pg_temp.t(label text, expected text, who uuid, role_ text, kind text, stmt text) returns text
  language plpgsql as $f$
  declare n bigint; res text; st text; msg text;
  begin
    begin
      perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub', who, 'role', role_)::text end, true);
      execute 'set local role ' || role_;
      if kind = 'q' then execute stmt into n; res := n::text;
      else execute stmt; get diagnostics n = row_count; res := n::text; end if;
      execute 'reset role';
    exception when others then
      get stacked diagnostics st = returned_sqlstate, msg = message_text;
      execute 'reset role';
      res := 'ERR:' || st || ':' || case when msg ilike '%row-level security%' then 'rls' when msg ilike '%permission denied%' then 'perm' when msg ilike 'messages:%' or msg ilike 'group_messages:%' then 'guard' else left(msg,40) end;
    end;
    if expected = 'ERR' then
      return (case when res like 'ERR:%' then 'PASS ' else 'FAIL ' end) || label || ' -> ' || res;
    elsif expected like 'ERR:%' then
      return (case when res like 'ERR:%' || substr(expected,5) || '%' or res like 'ERR:%:' || substr(expected,5) then 'PASS ' else 'FAIL ' end) || label || ' -> ' || res;
    else
      return (case when res = expected then 'PASS ' else 'FAIL ' end) || label || ' -> ' || res || ' (want ' || expected || ')';
    end if;
  end $f$;

  select array_agg(id order by created_at) into strict c_before from (select id, created_at from public.users order by created_at limit 4) s;
  select (c_before::uuid[])[1], (c_before::uuid[])[2], (c_before::uuid[])[3], (c_before::uuid[])[4] into u1,u2,u3,u4;

  -- ===== DDL under test (empty when testing the live policies) =====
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
as $ddl$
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
$ddl$;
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
as $ddl$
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
$ddl$;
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
as $ddl$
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
$ddl$;
drop trigger if exists trg_group_messages_guard_update on public.group_messages;
create trigger trg_group_messages_guard_update before update on public.group_messages
  for each row execute function public.group_messages_guard_update();

  -- ===== fixtures (transient, owner role) =====
  insert into public.matches(user_id_1,user_id_2,status,match_type) values (u1,u2,'matched','mutual') returning id into m;
  insert into public.matches(user_id_1,user_id_2,status,match_type) values (u3,u4,'matched','mutual') returning id into m2;
  insert into public.messages(match_id,sender_id,content) values (m,u1,'hello from u1') returning id into msg1;
  insert into public.messages(match_id,sender_id,content) values (m,u2,'hello from u2') returning id into msg2;
  insert into public.groups(name,created_by) values ('zz test group',u1) returning id into g;
  insert into public.group_members(group_id,user_id,role,status) values (g,u1,'admin','active'),(g,u2,'member','active');
  insert into public.group_messages(group_id,sender_id,content) values (g,u1,'g hello u1') returning id into gm1;
  insert into public.group_messages(group_id,sender_id,content) values (g,u2,'g hello u2') returning id into gm2;

  -- ===== A: anon =====
  out := out || pg_temp.t('A1 anon select messages','0',null,'anon','q','select count(*) from public.messages') || E'\n';
  out := out || pg_temp.t('A2 anon insert message','ERR',null,'anon','d',format('insert into public.messages(match_id,sender_id,content) values (%L,%L,%L)',m,u1,'x')) || E'\n';
  out := out || pg_temp.t('A3 anon update message','0',null,'anon','d',format('update public.messages set read=true where id=%L',msg2)) || E'\n';
  out := out || pg_temp.t('A4 anon select group_messages','0',null,'anon','q','select count(*) from public.group_messages') || E'\n';
  out := out || pg_temp.t('A5 anon insert group message','ERR',null,'anon','d',format('insert into public.group_messages(group_id,sender_id,content) values (%L,%L,%L)',g,u1,'x')) || E'\n';
  out := out || pg_temp.t('A6 anon update group message','0',null,'anon','d',format('update public.group_messages set content=%L where id=%L','hack',gm1)) || E'\n';
  -- ===== B: participant u1 (and u2) =====
  out := out || pg_temp.t('B1 participant sends as self','1',u1,'authenticated','d',format('insert into public.messages(match_id,sender_id,content) values (%L,%L,%L)',m,u1,'reply from u1')) || E'\n';
  out := out || pg_temp.t('B2 participant spoofs other sender','ERR:rls',u1,'authenticated','d',format('insert into public.messages(match_id,sender_id,content) values (%L,%L,%L)',m,u2,'spoof')) || E'\n';
  out := out || pg_temp.t('B3 participant reads thread','3',u1,'authenticated','q',format('select count(*) from public.messages where match_id=%L',m)) || E'\n';
  out := out || pg_temp.t('B4 unread count (client query shape)','1',u1,'authenticated','q',format('select count(*) from public.messages where match_id in (%L) and sender_id <> %L and read=false',m,u1)) || E'\n';
  out := out || pg_temp.t('B5 mark read (client shape)','1',u1,'authenticated','d',format('update public.messages set read=true, read_at=now() where match_id=%L and sender_id <> %L and read=false',m,u1)) || E'\n';
  out := out || pg_temp.t('B6 non-sender edits content','ERR:guard',u1,'authenticated','d',format('update public.messages set content=%L where id=%L','tampered',msg2)) || E'\n';
  out := out || pg_temp.t('B7 non-sender metadata update (client updateMessageMetadata)','1',u1,'authenticated','d',format('update public.messages set metadata=%L::jsonb where id=%L','{"k":1}',msg2)) || E'\n';
  out := out || pg_temp.t('B8 sender edits own (client editMessage)','1',u1,'authenticated','d',format('update public.messages set content=%L, edited_at=now() where id=%L and sender_id=%L','edited',msg1,u1)) || E'\n';
  out := out || pg_temp.t('B9 sender soft-deletes own (client deleteMessage)','1',u1,'authenticated','d',format('update public.messages set deleted_at=now(), content=%L where id=%L and sender_id=%L','This message was deleted',msg1,u1)) || E'\n';
  out := out || pg_temp.t('B10 move message to other match','ERR',u1,'authenticated','d',format('update public.messages set match_id=%L where id=%L',m2,msg1)) || E'\n';
  out := out || pg_temp.t('B11 change sender_id','ERR:guard',u1,'authenticated','d',format('update public.messages set sender_id=%L where id=%L',u2,msg1)) || E'\n';
  out := out || pg_temp.t('B12 other participant sends too','1',u2,'authenticated','d',format('insert into public.messages(match_id,sender_id,content,reply_to_id) values (%L,%L,%L,%L)',m,u2,'reply',msg1)) || E'\n';
  out := out || pg_temp.t('B13 sender hard-deletes own (policy untouched)','1',u2,'authenticated','d',format('delete from public.messages where id=%L and sender_id=%L',msg2,u2)) || E'\n';
  -- ===== C: non-participant u3 =====
  out := out || pg_temp.t('C1 outsider inserts into others match','ERR:rls',u3,'authenticated','d',format('insert into public.messages(match_id,sender_id,content) values (%L,%L,%L)',m,u3,'intrude')) || E'\n';
  out := out || pg_temp.t('C2 outsider reads others thread','0',u3,'authenticated','q',format('select count(*) from public.messages where match_id=%L',m)) || E'\n';
  out := out || pg_temp.t('C3 outsider updates others message','0',u3,'authenticated','d',format('update public.messages set read=true where id=%L',msg1)) || E'\n';
  out := out || pg_temp.t('C4 outsider sends in own match m2','1',u3,'authenticated','d',format('insert into public.messages(match_id,sender_id,content) values (%L,%L,%L)',m2,u3,'ok')) || E'\n';
  out := out || pg_temp.t('C5 messages list: matches visible to participant','1',u1,'authenticated','q','select count(*) from public.matches') || E'\n';
  -- ===== D: blocked sender =====
  insert into public.blocked_users(blocker_id,blocked_id) values (u2,u1);
  out := out || pg_temp.t('D1 blocked user cannot send','ERR:rls',u1,'authenticated','d',format('insert into public.messages(match_id,sender_id,content) values (%L,%L,%L)',m,u1,'blocked')) || E'\n';
  out := out || pg_temp.t('D2 blocker can still send','1',u2,'authenticated','d',format('insert into public.messages(match_id,sender_id,content) values (%L,%L,%L)',m,u2,'still ok')) || E'\n';
  delete from public.blocked_users where blocker_id=u2 and blocked_id=u1;
  -- ===== E: group chat =====
  out := out || pg_temp.t('E1 member sends group msg','1',u2,'authenticated','d',format('insert into public.group_messages(group_id,sender_id,content) values (%L,%L,%L)',g,u2,'member msg')) || E'\n';
  out := out || pg_temp.t('E2 non-member sends group msg','ERR:rls',u3,'authenticated','d',format('insert into public.group_messages(group_id,sender_id,content) values (%L,%L,%L)',g,u3,'intrude')) || E'\n';
  out := out || pg_temp.t('E3 member reads','3',u2,'authenticated','q',format('select count(*) from public.group_messages where group_id=%L',g)) || E'\n';
  out := out || pg_temp.t('E4 non-member reads','0',u3,'authenticated','q',format('select count(*) from public.group_messages where group_id=%L',g)) || E'\n';
  out := out || pg_temp.t('E5 member marks read (adds own id, client shape)','1',u2,'authenticated','d',format('update public.group_messages set read_by=(coalesce((select read_by from public.group_messages where id=%L), %L::uuid[]) || %L::uuid) where id=%L',gm1,'{}',u2,gm1)) || E'\n';
  out := out || pg_temp.t('E6 member adds someone else to read_by','ERR:guard',u2,'authenticated','d',format('update public.group_messages set read_by=%L::uuid[] where id=%L',array[u1,u2,u4],gm1)) || E'\n';
  out := out || pg_temp.t('E7 member edits others content','ERR:guard',u2,'authenticated','d',format('update public.group_messages set content=%L where id=%L','tamper',gm1)) || E'\n';
  out := out || pg_temp.t('E8 sender edits own (client editGroupMessage)','1',u2,'authenticated','d',format('update public.group_messages set content=%L, edited_at=now() where id=%L and sender_id=%L','edited',gm2,u2)) || E'\n';
  out := out || pg_temp.t('E9 sender soft-deletes own','1',u2,'authenticated','d',format('update public.group_messages set deleted_at=now(), content=%L where id=%L and sender_id=%L','This message was deleted',gm2,u2)) || E'\n';
  out := out || pg_temp.t('E10 admin removes member msg (client adminDeleteGroupMessage)','1',u1,'authenticated','d',format('update public.group_messages set deleted_at=now(), content=%L where id=%L','This message was removed by an admin',gm2)) || E'\n';
  out := out || pg_temp.t('E11 non-member updates group msg','0',u3,'authenticated','d',format('update public.group_messages set content=%L where id=%L','hack',gm1)) || E'\n';
  out := out || pg_temp.t('E12 change group_id / sender_id','ERR:guard',u1,'authenticated','d',format('update public.group_messages set sender_id=%L where id=%L',u2,gm1)) || E'\n';
  out := out || pg_temp.t('E13 group unread query shape','1',u2,'authenticated','q',format('select count(*) from public.group_messages where group_id=%L and sender_id <> %L',g,u2) ) || E'\n';
  -- ===== F: service role / owner paths (Edge Functions, SECURITY DEFINER) =====
  out := out || pg_temp.t('F1 service_role inserts system msg as any sender','1',null,'service_role','d',format('insert into public.messages(match_id,sender_id,content,message_type) values (%L,%L,%L,%L)',m,u2,'system note','system')) || E'\n';
  out := out || pg_temp.t('F2 service_role edits content','1',null,'service_role','d',format('update public.messages set content=%L where id=%L','svc edit',msg1)) || E'\n';
  out := out || pg_temp.t('F3 service_role group system msg','1',null,'service_role','d',format('insert into public.group_messages(group_id,sender_id,content,message_type) values (%L,%L,%L,%L)',g,u1,'welcome','system')) || E'\n';
  raise exception E'RESULT\n%', out;
end
$outer$;
