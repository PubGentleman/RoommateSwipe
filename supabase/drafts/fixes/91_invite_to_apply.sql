-- Draft 91 (UNAPPLIED): "Invite to apply" for hosts (Errol approved, Dec 7 2026).
-- A host on a paid plan invites a renter to apply to one of the host's active listings, with an optional note (max 300 chars,
-- contact info removed). The renter gets a notification and sees the invite pinned at the top of Messages / My Interests with an
-- "Invited" tag. Accept -> a match (chat opens). Decline -> silent: the host only ever sees "Sent". Invites expire after 7 days.
-- Renters can turn invites off and can report the host from the invite.
--
-- Monthly invite caps (one catalog; same numbers in utils/inviteToApply.ts INVITE_MONTHLY_CAPS). Calendar month, America/New_York.
--   individual host: none 0 | starter ($19.99) 10 | pro ($49.99) 30 | business ($99.99) unlimited
--   agent (hidden in beta):  pay_per_use 0 | starter 10 | pro 30 | business unlimited
--   company (hidden in beta): none 0 | starter 10 | pro 30 | business unlimited
--
-- Objects:
--   public.host_invites                 one row per invite (pending / accepted / declined / expired)
--   public.renter_invite_preferences    renter opt-out (allow_invites, default true)
--   private.host_invite_quota(uid)      monthly cap for the host's plan (-1 = unlimited)
--   private.invite_month_start()        start of the current calendar month in New York
--   private.scrub_invite_note(text)     removes emails, phone numbers, links and social handles
--   private.expire_host_invites()       marks pending invites past expires_at as expired (cron, hourly; also done at read time)
--   public.send_invite(renter, listing, note)           SECURITY DEFINER
--   public.respond_to_host_invite(invite, accept)            SECURITY DEFINER (renter only)
--   public.list_my_invites()                            SECURITY DEFINER (renter: received; host: sent, declined shown as "sent")
--   public.get_my_invite_quota()                        SECURITY DEFINER (host: plan, cap, used, remaining, active listings)
--   public.get_my_invite_preference() / set_my_invite_preference(allow)   SECURITY DEFINER (renter opt-out)
--   trigger host_invites_notify (AFTER INSERT / AFTER UPDATE OF status): renter notified of a new invite, host notified of an accept.
-- No table grants to anon / authenticated: everything goes through the RPCs. Host swiping, Pi ranking, matches policies unchanged.
-- Rollback: 91_invite_to_apply.rollback.sql   Test: 91_invite_to_apply.test_always_aborts.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.host_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  renter_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  note text,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  responded_at timestamptz,
  match_id uuid REFERENCES public.matches(id) ON DELETE SET NULL,
  CONSTRAINT host_invites_not_self CHECK (host_id <> renter_id),
  CONSTRAINT host_invites_status CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
  CONSTRAINT host_invites_note_len CHECK (note IS NULL OR char_length(note) <= 300)
);
-- no duplicate pending invite per renter + listing (expired ones are marked 'expired' before a new invite is checked)
CREATE UNIQUE INDEX IF NOT EXISTS host_invites_one_pending_per_renter_listing
  ON public.host_invites (renter_id, listing_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS host_invites_host_created ON public.host_invites (host_id, created_at);
CREATE INDEX IF NOT EXISTS host_invites_renter_status ON public.host_invites (renter_id, status);
ALTER TABLE public.host_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.host_invites FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.host_invites TO service_role;

CREATE TABLE IF NOT EXISTS public.renter_invite_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  allow_invites boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.renter_invite_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.renter_invite_preferences FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.renter_invite_preferences TO service_role;

CREATE TRIGGER restricted_guard BEFORE INSERT OR UPDATE ON public.host_invites
  FOR EACH ROW EXECUTE FUNCTION public.restricted_write_guard('host_id', 'renter_id');

-- ── helpers ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.host_invite_quota(p_user_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN u.role IS DISTINCT FROM 'host' THEN 0
    WHEN u.host_type = 'agent' THEN CASE lower(coalesce(u.agent_plan, '')) WHEN 'starter' THEN 10 WHEN 'pro' THEN 30 WHEN 'business' THEN -1 ELSE 0 END
    WHEN u.host_type = 'company' THEN CASE lower(coalesce(u.host_plan, '')) WHEN 'starter' THEN 10 WHEN 'pro' THEN 30 WHEN 'business' THEN -1 ELSE 0 END
    ELSE CASE lower(coalesce(u.host_plan, '')) WHEN 'starter' THEN 10 WHEN 'pro' THEN 30 WHEN 'business' THEN -1 ELSE 0 END
  END
  FROM public.users u WHERE u.id = p_user_id;
$$;
REVOKE ALL ON FUNCTION private.host_invite_quota(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.invite_month_start()
RETURNS timestamptz LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT date_trunc('month', now() AT TIME ZONE 'America/New_York') AT TIME ZONE 'America/New_York';
$$;
REVOKE ALL ON FUNCTION private.invite_month_start() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.scrub_invite_note(p_text text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE v text := coalesce(p_text, '');
BEGIN
  v := regexp_replace(v, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '', 'g');                 -- emails
  v := regexp_replace(v, '(https?://|www\.)\S+', '', 'gi');                                           -- links
  v := regexp_replace(v, '\m(instagram|insta|ig|whatsapp|telegram|snapchat|snap|tiktok|facebook|fb)\M\s*[:@-]?\s*@?[A-Za-z0-9._]{2,}', '', 'gi'); -- social handles
  v := regexp_replace(v, '(^|\s)@[A-Za-z0-9._]{2,}', ' ', 'g');                                       -- @handles
  v := regexp_replace(v, '\+?\(?\d[\d\s().-]{6,}\d', '', 'g');                                        -- phone numbers (8+ digits)
  v := btrim(regexp_replace(v, '\s{2,}', ' ', 'g'));
  RETURN nullif(left(v, 300), '');
END $$;
REVOKE ALL ON FUNCTION private.scrub_invite_note(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.expire_host_invites()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_n integer;
BEGIN
  UPDATE public.host_invites SET status = 'expired'
   WHERE status = 'pending' AND expires_at <= now();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION private.expire_host_invites() FROM PUBLIC, anon, authenticated;

-- ── notification trigger ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION private.host_invites_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_hood text;
  v_rent integer;
  v_renter_name text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT coalesce(nullif(btrim(l.neighborhood), ''), nullif(btrim(l.city), ''), 'New York'), coalesce(l.rent, l.price)
      INTO v_hood, v_rent
      FROM public.listings l WHERE l.id = NEW.listing_id;
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (NEW.renter_id, 'host_invite', 'You''re invited to apply',
            'A host invited you to apply to their room in ' || coalesce(v_hood, 'New York')
              || CASE WHEN v_rent IS NOT NULL THEN ', $' || to_char(v_rent, 'FM999,999,999') ELSE '' END,
            jsonb_build_object('invite_id', NEW.id, 'listing_id', NEW.listing_id, 'host_id', NEW.host_id));
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted' THEN
    SELECT coalesce(nullif(btrim(u.first_name), ''), 'A renter') INTO v_renter_name FROM public.users u WHERE u.id = NEW.renter_id;
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (NEW.host_id, 'host_invite_accepted', 'Invite accepted',
            v_renter_name || ' accepted your invite to apply. Say hello in Messages.',
            jsonb_build_object('invite_id', NEW.id, 'listing_id', NEW.listing_id, 'match_id', NEW.match_id, 'renter_id', NEW.renter_id));
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.host_invites_notify() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER host_invites_notify AFTER INSERT OR UPDATE OF status ON public.host_invites
  FOR EACH ROW EXECUTE FUNCTION private.host_invites_notify();

-- ── send ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.send_invite(p_renter_id uuid, p_listing_id uuid, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cap integer;
  v_used integer;
  v_note text;
  v_row public.host_invites;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF p_renter_id IS NULL OR p_renter_id = v_uid THEN RAISE EXCEPTION 'Pick a renter to invite.' USING errcode = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid AND u.role = 'host' AND coalesce(u.is_deleted, false) = false) THEN
    RAISE EXCEPTION 'Only hosts can send invites to apply.' USING errcode = '42501';
  END IF;
  v_cap := coalesce(private.host_invite_quota(v_uid), 0);
  IF v_cap = 0 THEN
    RAISE EXCEPTION 'Invites to apply are part of the paid host plans.' USING errcode = 'P0001', hint = 'upgrade';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_renter_id AND u.role = 'renter' AND coalesce(u.is_deleted, false) = false) THEN
    RAISE EXCEPTION 'This renter is no longer available.' USING errcode = 'P0002';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.listings l
                  WHERE l.id = p_listing_id AND l.host_id = v_uid
                    AND coalesce(l.is_active, false) AND NOT coalesce(l.is_paused, false) AND NOT coalesce(l.is_rented, false)) THEN
    RAISE EXCEPTION 'Pick one of your active listings.' USING errcode = '22023';
  END IF;
  IF private.users_blocked(v_uid, p_renter_id) THEN
    RAISE EXCEPTION 'You cannot invite this renter.' USING errcode = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.renter_invite_preferences p WHERE p.user_id = p_renter_id AND p.allow_invites = false) THEN
    RAISE EXCEPTION 'This renter is not accepting invites from hosts.' USING errcode = 'P0001', hint = 'opted_out';
  END IF;
  IF p_note IS NOT NULL AND char_length(p_note) > 300 THEN
    RAISE EXCEPTION 'Your note can be up to 300 characters.' USING errcode = '22023';
  END IF;
  v_note := private.scrub_invite_note(p_note);

  PERFORM pg_advisory_xact_lock(hashtext('invite:' || v_uid::text));
  PERFORM private.expire_host_invites();

  IF EXISTS (SELECT 1 FROM public.host_invites i WHERE i.renter_id = p_renter_id AND i.listing_id = p_listing_id AND i.status = 'pending') THEN
    RAISE EXCEPTION 'You already invited this renter to this listing.' USING errcode = 'P0001', hint = 'duplicate';
  END IF;
  IF EXISTS (SELECT 1 FROM public.host_invites i WHERE i.host_id = v_uid AND i.renter_id = p_renter_id AND i.listing_id = p_listing_id AND i.status = 'accepted') THEN
    RAISE EXCEPTION 'This renter already accepted your invite to this listing.' USING errcode = 'P0001', hint = 'duplicate';
  END IF;

  SELECT count(*) INTO v_used FROM public.host_invites i
   WHERE i.host_id = v_uid AND i.created_at >= private.invite_month_start();
  IF v_cap > 0 AND v_used >= v_cap THEN
    RAISE EXCEPTION 'You have used all % invites for this month. Your invites reset on the 1st.', v_cap USING errcode = 'P0001', hint = 'cap';
  END IF;

  INSERT INTO public.host_invites (host_id, renter_id, listing_id, note)
  VALUES (v_uid, p_renter_id, p_listing_id, v_note)
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'id', v_row.id, 'status', 'sent', 'expires_at', v_row.expires_at, 'note', v_row.note,
    'monthly_limit', v_cap, 'used', v_used + 1,
    'remaining', CASE WHEN v_cap < 0 THEN -1 ELSE greatest(v_cap - v_used - 1, 0) END);
END $$;
REVOKE ALL ON FUNCTION public.send_invite(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_invite(uuid, uuid, text) TO authenticated;

-- ── respond ──────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.respond_to_host_invite(p_invite_id uuid, p_accept boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_inv public.host_invites;
  v_match uuid;
  v_match_status text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  SELECT * INTO v_inv FROM public.host_invites WHERE id = p_invite_id FOR UPDATE;
  IF v_inv.id IS NULL OR v_inv.renter_id <> v_uid THEN
    RAISE EXCEPTION 'This invite is no longer available.' USING errcode = 'P0002';
  END IF;
  IF v_inv.status = 'pending' AND v_inv.expires_at <= now() THEN
    UPDATE public.host_invites SET status = 'expired' WHERE id = v_inv.id;
    RAISE EXCEPTION 'This invite has expired.' USING errcode = 'P0001', hint = 'expired';
  END IF;
  IF v_inv.status <> 'pending' THEN
    IF v_inv.status = 'accepted' AND p_accept THEN
      RETURN jsonb_build_object('invite_id', v_inv.id, 'status', 'accepted', 'match_id', v_inv.match_id);
    END IF;
    RAISE EXCEPTION 'You already answered this invite.' USING errcode = 'P0001';
  END IF;

  IF NOT p_accept THEN
    UPDATE public.host_invites SET status = 'declined', responded_at = now() WHERE id = v_inv.id;
    RETURN jsonb_build_object('invite_id', v_inv.id, 'status', 'declined', 'match_id', NULL);
  END IF;

  IF private.users_blocked(v_inv.host_id, v_inv.renter_id) THEN
    RAISE EXCEPTION 'This invite is no longer available.' USING errcode = '42501';
  END IF;

  SELECT id, status INTO v_match, v_match_status FROM public.matches
   WHERE (user_id_1 = v_inv.host_id AND user_id_2 = v_inv.renter_id) OR (user_id_1 = v_inv.renter_id AND user_id_2 = v_inv.host_id)
   LIMIT 1;
  IF v_match IS NULL THEN
    INSERT INTO public.matches (user_id_1, user_id_2, match_type, status, listing_id)
    VALUES (least(v_inv.host_id, v_inv.renter_id), greatest(v_inv.host_id, v_inv.renter_id), 'mutual', 'matched', v_inv.listing_id)
    ON CONFLICT (user_id_1, user_id_2) DO UPDATE SET status = 'matched'
    RETURNING id INTO v_match;
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (v_inv.renter_id, 'match', 'New Match!', 'You matched with a host!', jsonb_build_object('match_id', v_match, 'other_user_id', v_inv.host_id));
  ELSE
    UPDATE public.matches SET status = 'matched', listing_id = coalesce(listing_id, v_inv.listing_id) WHERE id = v_match;
  END IF;

  UPDATE public.host_invites SET status = 'accepted', responded_at = now(), match_id = v_match WHERE id = v_inv.id;
  RETURN jsonb_build_object('invite_id', v_inv.id, 'status', 'accepted', 'match_id', v_match);
END $$;
REVOKE ALL ON FUNCTION public.respond_to_host_invite(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_host_invite(uuid, boolean) TO authenticated;

-- ── lists ────────────────────────────────────────────────────────────────────
-- Renter rows: pending, not expired. Host rows: everything this month-ish; declined/expired are shown as 'sent' (silent decline).
CREATE OR REPLACE FUNCTION public.list_my_invites()
RETURNS TABLE (
  id uuid, direction text, status text, note text, created_at timestamptz, expires_at timestamptz,
  listing_id uuid, listing_title text, neighborhood text, rent integer, listing_photo text,
  other_user_id uuid, other_name text, match_id uuid
) LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  PERFORM private.expire_host_invites();
  RETURN QUERY
  SELECT i.id,
         CASE WHEN i.renter_id = v_uid THEN 'received' ELSE 'sent' END,
         CASE WHEN i.host_id = v_uid AND i.status IN ('declined', 'expired', 'pending') THEN 'sent' ELSE i.status END,
         i.note, i.created_at, i.expires_at,
         l.id, l.title, coalesce(nullif(btrim(l.neighborhood), ''), l.city), coalesce(l.rent, l.price),
         CASE WHEN array_length(l.photos, 1) >= 1 THEN l.photos[1] ELSE NULL END,
         CASE WHEN i.renter_id = v_uid THEN i.host_id ELSE i.renter_id END,
         CASE WHEN i.renter_id = v_uid THEN 'Host'
              ELSE coalesce(nullif(btrim(r.first_name), ''), 'Renter') END,
         CASE WHEN i.status = 'accepted' THEN i.match_id ELSE NULL END
    FROM public.host_invites i
    JOIN public.listings l ON l.id = i.listing_id
    JOIN public.users r ON r.id = i.renter_id
    JOIN public.users h ON h.id = i.host_id
   WHERE (i.renter_id = v_uid AND i.status = 'pending' AND i.expires_at > now()
          AND coalesce(h.is_deleted, false) = false AND NOT private.users_blocked(i.host_id, i.renter_id))
      OR (i.host_id = v_uid AND i.created_at >= now() - interval '60 days')
   ORDER BY i.created_at DESC;
END $$;
REVOKE ALL ON FUNCTION public.list_my_invites() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_invites() TO authenticated;

-- ── quota (host) ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_my_invite_quota()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cap integer;
  v_used integer;
  v_listings jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  v_cap := coalesce(private.host_invite_quota(v_uid), 0);
  SELECT count(*) INTO v_used FROM public.host_invites i
   WHERE i.host_id = v_uid AND i.created_at >= private.invite_month_start();
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'title', l.title,
           'neighborhood', coalesce(nullif(btrim(l.neighborhood), ''), l.city),
           'rent', coalesce(l.rent, l.price)) ORDER BY l.created_at DESC), '[]'::jsonb)
    INTO v_listings
    FROM public.listings l
   WHERE l.host_id = v_uid AND coalesce(l.is_active, false) AND NOT coalesce(l.is_paused, false) AND NOT coalesce(l.is_rented, false);
  RETURN jsonb_build_object(
    'paid', v_cap <> 0,
    'monthly_limit', v_cap,
    'used', v_used,
    'remaining', CASE WHEN v_cap < 0 THEN -1 ELSE greatest(v_cap - v_used, 0) END,
    'resets_at', (private.invite_month_start() + interval '1 month'),
    'listings', v_listings);
END $$;
REVOKE ALL ON FUNCTION public.get_my_invite_quota() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_invite_quota() TO authenticated;

-- ── renter opt-out ───────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_my_invite_preference()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce((SELECT p.allow_invites FROM public.renter_invite_preferences p WHERE p.user_id = auth.uid()), true);
$$;
REVOKE ALL ON FUNCTION public.get_my_invite_preference() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_invite_preference() TO authenticated;

CREATE OR REPLACE FUNCTION public.set_my_invite_preference(p_allow boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  INSERT INTO public.renter_invite_preferences (user_id, allow_invites, updated_at)
  VALUES (v_uid, coalesce(p_allow, true), now())
  ON CONFLICT (user_id) DO UPDATE SET allow_invites = excluded.allow_invites, updated_at = now();
  RETURN coalesce(p_allow, true);
END $$;
REVOKE ALL ON FUNCTION public.set_my_invite_preference(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_invite_preference(boolean) TO authenticated;

-- ── expiry job (hourly, SQL only, no secret) ─────────────────────────────────
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-host-invites') THEN PERFORM cron.unschedule('expire-host-invites'); END IF;
  PERFORM cron.schedule('expire-host-invites', '15 * * * *', $c$select private.expire_host_invites()$c$);
END $$;

COMMIT;
