/**
 * The renter's PRIVATE commute preferences (public.renter_commute_prefs, owner-only RLS, draft 130).
 * - Where they work or study: an address, neighborhood or station. Only coordinates rounded to ~100 m and a neighborhood/station label are stored,
 *   never the typed address. Never shown to other users, never sent to an AI, never part of a profile row.
 * - Preferred train lines live on the (public) profile: profiles.preferred_trains. Max walk and max commute live here, privately.
 * Geocoding is free (the app's existing OpenStreetMap Nominatim lookup); no paid routing.
 */
import { supabase } from '../lib/supabase';
import { getAuthUser } from '../lib/authUser';
import { getCoordinatesFromNeighborhood, NEIGHBORHOODS } from '../utils/locationData';
import { findStationByName, stationsWithinCommute, stationLatLng, nearestStations, inSubwayArea, type LatLng } from '../utils/subwayCommute';

export interface CommutePrefs {
  destKind: 'address' | 'neighborhood' | 'station' | null;
  destLabel: string | null;
  dest: LatLng | null;
  maxCommuteMin: number | null;
  maxWalkMin: number | null;
  /** Subway station indices from which the destination is within maxCommuteMin (private; used only for overlap RPCs). */
  area: number[];
}

export const EMPTY_COMMUTE_PREFS: CommutePrefs = { destKind: null, destLabel: null, dest: null, maxCommuteMin: null, maxWalkMin: null, area: [] };
export const GRAPH_VERSION = 1;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export type ResolvedDestination = { kind: 'address' | 'neighborhood' | 'station'; label: string; dest: LatLng };

/** Station name -> neighborhood name -> street address (free OpenStreetMap search). Returns null when nothing matches. */
export async function resolveDestination(text: string): Promise<ResolvedDestination | null> {
  const q = text.trim();
  if (q.length < 3) return null;
  const hasNumber = /\d/.test(q.split(/[ ,]/)[0]) && /[a-z]/i.test(q) && q.split(/\s+/).length >= 2;
  const nb = Object.keys(NEIGHBORHOODS).find((n) => n.toLowerCase() === q.toLowerCase());
  if (nb) { const c = getCoordinatesFromNeighborhood(nb); if (c) return { kind: 'neighborhood', label: nb, dest: { lat: c.lat, lng: c.lng } }; }
  if (!hasNumber) {
    const st = findStationByName(q);
    if (st) return { kind: 'station', label: st.name, dest: { lat: st.lat, lng: st.lng } };
  }
  try {
    const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(/new york|ny|brooklyn|queens|bronx/i.test(q) ? q : `${q}, New York`)}&countrycodes=us&format=json&limit=1&addressdetails=1`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const rows = await res.json();
      const r = rows?.[0];
      if (r) {
        const dest = { lat: round3(Number(r.lat)), lng: round3(Number(r.lon)) };
        if (Number.isFinite(dest.lat) && Number.isFinite(dest.lng)) {
          // Label with the nearest station, never the street address the person typed.
          const near = inSubwayArea(dest) ? nearestStations(dest, 1, 2)[0] : undefined;
          const area = r.address?.neighbourhood || r.address?.suburb || r.address?.city_district;
          return { kind: 'address', label: area ? String(area) : near ? `Near ${near.name}` : 'Your work location', dest };
        }
      }
    }
  } catch { /* offline: fall through */ }
  const st = findStationByName(q);
  return st ? { kind: 'station', label: st.name, dest: { lat: st.lat, lng: st.lng } } : null;
}

export async function getMyCommutePrefs(): Promise<CommutePrefs> {
  try {
    const { data: auth } = await getAuthUser();
    const uid = auth?.user?.id;
    if (!uid) return EMPTY_COMMUTE_PREFS;
    const { data, error } = await supabase.from('renter_commute_prefs').select('*').eq('user_id', uid).maybeSingle();
    if (error || !data) return EMPTY_COMMUTE_PREFS;
    return {
      destKind: data.dest_kind ?? null,
      destLabel: data.dest_label ?? null,
      dest: data.dest_lat != null && data.dest_lng != null ? { lat: Number(data.dest_lat), lng: Number(data.dest_lng) } : null,
      maxCommuteMin: data.max_commute_min ?? null,
      maxWalkMin: data.max_walk_to_transit_min ?? null,
      area: Array.isArray(data.area_stations) ? data.area_stations.map(Number) : [],
    };
  } catch { return EMPTY_COMMUTE_PREFS; }
}

export interface SaveCommuteInput {
  resolved: ResolvedDestination | null; // null clears the destination
  maxCommuteMin: number | null;
  maxWalkMin: number | null;
}

export async function saveMyCommutePrefs(input: SaveCommuteInput): Promise<void> {
  const { data: auth } = await getAuthUser();
  const uid = auth?.user?.id;
  if (!uid) throw new Error('Sign in to save your commute');
  const r = input.resolved;
  const area = r && input.maxCommuteMin ? stationsWithinCommute(r.dest, input.maxCommuteMin) : [];
  const row = {
    user_id: uid,
    dest_kind: r?.kind ?? null,
    dest_label: r ? r.label.slice(0, 80) : null,
    dest_lat: r ? round3(r.dest.lat) : null,
    dest_lng: r ? round3(r.dest.lng) : null,
    max_commute_min: input.maxCommuteMin,
    max_walk_to_transit_min: input.maxWalkMin,
    area_stations: area,
    graph_version: GRAPH_VERSION,
  };
  const { error } = await supabase.from('renter_commute_prefs').upsert(row, { onConflict: 'user_id' });
  if (error) throw new Error(error.message);
}

export { stationLatLng };
