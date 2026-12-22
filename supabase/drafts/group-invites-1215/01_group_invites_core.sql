-- group-invites-1215 / 01: in-app "Add to group" invites (admin only, matched/chatting renters only) and member suggestions.
-- Additive: new helper functions, new table public.group_member_suggestions, new RPCs, replaces invite_to_group and
-- respond_to_group_invite (same signatures), tightens the group_invites INSERT policy (direct inserts: admin, email/phone only).
-- Errol decision (Dec 15 2026): an admin can only add renters they've matched with or have a 1:1 chat with; members suggest.

-- renter <-> renter 1:1 thread (a mutual match, or any roommate chat with messages); not listing threads, not support, not blocked.
create or replace function private.renter_dm_match(p_a uuid, p_b uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select m.id from public.matches m
   where ((m.user_id_1 = p_a and m.user_id_2 = p_b) or (m.user_id_1 = p_b and m.user_id_2 = p_a))
     and m.listing_id is null
     and not coalesce(m.is_support_thread, false)
     and (m.status = 'matched' or exists (select 1 from public.messages x where x.match_id = m.id))
     and not exists (select 1 from public.blocked_users b
                      where (b.blocker_id = p_a and b.blocked_id = p_b) or (b.blocker_id = p_b and b.blocked_id = p_a))
   order by (m.status = 'matched') desc, m.created_at desc
   limit 1
$$;
revoke all on function private.renter_dm_match(uuid, uuid) from public, anon, authenticated;

-- Shared invite checks + write. Caller-specific rules (admin, connection) are checked by the public RPCs before this.
create or replace function private.gi_send_invite(p_group uuid, p_inviter uuid, p_invitee uuid, p_card_sender uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  g public.groups; v_inv public.group_invites; v_count int; v_name text; v_match uuid; v_msg uuid;
begin
  select * into g from public.groups where id = p_group for update;
  if g.id is null or coalesce(g.is_archived, false) or not private.is_roommate_group(g.id) then
    raise exception 'This group is no longer available.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.users u where u.id = p_invitee and coalesce(u.is_deleted, false) = false and u.role = 'renter')
     or private.is_restricted(p_invitee) then
    raise exception 'Only renters can be added to a roommate group.' using errcode = '42501';
  end if;
  if exists (select 1 from public.group_member_bans b where b.group_id = g.id and b.user_id = p_invitee) then
    raise exception 'They were removed from this group. Use "Allow back" on the group page first.' using errcode = '42501';
  end if;
  if exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = p_invitee and m.status = 'active') then
    raise exception 'They are already in this group.' using errcode = 'P0001';
  end if;
  select count(*) into v_count from public.group_members m where m.group_id = g.id and m.status = 'active';
  if v_count >= coalesce(g.max_members, 4) then
    raise exception 'This group is full (% member limit).', coalesce(g.max_members, 4) using errcode = 'P0001';
  end if;
  select * into v_inv from public.group_invites i where i.group_id = g.id and i.invitee_id = p_invitee for update;
  if v_inv.id is not null and v_inv.status = 'pending' then
    raise exception 'They already have a pending invite to this group.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.group_invites i where i.inviter_id = p_inviter and i.created_at > now() - interval '1 day') >= 20 then
    raise exception 'You have sent 20 group invites today. Try again tomorrow.' using errcode = 'P0001';
  end if;
  if v_inv.id is null then
    insert into public.group_invites (group_id, inviter_id, invitee_id, status, delivery_method, delivery_status)
    values (g.id, p_inviter, p_invitee, 'pending', 'in_app', 'sent') returning * into v_inv;
  else
    update public.group_invites set status = 'pending', inviter_id = p_inviter, created_at = now(), responded_at = null,
           delivery_method = 'in_app', delivery_status = 'sent'
     where id = v_inv.id returning * into v_inv;
  end if;
  select coalesce(nullif(u.display_name, ''), u.first_name, 'Someone') into v_name from public.users u where u.id = p_inviter;
  insert into public.notifications (user_id, type, title, body, data, read)
  values (p_invitee, 'group_invite', 'Group invite', coalesce(v_name, 'Someone') || ' invited you to join "' || g.name || '"',
          jsonb_build_object('groupId', g.id, 'inviterId', p_inviter, 'inviteId', v_inv.id), false);
  -- Invite card in the 1:1 chat (Join / Decline). Never block the invite if the card can't be written.
  v_match := private.renter_dm_match(p_card_sender, p_invitee);
  if v_match is not null then
    begin
      insert into public.messages (match_id, sender_id, content, message_type, metadata)
      values (v_match, p_card_sender,
              case when p_card_sender = p_inviter then 'Invited you to join "' || g.name || '"'
                   else coalesce(v_name, 'The admin') || ' invited you to join "' || g.name || '"' end,
              'group_invite',
              jsonb_build_object('inviteId', v_inv.id, 'groupId', g.id, 'groupName', g.name, 'inviterId', p_inviter))
      returning id into v_msg;
    exception when others then v_msg := null;
    end;
  end if;
  return jsonb_build_object('invite_id', v_inv.id, 'status', 'pending', 'group_id', g.id, 'match_id', v_match, 'message_id', v_msg);
end $$;
revoke all on function private.gi_send_invite(uuid, uuid, uuid, uuid) from public, anon, authenticated;

-- Admin adds a renter they matched / chat with.
create or replace function public.invite_to_group(p_group_id uuid, p_invitee_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_invitee_id is null or p_invitee_id = v_uid then raise exception 'You cannot invite yourself.'; end if;
  if private.is_restricted(v_uid) and not private.is_staff(v_uid) then raise exception 'This account is paused.' using errcode = '42501'; end if;
  if not public.is_group_admin(p_group_id) then
    raise exception 'Only the group admin can add people. Suggest them to the admin instead.' using errcode = '42501';
  end if;
  if private.renter_dm_match(v_uid, p_invitee_id) is null then
    raise exception 'You can only add renters you have matched or chatted with.' using errcode = '42501';
  end if;
  return private.gi_send_invite(p_group_id, v_uid, p_invitee_id, v_uid);
end $$;
revoke all on function public.invite_to_group(uuid, uuid) from public, anon;
grant execute on function public.invite_to_group(uuid, uuid) to authenticated;

-- Join / Decline. Re-checks size and the removed list at accept time; tells the inviter.
create or replace function public.respond_to_group_invite(p_invite_id uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  inv public.group_invites; g public.groups; v_count integer; v_name text;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into inv from public.group_invites i where i.id = p_invite_id and i.invitee_id = v_uid and i.status = 'pending' for update;
  if inv.id is null then raise exception 'Invite not found or already answered.'; end if;
  select coalesce(nullif(u.display_name, ''), u.first_name, 'Someone') into v_name from public.users u where u.id = v_uid;
  if not p_accept then
    update public.group_invites set status = 'declined', responded_at = now() where id = inv.id;
    return jsonb_build_object('group_id', inv.group_id, 'accepted', false);
  end if;
  select * into g from public.groups x where x.id = inv.group_id for update;
  if g.id is null or coalesce(g.is_archived, false) then raise exception 'This group is no longer available.'; end if;
  if exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = v_uid and m.status = 'active') then
    update public.group_invites set status = 'accepted', responded_at = now() where id = inv.id;
    return jsonb_build_object('group_id', g.id, 'accepted', true, 'already_member', true);
  end if;
  if exists (select 1 from public.group_member_bans b where b.group_id = g.id and b.user_id = v_uid) then
    raise exception 'You were removed from this group. An admin has to let you back in.' using errcode = '42501';
  end if;
  select count(*) into v_count from public.group_members m where m.group_id = g.id and m.status = 'active';
  if v_count >= coalesce(g.max_members, 4) then
    raise exception 'This group is full (% member limit).', coalesce(g.max_members, 4);
  end if;
  insert into public.group_members (group_id, user_id, role, status) values (g.id, v_uid, 'member', 'active')
  on conflict (group_id, user_id) do update set status = 'active', role = 'member', joined_at = now()
    where public.group_members.status <> 'active';
  update public.group_invites set status = 'accepted', responded_at = now() where id = inv.id;
  if inv.inviter_id is not null then
    insert into public.notifications (user_id, type, title, body, data, read)
    values (inv.inviter_id, 'group_accepted', 'Invite accepted', coalesce(v_name, 'Someone') || ' joined "' || g.name || '"',
            jsonb_build_object('groupId', g.id, 'inviteId', inv.id, 'userId', v_uid), false);
  end if;
  return jsonb_build_object('group_id', g.id, 'accepted', true);
end $$;
revoke all on function public.respond_to_group_invite(uuid, boolean) from public, anon;
grant execute on function public.respond_to_group_invite(uuid, boolean) to authenticated;

-- Admin (or the inviter) cancels a pending invite. Stored as status 'expired' (the existing check constraint has no 'cancelled').
create or replace function public.cancel_group_invite(p_invite_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); inv public.group_invites;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into inv from public.group_invites i where i.id = p_invite_id for update;
  if inv.id is null or not (inv.inviter_id = v_uid or public.is_group_admin(inv.group_id)) then
    raise exception 'Invite not found.' using errcode = '42501';
  end if;
  if inv.status <> 'pending' then raise exception 'This invite was already answered.'; end if;
  update public.group_invites set status = 'expired', responded_at = now() where id = inv.id;
  return jsonb_build_object('invite_id', inv.id, 'status', 'cancelled');
end $$;
revoke all on function public.cancel_group_invite(uuid) from public, anon;
grant execute on function public.cancel_group_invite(uuid) to authenticated;

-- Invites for one group: admins see all, others only the ones they sent.
create or replace function public.list_group_invites(p_group_id uuid)
returns table (id uuid, invitee_id uuid, invitee_name text, invitee_photo text, inviter_id uuid, inviter_name text,
               status text, created_at timestamptz, responded_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, i.invitee_id, coalesce(nullif(ue.display_name, ''), 'Renter'), ue.avatar_url, i.inviter_id,
         coalesce(nullif(ur.display_name, ''), 'Someone'),
         case when i.status = 'expired' then 'cancelled' else i.status end, i.created_at, i.responded_at
    from public.group_invites i
    left join public.users ue on ue.id = i.invitee_id
    left join public.users ur on ur.id = i.inviter_id
   where i.group_id = p_group_id and i.invitee_id is not null
     and ((select auth.uid()) is not null)
     and (public.is_group_admin(p_group_id) or i.inviter_id = (select auth.uid()))
   order by (i.status = 'pending') desc, i.created_at desc
   limit 100
$$;
revoke all on function public.list_group_invites(uuid) from public, anon;
grant execute on function public.list_group_invites(uuid) to authenticated;

-- My pending invites (Groups tab), with the members so the card shows real names / photos.
create or replace function public.list_my_group_invites()
returns table (id uuid, group_id uuid, group_name text, inviter_id uuid, inviter_name text, created_at timestamptz,
               member_count int, max_members int, members jsonb)
language sql stable security definer set search_path = '' as $$
  select i.id, g.id, g.name, i.inviter_id, coalesce(nullif(ur.display_name, ''), 'Someone'), i.created_at,
         (select count(*)::int from public.group_members m where m.group_id = g.id and m.status = 'active'),
         coalesce(g.max_members, 4),
         coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(nullif(u.display_name, ''), 'Member'),
                                                       'photo', u.avatar_url, 'role', m.role) order by m.joined_at)
                     from public.group_members m join public.users u on u.id = m.user_id
                    where m.group_id = g.id and m.status = 'active'), '[]'::jsonb)
    from public.group_invites i
    join public.groups g on g.id = i.group_id
    left join public.users ur on ur.id = i.inviter_id
   where i.invitee_id = (select auth.uid()) and i.status = 'pending' and not coalesce(g.is_archived, false)
   order by i.created_at desc
$$;
revoke all on function public.list_my_group_invites() from public, anon;
grant execute on function public.list_my_group_invites() to authenticated;

-- Direct inserts (email / phone invites from the group page) are admin-only and never name an in-app invitee:
-- in-app invites go through invite_to_group, which enforces the matched/chatted rule.
drop policy if exists group_invites_insert_by_member on public.group_invites;
drop policy if exists group_invites_insert_admin_external on public.group_invites;
create policy group_invites_insert_admin_external on public.group_invites for insert to authenticated
  with check (inviter_id = (select auth.uid()) and public.is_group_admin(group_id) and invitee_id is null);

-- ---------------------------------------------------------------- member suggestions
create table if not exists public.group_member_suggestions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  suggester_id uuid not null references auth.users(id) on delete cascade,
  invitee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'cancelled')),
  invite_id uuid references public.group_invites(id) on delete set null,
  decided_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  constraint group_member_suggestions_not_self check (suggester_id <> invitee_id)
);
create unique index if not exists group_member_suggestions_one_pending
  on public.group_member_suggestions (group_id, invitee_id) where status = 'pending';
create index if not exists group_member_suggestions_suggester_idx on public.group_member_suggestions (suggester_id, created_at);
alter table public.group_member_suggestions enable row level security;
revoke all on public.group_member_suggestions from anon;
revoke insert, update, delete, truncate on public.group_member_suggestions from authenticated;
grant select on public.group_member_suggestions to authenticated;
drop policy if exists group_member_suggestions_select on public.group_member_suggestions;
create policy group_member_suggestions_select on public.group_member_suggestions for select to authenticated
  using (suggester_id = (select auth.uid()) or public.is_group_admin(group_id));

-- A member (not admin) suggests a renter they matched / chat with; every admin gets a notification + an Approve/Decline card.
create or replace function public.suggest_group_member(p_group_id uuid, p_invitee_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); g public.groups; v_count int; s public.group_member_suggestions; v_name text; v_inv text; v_admins uuid[];
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if p_invitee_id is null or p_invitee_id = v_uid then raise exception 'You cannot suggest yourself.'; end if;
  if private.is_restricted(v_uid) and not private.is_staff(v_uid) then raise exception 'This account is paused.' using errcode = '42501'; end if;
  if not public.is_group_member(p_group_id) then raise exception 'Only group members can suggest people.' using errcode = '42501'; end if;
  if public.is_group_admin(p_group_id) then raise exception 'You are the admin. Use "Add to group" instead.' using errcode = 'P0001'; end if;
  if private.renter_dm_match(v_uid, p_invitee_id) is null then
    raise exception 'You can only suggest renters you have matched or chatted with.' using errcode = '42501';
  end if;
  select * into g from public.groups where id = p_group_id for update;
  if g.id is null or coalesce(g.is_archived, false) or not private.is_roommate_group(g.id) then
    raise exception 'This group is no longer available.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.users u where u.id = p_invitee_id and coalesce(u.is_deleted, false) = false and u.role = 'renter')
     or private.is_restricted(p_invitee_id) then
    raise exception 'Only renters can be added to a roommate group.' using errcode = '42501';
  end if;
  if exists (select 1 from public.group_member_bans b where b.group_id = g.id and b.user_id = p_invitee_id) then
    raise exception 'They were removed from this group.' using errcode = '42501';
  end if;
  if exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = p_invitee_id and m.status = 'active') then
    raise exception 'They are already in this group.' using errcode = 'P0001';
  end if;
  select count(*) into v_count from public.group_members m where m.group_id = g.id and m.status = 'active';
  if v_count >= coalesce(g.max_members, 4) then
    raise exception 'This group is full (% member limit).', coalesce(g.max_members, 4) using errcode = 'P0001';
  end if;
  if exists (select 1 from public.group_invites i where i.group_id = g.id and i.invitee_id = p_invitee_id and i.status = 'pending') then
    raise exception 'They already have a pending invite to this group.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.group_member_suggestions x where x.group_id = g.id and x.invitee_id = p_invitee_id and x.status = 'pending') then
    raise exception 'Someone already suggested them. The admin has not answered yet.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.group_member_suggestions x where x.suggester_id = v_uid and x.created_at > now() - interval '1 day') >= 20 then
    raise exception 'You have made 20 suggestions today. Try again tomorrow.' using errcode = 'P0001';
  end if;
  insert into public.group_member_suggestions (group_id, suggester_id, invitee_id) values (g.id, v_uid, p_invitee_id) returning * into s;
  select coalesce(nullif(u.display_name, ''), 'A member') into v_name from public.users u where u.id = v_uid;
  select coalesce(nullif(u.display_name, ''), 'a renter') into v_inv from public.users u where u.id = p_invitee_id;
  select array_agg(m.user_id) into v_admins from public.group_members m
   where m.group_id = g.id and m.role = 'admin' and m.status = 'active' and not private.is_restricted(m.user_id);
  insert into public.notifications (user_id, type, title, body, data, read)
  select a, 'group_suggestion', 'New member suggestion', v_name || ' suggested adding ' || v_inv || ' to "' || g.name || '"',
         jsonb_build_object('groupId', g.id, 'suggestionId', s.id, 'inviteeId', p_invitee_id, 'suggesterId', v_uid), false
    from unnest(coalesce(v_admins, '{}')) a;
  return jsonb_build_object('suggestion_id', s.id, 'status', 'pending', 'admin_ids', to_jsonb(coalesce(v_admins, '{}')));
end $$;
revoke all on function public.suggest_group_member(uuid, uuid) from public, anon;
grant execute on function public.suggest_group_member(uuid, uuid) to authenticated;

-- Admin approves (sends the normal invite) or declines a suggestion. The card goes into the admin's chat with the renter
-- if they have one, otherwise into the suggester's chat with the renter.
create or replace function public.respond_to_group_suggestion(p_suggestion_id uuid, p_approve boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); s public.group_member_suggestions; r jsonb; v_sender uuid; g text;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into s from public.group_member_suggestions x where x.id = p_suggestion_id for update;
  if s.id is null or not public.is_group_admin(s.group_id) then raise exception 'Suggestion not found.' using errcode = '42501'; end if;
  if s.status <> 'pending' then raise exception 'This suggestion was already answered.'; end if;
  select name into g from public.groups where id = s.group_id;
  if not p_approve then
    update public.group_member_suggestions set status = 'declined', decided_by = v_uid, decided_at = now() where id = s.id;
    insert into public.notifications (user_id, type, title, body, data, read)
    values (s.suggester_id, 'group_suggestion_declined', 'Suggestion not approved',
            'The admin of "' || g || '" passed on your suggestion.', jsonb_build_object('groupId', s.group_id, 'suggestionId', s.id), false);
    return jsonb_build_object('suggestion_id', s.id, 'status', 'declined');
  end if;
  v_sender := case when private.renter_dm_match(v_uid, s.invitee_id) is not null then v_uid else s.suggester_id end;
  if private.renter_dm_match(s.suggester_id, s.invitee_id) is null and v_sender <> v_uid then
    raise exception 'The suggested renter is no longer connected to the member who suggested them.' using errcode = '42501';
  end if;
  r := private.gi_send_invite(s.group_id, v_uid, s.invitee_id, v_sender);
  update public.group_member_suggestions set status = 'approved', decided_by = v_uid, decided_at = now(),
         invite_id = (r->>'invite_id')::uuid where id = s.id;
  insert into public.notifications (user_id, type, title, body, data, read)
  values (s.suggester_id, 'group_suggestion_approved', 'Suggestion approved',
          'The admin of "' || g || '" sent your suggestion an invite.', jsonb_build_object('groupId', s.group_id, 'suggestionId', s.id), false);
  return r || jsonb_build_object('suggestion_id', s.id, 'invitee_id', s.invitee_id);
end $$;
revoke all on function public.respond_to_group_suggestion(uuid, boolean) from public, anon;
grant execute on function public.respond_to_group_suggestion(uuid, boolean) to authenticated;

-- Pending suggestions: for one group (admins see all, members their own) or, with null, every group I run.
create or replace function public.list_group_suggestions(p_group_id uuid default null)
returns table (id uuid, group_id uuid, group_name text, suggester_id uuid, suggester_name text, invitee_id uuid, invitee_name text,
               invitee_photo text, status text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select x.id, x.group_id, g.name, x.suggester_id, coalesce(nullif(us.display_name, ''), 'A member'), x.invitee_id,
         coalesce(nullif(ui.display_name, ''), 'Renter'), ui.avatar_url, x.status, x.created_at
    from public.group_member_suggestions x
    join public.groups g on g.id = x.group_id
    left join public.users us on us.id = x.suggester_id
    left join public.users ui on ui.id = x.invitee_id
   where (select auth.uid()) is not null
     and (p_group_id is null or x.group_id = p_group_id)
     and (public.is_group_admin(x.group_id) or x.suggester_id = (select auth.uid()))
     and (x.status = 'pending' or p_group_id is not null)
   order by (x.status = 'pending') desc, x.created_at desc
   limit 100
$$;
revoke all on function public.list_group_suggestions(uuid) from public, anon;
grant execute on function public.list_group_suggestions(uuid) to authenticated;
