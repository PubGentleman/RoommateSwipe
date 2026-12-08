-- Draft 130 (Dec 7 2026, Errol: "transportation should be a big part of the matching"; "tell them their commute from each apartment they like").
-- PRIVATE commute preferences per renter. Owner-only RLS: nobody else can SELECT this table, it is not in any profile/users select list,
-- not in get_my_profile, and never goes into an AI payload.
--   dest_kind     'address' | 'neighborhood' | 'station'
--   dest_label    owner-facing label (neighborhood or station name; the app never stores the typed street address)
--   dest_lat/lng  destination rounded to 3 decimals (about 100 m)
--   max_commute_min / max_walk_to_transit_min  the renter's limits
--   area_stations indices (constants/subwayGraph.ts, graph_version) of the subway stations from which the destination is reachable
--                 within max_commute_min. Derived, used only by the two RPCs below to find the overlap between two or more renters.
-- RPCs return ONLY the overlap (station indices both people can use), never a destination, a label or a person's own area.
-- Rollback: 130_renter_commute_prefs.rollback.sql

CREATE TABLE IF NOT EXISTS public.renter_commute_prefs (
  user_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  dest_kind text CHECK (dest_kind IN ('address','neighborhood','station')),
  dest_label text CHECK (char_length(dest_label) <= 80),
  dest_lat numeric(8,5) CHECK (dest_lat BETWEEN 39.5 AND 41.5),
  dest_lng numeric(8,5) CHECK (dest_lng BETWEEN -75.0 AND -72.5),
  max_commute_min smallint CHECK (max_commute_min BETWEEN 5 AND 120),
  max_walk_to_transit_min smallint CHECK (max_walk_to_transit_min BETWEEN 1 AND 30),
  area_stations smallint[] NOT NULL DEFAULT '{}',
  graph_version smallint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (cardinality(area_stations) <= 500)
);

ALTER TABLE public.renter_commute_prefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.renter_commute_prefs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.renter_commute_prefs FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.renter_commute_prefs TO authenticated;

DROP POLICY IF EXISTS renter_commute_prefs_owner_select ON public.renter_commute_prefs;
DROP POLICY IF EXISTS renter_commute_prefs_owner_insert ON public.renter_commute_prefs;
DROP POLICY IF EXISTS renter_commute_prefs_owner_update ON public.renter_commute_prefs;
DROP POLICY IF EXISTS renter_commute_prefs_owner_delete ON public.renter_commute_prefs;
CREATE POLICY renter_commute_prefs_owner_select ON public.renter_commute_prefs FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY renter_commute_prefs_owner_insert ON public.renter_commute_prefs FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY renter_commute_prefs_owner_update ON public.renter_commute_prefs FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY renter_commute_prefs_owner_delete ON public.renter_commute_prefs FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.touch_renter_commute_prefs() RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
DROP TRIGGER IF EXISTS renter_commute_prefs_touch ON public.renter_commute_prefs;
CREATE TRIGGER renter_commute_prefs_touch BEFORE UPDATE ON public.renter_commute_prefs FOR EACH ROW EXECUTE FUNCTION public.touch_renter_commute_prefs();

-- Overlap between the caller's commute area and each candidate's. Returns counts and the shared station indices only.
CREATE OR REPLACE FUNCTION public.roommate_commute_overlap(p_candidate_ids uuid[])
 RETURNS TABLE(candidate_id uuid, own_count integer, their_count integer, shared smallint[])
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
  WITH me AS (
    SELECT area_stations FROM public.renter_commute_prefs WHERE user_id = (SELECT auth.uid()) AND cardinality(area_stations) > 0
  )
  SELECT c.user_id, cardinality(me.area_stations), cardinality(c.area_stations),
         COALESCE((SELECT array_agg(x ORDER BY x) FROM unnest(me.area_stations) x WHERE x = ANY (c.area_stations)), '{}'::smallint[])
    FROM me
    JOIN public.renter_commute_prefs c ON c.user_id = ANY (p_candidate_ids[1:300])
   WHERE c.user_id <> (SELECT auth.uid()) AND cardinality(c.area_stations) > 0
$$;
REVOKE ALL ON FUNCTION public.roommate_commute_overlap(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.roommate_commute_overlap(uuid[]) TO authenticated;

-- The stations that work for EVERY member of a group the caller belongs to (members who have not set a commute are ignored).
CREATE OR REPLACE FUNCTION public.group_commute_overlap(p_group_id uuid)
 RETURNS TABLE(members_with_commute integer, member_count integer, shared smallint[])
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
DECLARE v_uid uuid := (SELECT auth.uid()); v_total integer; v_n integer; v_shared smallint[];
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.group_members gm WHERE gm.group_id = p_group_id AND gm.user_id = v_uid) THEN
    RAISE EXCEPTION 'Not a member of this group.' USING errcode = '42501';
  END IF;
  SELECT count(*) INTO v_total FROM public.group_members gm WHERE gm.group_id = p_group_id;
  SELECT count(*) INTO v_n FROM public.renter_commute_prefs p JOIN public.group_members gm ON gm.user_id = p.user_id
   WHERE gm.group_id = p_group_id AND cardinality(p.area_stations) > 0;
  IF v_n > 0 THEN
    SELECT array_agg(t.x ORDER BY t.x) INTO v_shared FROM (
      SELECT u.x FROM public.renter_commute_prefs p
        JOIN public.group_members gm ON gm.user_id = p.user_id AND gm.group_id = p_group_id
        CROSS JOIN LATERAL unnest(p.area_stations) AS u(x)
       WHERE cardinality(p.area_stations) > 0
       GROUP BY u.x HAVING count(DISTINCT p.user_id) = v_n
    ) t;
  END IF;
  RETURN QUERY SELECT v_n, v_total, COALESCE(v_shared, '{}'::smallint[]);
END $$;
REVOKE ALL ON FUNCTION public.group_commute_overlap(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.group_commute_overlap(uuid) TO authenticated;
