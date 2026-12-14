-- Rollback for draft 131: restore the live definitions captured 10:40 PM ET Dec 7 2026 (pg_get_functiondef).
-- Stored scores written while 131 was live stay in the rows (harmless; set them back to null with the last line if wanted).
BEGIN;
DROP FUNCTION IF EXISTS public.record_swipe(uuid, text, integer);
CREATE OR REPLACE FUNCTION public.record_swipe(p_recipient_id uuid, p_action text)
 RETURNS interest_cards
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_existing public.interest_cards;
  v_card public.interest_cards;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('like', 'pass') THEN
    RAISE EXCEPTION 'Unknown swipe action.' USING errcode = '22023';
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

  -- one writer at a time per pair (double click / two tabs)
  PERFORM pg_advisory_xact_lock(hashtext('swipe:' || v_uid::text || ':' || p_recipient_id::text));

  SELECT * INTO v_existing FROM public.interest_cards ic
   WHERE ic.sender_id = v_uid AND ic.recipient_id = p_recipient_id FOR UPDATE;

  IF v_existing.id IS NOT NULL THEN
    IF v_existing.action IN ('like', 'super_interest') THEN
      RETURN v_existing;                       -- already liked: nothing to change (a later pass does not take a like back)
    END IF;
    DELETE FROM public.interest_cards WHERE id = v_existing.id;   -- an old pass: replace it
  END IF;

  INSERT INTO public.interest_cards (sender_id, recipient_id, action)
  VALUES (v_uid, p_recipient_id, p_action)
  RETURNING * INTO v_card;
  RETURN v_card;
END $function$;
CREATE OR REPLACE FUNCTION public.check_mutual_match()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  reverse_exists boolean;
  existing_id uuid;
  new_match_id uuid;
  mtype text;
begin
  if new.action in ('like', 'super_interest') then
    select exists(
      select 1 from public.interest_cards
      where sender_id = new.recipient_id and recipient_id = new.sender_id and action in ('like', 'super_interest')
    ) into reverse_exists;

    if reverse_exists then
      mtype := case when new.action = 'super_interest' then 'super_interest' else 'mutual' end;
      select id into existing_id from public.matches
       where (user_id_1 = new.sender_id and user_id_2 = new.recipient_id) or (user_id_1 = new.recipient_id and user_id_2 = new.sender_id)
       limit 1;
      if existing_id is not null then
        -- do not downgrade a mutual/super_interest thread; an existing 'cold' thread becomes the mutual one
        update public.matches set status = 'matched',
               match_type = case when match_type = 'cold' then mtype else match_type end
         where id = existing_id;
        new_match_id := existing_id;
      else
        new_match_id := gen_random_uuid();
        insert into public.matches (id, user_id_1, user_id_2, match_type, status)
        values (new_match_id, least(new.sender_id, new.recipient_id), greatest(new.sender_id, new.recipient_id), mtype, 'matched')
        on conflict (user_id_1, user_id_2) do update set status = 'matched'
        returning id into new_match_id;
      end if;

      insert into public.notifications (user_id, type, title, body, data)
      values
        (new.sender_id, 'match', 'New Match!', 'You matched with someone!', jsonb_build_object('match_id', new_match_id, 'other_user_id', new.recipient_id)),
        (new.recipient_id, 'match', 'New Match!', 'You matched with someone!', jsonb_build_object('match_id', new_match_id, 'other_user_id', new.sender_id));
    end if;
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.interest_cards_guard_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if (select auth.uid()) is null then return new; end if;
  if new.action is distinct from old.action
     or new.sender_id is distinct from old.sender_id
     or new.recipient_id is distinct from old.recipient_id then
    raise exception 'interest_cards: action, sender_id and recipient_id cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION public.matches_guard_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_user in ('authenticated', 'anon') then
    if new.user_id_1 is distinct from old.user_id_1
       or new.user_id_2 is distinct from old.user_id_2
       or new.match_type is distinct from old.match_type
       or new.status is distinct from old.status
       or new.listing_id is distinct from old.listing_id
       or new.created_at is distinct from old.created_at then
      raise exception 'matches: participants, type, status and listing cannot be changed' using errcode = '42501';
    end if;
  end if;
  return new;
end $function$;
REVOKE ALL ON FUNCTION public.record_swipe(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_swipe(uuid, text) TO authenticated, service_role;
COMMIT;
-- optional: update public.interest_cards set compatibility_score = null where compatibility_score is not null and listing_id is null; update public.matches set compatibility_score = null;
