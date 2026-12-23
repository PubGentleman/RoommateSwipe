// functions/match-groups-to-listings/index.ts
// v23 (Dec 7 2026, fix-everything item 7) = v22 + group commute-area overlap in the group -> listing score.
// Commute uses only renter_commute_prefs.area_stations (station indices) read with the service role inside this function;
// nothing about anyone's commute is returned, stored (only a 0-100 score and counts in score_breakdown), notified or sent to
// any AI. This function makes no AI calls at all.
// v26: stored matches that stop qualifying are refreshed/retired by draft 151 (see refreshStoredMatches).
// v24 (Dec 7 2026, apartment fit) = v23 + the every-member apartment fit from utils/apartmentFit.ts (each member's own share of
// the rent vs their own budget, move-in, size, own commute area), for every listing the group is checked against. The group's
// number is the LOWEST member's fit. Only that aggregate number, a yes/no and a reason that names nobody are stored, in
// public.group_listing_fit (draft 137: readable by active group members only, never by hosts). match_score, the 70 threshold,
// eligibility, score_breakdown and host notifications are unchanged from v23.
import { groupCommuteListingFit, blendGroupListingScore, exactListingPoint, stationsNear } from "../../../utils/groupCommuteFit.ts";
import { fitNeedsFromProfile, groupApartmentFit } from "../../../utils/apartmentFit.ts";
// Rooms for rent (draft 195, env ROOMS_FOR_RENT_ENABLED, default off): per-room rent and dates replace the whole-unit rent for groups.
import { roomsForRentEnabledFromEnv, normalizeRoom, effectiveOpenRooms, cheapestRoomsForGroup, type ListingRoom } from "../_shared/roomsForRent.ts";
// Dec 23 2026 (Errol approved via CTO): ROOMS_FOR_RENT_ENABLED enabled for this function (live v29 patched the bundled copy of
// _shared/roomsForRent.ts; kept at this call site so the shared helper, which the app re-exports, keeps its default-off behavior).
// Rollback: redeploy v28 backup in /workspace/flag-rollout-1223/match-groups-to-listings-v28
const ROOMS_FOR_RENT = true || roomsForRentEnabledFromEnv();
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// functions/_shared/restricted.ts
async function restrictedIdSet(supabase, ids) {
  const unique = [...new Set(ids.filter((x) => typeof x === "string" && x.length > 0))];
  const out = /* @__PURE__ */ new Set();
  for (let i = 0; i < unique.length; i += 200) {
    const { data } = await supabase.from("users").select("id").in("id", unique.slice(i, i + 200)).eq("account_restricted", true);
    for (const r of data ?? []) out.add(r.id);
  }
  return out;
}
async function isRestrictedUser(supabase, id) {
  if (!id) return false;
  return (await restrictedIdSet(supabase, [id])).has(id);
}

// functions/match-groups-to-listings/index.ts
var SUPABASE_URL = Deno.env.get("SUPABASE_URL");
var SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
var NEIGHBORHOOD_TRAINS = {
  "Astoria": ["N", "W"],
  "Long Island City": ["7", "E", "M", "G"],
  "Williamsburg": ["L", "J", "M", "Z"],
  "Bushwick": ["L", "J", "M"],
  "Crown Heights": ["2", "3", "4", "5"],
  "Flatbush": ["B", "Q", "2", "5"],
  "Park Slope": ["F", "G", "R"],
  "Sunset Park": ["D", "N", "R"],
  "Bay Ridge": ["R"],
  "Flushing": ["7"],
  "Jamaica": ["E", "J", "Z"],
  "Forest Hills": ["E", "F", "M", "R"],
  "Jackson Heights": ["7", "E", "F", "M", "R"],
  "Harlem": ["2", "3", "A", "B", "C", "D"],
  "Washington Heights": ["A", "1"],
  "Upper West Side": ["1", "2", "3", "B", "C"],
  "Upper East Side": ["4", "5", "6"],
  "Midtown": ["1", "2", "3", "A", "C", "E", "B", "D", "F", "M", "N", "Q", "R", "W", "4", "5", "6", "7"],
  "Chelsea": ["1", "C", "E"],
  "Greenwich Village": ["A", "C", "E", "B", "D", "F", "M"],
  "East Village": ["L", "4", "5", "6"],
  "Lower East Side": ["F", "J", "M", "Z"],
  "Tribeca": ["1", "2", "3", "A", "C", "E"],
  "Financial District": ["2", "3", "4", "5", "A", "C", "J", "Z"]
};
var MATCH_THRESHOLD = 70;

// v26 (Dec 7 2026, stale group matches): after this run, re-score the EXISTING stored matches in scope with
// public.refresh_group_listing_matches (draft 151, service role only). Rows that fell below 70 or are no longer eligible are
// updated and marked match_state = 'retired' (kept for history, hidden from suggestions/hosts unless unlocked). It never inserts
// a match and never notifies. DB triggers (draft 151) do the same on membership / prefs / commute / listing / user changes.
async function refreshStoredMatches(supabase: any, groupId: any, listingId: any) {
  const g = typeof groupId === "string" && groupId ? groupId : null;
  const l = typeof listingId === "string" && listingId ? listingId : null;
  if (!g && !l) return null;
  try {
    const { data, error } = await supabase.rpc("refresh_group_listing_matches", { p_group_id: g, p_listing_id: l });
    if (error) return null; // draft 151 not applied: behave like v25
    return typeof data === "number" ? data : null;
  } catch {
    return null;
  }
}
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
      }
    });
  }
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  const authHeader = req.headers.get("Authorization");
  const cronSecret = req.headers.get("x-cron-secret");
  const token = authHeader?.replace("Bearer ", "") || "";
  const isServiceRole = token === SUPABASE_SERVICE_KEY;
  const isCron = !!cronSecret && cronSecret === Deno.env.get("CRON_SECRET");
  let callerId = "";
  if (!isServiceRole && !isCron) {
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization" }), {
        status: 401,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
      });
    }
    const anonClient = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY"));
    const { data: { user }, error: authError } = await anonClient.auth.getUser(token);
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
      });
    }
    callerId = user.id;
  }
  const { groupId, listingId } = await req.json().catch(() => ({}));
  if (!isServiceRole && !isCron) {
    if (!groupId || typeof groupId !== "string") {
      return new Response(JSON.stringify({ error: "groupId is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
      });
    }
    const { data: me } = await supabase.from("group_members").select("user_id").eq("group_id", groupId).eq("user_id", callerId).eq("status", "active").maybeSingle();
    if (!me) {
      return new Response(JSON.stringify({ error: "You are not a member of this group" }), {
        status: 403,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
      });
    }
  }
  const groupQuery = supabase.from("groups").select("id, type, group_members(user_id, status)").not("is_archived", "is", true).or("type.is.null,type.neq.listing_inquiry");
  if (groupId) groupQuery.eq("id", groupId);
  const { data: groups } = await groupQuery.limit(50);
  if (!groups || groups.length === 0) {
    const refreshed = await refreshStoredMatches(supabase, groupId, listingId);
    return new Response(JSON.stringify({ matched: 0, refreshed }), {
      status: 200,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
    });
  }
  const listingQuery = supabase.from("listings").select("id, host_id, title, price, rent, bedrooms, rooms_available, existing_roommates_count, host_lives_in, neighborhood, amenities, available_date, coordinates, room_type, listing_type, lease_term, pet_policy, home_pet_kinds, walk_score, transit_score" + (ROOMS_FOR_RENT ? ", open_rooms_count" : "")).eq("available", true).eq("is_active", true).gt("rooms_available", 0);
  if (listingId) listingQuery.eq("id", listingId);
  const { data: listings } = await listingQuery.limit(100);
  if (!listings || listings.length === 0) {
    const refreshed = await refreshStoredMatches(supabase, groupId, listingId);
    return new Response(JSON.stringify({ matched: 0, refreshed }), {
      status: 200,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
    });
  }
  // Pets that live in the home through existing roommates (existing_roommates.pets = true): only the yes/no, never who.
  const { data: homePetRows } = await supabase.from("existing_roommates").select("listing_id").in("listing_id", listings.map((l) => l.id)).eq("pets", true);
  const homePetsByListing = new Set((homePetRows ?? []).map((r) => r.listing_id));
  // Rooms for rent: room rows per listing (service role; only rent/date/status are used, nothing is stored or sent).
  const roomsByListing = new Map<string, ListingRoom[]>();
  if (ROOMS_FOR_RENT) {
    const { data: roomRows, error: roomErr } = await supabase.from("listing_rooms").select("*").in("listing_id", listings.map((l: any) => l.id));
    if (!roomErr) {
      for (const raw of roomRows ?? []) {
        const r = normalizeRoom(raw);
        if (!r) continue;
        const arr = roomsByListing.get(r.listing_id) ?? [];
        arr.push(r);
        roomsByListing.set(r.listing_id, arr);
      }
    }
  }
  let matchCount = 0;
  for (const group of groups) {
    const activeMemberIds = (group.group_members ?? []).filter((m) => (m.status ?? "active") === "active").map((m) => m.user_id);
    const { data: deletedRows } = activeMemberIds.length ? await supabase.from("users").select("id").in("id", activeMemberIds).eq("is_deleted", true) : { data: [] };
    const deletedIds = new Set((deletedRows ?? []).map((u) => u.id));
    const allMemberIds = activeMemberIds.filter((id) => !deletedIds.has(id));
    const pausedMembers = await restrictedIdSet(supabase, allMemberIds);
    const memberIds = allMemberIds.filter((id) => !pausedMembers.has(id));
    if (memberIds.length < 2) continue;
    const { data: members } = await supabase.from("users").select(`id, profile:profiles(
        budget_per_person_min, budget_per_person_max, budget_no_limit, preferred_trains,
        desired_bedrooms, amenity_must_haves, move_in_date,
        location_flexible, wfh, apartment_prefs_complete
      )`).in("id", memberIds);
    const completeCount = (members ?? []).filter(
      (m) => (Array.isArray(m.profile) ? m.profile[0] : m.profile)?.apartment_prefs_complete
    ).length;
    if (completeCount < Math.ceil(memberIds.length / 2)) continue;
    const memberProfiles = (members ?? []).map((m) => {
      const prof = Array.isArray(m.profile) ? m.profile[0] : m.profile;
      return {
      id: m.id,
      // Dec 23 2026 bug-fix batch (qa14): read budget_no_limit even when apartment prefs are incomplete.
      budgetNoLimit: prof?.budget_no_limit === true,
      apartmentPrefs: prof?.apartment_prefs_complete ? {
        desiredBedrooms: prof.desired_bedrooms,
        budgetPerPersonMin: prof.budget_per_person_min,
        budgetPerPersonMax: prof.budget_per_person_max,
        preferredTrains: prof.preferred_trains ?? [],
        amenityMustHaves: prof.amenity_must_haves ?? [],
        moveInDate: prof.move_in_date,
        locationFlexible: prof.location_flexible,
        wfh: prof.wfh
      } : void 0
      };
    });
    // Commute areas (station indices only) of active members who set a commute (draft 130 table, service role).
    const { data: commuteRows } = await supabase.from("renter_commute_prefs").select("user_id, area_stations").in("user_id", memberIds);
    const memberAreas = (commuteRows ?? []).map((r) => Array.isArray(r.area_stations) ? r.area_stations.map(Number) : []);
    // Every-member fit inputs: allow-listed stated needs only (fitNeedsFromProfile reads no personal or protected field).
    const { data: fitRows } = await supabase.from("profiles").select("user_id, budget_max, budget_per_person_max, move_in_date, preferred_neighborhoods, pets, pet_type, has_pets, pet_kinds, pets_okay, pet_allergy, has_service_animal, lease_duration, room_type").in("user_id", memberIds);
    const areaByUser = new Map((commuteRows ?? []).map((r) => [r.user_id, Array.isArray(r.area_stations) ? r.area_stations.map(Number) : []]));
    const fitMembers = memberIds.map((id) => ({ id, needs: fitNeedsFromProfile((fitRows ?? []).find((r) => r.user_id === id) ?? null, null, "group"), area: areaByUser.get(id) ?? [] }));
    for (const listing of listings) {
      if (memberIds.includes(listing.host_id)) continue;
      // Rooms for rent: the group takes the N cheapest open rooms (N = group size); their sum is the group's rent and the
      // latest of their dates is the move-in. Listings without room rows keep the whole-unit rent and rooms_available.
      const listingRooms = ROOMS_FOR_RENT ? (roomsByListing.get(listing.id) ?? null) : null;
      const openRoomCount = ROOMS_FOR_RENT ? (effectiveOpenRooms(listing, listingRooms) ?? listing.rooms_available) : listing.rooms_available;
      const roomPick = listingRooms && listingRooms.length ? cheapestRoomsForGroup(listingRooms, memberIds.length, listing.available_date) : null;
      if (listingRooms && listingRooms.length && !roomPick) {
        // Not enough open rooms for this group.
        await supabase.from("group_listing_fit").delete().eq("group_id", group.id).eq("listing_id", listing.id);
        continue;
      }
      const groupRent = roomPick ? roomPick.totalRent : listing.price;
      const fitPt = exactListingPoint(listing.coordinates);
      const nearSet = fitPt ? new Set(stationsNear(fitPt)) : null;
      const groupFit = groupApartmentFit(
        fitMembers.map((m) => ({ needs: m.needs, commute: m.area.length && nearSet ? { minutes: null, maxMinutes: null, inArea: m.area.some((x) => nearSet.has(x)) } : null })),
        { rent: roomPick ? roomPick.totalRent : (listing.rent ?? listing.price), roomType: listing.room_type, listingType: listing.listing_type, bedrooms: listing.bedrooms, availableDate: roomPick?.availableDate ?? listing.available_date, neighborhood: listing.neighborhood, petPolicy: listing.pet_policy, homePetKinds: listing.home_pet_kinds, homePetsKnown: homePetsByListing.has(listing.id), amenities: listing.amenities, leaseTerm: listing.lease_term, walkScore: listing.walk_score, transitScore: listing.transit_score },
        memberIds.length,
      );
      // Members-only table (draft 137, no host policy): hosts can read group_listing_matches, so the fit is NOT put there.
      if (groupFit.score != null) {
        await supabase.from("group_listing_fit").upsert({
          group_id: group.id, listing_id: listing.id, fit_score: groupFit.score,
          works_for_everyone: groupFit.worksForEveryone, reason: groupFit.reason, members_scored: groupFit.membersScored,
          updated_at: new Date().toISOString(),
        }, { onConflict: "group_id,listing_id" });
      } else {
        await supabase.from("group_listing_fit").delete().eq("group_id", group.id).eq("listing_id", listing.id);
      }
      const { data: existing } = await supabase.from("group_listing_matches").select("id, unlock_status").eq("group_id", group.id).eq("listing_id", listing.id).single();
      if (existing?.unlock_status === "unlocked") continue;
      // Pets (Dec 7 2026): one member's pet must work with every member and with this listing; otherwise it is not suggested
      // (score capped at 35, below the 70 line) and a stale, still-locked suggestion is removed. Service and support animals never count.
      if (groupFit.petConflict) {
        if (existing) await supabase.from("group_listing_matches").delete().eq("id", existing.id);
        continue;
      }
      // Dec 23 2026 bug-fix batch (qa14): a "No limit" renter used to add $0, which could drop the whole group on the budget cap.
      // Rollback: redeploy the v29 backup in /workspace/flag-fixes-1223/match-groups-to-listings-v29
      const groupBudget = groupCombinedBudget(memberProfiles);
      const combinedBudgetMax = groupBudget.combinedBudgetMax;
      const allTrains = [...new Set(
        memberProfiles.flatMap((m) => m.apartmentPrefs?.preferredTrains ?? [])
      )];
      const groupSize = memberIds.length;
      if (!groupBudget.anyNoLimit && groupRent > combinedBudgetMax * 1.1) continue;
      if (groupSize < openRoomCount - 1 || groupSize > openRoomCount) continue;
      const nearbyTrains = NEIGHBORHOOD_TRAINS[listing.neighborhood ?? ""] ?? [];
      const transitMatches = allTrains.filter((t) => nearbyTrains.includes(t));
      const transitScore = allTrains.length > 0 ? Math.round(transitMatches.length / allTrains.length * 100) : 60;
      const cappedBudgetScore = combinedBudgetMax > 0 ? Math.min(100, Math.round(combinedBudgetMax / groupRent * 80)) : 0;
      // With a no-limit member the group can afford the rent: never below the "exactly in budget" score of 80.
      const budgetScore = groupBudget.anyNoLimit ? Math.max(80, cappedBudgetScore) : cappedBudgetScore;
      const commuteFit = groupCommuteListingFit(memberAreas, listing.coordinates);
      const matchScore = blendGroupListingScore(transitScore, budgetScore, commuteFit);
      if (matchScore < MATCH_THRESHOLD) continue;
      if (await isRestrictedUser(supabase, listing.host_id)) continue;
      const { data: hostData } = await supabase.from("users").select("host_type, host_plan, agent_plan").eq("id", listing.host_id).single();
      let effectivePlan = "free";
      if (hostData) {
        if (hostData.host_type === "agent") {
          effectivePlan = hostData.agent_plan || "pay_per_use";
        } else {
          effectivePlan = hostData.host_plan || "free";
        }
      }
      void effectivePlan;
      await supabase.from("group_listing_matches").upsert({
        group_id: group.id,
        listing_id: listing.id,
        match_score: matchScore,
        score_breakdown: commuteFit.active
          ? { transitScore, budgetScore, commuteScore: commuteFit.score, worksForEveryone: commuteFit.worksForEveryone, membersWithCommute: commuteFit.membersWithCommute }
          : { transitScore, budgetScore },
        unlock_fee_cents: 0,
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1e3).toISOString()
      }, { onConflict: "group_id,listing_id" });
      if (!existing) {
        await supabase.from("notifications").insert({
          user_id: listing.host_id,
          type: "group_match",
          title: "A group might be perfect for your listing",
          body: `A group of ${memberIds.length} renters is a ${matchScore}% match for your ${listing.bedrooms}BR (${openRoomCount} rooms open) in ${listing.neighborhood ?? "your area"}. Unlock their profile to connect.`,
          data: JSON.stringify({
            listing_id: listing.id,
            group_id: group.id,
            match_score: matchScore,
            member_count: memberIds.length
          })
        });
        matchCount++;
      }
    }
  }
  const refreshed = await refreshStoredMatches(supabase, groupId, listingId);
  return new Response(JSON.stringify({ matched: matchCount, refreshed }), {
    headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }
  });
});

// Dec 23 2026 bug-fix batch (qa14): combined group budget that honors profiles.budget_no_limit.
// Unchanged when no member is "No limit": sum of each member's budget_per_person_max (missing = 0).
function groupCombinedBudget(memberProfiles) {
  const list = memberProfiles ?? [];
  const combinedBudgetMax = list.reduce((sum, m) => sum + (m.apartmentPrefs?.budgetPerPersonMax ?? 0), 0);
  const anyNoLimit = list.some((m) => m.budgetNoLimit === true);
  return { combinedBudgetMax, anyNoLimit };
}
