-- STATUS CORRECTION (Dec 25 2026, CTO-120): this change IS LIVE in production (lnjupgvvsbdooomvdjho).
-- The older "NOT APPLIED" / "PROPOSED" wording below is historical. Do NOT re-run it against production.
-- See supabase/migrations/README.md.
-- Draft 194 (Dec 15 2026): group bug B, later joiners missing from the host's view of a group inquiry.
--
-- Problem: a group "I'm Interested" creates a listing_inquiry group (create_listing_inquiry_group, or an accepted host
-- group invite via respond_to_host_group_invite) and copies the source group's active members at that moment. People who
-- join the source group afterwards are never added to that inquiry group, which is both the host's member list and the
-- inquiry conversation (group_messages participants = active group_members). Leaving/removal is already mirrored by
-- leave_group and remove_group_member, but not by other paths (account deletion/soft delete via
-- private.leave_all_groups, status changes to 'left'/'pending').
--
-- Fix: one AFTER trigger on public.group_members that keeps every OPEN inquiry group (type 'listing_inquiry',
-- source_group_id = the group, not archived, inquiry_status pending or accepted) in sync with its source group:
--   * a member becoming active in the source group is added (or re-activated) in each open inquiry group,
--     unless they are the inquiry's host, a host member there, banned there, restricted, or scheduled for deletion;
--   * a member leaving / being removed / no longer active is removed from each open inquiry group (never a host row).
-- Closed inquiries (declined) and archived ones are left as history.
--
-- Limits / RLS: joiners are added to the EXISTING inquiry group only. No new groups, interest_cards or
-- apartment_inquiries rows are written, so the hidden 50 per 24h "I'm Interested" limit (draft 182) is not touched and
-- joiners do not count as new inquiries. No policies, grants or client RPCs change; the trigger function is SECURITY
-- DEFINER with search_path '' and cannot be called by clients. A sync failure never blocks the join/leave itself.
--
-- Also backfills existing open inquiry groups once (adds missing active source members, removes stale non-host members).
--
-- NOT APPLIED. Rollback: 194_group_joiners.rollback.sql

BEGIN;

CREATE OR REPLACE FUNCTION private.sync_inquiry_members_for_group(p_group uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_group IS NULL THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.groups g WHERE g.id = p_group AND coalesce(g.type, 'roommate') <> 'listing_inquiry') THEN
    RETURN;
  END IF;

  -- Add active source members who are missing from (or inactive in) each open inquiry group.
  INSERT INTO public.group_members (group_id, user_id, role, status)
  SELECT q.id, m.user_id, 'member', 'active'
    FROM public.groups q
    JOIN public.group_members m ON m.group_id = p_group AND m.status = 'active'
    JOIN public.users u ON u.id = m.user_id
   WHERE q.source_group_id = p_group
     AND q.type = 'listing_inquiry'
     AND NOT coalesce(q.is_archived, false)
     AND coalesce(q.inquiry_status, 'pending') IN ('pending', 'accepted')
     AND m.user_id IS DISTINCT FROM q.host_id
     AND NOT coalesce(m.is_host, false)
     AND NOT coalesce(u.is_deleted, false)
     AND NOT coalesce(u.account_restricted, false)
     AND NOT EXISTS (SELECT 1 FROM public.group_member_bans b WHERE b.group_id = q.id AND b.user_id = m.user_id)
     AND NOT EXISTS (SELECT 1 FROM public.group_members h WHERE h.group_id = q.id AND h.user_id = m.user_id AND coalesce(h.is_host, false))
  ON CONFLICT (group_id, user_id) DO UPDATE
     SET status = 'active', joined_at = now()
   WHERE public.group_members.status <> 'active' AND NOT coalesce(public.group_members.is_host, false);

  -- Remove non-host inquiry members who are no longer active in the source group.
  DELETE FROM public.group_members im
   USING public.groups q
   WHERE im.group_id = q.id
     AND q.source_group_id = p_group
     AND q.type = 'listing_inquiry'
     AND NOT coalesce(q.is_archived, false)
     AND coalesce(q.inquiry_status, 'pending') IN ('pending', 'accepted')
     AND NOT coalesce(im.is_host, false)
     AND im.user_id IS DISTINCT FROM q.host_id
     AND NOT EXISTS (SELECT 1 FROM public.group_members m
                      WHERE m.group_id = p_group AND m.user_id = im.user_id AND m.status = 'active');
END $$;
REVOKE ALL ON FUNCTION private.sync_inquiry_members_for_group(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION private.trg_sync_inquiry_members()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_groups uuid[];
BEGIN
  BEGIN
    IF TG_OP = 'INSERT' THEN
      v_groups := ARRAY[NEW.group_id];
    ELSIF TG_OP = 'DELETE' THEN
      v_groups := ARRAY[OLD.group_id];
    ELSE
      IF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.user_id = OLD.user_id AND NEW.group_id = OLD.group_id THEN
        RETURN NULL;
      END IF;
      SELECT array_agg(DISTINCT x) INTO v_groups FROM unnest(ARRAY[OLD.group_id, NEW.group_id]) x WHERE x IS NOT NULL;
    END IF;
    FOR i IN 1 .. coalesce(array_length(v_groups, 1), 0) LOOP
      PERFORM private.sync_inquiry_members_for_group(v_groups[i]);
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    -- Never block a join, leave or removal because the inquiry sync failed.
    RAISE WARNING 'sync_inquiry_members failed: % (%)', SQLERRM, SQLSTATE;
  END;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION private.trg_sync_inquiry_members() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sync_inquiry_members_on_group_members ON public.group_members;
CREATE TRIGGER sync_inquiry_members_on_group_members
  AFTER INSERT OR DELETE OR UPDATE OF status, user_id, group_id ON public.group_members
  FOR EACH ROW EXECUTE FUNCTION private.trg_sync_inquiry_members();

-- One-time backfill for open inquiry groups that already exist.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT DISTINCT q.source_group_id AS gid FROM public.groups q
            WHERE q.type = 'listing_inquiry' AND q.source_group_id IS NOT NULL
              AND NOT coalesce(q.is_archived, false)
              AND coalesce(q.inquiry_status, 'pending') IN ('pending', 'accepted')
  LOOP
    PERFORM private.sync_inquiry_members_for_group(r.gid);
  END LOOP;
END $$;

COMMIT;
