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
  PLACES_CACHE_TTL_MS, nearbyBundledDogParks, parseOsmApiDogParks, laundryNominatimUrl, laundryOsmApiUrls, parseLaundryNominatim, parseOsmApiLaundry, type RawMiniMapPlace,
} from '../utils/locationMiniMap';

export interface PlacesResult { ok: boolean; places: PlacesByCategory | null; source?: 'cache' | 'photon' | 'overpass' | 'osm'; incomplete?: boolean }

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

let nominatimQueue: Promise<unknown> = Promise.resolve();
let lastNominatim = 0;
/** Public Nominatim policy: at most one request per second. Results are cached for 7 days. */
function nominatim(origin: GeoPoint, fetchFn: LookupFetch): Promise<any> {
  const run = () => timed(fetchFn, laundryNominatimUrl(origin), { method: 'GET' }, 6000);
  if (fetchFn !== defaultFetch) return run();
  const next = nominatimQueue.then(async () => {
    const wait = lastNominatim + 1000 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastNominatim = Date.now();
    return run();
  });
  nominatimQueue = next.catch(() => null);
  return next;
}

/** Photon misses some laundries (often unnamed shop=laundry). Supplement from OpenStreetMap's own data. */
async function supplementalLaundry(origin: GeoPoint, fetchFn: LookupFetch): Promise<RawMiniMapPlace[] | null> {
  const nom = parseLaundryNominatim(await nominatim(origin, fetchFn));
  if (nom) return nom;
  const parts = await Promise.all(laundryOsmApiUrls(origin).map(async (u) => parseOsmApiLaundry(await timed(fetchFn, u, { method: 'GET' }, 12000))));
  return parts.some(Boolean) ? parts.flatMap((x) => x ?? []) : null;
}

type LookupOpts = { photonTimeoutMs?: number; overpassBudgetMs?: number };
type Base = { raw: RawMiniMapPlace[]; source: 'photon' | 'overpass' };

async function primaryLookup(origin: GeoPoint, fetchFn: LookupFetch, opts: LookupOpts): Promise<Base | null> {
  const photon = await fromPhoton(origin, fetchFn, opts.photonTimeoutMs ?? 6000);
  if (photon.complete) return { raw: parseMiniMapElements({ elements: photon.elements }), source: 'photon' };
  const overpass = await fromOverpass(origin, fetchFn, opts.overpassBudgetMs ?? 10000);
  if (overpass) return { raw: parseMiniMapElements({ elements: overpass }), source: 'overpass' };
  if (photon.elements.length) return { raw: parseMiniMapElements({ elements: photon.elements }), source: 'photon' };
  return null;
}

/** Network lookup only (no cache). ok=false means every source failed. */
export async function lookupMiniMapPlaces(origin: GeoPoint, fetchFn: LookupFetch = defaultFetch, opts: LookupOpts = {}): Promise<PlacesResult> {
  const [base, laundry] = await Promise.all([primaryLookup(origin, fetchFn, opts), supplementalLaundry(origin, fetchFn).catch(() => null)]);
  if (base) {
    const places = rankMiniMapPlaces(origin, [...base.raw, ...(laundry ?? [])]);
    const complete = laundry !== null || base.source === 'overpass';
    return { ok: true, places, source: base.source, ...(complete ? {} : { incomplete: true }) };
  }
  if (laundry && laundry.length) return { ok: true, places: rankMiniMapPlaces(origin, laundry), source: 'osm', incomplete: true };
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
    if (res.ok && res.places && !res.incomplete) {
      memory.set(key, res.places);
      AsyncStorage.setItem(key, encodePlacesCache(res.places)).catch(() => {});
    }
    return res;
  })().finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

const dogMemory = new Map<string, RawMiniMapPlace[]>();
const dogPending = new Map<string, Promise<RawMiniMapPlace[] | null>>();

/**
 * Photon misses many unnamed dog parks. Only dog owners need this supplement.
 * A small Overpass query runs first; the official OSM map API (as used by the design mock) covers the nearest area if Overpass is slow.
 */
function fetchLiveDogParks(listingId: string | null | undefined, origin: GeoPoint, fetchFn: LookupFetch = defaultFetch): Promise<RawMiniMapPlace[] | null> {
  const key = placesCacheKey(listingId, origin) + '.dogparks';
  const mem = dogMemory.get(key);
  if (mem) return Promise.resolve(mem);
  const running = dogPending.get(key);
  if (running) return running;
  const p = (async (): Promise<RawMiniMapPlace[] | null> => {
    try {
      const raw = await AsyncStorage.getItem(key);
      if (raw) {
        const c = JSON.parse(raw);
        if (Array.isArray(c?.places) && typeof c.at === 'number' && Date.now() - c.at >= 0 && Date.now() - c.at < PLACES_CACHE_TTL_MS) {
          dogMemory.set(key, c.places);
          return c.places;
        }
      }
    } catch { /* no cache */ }

    const query = '[out:json][timeout:12];nwr(around:' + MINIMAP_RADIUS_M + ',' + origin.lat.toFixed(6) + ',' + origin.lng.toFixed(6) + ')["leisure"="dog_park"];out geom tags;';
    const body = 'data=' + encodeURIComponent(query);
    const result = await new Promise<{ places: RawMiniMapPlace[]; complete: boolean } | null>((resolve) => {
      const ctrl = new AbortController();
      const timers: ReturnType<typeof setTimeout>[] = [];
      let done = false;
      let fallback: RawMiniMapPlace[] | null = null;
      let fallbackStarted = false;
      const finish = (v: { places: RawMiniMapPlace[]; complete: boolean } | null) => {
        if (done) return;
        done = true;
        timers.forEach(clearTimeout);
        ctrl.abort();
        resolve(v);
      };
      const startFallback = () => {
        if (fallbackStarted || done) return;
        fallbackStarted = true;
        // Two quadrants at a time keeps memory use down on phones.
        void (async () => {
          const urls = laundryOsmApiUrls(origin);
          const found: RawMiniMapPlace[] = [];
          let any = false;
          for (let i = 0; i < urls.length && !done; i += 2) {
            const parts = await Promise.all(urls.slice(i, i + 2).map(async (u) => parseOsmApiDogParks(await timed(fetchFn, u, { method: 'GET' }, 12000, ctrl.signal))));
            for (const part of parts) if (part) { any = true; found.push(...part); }
          }
          if (done) return;
          if (any) {
            fallback = found;
            if (found.length) { finish({ places: found, complete: true }); return; }
          }
          fallbackDone = true;
          if (overpassFailed === OVERPASS_MIRRORS.length) finish(fallback ? { places: fallback, complete: false } : null);
        })();
      };
      let overpassFailed = 0;
      let fallbackDone = false;
      timers.push(setTimeout(() => finish(fallback ? { places: fallback, complete: false } : null), 20000));
      timers.push(setTimeout(startFallback, 5000));
      OVERPASS_MIRRORS.forEach((url, i) => {
        timers.push(setTimeout(async () => {
          const json = await timed(fetchFn, url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }, 20000, ctrl.signal);
          if (done) return;
          if (Array.isArray(json?.elements) && !json.remark) {
            finish({ places: parseMiniMapElements(json).filter((x) => x.category === 'dogparks'), complete: true });
          } else if (++overpassFailed === OVERPASS_MIRRORS.length) {
            if (fallbackDone) finish(fallback ? { places: fallback, complete: false } : null);
            else startFallback();
          }
        }, i * 1200));
      });
    });
    if (!result) return null;
    if (result.complete) {
      dogMemory.set(key, result.places);
      AsyncStorage.setItem(key, JSON.stringify({ at: Date.now(), places: result.places })).catch(() => {});
    }
    return result.places;
  })().finally(() => dogPending.delete(key));
  dogPending.set(key, p);
  return p;
}

type DogParkData = { parks: Array<[number, number, string]> };
let nycDogParks: Promise<DogParkData | null> | null = null;

/**
 * NYC dog parks from OpenStreetMap, bundled and loaded only for dog owners.
 * Photon misses many unnamed dog parks, and public Overpass is unreliable.
 * Outside this area, ask the live OpenStreetMap sources.
 */
export async function fetchSupplementalDogParks(listingId: string | null | undefined, origin: GeoPoint, fetchFn?: LookupFetch): Promise<RawMiniMapPlace[] | null> {
  if (fetchFn) return fetchLiveDogParks(listingId, origin, fetchFn);
  const inNyc = origin.lat >= 40.50 && origin.lat <= 40.92 && origin.lng >= -74.26 && origin.lng <= -73.69;
  if (inNyc) {
    nycDogParks ??= import('../assets/data/nyc-dog-parks.json')
      .then((mod: any) => (mod?.default ?? mod) as DogParkData)
      .catch(() => { nycDogParks = null; return null; });
    const data = await nycDogParks;
    if (data) return nearbyBundledDogParks(origin, data.parks);
  }
  return fetchLiveDogParks(listingId, origin, defaultFetch);
}

/** Test hook. */
export function clearMiniMapMemoryCache() { memory.clear(); pending.clear(); dogMemory.clear(); dogPending.clear(); }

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
