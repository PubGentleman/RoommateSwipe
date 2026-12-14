-- Draft 96 (UNAPPLIED, new feature — preview review first): group showing booking on the web (Errol, Dec 7 2026 8:18 PM ET).
-- A renter group asks the host of a listing for a showing, offering 1–3 times; the host confirms one time or declines;
-- any active member (or the host) can cancel. Everyone is notified.
--   * Requester: active member of a non-archived group (regular or listing-inquiry). Not the host.
--   * Listing: active, not paused/rented. Host = assigned agent if any, else the listing host.
--   * No block between the host and any active member (draft 92 private.group_has_block_with).
--   * Times: 1–3, each at least 1 hour ahead and within 60 days. Note up to 300 characters.
--   * One open request (requested, or confirmed in the future) per group + listing.
--   * The host sees the group name and size only, never member names, until they chat.
-- Objects: public.group_showings (no client grants), trigger private.group_showings_notify,
--   public.request_group_showing(group, listing, times[], note), public.respond_group_showing(id, time|null, host_note),
--   public.cancel_group_showing(id), public.list_group_showings(group), public.list_host_showings().
-- The old pre-formed-group tour tables (group_tour_events / group_tour_rsvps) are not touched.
-- Rollback: 96_group_showings.rollback.sql   Test: 96_group_showings.test_always_aborts.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.group_showings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  host_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  requested_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  proposed_times timestamptz[] NOT NULL,
  confirmed_time timestamptz,
  status text NOT NULL DEFAULT 'requested',
  note text,
  host_note text,
  cancelled_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CONSTRAINT group_showings_status CHECK (status IN ('requested', 'confirmed', 'declined', 'cancelled')),
  CONSTRAINT group_showings_times CHECK (cardinality(proposed_times) BETWEEN 1 AND 3),
  CONSTRAINT group_showings_note_len CHECK ((note IS NULL OR char_length(note) <= 300) AND (host_note IS NULL OR char_length(host_note) <= 300))
);
CREATE INDEX IF NOT EXISTS group_showings_group ON public.group_showings (group_id, created_at DESC);
CREATE INDEX IF NOT EXISTS group_showings_host ON public.group_showings (host_id, created_at DESC);
ALTER TABLE public.group_showings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_showings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.group_showings TO service_role;

CREATE OR REPLACE FUNCTION private.group_showings_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_group text; v_title text; v_when text;
BEGIN
  SELECT coalesce(nullif(btrim(g.name), ''), 'A group') INTO v_group FROM public.groups g WHERE g.id = NEW.group_id;
  SELECT coalesce(nullif(btrim(l.title), ''), 'your listing') INTO v_title FROM public.listings l WHERE l.id = NEW.listing_id;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (NEW.host_id, 'group_showing_request', 'Showing request',
            v_group || ' asked to see ' || v_title || '. Pick a time that works.',
            jsonb_build_object('showing_id', NEW.id, 'listing_id', NEW.listing_id));
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status IN ('confirmed', 'declined') OR (NEW.status = 'cancelled' AND NEW.cancelled_by = NEW.host_id) THEN
      v_when := CASE WHEN NEW.confirmed_time IS NOT NULL
                     THEN to_char(NEW.confirmed_time AT TIME ZONE 'America/New_York', 'Dy Mon FMDD, FMHH12:MI AM') || ' ET' END;
      INSERT INTO public.notifications (user_id, type, title, body, data)
      SELECT m.user_id, 'group_showing_' || NEW.status,
             CASE NEW.status WHEN 'confirmed' THEN 'Showing confirmed' WHEN 'declined' THEN 'Showing not available' ELSE 'Showing cancelled' END,
             CASE NEW.status WHEN 'confirmed' THEN 'Your showing of ' || v_title || ' is set for ' || coalesce(v_when, 'the time you picked') || '.'
                             WHEN 'declined' THEN 'The host could not do the times you offered for ' || v_title || '.'
                             ELSE 'The host cancelled the showing of ' || v_title || '.' END,
             jsonb_build_object('showing_id', NEW.id, 'group_id', NEW.group_id, 'listing_id', NEW.listing_id)
        FROM public.group_members m
       WHERE m.group_id = NEW.group_id AND m.status = 'active' AND m.user_id <> NEW.host_id AND NOT coalesce(m.is_host, false);
    ELSIF NEW.status = 'cancelled' THEN
      INSERT INTO public.notifications (user_id, type, title, body, data)
      VALUES (NEW.host_id, 'group_showing_cancelled', 'Showing cancelled', v_group || ' cancelled their showing of ' || v_title || '.',
              jsonb_build_object('showing_id', NEW.id, 'listing_id', NEW.listing_id));
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.group_showings_notify() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS group_showings_notify ON public.group_showings;
CREATE TRIGGER group_showings_notify AFTER INSERT OR UPDATE OF status ON public.group_showings
  FOR EACH ROW EXECUTE FUNCTION private.group_showings_notify();

CREATE OR REPLACE FUNCTION public.request_group_showing(p_group_id uuid, p_listing_id uuid, p_times timestamptz[], p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  g public.groups; l public.listings; v_host uuid; t timestamptz; v_times timestamptz[]; v_row public.group_showings;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF private.is_restricted(v_uid) THEN RAISE EXCEPTION 'Your account cannot book showings right now.' USING errcode = '42501'; END IF;
  SELECT * INTO g FROM public.groups WHERE id = p_group_id;
  IF g.id IS NULL OR coalesce(g.is_archived, false)
     OR NOT EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = g.id AND m.user_id = v_uid AND m.status = 'active' AND NOT coalesce(m.is_host, false)) THEN
    RAISE EXCEPTION 'Only members of this group can book a showing.' USING errcode = '42501';
  END IF;
  SELECT * INTO l FROM public.listings WHERE id = p_listing_id;
  IF l.id IS NULL OR NOT coalesce(l.is_active, false) OR coalesce(l.is_paused, false) OR coalesce(l.is_rented, false) THEN
    RAISE EXCEPTION 'This listing is not available.' USING errcode = 'P0002';
  END IF;
  v_host := coalesce(l.assigned_agent_id, l.host_id);
  IF v_host IS NULL OR v_host = v_uid THEN RAISE EXCEPTION 'This listing is not available.' USING errcode = 'P0002'; END IF;
  IF private.group_has_block_with(g.id, v_host) OR (l.host_id IS DISTINCT FROM v_host AND private.group_has_block_with(g.id, l.host_id)) THEN
    RAISE EXCEPTION 'This listing is not available.' USING errcode = '42501';
  END IF;
  SELECT array_agg(DISTINCT x ORDER BY x) INTO v_times FROM unnest(coalesce(p_times, '{}'::timestamptz[])) x WHERE x IS NOT NULL;
  IF coalesce(cardinality(v_times), 0) NOT BETWEEN 1 AND 3 THEN
    RAISE EXCEPTION 'Offer 1 to 3 times.' USING errcode = '22023';
  END IF;
  FOREACH t IN ARRAY v_times LOOP
    IF t < now() + interval '1 hour' OR t > now() + interval '60 days' THEN
      RAISE EXCEPTION 'Pick times at least an hour from now and within 60 days.' USING errcode = '22023';
    END IF;
  END LOOP;
  IF p_note IS NOT NULL AND char_length(p_note) > 300 THEN RAISE EXCEPTION 'Your note can be up to 300 characters.' USING errcode = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('showing:' || g.id::text || l.id::text));
  IF EXISTS (SELECT 1 FROM public.group_showings s WHERE s.group_id = g.id AND s.listing_id = l.id
               AND (s.status = 'requested' OR (s.status = 'confirmed' AND s.confirmed_time > now()))) THEN
    RAISE EXCEPTION 'Your group already has a showing request for this place.' USING errcode = 'P0001', hint = 'duplicate';
  END IF;
  INSERT INTO public.group_showings (group_id, listing_id, host_id, requested_by, proposed_times, note)
  VALUES (g.id, l.id, v_host, v_uid, v_times, nullif(btrim(coalesce(p_note, '')), ''))
  RETURNING * INTO v_row;
  RETURN jsonb_build_object('id', v_row.id, 'status', v_row.status, 'proposed_times', to_jsonb(v_row.proposed_times));
END $$;
REVOKE ALL ON FUNCTION public.request_group_showing(uuid, uuid, timestamptz[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_group_showing(uuid, uuid, timestamptz[], text) TO authenticated;

CREATE OR REPLACE FUNCTION public.respond_group_showing(p_showing_id uuid, p_time timestamptz, p_host_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); s public.group_showings;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  SELECT * INTO s FROM public.group_showings WHERE id = p_showing_id FOR UPDATE;
  IF s.id IS NULL OR s.host_id <> v_uid THEN RAISE EXCEPTION 'This showing request is no longer available.' USING errcode = 'P0002'; END IF;
  IF s.status <> 'requested' THEN RAISE EXCEPTION 'This showing request was already answered.' USING errcode = 'P0001'; END IF;
  IF p_host_note IS NOT NULL AND char_length(p_host_note) > 300 THEN RAISE EXCEPTION 'Your note can be up to 300 characters.' USING errcode = '22023'; END IF;
  IF p_time IS NULL THEN
    UPDATE public.group_showings SET status = 'declined', responded_at = now(), host_note = nullif(btrim(coalesce(p_host_note, '')), '')
     WHERE id = s.id;
    RETURN jsonb_build_object('id', s.id, 'status', 'declined');
  END IF;
  IF NOT (p_time = ANY (s.proposed_times)) THEN RAISE EXCEPTION 'Pick one of the times the group offered.' USING errcode = '22023'; END IF;
  IF p_time < now() THEN RAISE EXCEPTION 'That time has passed.' USING errcode = '22023'; END IF;
  UPDATE public.group_showings SET status = 'confirmed', confirmed_time = p_time, responded_at = now(),
         host_note = nullif(btrim(coalesce(p_host_note, '')), '') WHERE id = s.id;
  RETURN jsonb_build_object('id', s.id, 'status', 'confirmed', 'confirmed_time', p_time);
END $$;
REVOKE ALL ON FUNCTION public.respond_group_showing(uuid, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_group_showing(uuid, timestamptz, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_group_showing(p_showing_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); s public.group_showings;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  SELECT * INTO s FROM public.group_showings WHERE id = p_showing_id FOR UPDATE;
  IF s.id IS NULL OR NOT (s.host_id = v_uid OR EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = s.group_id AND m.user_id = v_uid AND m.status = 'active')) THEN
    RAISE EXCEPTION 'This showing is no longer available.' USING errcode = 'P0002';
  END IF;
  IF s.status NOT IN ('requested', 'confirmed') THEN RAISE EXCEPTION 'This showing is already closed.' USING errcode = 'P0001'; END IF;
  UPDATE public.group_showings SET status = 'cancelled', cancelled_by = v_uid, responded_at = now() WHERE id = s.id;
  RETURN jsonb_build_object('id', s.id, 'status', 'cancelled');
END $$;
REVOKE ALL ON FUNCTION public.cancel_group_showing(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_group_showing(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_group_showings(p_group_id uuid)
RETURNS TABLE (id uuid, listing_id uuid, listing_title text, neighborhood text, rent integer, listing_photo text,
               status text, proposed_times timestamptz[], confirmed_time timestamptz, note text, host_note text,
               requested_by_me boolean, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = p_group_id AND m.user_id = v_uid AND m.status = 'active') THEN
    RETURN;
  END IF;
  RETURN QUERY
  SELECT s.id, l.id, l.title, coalesce(nullif(btrim(l.neighborhood), ''), l.city), coalesce(l.rent, l.price),
         CASE WHEN array_length(l.photos, 1) >= 1 THEN l.photos[1] ELSE NULL END,
         s.status, s.proposed_times, s.confirmed_time, s.note, s.host_note, s.requested_by = v_uid, s.created_at
    FROM public.group_showings s JOIN public.listings l ON l.id = s.listing_id
   WHERE s.group_id = p_group_id
   ORDER BY s.created_at DESC;
END $$;
REVOKE ALL ON FUNCTION public.list_group_showings(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_group_showings(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_host_showings()
RETURNS TABLE (id uuid, listing_id uuid, listing_title text, group_id uuid, group_name text, group_size integer,
               status text, proposed_times timestamptz[], confirmed_time timestamptz, note text, host_note text, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  RETURN QUERY
  SELECT s.id, l.id, l.title, g.id, g.name,
         (SELECT count(*)::int FROM public.group_members m WHERE m.group_id = g.id AND m.status = 'active' AND NOT coalesce(m.is_host, false)),
         s.status, s.proposed_times, s.confirmed_time, s.note, s.host_note, s.created_at
    FROM public.group_showings s JOIN public.listings l ON l.id = s.listing_id JOIN public.groups g ON g.id = s.group_id
   WHERE s.host_id = v_uid AND s.created_at >= now() - interval '90 days'
   ORDER BY (s.status = 'requested') DESC, s.created_at DESC;
END $$;
REVOKE ALL ON FUNCTION public.list_host_showings() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_host_showings() TO authenticated;

COMMIT;
