-- Rollback for draft 182 (hidden 50 / rolling 24h "I'm Interested" limit). NOT APPLIED.
-- Also restores draft 161's live send_apartment_inquiry (with its inline 20/day check).
BEGIN;
DROP TRIGGER IF EXISTS interest_cards_hidden_limit ON public.interest_cards;
DROP TRIGGER IF EXISTS apartment_inquiries_hidden_limit ON public.apartment_inquiries;
DROP FUNCTION IF EXISTS public._enforce_hidden_interest_limit();
DROP FUNCTION IF EXISTS public.renter_interest_count_24h(uuid);
DROP INDEX IF EXISTS public.interest_cards_sender_created_idx;
DROP INDEX IF EXISTS public.apartment_inquiries_renter_created_idx;

-- Restore draft 161's function exactly as applied on Dec 7.
CREATE OR REPLACE FUNCTION public.send_apartment_inquiry(p_listing_id uuid, p_kind text, p_times timestamptz[] DEFAULT NULL,
  p_note text DEFAULT NULL, p_share jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  l public.listings; p public.profiles; v_name text; v_title text;
  v_times timestamptz[]; t timestamptz; v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_shared jsonb := '{}'::jsonb; v_pets text; v_match uuid; v_mstatus text; v_row public.apartment_inquiries;
  v_lines text[] := '{}'; v_text text; v_upgraded boolean := false; v_new boolean := false; v_recent int;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF private.is_restricted(v_uid) THEN RAISE EXCEPTION 'Your account cannot send inquiries right now.' USING errcode = '42501'; END IF;
  IF p_kind NOT IN ('message', 'tour') THEN RAISE EXCEPTION 'Choose a tour request or a message.' USING errcode = '22023'; END IF;
  IF v_note IS NOT NULL AND char_length(v_note) > 500 THEN RAISE EXCEPTION 'Keep your note under 500 characters.' USING errcode = '22023'; END IF;

  SELECT * INTO l FROM public.listings WHERE id = p_listing_id;
  IF l.id IS NULL OR NOT coalesce(l.is_active, false) OR coalesce(l.is_paused, false) OR coalesce(l.is_rented, false) OR l.host_id IS NULL THEN
    RAISE EXCEPTION 'This listing is not available.' USING errcode = 'P0002';
  END IF;
  IF l.host_id = v_uid THEN RAISE EXCEPTION 'This is your own listing.' USING errcode = '22023'; END IF;
  IF NOT private.apt_is_whole(l) THEN
    RAISE EXCEPTION 'Tour requests here are for whole apartments. Message the host about rooms.' USING errcode = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.blocked_users b WHERE (b.blocker_id = v_uid AND b.blocked_id = l.host_id) OR (b.blocker_id = l.host_id AND b.blocked_id = v_uid))
     OR private.is_restricted(l.host_id) THEN
    RAISE EXCEPTION 'This listing is not available.' USING errcode = '42501';
  END IF;

  IF p_kind = 'tour' THEN
    SELECT array_agg(DISTINCT x ORDER BY x) INTO v_times FROM unnest(coalesce(p_times, '{}'::timestamptz[])) x WHERE x IS NOT NULL;
    IF coalesce(cardinality(v_times), 0) NOT BETWEEN 1 AND 3 THEN RAISE EXCEPTION 'Pick 1 to 3 times that work for you.' USING errcode = '22023'; END IF;
    FOREACH t IN ARRAY v_times LOOP
      IF t < now() + interval '1 hour' OR t > now() + interval '60 days' THEN
        RAISE EXCEPTION 'Pick times at least 1 hour from now and within 60 days.' USING errcode = '22023';
      END IF;
    END LOOP;
  ELSE
    v_times := '{}'::timestamptz[];
  END IF;

  -- The renter's own facts, only the ones they ticked.
  SELECT * INTO p FROM public.profiles WHERE user_id = v_uid;
  SELECT coalesce(nullif(btrim(u.display_name), ''), 'A renter') INTO v_name FROM public.users u WHERE u.id = v_uid;
  v_shared := jsonb_build_object('name', v_name);
  IF coalesce((p_share ->> 'move_in')::boolean, false) AND p.move_in_date IS NOT NULL THEN
    v_shared := v_shared || jsonb_build_object('move_in_date', p.move_in_date);
  END IF;
  IF coalesce((p_share ->> 'household')::boolean, false) AND p.household_size IS NOT NULL THEN
    v_shared := v_shared || jsonb_build_object('household_size', p.household_size);
  END IF;
  IF coalesce((p_share ->> 'pets')::boolean, false) THEN
    v_pets := CASE p.pets WHEN 'has_dogs' THEN 'Dog' WHEN 'has_cats' THEN 'Cat' WHEN 'has_both' THEN 'Dog and cat'
                          WHEN 'has_other' THEN 'Other pet' WHEN 'no_pets' THEN 'No pets' ELSE NULL END;
    IF v_pets IS NOT NULL THEN v_shared := v_shared || jsonb_build_object('pets', v_pets); END IF;
  END IF;
  IF coalesce((p_share ->> 'budget')::boolean, false) AND coalesce(p.budget_max, 0) > 0 THEN
    v_shared := v_shared || jsonb_build_object('budget_min', CASE WHEN coalesce(p.budget_min, 0) > 0 AND p.budget_min <= p.budget_max THEN p.budget_min END,
                                               'budget_max', p.budget_max);
  END IF;

  v_title := coalesce(nullif(btrim(l.title), ''), 'your listing');

  -- An open inquiry for this listing already: a tour request upgrades it (new times), a message is just posted in the chat.
  SELECT * INTO v_row FROM public.apartment_inquiries
   WHERE renter_id = v_uid AND listing_id = l.id AND status NOT IN ('declined', 'closed') FOR UPDATE;
  IF v_row.id IS NULL THEN
    SELECT count(*) INTO v_recent FROM public.apartment_inquiries WHERE renter_id = v_uid AND created_at > now() - interval '24 hours';
    IF v_recent >= 20 THEN RAISE EXCEPTION 'You have sent 20 inquiries in the last 24 hours. Please try again tomorrow.' USING errcode = 'P0001'; END IF;
  END IF;

  -- Find or open the renter<->host chat (one thread per pair).
  SELECT m.id, m.status INTO v_match, v_mstatus FROM public.matches m
   WHERE least(m.user_id_1, m.user_id_2) = least(v_uid, l.host_id) AND greatest(m.user_id_1, m.user_id_2) = greatest(v_uid, l.host_id);
  IF v_match IS NULL THEN
    INSERT INTO public.matches (user_id_1, user_id_2, match_type, status, listing_id)
    VALUES (v_uid, l.host_id, 'cold', 'matched', l.id) RETURNING id INTO v_match;
  ELSIF v_mstatus IS DISTINCT FROM 'matched' THEN
    RAISE EXCEPTION 'You can''t message this host right now.' USING errcode = '42501';
  END IF;

  IF v_row.id IS NOT NULL THEN
    IF p_kind = 'tour' THEN
      IF v_row.status = 'tour_scheduled' THEN
        RAISE EXCEPTION 'You already have a tour booked for this apartment. See My apartments.' USING errcode = '22023';
      END IF;
      UPDATE public.apartment_inquiries
         SET kind = 'tour', status = 'sent', proposed_times = v_times, host_proposed_time = NULL, viewed_at = NULL,
             shared = v_shared, note = coalesce(v_note, note), match_id = v_match, updated_at = now()
       WHERE id = v_row.id RETURNING * INTO v_row;
      v_upgraded := true;
    ELSE
      UPDATE public.apartment_inquiries SET match_id = v_match, updated_at = now() WHERE id = v_row.id RETURNING * INTO v_row;
    END IF;
  ELSE
    INSERT INTO public.apartment_inquiries (listing_id, renter_id, host_id, match_id, kind, status, shared, note, proposed_times)
    VALUES (l.id, v_uid, l.host_id, v_match, p_kind, 'sent', v_shared, v_note, v_times) RETURNING * INTO v_row;
    v_new := true;
  END IF;

  -- One chat message with what they sent.
  IF p_kind = 'tour' THEN
    v_lines := array_append(v_lines, 'Tour request: ' || v_title);
    v_lines := array_append(v_lines, 'Times that work for me: ' || (SELECT string_agg(private.apt_fmt_time(x), '; ' ORDER BY x) FROM unnest(v_times) x));
  ELSIF v_new THEN
    v_lines := array_append(v_lines, 'Inquiry: ' || v_title);
  END IF;
  IF v_new OR v_upgraded THEN
    IF v_shared ? 'move_in_date' THEN v_lines := array_append(v_lines, 'Move-in: ' || to_char((v_shared ->> 'move_in_date')::date, 'Mon FMDD, YYYY')); END IF;
    IF v_shared ? 'household_size' THEN v_lines := array_append(v_lines, 'People moving in: ' || (v_shared ->> 'household_size')); END IF;
    IF v_shared ? 'pets' THEN v_lines := array_append(v_lines, 'Pets: ' || (v_shared ->> 'pets')); END IF;
    IF v_shared ? 'budget_max' THEN
      v_lines := array_append(v_lines, 'Budget: ' || CASE WHEN v_shared ->> 'budget_min' IS NOT NULL
        THEN '$' || to_char((v_shared ->> 'budget_min')::int, 'FM999,999') || '–' ELSE 'up to ' END || '$' || to_char((v_shared ->> 'budget_max')::int, 'FM999,999') || '/mo');
    END IF;
  END IF;
  IF v_note IS NOT NULL THEN v_lines := array_append(v_lines, v_note); END IF;
  v_text := array_to_string(v_lines, E'\n');
  IF btrim(coalesce(v_text, '')) <> '' THEN
    PERFORM private.apt_post(v_match, v_uid, v_text, v_row.id, CASE WHEN p_kind = 'tour' THEN 'tour_requested' ELSE 'inquiry' END);
  END IF;

  IF v_new OR v_upgraded THEN
    PERFORM private.apt_notify(l.host_id, CASE WHEN p_kind = 'tour' THEN 'apartment_tour_request' ELSE 'apartment_inquiry' END,
      CASE WHEN p_kind = 'tour' THEN 'New tour request' ELSE 'New apartment inquiry' END,
      v_name || CASE WHEN p_kind = 'tour' THEN ' asked to tour ' ELSE ' asked about ' END || v_title || '.', v_row.id, l.id, v_match);
  END IF;

  RETURN jsonb_build_object('inquiry_id', v_row.id, 'match_id', v_match, 'status', v_row.status, 'kind', v_row.kind, 'upgraded', v_upgraded, 'new', v_new);
END $$;

COMMIT;
