-- CTO-242 fix 1: host Roommates deck message preferences.
-- The host deck read public.users.open_to_host_messages / accept_super_messages directly, but
-- authenticated has no SELECT on those columns (403 / 42501), so the "open to host messages"
-- label and the Super button never reflected the renter's choices.
--
-- This narrow SECURITY DEFINER read returns only the two flags the deck needs, only to host
-- accounts, only for a bounded list of renter ids, and only for renters that host could already
-- see in the deck (renters open to host browsing, or renters who showed interest in one of the
-- host's listings). Blocked users (either direction), deleted, restricted and suspended renters
-- are left out, so the client treats them as unknown and never offers Super.
-- No column grants on public.users are changed. No gender fields are read.

CREATE OR REPLACE FUNCTION public.get_host_deck_message_prefs(p_renter_ids uuid[])
 RETURNS TABLE(renter_id uuid, open_to_host_messages boolean, accept_super_messages boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in.' USING errcode = '42501';
  END IF;

  SELECT coalesce(u.role, 'renter') INTO v_role FROM public.users u WHERE u.id = v_uid;
  IF NOT FOUND
     OR NOT (v_role IN ('host', 'agent', 'company', 'landlord') OR public.is_acting_host(v_uid)) THEN
    RAISE EXCEPTION 'Only host accounts can read renter message preferences.' USING errcode = '42501';
  END IF;

  IF p_renter_ids IS NULL OR cardinality(p_renter_ids) = 0 THEN
    RETURN;
  END IF;
  IF cardinality(p_renter_ids) > 100 THEN
    RAISE EXCEPTION 'too_many_renters' USING errcode = '22023';
  END IF;

  RETURN QUERY
  SELECT u.id,
         coalesce(u.open_to_host_messages, false),
         coalesce(u.accept_super_messages, true)
    FROM public.users u
   WHERE u.id = ANY (p_renter_ids)
     AND u.id <> v_uid
     AND coalesce(u.role, 'renter') = 'renter'
     AND NOT coalesce(u.is_deleted, false)
     AND NOT coalesce(u.account_restricted, false)
     AND coalesce(u.status, 'active') NOT IN ('suspended', 'banned', 'restricted')
     AND NOT EXISTS (
       SELECT 1 FROM public.blocked_users b
        WHERE (b.blocker_id = v_uid AND b.blocked_id = u.id)
           OR (b.blocker_id = u.id AND b.blocked_id = v_uid)
     )
     AND (
       coalesce(u.accept_agent_offers, false)
       OR EXISTS (
         SELECT 1 FROM public.interest_cards ic
         JOIN public.listings l ON l.id = ic.listing_id
         WHERE ic.sender_id = u.id AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
       )
       OR EXISTS (
         SELECT 1 FROM public.listing_room_interests lri
         JOIN public.listings l ON l.id = lri.listing_id
         WHERE lri.user_id = u.id AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
       )
       OR EXISTS (
         SELECT 1 FROM public.listing_interactions li
         JOIN public.listings l ON l.id = li.listing_id
         WHERE li.user_id = u.id
           AND li.action IN ('like', 'save', 'super_interest', 'inquire')
           AND (l.host_id = v_uid OR l.assigned_agent_id = v_uid)
       )
     );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_host_deck_message_prefs(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_host_deck_message_prefs(uuid[]) TO authenticated;
