-- Draft 95 (UNAPPLIED, new feature — preview review first): hosts invite WHOLE GROUPS to apply (Errol, Dec 7 2026 8:18 PM ET).
-- Fits the "Invite to apply" design (fixes/invite-89/89_invite_to_apply.sql, now draft 91) and REQUIRES it applied first:
-- it reuses private.host_invite_quota, private.invite_month_start and private.scrub_invite_note, and the same rules:
-- paid host plans only, note up to 300 chars with contact info removed, 7-day expiry, silent decline (host only ever sees "Sent").
--   * A group invite counts as ONE invite against the host's monthly cap. The cap is shared with renter invites:
--     send_host_group_invite counts host_invites + host_group_invites. (Draft 91's send_invite / get_my_invite_quota count only
--     host_invites; the 2-line change so they also count group invites is in 95b_invite_quota_counts_groups.PATCH.sql.)
--   * Who can be invited: open groups only (is_discoverable, not hidden from hosts, not archived, not a listing inquiry),
--     with at least one active member, no block between the host and any active member, creator not restricted.
--   * Any ACTIVE admin of the group answers. Accept -> a listing inquiry group for that listing with all active members and the
--     host (existing type 'listing_inquiry', source_group_id = the group), already accepted with the address revealed, so the
--     group and host can chat right away. If the group already has an open inquiry on that listing it is reused.
--   * Notifications: admins on a new invite ('host_group_invite'), host on accept ('host_group_invite_accepted').
-- Objects: public.host_group_invites (no client grants), private.host_invites_used_month(uid), private.expire_host_group_invites(),
--   public.send_host_group_invite(group, listing, note), public.respond_to_host_group_invite(invite, accept),
--   public.list_my_host_group_invites() (host: sent; renter: received for groups I am an active member of; can_respond for admins).
-- Host swiping, Pi ranking and draft 91's objects are not changed.
-- Rollback: 95_host_group_invites.rollback.sql   Test: 95_host_group_invites.test_always_aborts.sql (inlines draft 91 first)
BEGIN;

CREATE TABLE IF NOT EXISTS public.host_group_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES public.listings(id) ON DELETE CASCADE,
  note text,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  responded_at timestamptz,
  responded_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  inquiry_group_id uuid REFERENCES public.groups(id) ON DELETE SET NULL,
  CONSTRAINT host_group_invites_status CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
  CONSTRAINT host_group_invites_note_len CHECK (note IS NULL OR char_length(note) <= 300)
);
CREATE UNIQUE INDEX IF NOT EXISTS host_group_invites_one_pending ON public.host_group_invites (group_id, listing_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS host_group_invites_host_created ON public.host_group_invites (host_id, created_at);
CREATE INDEX IF NOT EXISTS host_group_invites_group_status ON public.host_group_invites (group_id, status);
ALTER TABLE public.host_group_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.host_group_invites FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.host_group_invites TO service_role;

CREATE OR REPLACE FUNCTION private.host_invites_used_month(p_host uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (SELECT count(*) FROM public.host_invites i WHERE i.host_id = p_host AND i.created_at >= private.invite_month_start())::int
       + (SELECT count(*) FROM public.host_group_invites i WHERE i.host_id = p_host AND i.created_at >= private.invite_month_start())::int;
$$;
REVOKE ALL ON FUNCTION private.host_invites_used_month(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.expire_host_group_invites()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_n integer;
BEGIN
  UPDATE public.host_group_invites SET status = 'expired' WHERE status = 'pending' AND expires_at <= now();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END $$;
REVOKE ALL ON FUNCTION private.expire_host_group_invites() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.host_group_invites_notify()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_hood text; v_rent integer; v_group text;
BEGIN
  SELECT coalesce(nullif(btrim(l.neighborhood), ''), nullif(btrim(l.city), ''), 'New York'), coalesce(l.rent, l.price)
    INTO v_hood, v_rent FROM public.listings l WHERE l.id = NEW.listing_id;
  SELECT coalesce(nullif(btrim(g.name), ''), 'Your group') INTO v_group FROM public.groups g WHERE g.id = NEW.group_id;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    SELECT m.user_id, 'host_group_invite', 'Your group is invited to apply',
           'A host invited ' || v_group || ' to apply to their place in ' || coalesce(v_hood, 'New York')
             || CASE WHEN v_rent IS NOT NULL THEN ', $' || to_char(v_rent, 'FM999,999,999') ELSE '' END,
           jsonb_build_object('group_invite_id', NEW.id, 'group_id', NEW.group_id, 'listing_id', NEW.listing_id)
      FROM public.group_members m
     WHERE m.group_id = NEW.group_id AND m.role = 'admin' AND m.status = 'active' AND NOT private.is_restricted(m.user_id);
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted' THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    VALUES (NEW.host_id, 'host_group_invite_accepted', 'Group invite accepted',
            v_group || ' accepted your invite to apply. Say hello in the group chat.',
            jsonb_build_object('group_invite_id', NEW.id, 'listing_id', NEW.listing_id, 'group_id', NEW.inquiry_group_id));
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.host_group_invites_notify() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS host_group_invites_notify ON public.host_group_invites;
CREATE TRIGGER host_group_invites_notify AFTER INSERT OR UPDATE OF status ON public.host_group_invites
  FOR EACH ROW EXECUTE FUNCTION private.host_group_invites_notify();

CREATE OR REPLACE FUNCTION public.send_host_group_invite(p_group_id uuid, p_listing_id uuid, p_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_cap integer; v_used integer; v_note text;
  g public.groups;
  v_row public.host_group_invites;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid AND u.role = 'host' AND coalesce(u.is_deleted, false) = false) THEN
    RAISE EXCEPTION 'Only hosts can send invites to apply.' USING errcode = '42501';
  END IF;
  IF private.is_restricted(v_uid) THEN RAISE EXCEPTION 'Your account cannot send invites right now.' USING errcode = '42501'; END IF;
  v_cap := coalesce(private.host_invite_quota(v_uid), 0);
  IF v_cap = 0 THEN
    RAISE EXCEPTION 'Invites to apply are part of the paid host plans.' USING errcode = 'P0001', hint = 'upgrade';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.listings l
                  WHERE l.id = p_listing_id AND l.host_id = v_uid
                    AND coalesce(l.is_active, false) AND NOT coalesce(l.is_paused, false) AND NOT coalesce(l.is_rented, false)) THEN
    RAISE EXCEPTION 'Pick one of your active listings.' USING errcode = '22023';
  END IF;
  SELECT * INTO g FROM public.groups x WHERE x.id = p_group_id;
  IF g.id IS NULL OR NOT coalesce(g.is_discoverable, false) OR NOT coalesce(g.is_visible_to_hosts, true)
     OR coalesce(g.is_archived, false) OR g.type = 'listing_inquiry' OR private.is_restricted(g.created_by)
     OR private.group_visible_member_count(g.id) = 0 THEN
    RAISE EXCEPTION 'This group is not open to invites.' USING errcode = 'P0002';
  END IF;
  IF EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = g.id AND m.user_id = v_uid AND m.status = 'active') THEN
    RAISE EXCEPTION 'You are in this group.' USING errcode = '22023';
  END IF;
  IF private.group_has_block_with(g.id, v_uid) THEN
    RAISE EXCEPTION 'This group is not open to invites.' USING errcode = '42501';
  END IF;
  IF p_note IS NOT NULL AND char_length(p_note) > 300 THEN
    RAISE EXCEPTION 'Your note can be up to 300 characters.' USING errcode = '22023';
  END IF;
  v_note := private.scrub_invite_note(p_note);

  PERFORM pg_advisory_xact_lock(hashtext('invite:' || v_uid::text));
  PERFORM private.expire_host_group_invites();
  IF EXISTS (SELECT 1 FROM public.host_group_invites i WHERE i.group_id = g.id AND i.listing_id = p_listing_id AND i.status = 'pending') THEN
    RAISE EXCEPTION 'This group already has a pending invite to this listing.' USING errcode = 'P0001', hint = 'duplicate';
  END IF;
  IF EXISTS (SELECT 1 FROM public.host_group_invites i WHERE i.group_id = g.id AND i.listing_id = p_listing_id AND i.status = 'accepted') THEN
    RAISE EXCEPTION 'This group already accepted your invite to this listing.' USING errcode = 'P0001', hint = 'duplicate';
  END IF;
  v_used := private.host_invites_used_month(v_uid);
  IF v_cap > 0 AND v_used >= v_cap THEN
    RAISE EXCEPTION 'You have used all % invites for this month. Your invites reset on the 1st.', v_cap USING errcode = 'P0001', hint = 'cap';
  END IF;

  INSERT INTO public.host_group_invites (host_id, group_id, listing_id, note)
  VALUES (v_uid, g.id, p_listing_id, v_note) RETURNING * INTO v_row;
  RETURN jsonb_build_object('id', v_row.id, 'status', 'sent', 'expires_at', v_row.expires_at, 'note', v_row.note,
    'monthly_limit', v_cap, 'used', v_used + 1,
    'remaining', CASE WHEN v_cap < 0 THEN -1 ELSE greatest(v_cap - v_used - 1, 0) END);
END $$;
REVOKE ALL ON FUNCTION public.send_host_group_invite(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_host_group_invite(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.respond_to_host_group_invite(p_invite_id uuid, p_accept boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_inv public.host_group_invites;
  l public.listings;
  sg public.groups;
  q public.groups;
  v_host uuid; v_host_type text; v_count integer;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  SELECT * INTO v_inv FROM public.host_group_invites WHERE id = p_invite_id FOR UPDATE;
  IF v_inv.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = v_inv.group_id AND m.user_id = v_uid
                                                AND m.role = 'admin' AND m.status = 'active') THEN
    RAISE EXCEPTION 'This invite is no longer available.' USING errcode = 'P0002';
  END IF;
  IF v_inv.status = 'pending' AND v_inv.expires_at <= now() THEN
    UPDATE public.host_group_invites SET status = 'expired' WHERE id = v_inv.id;
    RETURN jsonb_build_object('invite_id', v_inv.id, 'status', 'expired', 'inquiry_group_id', NULL);
  END IF;
  IF v_inv.status <> 'pending' THEN
    IF v_inv.status = 'accepted' AND p_accept THEN
      RETURN jsonb_build_object('invite_id', v_inv.id, 'status', 'accepted', 'inquiry_group_id', v_inv.inquiry_group_id);
    END IF;
    RAISE EXCEPTION 'Your group already answered this invite.' USING errcode = 'P0001';
  END IF;
  IF NOT p_accept THEN
    UPDATE public.host_group_invites SET status = 'declined', responded_at = now(), responded_by = v_uid WHERE id = v_inv.id;
    RETURN jsonb_build_object('invite_id', v_inv.id, 'status', 'declined', 'inquiry_group_id', NULL);
  END IF;

  SELECT * INTO sg FROM public.groups WHERE id = v_inv.group_id;
  SELECT * INTO l FROM public.listings WHERE id = v_inv.listing_id;
  IF l.id IS NULL OR NOT coalesce(l.is_active, false) OR coalesce(l.is_rented, false) OR private.group_has_block_with(sg.id, v_inv.host_id)
     OR EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_inv.host_id AND coalesce(u.is_deleted, false)) THEN
    RAISE EXCEPTION 'This invite is no longer available.' USING errcode = 'P0002';
  END IF;
  v_host := coalesce(l.assigned_agent_id, l.host_id);
  SELECT CASE WHEN l.assigned_agent_id IS NOT NULL THEN 'agent'
              WHEN u.host_type IN ('individual', 'company', 'agent') THEN u.host_type ELSE 'individual' END
    INTO v_host_type FROM public.users u WHERE u.id = v_host;

  SELECT * INTO q FROM public.groups x
   WHERE x.type = 'listing_inquiry' AND x.listing_id = l.id AND x.source_group_id = sg.id AND NOT coalesce(x.is_archived, false)
   ORDER BY x.created_at LIMIT 1;
  IF q.id IS NULL THEN
    INSERT INTO public.groups (name, type, listing_id, host_id, host_type, listing_address, source_group_id, created_by,
                               is_archived, max_members, inquiry_status, address_revealed)
    VALUES (left(coalesce(nullif(btrim(sg.name), ''), 'Group') || ' — ' || coalesce(l.title, 'listing'), 100), 'listing_inquiry',
            l.id, v_host, coalesce(v_host_type, 'individual'), l.address, sg.id, v_uid, false, 4, 'accepted', true)
    RETURNING * INTO q;
  ELSE
    UPDATE public.groups SET inquiry_status = 'accepted', address_revealed = true WHERE id = q.id RETURNING * INTO q;
  END IF;
  INSERT INTO public.group_members (group_id, user_id, role, status)
  SELECT q.id, m.user_id, 'member', 'active' FROM public.group_members m
   WHERE m.group_id = sg.id AND m.status = 'active' AND m.user_id <> v_host AND NOT private.is_restricted(m.user_id)
  ON CONFLICT DO NOTHING;
  INSERT INTO public.group_members (group_id, user_id, role, status, is_host) VALUES (q.id, v_host, 'member', 'active', true)
  ON CONFLICT DO NOTHING;
  IF v_inv.host_id <> v_host THEN
    INSERT INTO public.group_members (group_id, user_id, role, status, is_host) VALUES (q.id, v_inv.host_id, 'member', 'active', true)
    ON CONFLICT DO NOTHING;
  END IF;
  SELECT count(*) INTO v_count FROM public.group_members m WHERE m.group_id = q.id AND m.status = 'active';
  UPDATE public.groups SET max_members = greatest(4, v_count) WHERE id = q.id;

  UPDATE public.host_group_invites SET status = 'accepted', responded_at = now(), responded_by = v_uid, inquiry_group_id = q.id
   WHERE id = v_inv.id;
  RETURN jsonb_build_object('invite_id', v_inv.id, 'status', 'accepted', 'inquiry_group_id', q.id);
END $$;
REVOKE ALL ON FUNCTION public.respond_to_host_group_invite(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_host_group_invite(uuid, boolean) TO authenticated;

-- Host rows: last 60 days; declined/expired/pending shown as 'sent' (silent decline). Renter rows: pending, unexpired invites
-- for groups I am an active member of (can_respond = I am an active admin), plus accepted ones (with the inquiry group id).
CREATE OR REPLACE FUNCTION public.list_my_host_group_invites()
RETURNS TABLE (
  id uuid, direction text, status text, note text, created_at timestamptz, expires_at timestamptz,
  group_id uuid, group_name text, group_size integer,
  listing_id uuid, listing_title text, neighborhood text, rent integer, bedrooms integer, listing_photo text,
  can_respond boolean, inquiry_group_id uuid
) LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in.' USING errcode = '42501'; END IF;
  PERFORM private.expire_host_group_invites();
  RETURN QUERY
  SELECT i.id,
         CASE WHEN i.host_id = v_uid THEN 'sent' ELSE 'received' END,
         CASE WHEN i.host_id = v_uid AND i.status IN ('declined', 'expired', 'pending') THEN 'sent' ELSE i.status END,
         i.note, i.created_at, i.expires_at,
         g.id, g.name, private.group_visible_member_count(g.id),
         l.id, l.title, coalesce(nullif(btrim(l.neighborhood), ''), l.city), coalesce(l.rent, l.price), l.bedrooms,
         CASE WHEN array_length(l.photos, 1) >= 1 THEN l.photos[1] ELSE NULL END,
         (i.host_id <> v_uid AND i.status = 'pending' AND EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = i.group_id
            AND m.user_id = v_uid AND m.role = 'admin' AND m.status = 'active')),
         CASE WHEN i.status = 'accepted' THEN i.inquiry_group_id ELSE NULL END
    FROM public.host_group_invites i
    JOIN public.groups g ON g.id = i.group_id
    JOIN public.listings l ON l.id = i.listing_id
    JOIN public.users h ON h.id = i.host_id
   WHERE (i.host_id = v_uid AND i.created_at >= now() - interval '60 days')
      OR (i.host_id <> v_uid
          AND EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = i.group_id AND m.user_id = v_uid AND m.status = 'active')
          AND ((i.status = 'pending' AND i.expires_at > now()) OR i.status = 'accepted')
          AND coalesce(h.is_deleted, false) = false AND NOT private.group_has_block_with(i.group_id, i.host_id))
   ORDER BY i.created_at DESC;
END $$;
REVOKE ALL ON FUNCTION public.list_my_host_group_invites() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_host_group_invites() TO authenticated;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-host-group-invites') THEN PERFORM cron.unschedule('expire-host-group-invites'); END IF;
  PERFORM cron.schedule('expire-host-group-invites', '20 * * * *', $c$select private.expire_host_group_invites()$c$);
END $$;

COMMIT;
