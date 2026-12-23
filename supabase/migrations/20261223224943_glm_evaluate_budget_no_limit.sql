-- Migration: glm_evaluate_budget_no_limit (Dec 23 2026, qa16). Rollback: re-apply glm_evaluate_pre.sql (CREATE OR REPLACE, same signature).
CREATE OR REPLACE FUNCTION private.glm_evaluate(p_group_id uuid, p_listing_id uuid)
 RETURNS TABLE(is_match boolean, score integer, breakdown jsonb, reason text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  g record;
  l record;
  v_members uuid[];
  v_n integer;
  v_complete integer;
  v_budget double precision;
  v_any_no_limit boolean := false;
  v_trains text[];
  v_nearby text[];
  v_transit integer;
  v_budget_score double precision;
  v_with_commute integer;
  v_lat double precision;
  v_lng double precision;
  v_has_point boolean;
  v_near integer[];
  v_served integer := 0;
  v_commute_active boolean := false;
  v_commute_score integer;
  v_score integer;
  v_reason text;
  a integer[];
begin
  select gr.id, coalesce(gr.is_archived, false) as archived, gr.type into g from public.groups gr where gr.id = p_group_id;
  select li.id, li.host_id, li.price, li.rooms_available, li.neighborhood, li.coordinates,
         (li.available is true and li.is_active is true and li.rooms_available > 0) as candidate
    into l from public.listings li where li.id = p_listing_id;
  if g.id is null then return query select false, null::integer, null::jsonb, 'group_deleted'::text; return; end if;
  if l.id is null then return query select false, null::integer, null::jsonb, 'listing_deleted'::text; return; end if;

  -- active members, not deleted, not restricted (same as v25)
  select coalesce(array_agg(gm.user_id), '{}'::uuid[]) into v_members
    from public.group_members gm
    join public.users u on u.id = gm.user_id
   where gm.group_id = p_group_id
     and coalesce(gm.status, 'active') = 'active'
     and coalesce(u.is_deleted, false) = false
     and coalesce(u.account_restricted, false) = false;
  v_n := coalesce(array_length(v_members, 1), 0);

  select count(*) into v_complete from public.profiles p where p.user_id = any (v_members) and p.apartment_prefs_complete is true;

  select coalesce(sum(coalesce(p.budget_per_person_max, 0)), 0) into v_budget
    from public.profiles p where p.user_id = any (v_members) and p.apartment_prefs_complete is true;

  -- Dec 23 2026 (qa16, Errol authorized): honor profiles.budget_no_limit exactly like match-groups-to-listings v30.
  -- v30 reads budget_no_limit for every active, non-deleted, non-restricted member, even when apartment prefs are incomplete.
  select coalesce(bool_or(p.budget_no_limit is true), false) into v_any_no_limit
    from public.profiles p where p.user_id = any (v_members);

  select coalesce(array_agg(distinct t), '{}'::text[]) into v_trains
    from public.profiles p cross join lateral unnest(coalesce(p.preferred_trains, '{}'::text[])) t
   where p.user_id = any (v_members) and p.apartment_prefs_complete is true;

  v_with_commute := (select count(*) from public.renter_commute_prefs r
                      where r.user_id = any (v_members) and coalesce(cardinality(r.area_stations), 0) > 0);

  v_nearby := private.glm_neighborhood_trains(l.neighborhood);
  if coalesce(array_length(v_trains, 1), 0) > 0 then
    v_transit := round((select count(*) from unnest(v_trains) t where t = any (v_nearby))::numeric / array_length(v_trains, 1) * 100)::integer;
  else
    v_transit := 60;
  end if;

  if v_budget > 0 then
    if l.price is null or l.price = 0 then
      v_budget_score := 100; -- JS: x / 0 = Infinity -> min(100, Infinity)
    else
      v_budget_score := least(100, round((v_budget / l.price * 80)::numeric));
    end if;
  else
    v_budget_score := 0;
  end if;
  -- v30: with a no-limit member the group can afford the rent: never below the "exactly in budget" score of 80.
  if v_any_no_limit then
    v_budget_score := greatest(80, v_budget_score);
  end if;

  v_lat := private.glm_coord(l.coordinates, array['lat', 'latitude']);
  v_lng := private.glm_coord(l.coordinates, array['lng', 'longitude']);
  v_has_point := v_lat is not null and v_lng is not null and v_lat = v_lat and v_lng = v_lng
                 and v_lat <> 'Infinity'::double precision and v_lat <> '-Infinity'::double precision
                 and v_lng <> 'Infinity'::double precision and v_lng <> '-Infinity'::double precision
                 and v_lat <> 0 and v_lng <> 0;

  if v_with_commute >= 2 and v_has_point then
    v_commute_active := true;
    v_near := private.glm_stations_near(v_lat, v_lng);
    select count(*) into v_served
      from public.renter_commute_prefs r
     where r.user_id = any (v_members) and coalesce(cardinality(r.area_stations), 0) > 0
       and r.area_stations::integer[] && v_near;
    v_commute_score := round(v_served::numeric / v_with_commute * 100)::integer;
    v_score := round((v_transit * 0.30 + v_budget_score * 0.45 + v_commute_score * 0.25)::numeric)::integer;
    breakdown := jsonb_build_object('transitScore', v_transit, 'budgetScore', v_budget_score, 'commuteScore', v_commute_score,
                                    'worksForEveryone', v_served = v_with_commute, 'membersWithCommute', v_with_commute);
  else
    v_score := round((v_transit * 0.45 + v_budget_score * 0.55)::numeric)::integer;
    breakdown := jsonb_build_object('transitScore', v_transit, 'budgetScore', v_budget_score);
  end if;

  -- eligibility, in the order v25 checks it
  if g.archived then v_reason := 'group_archived';
  elsif g.type = 'listing_inquiry' then v_reason := 'inquiry_group';
  elsif v_n < 2 then v_reason := 'group_too_small';
  elsif v_complete < ceil(v_n / 2.0) then v_reason := 'apartment_prefs_incomplete';
  elsif not coalesce(l.candidate, false) then v_reason := 'listing_unavailable';
  elsif l.host_id = any (v_members) then v_reason := 'host_is_member';
  elsif not v_any_no_limit and l.price > v_budget * 1.1 then v_reason := 'over_budget';
  elsif v_n < l.rooms_available - 1 or v_n > l.rooms_available then v_reason := 'size_mismatch';
  elsif v_score < 70 then v_reason := 'below_threshold';
  elsif exists (select 1 from public.users h where h.id = l.host_id and h.account_restricted is true) then v_reason := 'host_restricted';
  end if;

  -- score is only meaningful if the group could be scored at all; still return it (it is the current computed value)
  is_match := v_reason is null;
  score := v_score;
  reason := v_reason;
  return next;
end $function$
;
