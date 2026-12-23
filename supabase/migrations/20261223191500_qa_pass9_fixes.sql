-- Pass 9 (qa11) fixes (Dec 23, 2026):
-- 1. create_group: default is_discoverable to coalesce(p_is_discoverable, p_is_visible_to_hosts, true)
--    so newly created public/discoverable roommate groups appear immediately on /groups, /groups/open,
--    and host group discovery surfaces (previous definition omitted is_discoverable, falling back to false).
--    Does NOT mutate existing rows in public.groups.
-- 2. record_swipe: add optional p_listing_id uuid default null so accepting a listing inquiry preserves
--    listing_id on the reverse interest_cards row (and therefore on matches via check_mutual_match).
-- 3. check_mutual_match: include the matched person's safe display_name (no age/birthday/occupation/gender/zodiac)
--    in the match notification body instead of hardcoded "You matched with someone!", and preserve listing_id.
-- 4. respond_to_group_invite: record a group_declined notification on decline (unread for inviter, read for decliner)
--    so /WebActivityFeed Groups tab shows declined invites without bumping the decliner's unread badge.

-- 1. public.create_group
DROP FUNCTION IF EXISTS public.create_group(
  text, text, text, text, integer, integer, integer, date, text, boolean
);

CREATE OR REPLACE FUNCTION public.create_group(
  p_name text,
  p_description text DEFAULT NULL::text,
  p_city text DEFAULT NULL::text,
  p_state text DEFAULT NULL::text,
  p_max_members integer DEFAULT 4,
  p_budget_min integer DEFAULT NULL::integer,
  p_budget_max integer DEFAULT NULL::integer,
  p_move_in_date date DEFAULT NULL::date,
  p_photo_url text DEFAULT NULL::text,
  p_is_visible_to_hosts boolean DEFAULT true,
  p_is_discoverable boolean DEFAULT NULL::boolean
)
RETURNS public.groups
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
declare
  v_uid uuid := (select auth.uid());
  v_name text := btrim(coalesce(p_name, ''));
  v_visible boolean := coalesce(p_is_visible_to_hosts, true);
  v_discoverable boolean := coalesce(p_is_discoverable, v_visible);
  g public.groups;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.users u where u.id = v_uid) then
    raise exception 'Finish setting up your account before creating a group.';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 100 then
    raise exception 'Group name must be 1 to 100 characters.';
  end if;
  if p_description is not null and char_length(p_description) > 500 then
    raise exception 'Description must be 500 characters or fewer.';
  end if;
  if coalesce(p_max_members, 4) not between 2 and 6 then
    raise exception 'A group can have 2 to 6 members.';
  end if;
  if (select count(*) from public.groups x where x.created_by = v_uid and coalesce(x.is_archived, false) = false) >= 5 then
    raise exception 'You can have up to 5 active groups.';
  end if;
  insert into public.groups (name, description, city, state, max_members, budget_min, budget_max,
                             move_in_date, photo_url, created_by, type, is_visible_to_hosts, is_discoverable)
  values (v_name, nullif(btrim(coalesce(p_description, '')), ''), p_city, p_state, coalesce(p_max_members, 4),
          p_budget_min, p_budget_max, p_move_in_date, p_photo_url, v_uid, 'roommate', v_visible, v_discoverable)
  returning * into g;
  insert into public.group_members (group_id, user_id, role, status) values (g.id, v_uid, 'admin', 'active');
  return g;
end $function$;

REVOKE ALL ON FUNCTION public.create_group(
  text, text, text, text, integer, integer, integer, date, text, boolean, boolean
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_group(
  text, text, text, text, integer, integer, integer, date, text, boolean, boolean
) TO authenticated, service_role;

-- 2. public.record_swipe
DROP FUNCTION IF EXISTS public.record_swipe(uuid, text, integer);

CREATE OR REPLACE FUNCTION public.record_swipe(
  p_recipient_id uuid,
  p_action text,
  p_score integer DEFAULT NULL::integer,
  p_listing_id uuid DEFAULT NULL::uuid
)
RETURNS public.interest_cards
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_existing public.interest_cards;
  v_card public.interest_cards;
  v_listing_id uuid := p_listing_id;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('like', 'pass') THEN
    RAISE EXCEPTION 'Unknown swipe action.' USING errcode = '22023';
  END IF;
  IF p_score IS NOT NULL AND (p_score < 0 OR p_score > 100) THEN
    RAISE EXCEPTION 'Compatibility score must be between 0 and 100.' USING errcode = '22023';
  END IF;
  IF p_recipient_id IS NULL OR p_recipient_id = v_uid THEN
    RAISE EXCEPTION 'You cannot swipe on yourself.' USING errcode = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_recipient_id AND coalesce(u.is_deleted, false) = false) THEN
    RAISE EXCEPTION 'This profile is no longer available.' USING errcode = 'P0002';
  END IF;
  IF EXISTS (SELECT 1 FROM public.blocked_users b
              WHERE (b.blocker_id = v_uid AND b.blocked_id = p_recipient_id)
                 OR (b.blocker_id = p_recipient_id AND b.blocked_id = v_uid)) THEN
    RAISE EXCEPTION 'This profile is no longer available.' USING errcode = '42501';
  END IF;
  IF v_listing_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.listings l WHERE l.id = v_listing_id) THEN
    v_listing_id := NULL;
  END IF;

  -- one writer at a time per pair (double click / two tabs)
  PERFORM pg_advisory_xact_lock(hashtext('swipe:' || v_uid::text || ':' || p_recipient_id::text));

  SELECT * INTO v_existing FROM public.interest_cards ic
   WHERE ic.sender_id = v_uid AND ic.recipient_id = p_recipient_id FOR UPDATE;

  IF v_existing.id IS NOT NULL THEN
    IF v_existing.action IN ('like', 'super_interest') THEN
      -- already liked: fill a missing score or missing listing_id only
      IF p_action = 'like' AND (
        (v_existing.compatibility_score IS NULL AND p_score IS NOT NULL)
        OR (v_existing.listing_id IS NULL AND v_listing_id IS NOT NULL)
      ) THEN
        UPDATE public.interest_cards
           SET compatibility_score = coalesce(compatibility_score, p_score),
               listing_id = coalesce(listing_id, v_listing_id)
         WHERE id = v_existing.id
         RETURNING * INTO v_existing;
      END IF;
      RETURN v_existing;
    END IF;
    DELETE FROM public.interest_cards WHERE id = v_existing.id;   -- an old pass: replace it
  END IF;

  INSERT INTO public.interest_cards (sender_id, recipient_id, action, compatibility_score, listing_id)
  VALUES (v_uid, p_recipient_id, p_action, coalesce(p_score, v_existing.compatibility_score), coalesce(v_listing_id, v_existing.listing_id))
  RETURNING * INTO v_card;
  RETURN v_card;
END $function$;

REVOKE ALL ON FUNCTION public.record_swipe(uuid, text, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_swipe(uuid, text, integer, uuid) TO authenticated, service_role;

-- 3. public.check_mutual_match (trigger helper — no direct client execute)
CREATE OR REPLACE FUNCTION public.check_mutual_match()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
declare
  reverse_exists boolean;
  existing_id uuid;
  new_match_id uuid;
  mtype text;
  v_reverse_score integer;
  v_score integer;
  v_reverse_listing_id uuid;
  v_listing_id uuid;
  v_sender_name text;
  v_recipient_name text;
  v_listing_json jsonb;
begin
  if new.action in ('like', 'super_interest') then
    select true, ic.compatibility_score, ic.listing_id
      into reverse_exists, v_reverse_score, v_reverse_listing_id
      from public.interest_cards ic
     where ic.sender_id = new.recipient_id and ic.recipient_id = new.sender_id and ic.action in ('like', 'super_interest')
     order by (ic.listing_id is not null) desc, ic.created_at desc
     limit 1;
    reverse_exists := coalesce(reverse_exists, false);

    if reverse_exists then
      v_score := case
        when new.compatibility_score is not null and v_reverse_score is not null then round((new.compatibility_score + v_reverse_score) / 2.0)::integer
        else coalesce(new.compatibility_score, v_reverse_score) end;
      v_listing_id := coalesce(new.listing_id, v_reverse_listing_id);
      mtype := case when new.action = 'super_interest' then 'super_interest' else 'mutual' end;
      select id into existing_id from public.matches
       where (user_id_1 = new.sender_id and user_id_2 = new.recipient_id) or (user_id_1 = new.recipient_id and user_id_2 = new.sender_id)
       limit 1;
      if existing_id is not null then
        update public.matches set status = 'matched',
               match_type = case when match_type = 'cold' then mtype else match_type end,
               compatibility_score = coalesce(v_score, compatibility_score),
               listing_id = coalesce(public.matches.listing_id, v_listing_id)
         where id = existing_id;
        new_match_id := existing_id;
      else
        new_match_id := gen_random_uuid();
        insert into public.matches (id, user_id_1, user_id_2, match_type, status, compatibility_score, listing_id)
        values (new_match_id, least(new.sender_id, new.recipient_id), greatest(new.sender_id, new.recipient_id), mtype, 'matched', v_score, v_listing_id)
        on conflict (user_id_1, user_id_2) do update set status = 'matched',
               compatibility_score = coalesce(excluded.compatibility_score, public.matches.compatibility_score),
               listing_id = coalesce(public.matches.listing_id, excluded.listing_id)
        returning id into new_match_id;
      end if;

      select coalesce(nullif(btrim(u.display_name), ''), nullif(btrim(u.first_name), ''), 'someone')
        into v_sender_name
        from public.users u
       where u.id = new.sender_id and coalesce(u.is_deleted, false) = false;
      select coalesce(nullif(btrim(u.display_name), ''), nullif(btrim(u.first_name), ''), 'someone')
        into v_recipient_name
        from public.users u
       where u.id = new.recipient_id and coalesce(u.is_deleted, false) = false;

      v_sender_name := coalesce(v_sender_name, 'someone');
      v_recipient_name := coalesce(v_recipient_name, 'someone');
      v_listing_json := case when v_listing_id is not null then jsonb_build_object('listing_id', v_listing_id) else '{}'::jsonb end;

      insert into public.notifications (user_id, type, title, body, data)
      values
        (
          new.sender_id,
          'match',
          'New Match!',
          'You matched with ' || v_recipient_name || '!',
          jsonb_build_object('match_id', new_match_id, 'other_user_id', new.recipient_id, 'other_user_name', v_recipient_name) || v_listing_json
        ),
        (
          new.recipient_id,
          'match',
          'New Match!',
          'You matched with ' || v_sender_name || '!',
          jsonb_build_object('match_id', new_match_id, 'other_user_id', new.sender_id, 'other_user_name', v_sender_name) || v_listing_json
        );
    end if;
  end if;
  return new;
end;
$function$;

REVOKE ALL ON FUNCTION public.check_mutual_match() FROM PUBLIC, anon, authenticated;

-- 4. public.respond_to_group_invite
CREATE OR REPLACE FUNCTION public.respond_to_group_invite(p_invite_id uuid, p_accept boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
declare
  v_uid uuid := (select auth.uid());
  inv public.group_invites;
  g public.groups;
  v_count integer;
  v_name text;
  v_group_name text;
begin
  if v_uid is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into inv from public.group_invites i where i.id = p_invite_id and i.invitee_id = v_uid and i.status = 'pending' for update;
  if inv.id is null then raise exception 'Invite not found or already answered.'; end if;
  if inv.created_at <= now() - interval '7 days' then
    raise exception 'This invite expired. Ask the admin to send a new one.' using errcode = 'P0001';
  end if;
  select coalesce(nullif(u.display_name, ''), u.first_name, 'Someone') into v_name from public.users u where u.id = v_uid;
  if not p_accept then
    select x.name into v_group_name from public.groups x where x.id = inv.group_id;
    update public.group_invites set status = 'declined', responded_at = now() where id = inv.id;
    if inv.inviter_id is not null then
      insert into public.notifications (user_id, type, title, body, data, read)
      values (
        inv.inviter_id,
        'group_declined',
        'Invite declined',
        coalesce(v_name, 'Someone') || ' declined your invite to "' || coalesce(v_group_name, 'your group') || '"',
        jsonb_build_object('groupId', inv.group_id, 'group_id', inv.group_id, 'inviteId', inv.id, 'userId', v_uid),
        false
      );
    end if;
    insert into public.notifications (user_id, type, title, body, data, read)
    values (
      v_uid,
      'group_declined',
      'Invite declined',
      'You declined the invite to "' || coalesce(v_group_name, 'a group') || '"',
      jsonb_build_object('groupId', inv.group_id, 'group_id', inv.group_id, 'inviteId', inv.id, 'userId', v_uid),
      true
    );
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
            jsonb_build_object('groupId', g.id, 'group_id', g.id, 'inviteId', inv.id, 'userId', v_uid), false);
  end if;
  return jsonb_build_object('group_id', g.id, 'accepted', true);
end $function$;

REVOKE ALL ON FUNCTION public.respond_to_group_invite(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_group_invite(uuid, boolean) TO authenticated, service_role;
