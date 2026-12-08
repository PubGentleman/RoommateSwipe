-- Draft 131 (Dec 7 2026, fix-everything): store the deck's compatibility score on interest cards and matches.
-- Before: record_swipe(uuid,text) and check_mutual_match never wrote compatibility_score (0 of 173 cards, all matches null).
-- Design (why pass-through and not a SQL re-implementation): the deck score comes from the shared TS scorer
-- (_shared/matching: confidence-weighted categories, starter-default guard, neighborhood distance tables, GTFS station
-- areas, the viewer's private commute overlap and slider weights). A second copy in SQL would drift from what the card
-- shows the first time any weight changes. So the client passes the exact number it showed, and the server only accepts an
-- integer 0..100 (anything else is refused, null = unknown). This adds no new forgery surface: the sender could already
-- INSERT their own interest_cards row with any compatibility_score directly (RLS insert policy + column grant). What this
-- draft adds on the trust side: recipients and match participants can no longer UPDATE compatibility_score (guards below).
-- Match score = rounded mean of the two cards' non-null scores (each side's deck number); one side known -> that number.
-- Built on the LIVE definitions read with pg_get_functiondef at 10:40 PM ET (record_swipe after drafts 80/98/110,
-- check_mutual_match, both guards). Only the score lines are new.
BEGIN;

DROP FUNCTION IF EXISTS public.record_swipe(uuid, text);
CREATE OR REPLACE FUNCTION public.record_swipe(p_recipient_id uuid, p_action text, p_score integer DEFAULT NULL)
 RETURNS public.interest_cards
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

  -- one writer at a time per pair (double click / two tabs)
  PERFORM pg_advisory_xact_lock(hashtext('swipe:' || v_uid::text || ':' || p_recipient_id::text));

  SELECT * INTO v_existing FROM public.interest_cards ic
   WHERE ic.sender_id = v_uid AND ic.recipient_id = p_recipient_id FOR UPDATE;

  IF v_existing.id IS NOT NULL THEN
    IF v_existing.action IN ('like', 'super_interest') THEN
      -- already liked: nothing to change (a later pass does not take a like back); fill a missing score only
      IF v_existing.compatibility_score IS NULL AND p_score IS NOT NULL AND p_action = 'like' THEN
        UPDATE public.interest_cards SET compatibility_score = p_score WHERE id = v_existing.id RETURNING * INTO v_existing;
      END IF;
      RETURN v_existing;
    END IF;
    DELETE FROM public.interest_cards WHERE id = v_existing.id;   -- an old pass: replace it
  END IF;

  INSERT INTO public.interest_cards (sender_id, recipient_id, action, compatibility_score)
  VALUES (v_uid, p_recipient_id, p_action, coalesce(p_score, v_existing.compatibility_score))
  RETURNING * INTO v_card;
  RETURN v_card;
END $function$;
REVOKE ALL ON FUNCTION public.record_swipe(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_swipe(uuid, text, integer) TO authenticated, service_role;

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
  v_reverse_score integer;
  v_score integer;
begin
  if new.action in ('like', 'super_interest') then
    select true, ic.compatibility_score into reverse_exists, v_reverse_score
      from public.interest_cards ic
     where ic.sender_id = new.recipient_id and ic.recipient_id = new.sender_id and ic.action in ('like', 'super_interest')
     limit 1;
    reverse_exists := coalesce(reverse_exists, false);

    if reverse_exists then
      -- each side's card holds the score that side's deck showed; the match keeps their rounded mean (or the one known)
      v_score := case
        when new.compatibility_score is not null and v_reverse_score is not null then round((new.compatibility_score + v_reverse_score) / 2.0)::integer
        else coalesce(new.compatibility_score, v_reverse_score) end;
      mtype := case when new.action = 'super_interest' then 'super_interest' else 'mutual' end;
      select id into existing_id from public.matches
       where (user_id_1 = new.sender_id and user_id_2 = new.recipient_id) or (user_id_1 = new.recipient_id and user_id_2 = new.sender_id)
       limit 1;
      if existing_id is not null then
        -- do not downgrade a mutual/super_interest thread; an existing 'cold' thread becomes the mutual one
        update public.matches set status = 'matched',
               match_type = case when match_type = 'cold' then mtype else match_type end,
               compatibility_score = coalesce(v_score, compatibility_score)
         where id = existing_id;
        new_match_id := existing_id;
      else
        new_match_id := gen_random_uuid();
        insert into public.matches (id, user_id_1, user_id_2, match_type, status, compatibility_score)
        values (new_match_id, least(new.sender_id, new.recipient_id), greatest(new.sender_id, new.recipient_id), mtype, 'matched', v_score)
        on conflict (user_id_1, user_id_2) do update set status = 'matched',
               compatibility_score = coalesce(excluded.compatibility_score, public.matches.compatibility_score)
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

-- Recipients may still mark a card accepted/passed, but not rewrite the sender's score.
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
  if current_user in ('authenticated', 'anon') and new.compatibility_score is distinct from old.compatibility_score then
    raise exception 'interest_cards: compatibility_score cannot be changed' using errcode = '42501';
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
       or new.created_at is distinct from old.created_at
       or new.compatibility_score is distinct from old.compatibility_score then
      raise exception 'matches: participants, type, status, listing and score cannot be changed' using errcode = '42501';
    end if;
  end if;
  return new;
end $function$;

COMMIT;
