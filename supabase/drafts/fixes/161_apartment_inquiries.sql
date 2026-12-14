-- Draft 161 (Errol, Dec 7 2026 11:37 PM ET "fix everything whole apartment flow"): tour requests and inquiries for WHOLE
-- apartments, with a status the renter and the host can both see. Reuses the existing 1:1 chat (public.matches + messages):
-- every step also posts a normal chat message, so the conversation stays in Messages.
--
-- Rhome is not a broker: no screening, no credit check, no application fee, no charge of any kind. There is no plan limit
-- here (hosts are reached for free through listing inquiries, same as web "Contact host" today); only an anti-spam cap of
-- 20 new inquiries per renter per 24 hours.
--
-- Status: sent -> viewed (host opened it) -> replied (host wrote in the chat) -> tour_proposed (host suggested a time)
--         -> tour_scheduled (host confirmed one of the renter's times, or the renter accepted the host's time)
--         declined (host) / closed (renter withdrew, or host closed it).
-- What the host sees about the renter = `shared`, a snapshot the SERVER builds from the renter's own profile using ONLY the
-- items the renter ticked: name (First L., always: it is a chat), move-in date, household size, pets they have, budget range,
-- plus their note. Never gender, age, religion, race, photos, income, or the service-animal flag. No match/compatibility score.
--
-- Objects: public.apartment_inquiries (RLS on, no client grants; access only through the functions below),
--   send_apartment_inquiry(listing, kind, times[], note, share jsonb), list_my_apartment_inquiries(),
--   list_host_apartment_inquiries(), mark_apartment_inquiries_viewed(ids[]),
--   host_respond_apartment_inquiry(id, action, time, note), renter_update_apartment_inquiry(id, action),
--   trigger private.apartment_inquiry_host_replied on public.messages (host writes in the thread -> 'replied').
-- Rollback: 161_apartment_inquiries.rollback.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.apartment_inquiries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  renter_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  host_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  match_id uuid REFERENCES public.matches(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'message',
  status text NOT NULL DEFAULT 'sent',
  shared jsonb NOT NULL DEFAULT '{}'::jsonb,
  note text,
  proposed_times timestamptz[] NOT NULL DEFAULT '{}'::timestamptz[],
  host_proposed_time timestamptz,
  tour_time timestamptz,
  host_note text,
  closed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  viewed_at timestamptz,
  replied_at timestamptz,
  CONSTRAINT apartment_inquiries_kind CHECK (kind IN ('message', 'tour')),
  CONSTRAINT apartment_inquiries_status CHECK (status IN ('sent', 'viewed', 'replied', 'tour_proposed', 'tour_scheduled', 'declined', 'closed')),
  CONSTRAINT apartment_inquiries_times CHECK (cardinality(proposed_times) <= 3),
  CONSTRAINT apartment_inquiries_text_len CHECK ((note IS NULL OR char_length(note) <= 500) AND (host_note IS NULL OR char_length(host_note) <= 300)),
  CONSTRAINT apartment_inquiries_not_self CHECK (renter_id <> host_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS apartment_inquiries_one_open ON public.apartment_inquiries (renter_id, listing_id)
  WHERE status NOT IN ('declined', 'closed');
CREATE INDEX IF NOT EXISTS apartment_inquiries_host ON public.apartment_inquiries (host_id, created_at DESC);
CREATE INDEX IF NOT EXISTS apartment_inquiries_renter ON public.apartment_inquiries (renter_id, created_at DESC);
CREATE INDEX IF NOT EXISTS apartment_inquiries_match ON public.apartment_inquiries (match_id) WHERE match_id IS NOT NULL;
ALTER TABLE public.apartment_inquiries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.apartment_inquiries FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.apartment_inquiries TO service_role;

-- New York wall-clock text for chat messages and notifications.
CREATE OR REPLACE FUNCTION private.apt_fmt_time(t timestamptz)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT to_char(t AT TIME ZONE 'America/New_York', 'Dy Mon FMDD, FMHH12:MI AM') || ' ET'
$$;
REVOKE ALL ON FUNCTION private.apt_fmt_time(timestamptz) FROM PUBLIC, anon, authenticated;

-- Post one chat message as p_sender in the inquiry's thread (bypasses the client policy; the thread is the renter<->host chat).
CREATE OR REPLACE FUNCTION private.apt_post(p_match uuid, p_sender uuid, p_text text, p_inquiry uuid, p_event text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_match IS NULL THEN RETURN; END IF;
  INSERT INTO public.messages (match_id, sender_id, content, message_type, metadata)
  VALUES (p_match, p_sender, left(p_text, 2000), 'text', jsonb_build_object('kind', 'apartment_inquiry', 'inquiry_id', p_inquiry, 'event', p_event));
END $$;
REVOKE ALL ON FUNCTION private.apt_post(uuid, uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.apt_notify(p_user uuid, p_type text, p_title text, p_body text, p_inquiry uuid, p_listing uuid, p_match uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.notifications (user_id, type, title, body, data)
  VALUES (p_user, p_type, p_title, left(p_body, 300), jsonb_build_object('inquiry_id', p_inquiry, 'listing_id', p_listing, 'match_id', p_match));
END $$;
REVOKE ALL ON FUNCTION private.apt_notify(uuid, text, text, text, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.apt_is_whole(l public.listings)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN lower(coalesce(l.room_type, '')) IN ('entire', 'entire_unit', 'entire_apartment', 'entire_place', 'entire place', 'apartment', 'whole', 'studio') THEN true
    WHEN lower(coalesce(l.room_type, '')) IN ('private', 'private_room', 'room', 'shared', 'shared_room') THEN false
    ELSE coalesce(l.listing_type, '') = 'entire_apartment'
  END
$$;
REVOKE ALL ON FUNCTION private.apt_is_whole(public.listings) FROM PUBLIC, anon, authenticated;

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

CREATE OR REPLACE FUNCTION private.apt_row_json(r public.apartment_inquiries, p_for_host boolean)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', r.id, 'listing_id', r.listing_id, 'match_id', r.match_id, 'kind', r.kind, 'status', r.status,
    'shared', r.shared, 'note', r.note, 'proposed_times', to_jsonb(r.proposed_times), 'host_proposed_time', r.host_proposed_time,
    'tour_time', r.tour_time, 'host_note', r.host_note, 'created_at', r.created_at, 'updated_at', r.updated_at,
    'viewed_at', r.viewed_at, 'replied_at', r.replied_at, 'closed_by_me', r.closed_by = auth.uid(),
    'listing_title', l.title, 'neighborhood', l.neighborhood, 'rent', l.rent, 'bedrooms', l.bedrooms, 'bathrooms', l.bathrooms,
    'listing_photo', l.photos[1], 'listing_active', coalesce(l.is_active, false) AND NOT coalesce(l.is_paused, false) AND NOT coalesce(l.is_rented, false),
    'other_id', CASE WHEN p_for_host THEN r.renter_id ELSE r.host_id END,
    'other_name', coalesce(nullif(btrim(u.display_name), ''), CASE WHEN p_for_host THEN 'Renter' ELSE 'Host' END))
  FROM public.listings l, public.users u
  WHERE l.id = r.listing_id AND u.id = CASE WHEN p_for_host THEN r.renter_id ELSE r.host_id END
$$;
REVOKE ALL ON FUNCTION private.apt_row_json(public.apartment_inquiries, boolean) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.list_my_apartment_inquiries()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(private.apt_row_json(r, false) ORDER BY r.updated_at DESC), '[]'::jsonb)
    FROM public.apartment_inquiries r WHERE r.renter_id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION public.list_host_apartment_inquiries()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(private.apt_row_json(r, true) ORDER BY r.updated_at DESC), '[]'::jsonb)
    FROM public.apartment_inquiries r
   WHERE r.host_id = auth.uid() AND NOT private.is_restricted(r.renter_id)
$$;

CREATE OR REPLACE FUNCTION public.mark_apartment_inquiries_viewed(p_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  UPDATE public.apartment_inquiries SET status = 'viewed', viewed_at = now(), updated_at = now()
   WHERE id = ANY (coalesce(p_ids, '{}'::uuid[])) AND host_id = auth.uid() AND status = 'sent';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.host_respond_apartment_inquiry(p_id uuid, p_action text, p_time timestamptz DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid(); r public.apartment_inquiries; v_title text; v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_text text; v_type text; v_ntitle text; v_nbody text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF private.is_restricted(v_uid) THEN RAISE EXCEPTION 'Your account cannot do this right now.' USING errcode = '42501'; END IF;
  SELECT * INTO r FROM public.apartment_inquiries WHERE id = p_id AND host_id = v_uid FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Inquiry not found.' USING errcode = 'P0002'; END IF;
  IF r.status IN ('declined', 'closed') THEN RAISE EXCEPTION 'This inquiry is already closed.' USING errcode = '22023'; END IF;
  IF v_note IS NOT NULL AND char_length(v_note) > 300 THEN RAISE EXCEPTION 'Keep your note under 300 characters.' USING errcode = '22023'; END IF;
  SELECT coalesce(nullif(btrim(l.title), ''), 'the apartment') INTO v_title FROM public.listings l WHERE l.id = r.listing_id;

  IF p_action = 'confirm' THEN
    IF p_time IS NULL OR NOT (p_time = ANY (r.proposed_times)) THEN RAISE EXCEPTION 'Pick one of the times the renter offered.' USING errcode = '22023'; END IF;
    IF p_time < now() THEN RAISE EXCEPTION 'That time has passed. Suggest another time instead.' USING errcode = '22023'; END IF;
    UPDATE public.apartment_inquiries SET status = 'tour_scheduled', tour_time = p_time, host_proposed_time = NULL, host_note = coalesce(v_note, host_note),
           viewed_at = coalesce(viewed_at, now()), updated_at = now() WHERE id = r.id RETURNING * INTO r;
    v_text := 'Tour confirmed for ' || private.apt_fmt_time(p_time) || ' at ' || v_title || '.';
    v_type := 'apartment_tour_scheduled'; v_ntitle := 'Tour confirmed'; v_nbody := 'Your tour of ' || v_title || ' is set for ' || private.apt_fmt_time(p_time) || '.';
  ELSIF p_action = 'propose' THEN
    IF p_time IS NULL OR p_time < now() + interval '1 hour' OR p_time > now() + interval '60 days' THEN
      RAISE EXCEPTION 'Pick a time at least 1 hour from now and within 60 days.' USING errcode = '22023';
    END IF;
    UPDATE public.apartment_inquiries SET status = 'tour_proposed', kind = 'tour', host_proposed_time = p_time, tour_time = NULL, host_note = coalesce(v_note, host_note),
           viewed_at = coalesce(viewed_at, now()), updated_at = now() WHERE id = r.id RETURNING * INTO r;
    v_text := 'Could you tour ' || v_title || ' on ' || private.apt_fmt_time(p_time) || '? You can accept it in My apartments.';
    v_type := 'apartment_tour_proposed'; v_ntitle := 'Tour time suggested'; v_nbody := 'The host suggested ' || private.apt_fmt_time(p_time) || ' to tour ' || v_title || '.';
  ELSIF p_action = 'decline' THEN
    UPDATE public.apartment_inquiries SET status = 'declined', closed_by = v_uid, host_note = coalesce(v_note, host_note),
           viewed_at = coalesce(viewed_at, now()), updated_at = now() WHERE id = r.id RETURNING * INTO r;
    v_text := 'Thanks for your interest in ' || v_title || '. This one won''t work out.';
    v_type := 'apartment_inquiry_declined'; v_ntitle := 'Inquiry declined'; v_nbody := 'The host of ' || v_title || ' declined your inquiry.';
  ELSIF p_action = 'close' THEN
    UPDATE public.apartment_inquiries SET status = 'closed', closed_by = v_uid, updated_at = now() WHERE id = r.id RETURNING * INTO r;
    v_text := NULL; v_type := 'apartment_inquiry_closed'; v_ntitle := 'Inquiry closed'; v_nbody := 'The host closed your inquiry about ' || v_title || '.';
  ELSE
    RAISE EXCEPTION 'Unknown action.' USING errcode = '22023';
  END IF;

  IF v_text IS NOT NULL THEN
    PERFORM private.apt_post(r.match_id, v_uid, v_text || CASE WHEN v_note IS NOT NULL THEN E'\n' || v_note ELSE '' END, r.id, p_action);
    -- apt_post's trigger may have marked it 'replied'; put the real status back.
    UPDATE public.apartment_inquiries SET status = r.status WHERE id = r.id AND status IS DISTINCT FROM r.status;
  END IF;
  PERFORM private.apt_notify(r.renter_id, v_type, v_ntitle, v_nbody, r.id, r.listing_id, r.match_id);
  RETURN private.apt_row_json(r, true);
END $$;

CREATE OR REPLACE FUNCTION public.renter_update_apartment_inquiry(p_id uuid, p_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); r public.apartment_inquiries; v_title text; v_name text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  SELECT * INTO r FROM public.apartment_inquiries WHERE id = p_id AND renter_id = v_uid FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Inquiry not found.' USING errcode = 'P0002'; END IF;
  IF r.status IN ('declined', 'closed') THEN RAISE EXCEPTION 'This inquiry is already closed.' USING errcode = '22023'; END IF;
  SELECT coalesce(nullif(btrim(l.title), ''), 'the apartment') INTO v_title FROM public.listings l WHERE l.id = r.listing_id;
  SELECT coalesce(nullif(btrim(u.display_name), ''), 'The renter') INTO v_name FROM public.users u WHERE u.id = v_uid;

  IF p_action = 'accept' THEN
    IF r.status <> 'tour_proposed' OR r.host_proposed_time IS NULL THEN RAISE EXCEPTION 'There is no suggested time to accept.' USING errcode = '22023'; END IF;
    IF r.host_proposed_time < now() THEN RAISE EXCEPTION 'That time has passed. Send new times instead.' USING errcode = '22023'; END IF;
    UPDATE public.apartment_inquiries SET status = 'tour_scheduled', tour_time = host_proposed_time, host_proposed_time = NULL, updated_at = now()
     WHERE id = r.id RETURNING * INTO r;
    PERFORM private.apt_post(r.match_id, v_uid, 'See you then: tour on ' || private.apt_fmt_time(r.tour_time) || '.', r.id, 'accept');
    PERFORM private.apt_notify(r.host_id, 'apartment_tour_scheduled', 'Tour confirmed',
      v_name || ' accepted the tour of ' || v_title || ' on ' || private.apt_fmt_time(r.tour_time) || '.', r.id, r.listing_id, r.match_id);
  ELSIF p_action = 'withdraw' THEN
    UPDATE public.apartment_inquiries SET status = 'closed', closed_by = v_uid, updated_at = now() WHERE id = r.id RETURNING * INTO r;
    PERFORM private.apt_post(r.match_id, v_uid, 'I''m withdrawing my inquiry about ' || v_title || '. Thank you!', r.id, 'withdraw');
    PERFORM private.apt_notify(r.host_id, 'apartment_inquiry_closed', 'Inquiry withdrawn', v_name || ' withdrew their inquiry about ' || v_title || '.', r.id, r.listing_id, r.match_id);
  ELSE
    RAISE EXCEPTION 'Unknown action.' USING errcode = '22023';
  END IF;
  RETURN private.apt_row_json(r, false);
END $$;

-- The host writing in the thread counts as a reply.
CREATE OR REPLACE FUNCTION private.apartment_inquiry_host_replied()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.apartment_inquiries
     SET status = 'replied', replied_at = now(), viewed_at = coalesce(viewed_at, now()), updated_at = now()
   WHERE match_id = NEW.match_id AND host_id = NEW.sender_id AND status IN ('sent', 'viewed');
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION private.apartment_inquiry_host_replied() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS apartment_inquiry_host_replied ON public.messages;
CREATE TRIGGER apartment_inquiry_host_replied AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION private.apartment_inquiry_host_replied();

REVOKE ALL ON FUNCTION public.send_apartment_inquiry(uuid, text, timestamptz[], text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_my_apartment_inquiries() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_host_apartment_inquiries() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mark_apartment_inquiries_viewed(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.host_respond_apartment_inquiry(uuid, text, timestamptz, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.renter_update_apartment_inquiry(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_apartment_inquiry(uuid, text, timestamptz[], text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_apartment_inquiries() TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_host_apartment_inquiries() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_apartment_inquiries_viewed(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.host_respond_apartment_inquiry(uuid, text, timestamptz, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.renter_update_apartment_inquiry(uuid, text) TO authenticated;

COMMIT;
