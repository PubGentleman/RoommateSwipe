-- Draft 95b: host Invite to apply (draft 91) and host group invites (draft 95) share ONE monthly cap. send_invite and
-- get_my_invite_quota now count both tables via private.host_invites_used_month (created by draft 95). Apply after 91 and 95.
-- Only these two function bodies change (create or replace, same signatures, grants unchanged). Rollback: 95b_invite_quota_counts_groups.rollback.sql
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

  v_used := private.host_invites_used_month(v_uid);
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
  v_used := private.host_invites_used_month(v_uid);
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
