-- Draft 87: groups write guards that keep today's app flows working (fix list Dec 7 2026, item 11).
-- Findings still open in production (groups-e2e-report-1202.md): G-03 (direct writes to groups bypass create_group: 5,000-char names,
-- max_members 500, host_id set to a stranger, renter marks their own inquiry "accepted" and reveals the address; an ex-member creator can
-- rename/delete the group), G-04 (invitee/inviter can rewrite any column of an invite; invites to full groups / deleted accounts),
-- R10 (a soft-deleted account can still become an active member). The earlier drafts P1b / P3 revoke the direct writes and were held
-- because several app screens still insert directly; this draft guards the same rules WITHOUT revoking, so no screen breaks.
-- Guards apply to app callers only (current_user authenticated/anon) who are not staff; SECURITY DEFINER functions (create_group,
-- respond_to_inquiry, invite_to_group, respond_to_group_invite, ...) run as their owner and are not affected.
--   groups
--     * CHECK groups_name_len 1-100, groups_description_len <= 500 (production: 0 groups).
--     * UPDATE / DELETE policies: a group admin, or the agent who assembled it, or the creator while the group has no active members
--       (a directly created group before anyone joined). Replaces "Group creators can update/delete" (creator only, even after leaving).
--     * trigger groups_app_write_guard: on insert host_id / listing_address forced NULL, address_revealed false, inquiry_status only via
--       the inquiry RPC; max_members 2-6 for roommate groups; at most 5 active groups created per person (same as create_group; agent
--       groups exempt). On update: created_by, created_by_agent, host_id, type, listing_address, inquiry_status, address_revealed,
--       pi_auto_group_id, source_group_id, agent_assembled cannot be changed; max_members 2-6 and not below the active member count.
--   group_invites
--     * trigger group_invites_app_write_guard: on insert an in-app invite (invitee_id) is refused for a deleted or restricted account,
--       an archived or full group, or someone already an active member; on update ids / group / e-mail / phone / code cannot change and
--       status may only go pending -> declined (the invitee) or pending -> expired (the inviter). Accepting happens only in
--       respond_to_group_invite, which also adds the membership.
--   group_members
--     * trigger group_members_not_deleted: nobody becomes an active member while their account is deleted (all callers).
BEGIN;

ALTER TABLE public.groups
  ADD CONSTRAINT groups_name_len CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  ADD CONSTRAINT groups_description_len CHECK (description IS NULL OR char_length(description) <= 500);

CREATE OR REPLACE FUNCTION private.is_app_caller()
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT current_user IN ('authenticated', 'anon') AND NOT coalesce(private.is_staff(auth.uid()), false);
$$;
REVOKE ALL ON FUNCTION private.is_app_caller() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_app_caller() TO authenticated;

-- Guard triggers run as the CALLER (SECURITY INVOKER) so current_user tells app writes apart from SECURITY DEFINER functions;
-- the few lookups they need go through these small definer helpers.
CREATE OR REPLACE FUNCTION private.group_active_members(p_group uuid)
RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*)::int FROM public.group_members m WHERE m.group_id = p_group AND m.status = 'active';
$$;
CREATE OR REPLACE FUNCTION private.group_is_open(p_group uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.groups g WHERE g.id = p_group AND NOT coalesce(g.is_archived, false));
$$;
CREATE OR REPLACE FUNCTION private.group_has_room(p_group uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.groups g WHERE g.id = p_group
                   AND (SELECT count(*) FROM public.group_members m WHERE m.group_id = g.id AND m.status = 'active') < coalesce(g.max_members, 4));
$$;
CREATE OR REPLACE FUNCTION private.is_active_group_member(p_group uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.group_members m WHERE m.group_id = p_group AND m.user_id = p_user AND m.status = 'active');
$$;
CREATE OR REPLACE FUNCTION private.user_can_be_invited(p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user AND NOT coalesce(u.is_deleted, false) AND NOT coalesce(u.account_restricted, false));
$$;
CREATE OR REPLACE FUNCTION private.active_groups_created(p_user uuid)
RETURNS int LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*)::int FROM public.groups g WHERE g.created_by = p_user AND NOT coalesce(g.is_archived, false) AND g.created_by_agent IS NULL;
$$;
REVOKE ALL ON FUNCTION private.group_active_members(uuid), private.group_is_open(uuid), private.group_has_room(uuid),
  private.is_active_group_member(uuid, uuid), private.user_can_be_invited(uuid), private.active_groups_created(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.group_active_members(uuid), private.group_is_open(uuid), private.group_has_room(uuid),
  private.is_active_group_member(uuid, uuid), private.user_can_be_invited(uuid), private.active_groups_created(uuid) TO authenticated;

DROP POLICY IF EXISTS "Group creators can update" ON public.groups;
DROP POLICY IF EXISTS "Group creators can delete" ON public.groups;
CREATE POLICY groups_update_admin ON public.groups FOR UPDATE TO authenticated
  USING (public.is_group_admin(id) OR created_by_agent = (SELECT auth.uid())
         OR (created_by = (SELECT auth.uid()) AND private.group_active_members(id) = 0))
  WITH CHECK (public.is_group_admin(id) OR created_by_agent = (SELECT auth.uid()) OR created_by = (SELECT auth.uid()));
CREATE POLICY groups_delete_admin ON public.groups FOR DELETE TO authenticated
  USING (public.is_group_admin(id) OR created_by_agent = (SELECT auth.uid())
         OR (created_by = (SELECT auth.uid()) AND private.group_active_members(id) = 0));

CREATE OR REPLACE FUNCTION private.groups_app_write_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid(); v_n int;
BEGIN
  IF NOT private.is_app_caller() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.host_id := NULL;
    NEW.listing_address := NULL;
    NEW.address_revealed := false;
    IF NEW.type = 'listing_inquiry' THEN
      RAISE EXCEPTION 'Listing inquiries are started from the listing page.' USING errcode = '42501';
    END IF;
    NEW.inquiry_status := NULL;
    IF NEW.created_by_agent IS NOT NULL AND NEW.created_by_agent IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'You can only create groups as yourself.' USING errcode = '42501';
    END IF;
    IF NEW.created_by_agent IS NULL THEN
      v_n := private.active_groups_created(v_uid);
      IF v_n >= 5 THEN RAISE EXCEPTION 'You can have up to 5 active groups.' USING errcode = 'P0001'; END IF;
    END IF;
  ELSE
    IF NEW.created_by IS DISTINCT FROM OLD.created_by OR NEW.created_by_agent IS DISTINCT FROM OLD.created_by_agent
       OR NEW.host_id IS DISTINCT FROM OLD.host_id OR NEW.type IS DISTINCT FROM OLD.type
       OR NEW.listing_address IS DISTINCT FROM OLD.listing_address OR NEW.inquiry_status IS DISTINCT FROM OLD.inquiry_status
       OR NEW.address_revealed IS DISTINCT FROM OLD.address_revealed OR NEW.pi_auto_group_id IS DISTINCT FROM OLD.pi_auto_group_id
       OR NEW.source_group_id IS DISTINCT FROM OLD.source_group_id OR NEW.agent_assembled IS DISTINCT FROM OLD.agent_assembled THEN
      RAISE EXCEPTION 'These group details are managed by Rhome (inquiries are answered by the host).' USING errcode = '42501';
    END IF;
  END IF;
  IF coalesce(NEW.type, 'roommate') <> 'listing_inquiry' AND NEW.max_members IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.max_members IS DISTINCT FROM OLD.max_members) THEN
    IF NEW.max_members NOT BETWEEN 2 AND 6 THEN RAISE EXCEPTION 'A group can have 2 to 6 members.' USING errcode = '22023'; END IF;
    IF TG_OP = 'UPDATE' THEN
      v_n := private.group_active_members(NEW.id);
      IF NEW.max_members < v_n THEN RAISE EXCEPTION 'The group already has % members.', v_n USING errcode = '22023'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.groups_app_write_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER groups_app_write_guard BEFORE INSERT OR UPDATE ON public.groups
  FOR EACH ROW EXECUTE FUNCTION private.groups_app_write_guard();

CREATE OR REPLACE FUNCTION private.group_invites_app_write_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_uid uuid := auth.uid();
BEGIN
  IF NOT private.is_app_caller() THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'pending';
    NEW.responded_at := NULL;
    IF NOT private.group_is_open(NEW.group_id) THEN RAISE EXCEPTION 'This group is no longer available.' USING errcode = 'P0001'; END IF;
    IF NEW.invitee_id IS NOT NULL THEN
      IF NOT private.user_can_be_invited(NEW.invitee_id) THEN RAISE EXCEPTION 'This person cannot be invited.' USING errcode = 'P0001'; END IF;
      IF private.is_active_group_member(NEW.group_id, NEW.invitee_id) THEN RAISE EXCEPTION 'This person is already in the group.' USING errcode = 'P0001'; END IF;
      IF NOT private.group_has_room(NEW.group_id) THEN RAISE EXCEPTION 'This group is full.' USING errcode = 'P0001'; END IF;
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.group_id IS DISTINCT FROM OLD.group_id OR NEW.inviter_id IS DISTINCT FROM OLD.inviter_id
     OR NEW.invitee_id IS DISTINCT FROM OLD.invitee_id OR NEW.invite_email IS DISTINCT FROM OLD.invite_email
     OR NEW.invite_phone IS DISTINCT FROM OLD.invite_phone OR NEW.invite_code IS DISTINCT FROM OLD.invite_code
     OR NEW.is_couple IS DISTINCT FROM OLD.is_couple OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'An invite cannot be changed.' USING errcode = '42501';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status <> 'pending'
       OR NOT ((NEW.status = 'declined' AND v_uid = OLD.invitee_id) OR (NEW.status = 'expired' AND v_uid = OLD.inviter_id)) THEN
      RAISE EXCEPTION 'Answer invites from the invite screen.' USING errcode = '42501';
    END IF;
    NEW.responded_at := now();
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.group_invites_app_write_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER group_invites_app_write_guard BEFORE INSERT OR UPDATE ON public.group_invites
  FOR EACH ROW EXECUTE FUNCTION private.group_invites_app_write_guard();

CREATE OR REPLACE FUNCTION private.group_members_not_deleted()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF coalesce(NEW.status, 'active') = 'active'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status)
     AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = NEW.user_id AND coalesce(u.is_deleted, false)) THEN
    RAISE EXCEPTION 'This account is scheduled for removal and cannot join groups.' USING errcode = 'P0001';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.group_members_not_deleted() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER group_members_not_deleted BEFORE INSERT OR UPDATE OF status ON public.group_members
  FOR EACH ROW EXECUTE FUNCTION private.group_members_not_deleted();

COMMIT;
