/**
 * Nearby places for the Location mini map. Reuses the Area Spotlight OpenStreetMap sources:
 * Photon first (fast), then the public Overpass mirrors raced as a fallback (public Overpass often times out).
 * Loaded lazily (only when a places chip is tapped) and cached per listing in memory + AsyncStorage for 7 days.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { buildOverpassQuery } from '../supabase/functions/_shared/piNearbyPlaces';
import { OVERPASS_MIRRORS, type LookupFetch } from '../utils/spotlightPlacesLookup';
import type { GeoPoint } from '../utils/areaSpotlight';
import {
  MINIMAP_OSM_CATEGORIES, MINIMAP_PHOTON_GROUPS, MINIMAP_RADIUS_M, decodePlacesCache, encodePlacesCache, miniMapPhotonToOverpass,
  miniMapPhotonUrl, parseMiniMapElements, placesCacheKey, rankMiniMapPlaces, type BusStopData, type PlacesByCategory,
} from '../utils/locationMiniMap';

export interface PlacesResult { ok: boolean; places: PlacesByCategory | null; source?: 'cache' | 'photon' | 'overpass' }

const memory = new Map<string, PlacesByCategory>();
const pending = new Map<string, Promise<PlacesResult>>();

const defaultFetch: LookupFetch = (u, i) => fetch(u, i);

async function timed(fetchFn: LookupFetch, url: string, init: RequestInit, ms: number, outer?: AbortSignal): Promise<any | null> {
  const ctrl = new AbortController();
  const abort = () => ctrl.abort();
  outer?.addEventListener?.('abort', abort);
  const t = setTimeout(abort, ms);
  try {
    const res = await fetchFn(url, { ...init, signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch { return null; } finally { clearTimeout(t); outer?.removeEventListener?.('abort', abort); }
}

async function fromPhoton(origin: GeoPoint, fetchFn: LookupFetch, timeoutMs: number) {
  const results = await Promise.all(MINIMAP_PHOTON_GROUPS.map(async (tags) => miniMapPhotonToOverpass(await timed(fetchFn, miniMapPhotonUrl(origin, tags), { method: 'GET' }, timeoutMs))));
  const elements = results.flatMap((r) => (r ? r.elements : []));
  return { elements, complete: results.every(Boolean) };
}

function fromOverpass(origin: GeoPoint, fetchFn: LookupFetch, budgetMs: number, staggerMs = 1200): Promise<any[] | null> {
  const query = buildOverpassQuery(origin, MINIMAP_OSM_CATEGORIES, MINIMAP_RADIUS_M).replace('supermarket|grocery|convenience', 'supermarket|grocery')
    // Dog parks and veterinarians (pet categories), plus park outlines so walks are measured to the nearest edge.
    .replace(');out center tags;', 'nwr(around:' + MINIMAP_RADIUS_M + ',' + origin.lat.toFixed(6) + ',' + origin.lng.toFixed(6) + ')["leisure"="dog_park"];nwr(around:' + MINIMAP_RADIUS_M + ',' + origin.lat.toFixed(6) + ',' + origin.lng.toFixed(6) + ')["amenity"="veterinary"];node(around:' + MINIMAP_RADIUS_M + ',' + origin.lat.toFixed(6) + ',' + origin.lng.toFixed(6) + ')["barrier"="entrance"];);out geom tags;');
  const body = 'data=' + encodeURIComponent(query);
  return new Promise((resolve) => {
    const all = new AbortController();
    const timers: ReturnType<typeof setTimeout>[] = [];
    let failed = 0, done = false;
    const finish = (v: any[] | null) => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      all.abort();
      resolve(v);
    };
    timers.push(setTimeout(() => finish(null), budgetMs));
    OVERPASS_MIRRORS.forEach((url, i) => {
      timers.push(setTimeout(async () => {
        const json = await timed(fetchFn, url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }, budgetMs, all.signal);
        if (Array.isArray(json?.elements) && !(json.remark && !json.elements.length)) finish(json.elements);
        else if (++failed === OVERPASS_MIRRORS.length) finish(null);
      }, i * staggerMs));
    });
  });
}

/** Network lookup only (no cache). ok=false means every source failed. */
export async function lookupMiniMapPlaces(origin: GeoPoint, fetchFn: LookupFetch = defaultFetch, opts: { photonTimeoutMs?: number; overpassBudgetMs?: number } = {}): Promise<PlacesResult> {
  const photon = await fromPhoton(origin, fetchFn, opts.photonTimeoutMs ?? 6000);
  if (photon.complete) return { ok: true, places: rankMiniMapPlaces(origin, parseMiniMapElements({ elements: photon.elements })), source: 'photon' };
  const overpass = await fromOverpass(origin, fetchFn, opts.overpassBudgetMs ?? 10000);
  if (overpass) return { ok: true, places: rankMiniMapPlaces(origin, parseMiniMapElements({ elements: overpass })), source: 'overpass' };
  if (photon.elements.length) return { ok: true, places: rankMiniMapPlaces(origin, parseMiniMapElements({ elements: photon.elements })), source: 'photon' };
  return { ok: false, places: null };
}

export async function fetchMiniMapPlaces(listingId: string | null | undefined, origin: GeoPoint, fetchFn: LookupFetch = defaultFetch): Promise<PlacesResult> {
  const key = placesCacheKey(listingId, origin);
  const mem = memory.get(key);
  if (mem) return { ok: true, places: mem, source: 'cache' };
  const running = pending.get(key);
  if (running) return running;
  const p = (async (): Promise<PlacesResult> => {
    try {
      const cached = decodePlacesCache(await AsyncStorage.getItem(key));
      if (cached) { memory.set(key, cached); return { ok: true, places: cached, source: 'cache' }; }
    } catch { /* no cache */ }
    const res = await lookupMiniMapPlaces(origin, fetchFn);
    if (res.ok && res.places) {
      memory.set(key, res.places);
      AsyncStorage.setItem(key, encodePlacesCache(res.places)).catch(() => {});
    }
    return res;
  })().finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

/** Test hook. */
export function clearMiniMapMemoryCache() { memory.clear(); pending.clear(); }

let busPromise: Promise<BusStopData | null> | null = null;
/** Bundled MTA GTFS bus stops, loaded lazily the first time the Transit view needs them. */
export function loadMiniMapBusStops(): Promise<BusStopData | null> {
  if (!busPromise) {
    busPromise = import('../assets/data/bus-stops.json')
      .then((mod: any) => (mod?.default ?? mod) as BusStopData)
      .catch(() => null);
  }
  return busPromise;
}
