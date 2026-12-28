/**
 * Nearby places for Area Spotlight, from free OpenStreetMap sources.
 * Photon (fast, nearest-first) is tried first; Overpass mirrors are raced as the fallback.
 */
import { buildOverpassQuery, parseOverpass, type NearbyCategory, type NearbyPlace } from '../supabase/functions/_shared/piNearbyPlaces';

type Point = { lat: number; lng: number };
export type LookupFetch = (url: string, init?: RequestInit) => Promise<{ ok: boolean; json: () => Promise<any> }>;

export const SPOTLIGHT_OSM_CATEGORIES: NearbyCategory[] = ['grocery', 'restaurant', 'cafe', 'bar', 'park'];
const RADIUS_M = 1200;
const PHOTON = 'https://photon.komoot.io/reverse';
const PHOTON_GROUPS: string[][] = [
  ['shop:supermarket', 'shop:grocery'],
  ['amenity:restaurant', 'amenity:cafe'],
  ['amenity:bar', 'amenity:pub', 'amenity:biergarten'],
  ['leisure:park'],
];
export const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

export function photonUrl(origin: Point, tags: string[]): string {
  return PHOTON + '?lat=' + origin.lat.toFixed(5) + '&lon=' + origin.lng.toFixed(5) + '&radius=' + RADIUS_M / 1000 + '&limit=12&'
    + tags.map((t) => 'osm_tag=' + t).join('&');
}

/** Photon GeoJSON -> the same shape Overpass returns, so one parser classifies both. */
export function photonToOverpass(json: any): { elements: any[] } | null {
  if (!Array.isArray(json?.features)) return null;
  const elements = json.features.map((f: any) => {
    const p = f?.properties || {};
    const c = f?.geometry?.coordinates;
    if (!Array.isArray(c) || !p.osm_key || !p.osm_value || !p.name) return null;
    const tags: Record<string, string> = { [String(p.osm_key)]: String(p.osm_value), name: String(p.name) };
    if (p.street) tags['addr:street'] = String(p.street);
    return { lat: c[1], lon: c[0], tags };
  }).filter(Boolean);
  return { elements };
}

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

async function fromPhoton(origin: Point, fetchFn: LookupFetch): Promise<{ places: NearbyPlace[]; complete: boolean }> {
  const results = await Promise.all(PHOTON_GROUPS.map(async (tags) => photonToOverpass(await timed(fetchFn, photonUrl(origin, tags), { method: 'GET' }, 6000))));
  const places = results.flatMap((r) => (r ? parseOverpass(r, SPOTLIGHT_OSM_CATEGORIES) : []));
  return { places, complete: results.every(Boolean) };
}

/** Start mirrors a little apart and keep the first good answer. */
function fromOverpass(origin: Point, fetchFn: LookupFetch, budgetMs = 14000, staggerMs = 1500): Promise<NearbyPlace[] | null> {
  const body = 'data=' + encodeURIComponent(buildOverpassQuery(origin, SPOTLIGHT_OSM_CATEGORIES, RADIUS_M).replace('supermarket|grocery|convenience', 'supermarket|grocery'));
  return new Promise((resolve) => {
    const all = new AbortController();
    const timers: ReturnType<typeof setTimeout>[] = [];
    let failed = 0, done = false;
    const finish = (v: NearbyPlace[] | null) => {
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
        if (Array.isArray(json?.elements) && !(json.remark && !json.elements.length)) finish(parseOverpass(json, SPOTLIGHT_OSM_CATEGORIES));
        else if (++failed === OVERPASS_MIRRORS.length) finish(null);
      }, i * staggerMs));
    });
  });
}

export async function lookupSpotlightPlaces(origin: Point, fetchFn: LookupFetch = (u, i) => fetch(u, i), opts: { overpassBudgetMs?: number; staggerMs?: number } = {}): Promise<{ places: NearbyPlace[]; complete: boolean }> {
  const photon = await fromPhoton(origin, fetchFn);
  if (photon.complete) return photon;
  const overpass = await fromOverpass(origin, fetchFn, opts.overpassBudgetMs, opts.staggerMs);
  if (overpass) return { places: overpass, complete: true };
  return photon;
}
