-- CTO-63 Phase B: 1:1 "Leave conversation" (hide for the caller only) and the Leave gate.
-- Additive. Draft only: not applied to production.
-- Every SECURITY DEFINER function sets search_path = '' and schema-qualifies every reference.

create table if not exists public.conversation_hides (
  user_id uuid not null references public.users(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key (user_id, match_id)
);

alter table public.conversation_hides enable row level security;

drop policy if exists conversation_hides_select_own on public.conversation_hides;
create policy conversation_hides_select_own on public.conversation_hides
  for select to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.conversation_hides from public, anon;
grant select on table public.conversation_hides to authenticated;
grant all on table public.conversation_hides to service_role;

-- Hide a 1:1 conversation for the caller. The other person's copy and all messages stay.
-- A newer message from the other person brings it back (see my_hidden_conversations).
create or replace function public.leave_conversation(p_match_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if p_match_id is null or not exists (
    select 1 from public.matches m
     where m.id = p_match_id
       and v_uid in (m.user_id_1, m.user_id_2)
  ) then
    raise exception 'You are not in this conversation.' using errcode = '42501', hint = 'not_participant';
  end if;

  insert into public.conversation_hides (user_id, match_id, hidden_at)
  values (v_uid, p_match_id, now())
  on conflict (user_id, match_id) do update set hidden_at = excluded.hidden_at;

  return 'left';
end
$function$;

revoke all on function public.leave_conversation(uuid) from public, anon;
grant execute on function public.leave_conversation(uuid) to authenticated, service_role;

-- Conversations the caller left and that have no newer message from the other person.
create or replace function public.my_hidden_conversations()
returns table (match_id uuid, hidden_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $function$
  select h.match_id, h.hidden_at
    from public.conversation_hides h
   where h.user_id = (select auth.uid())
     and not exists (
       select 1 from public.messages m
        where m.match_id = h.match_id
          and m.sender_id is distinct from h.user_id
          and m.created_at > h.hidden_at
          and m.deleted_at is null
     );
$function$;

revoke all on function public.my_hidden_conversations() from public, anon;
grant execute on function public.my_hidden_conversations() to authenticated, service_role;

-- UI gate: Leave inquiry / Leave conversation render only when their server action exists.
create or replace function public.chat_leave_capabilities()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'leave_inquiry', exists (
      select 1
        from pg_catalog.pg_proc p
        join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname = 'leave_inquiry'
         and pg_catalog.pg_get_function_identity_arguments(p.oid) = 'p_group_id uuid'
    ),
    'leave_conversation', exists (
      select 1
        from pg_catalog.pg_proc p
        join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'
         and p.proname = 'leave_conversation'
         and pg_catalog.pg_get_function_identity_arguments(p.oid) = 'p_match_id uuid'
    )
  );
$function$;

revoke all on function public.chat_leave_capabilities() from public, anon;
grant execute on function public.chat_leave_capabilities() to authenticated, service_role;

-- Badge: same count as Phase A, minus 1:1 conversations the caller left (until the other person writes again).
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
       and not exists (
         select 1 from public.conversation_hides h
          where h.user_id = me.uid
            and h.match_id = m.match_id
            and not exists (
              select 1 from public.messages later
               where later.match_id = h.match_id
                 and later.sender_id is distinct from h.user_id
                 and later.created_at > h.hidden_at
                 and later.deleted_at is null))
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
