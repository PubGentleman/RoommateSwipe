-- 130_renter_commute_prefs.test_always_aborts.sql
-- ALWAYS-ABORTING TEST for draft 130: BEGIN; applies the draft; checks owner-only RLS and the overlap RPCs with @example.invalid fixtures;
-- ends with RAISE EXCEPTION 'RESULT_130 ...' so everything (draft DDL included) rolls back.
BEGIN;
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

do $outer$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); g uuid := gen_random_uuid();
  out text := '';
begin
  create or replace function pg_temp.t(label text, expected text, who uuid, role_ text, stmt text) returns text
  language plpgsql as $f$
  declare res text; st text; msg text;
  begin
    begin
      perform set_config('request.jwt.claims', case when who is null then '' else json_build_object('sub', who, 'role', role_)::text end, true);
      execute 'set local role ' || role_;
      execute stmt into res;
      execute 'reset role';
      res := coalesce(res, 'NULL');
    exception when others then
      get stacked diagnostics st = returned_sqlstate, msg = message_text;
      execute 'reset role';
      res := 'ERR:' || st || ':' || left(msg, 90);
    end;
    if expected like 'ERR:%' then
      return (case when res like expected || '%' then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res, 160) || ' (want ' || expected || ')';
    end if;
    return (case when res = expected then 'PASS ' else 'FAIL ' end) || label || ' -> ' || left(res, 160) || ' (want ' || expected || ')';
  end $f$;

  insert into auth.users (id, email, raw_user_meta_data) values
    (ua, 'zz130-a@example.invalid', '{"first_name":"Ann","last_name":"Zza","role":"renter"}'),
    (ub, 'zz130-b@example.invalid', '{"first_name":"Bob","last_name":"Zzb","role":"renter"}'),
    (uc, 'zz130-c@example.invalid', '{"first_name":"Cat","last_name":"Zzc","role":"renter"}');
  update public.users set role = 'renter' where id in (ua, ub, uc);
  perform set_config('request.jwt.claims', '', true);

  out := out || pg_temp.t('A1 owner inserts own row', '1', ua, 'authenticated', $q$with i as (insert into public.renter_commute_prefs (user_id, dest_kind, dest_label, dest_lat, dest_lng, max_commute_min, max_walk_to_transit_min, area_stations) values ((select auth.uid()), 'station', 'Times Sq', 40.756, -73.988, 35, 10, '{1,2,3,4,5}') returning 1) select count(*)::text from i$q$) || E'\n';
  out := out || pg_temp.t('A2 other renter inserts a row for someone else is blocked', 'ERR:42501', ub, 'authenticated', format($q$insert into public.renter_commute_prefs (user_id, max_commute_min) values ('%1$s'::uuid, 20) returning 1$q$, ua, ub)) || E'\n';
  perform set_config('request.jwt.claims', '', true);
  insert into public.renter_commute_prefs (user_id, dest_kind, dest_label, dest_lat, dest_lng, max_commute_min, area_stations) values (ub, 'neighborhood', 'LIC', 40.744, -73.949, 30, '{3,4,9}');
  out := out || pg_temp.t('B1 owner reads only own row', '1', ua, 'authenticated', $q$select count(*)::text from public.renter_commute_prefs$q$) || E'\n';
  out := out || pg_temp.t('B2 other renter cannot read a destination', '0', uc, 'authenticated', format($q$select count(*)::text from public.renter_commute_prefs where user_id = '%1$s'::uuid$q$, ua, ub)) || E'\n';
  out := out || pg_temp.t('B3 anon cannot read', 'ERR:42501', null, 'anon', $q$select count(*)::text from public.renter_commute_prefs$q$) || E'\n';
  out := out || pg_temp.t('B4 other renter cannot update', '0', ub, 'authenticated', format($q$with u as (update public.renter_commute_prefs set max_commute_min = 99 where user_id = '%1$s'::uuid returning 1) select count(*)::text from u$q$, ua, ub)) || E'\n';
  out := out || pg_temp.t('C1 overlap RPC returns only shared stations', '5|5|3|{3,4}', ua, 'authenticated', format($q$select r.own_count || '|' || '5' || '|' || r.their_count || '|' || r.shared::text from public.roommate_commute_overlap(array['%2$s'::uuid]) r$q$, ua, ub)) || E'\n';
  out := out || pg_temp.t('C2 overlap RPC for caller without a commute returns nothing', '0', uc, 'authenticated', format($q$select count(*)::text from public.roommate_commute_overlap(array['%2$s'::uuid])$q$, ua, ub)) || E'\n';
  out := out || pg_temp.t('C3 anon cannot call overlap RPC', 'ERR:42501', null, 'anon', $q$select count(*)::text from public.roommate_commute_overlap(array[gen_random_uuid()])$q$) || E'\n';
  out := out || pg_temp.t('D1 constraint: absurd max commute rejected', 'ERR:23514', ua, 'authenticated', $q$update public.renter_commute_prefs set max_commute_min = 500 where user_id = (select auth.uid()) returning 1$q$) || E'\n';
  raise exception 'RESULT_130 %', E'\n' || out;
end $outer$;
ROLLBACK;
