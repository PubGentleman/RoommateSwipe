/**
 * CitiBike from the public, key-free GBFS feed. Client-side cache; any failure resolves to null so the UI just hides the row.
 */
import { haversineMeters, travelTime, walkMinutesFor, type GeoPoint, type TravelTime } from '../utils/areaSpotlight';

export const CITIBIKE_GBFS_URL = 'https://gbfs.citibikenyc.com/gbfs/gbfs.json';
const INFO_TTL_MS = 6 * 60 * 60 * 1000;
const STATUS_TTL_MS = 60 * 1000;
export const CITIBIKE_STALE_MS = 10 * 60 * 1000;
/** Only show a dock that is within a 15 minute walk. */
export const CITIBIKE_MAX_WALK_MIN = 15;

export interface CitiBikeStation { id: string; name: string; lat: number; lng: number }
export interface CitiBikeStatus { bikes: number; docks: number; renting: boolean; returning: boolean; installed: boolean }
export interface CitiBikeDock extends CitiBikeStation { meters: number; walkMin: number; time: TravelTime }
export interface CitiBikeLive extends CitiBikeDock { bikes: number; docks: number; statusLabel: string }

type FetchFn = (url: string, init?: any) => Promise<{ ok: boolean; json: () => Promise<any> }>;

const flag = (v: unknown) => v === true || v === 1 || v === '1';

export function inCitiBikeArea(p: GeoPoint | null | undefined): p is GeoPoint {
  return !!p && p.lat > 40.5 && p.lat < 40.95 && p.lng > -74.15 && p.lng < -73.75;
}

export function parseGbfsFeeds(json: any): { info: string; status: string } | null {
  const data = json?.data;
  const feeds: any[] = Array.isArray(data?.feeds) ? data.feeds : Array.isArray(data?.en?.feeds) ? data.en.feeds : [];
  const url = (n: string) => feeds.find((f) => f?.name === n)?.url;
  const info = url('station_information');
  const status = url('station_status');
  const ok = (u: any) => typeof u === 'string' && /^https:\/\/gbfs\.(lyft|citibikenyc)\.com\//.test(u);
  return ok(info) && ok(status) ? { info, status } : null;
}

export function parseStationInformation(json: any): CitiBikeStation[] {
  const list: any[] = Array.isArray(json?.data?.stations) ? json.data.stations : [];
  const out: CitiBikeStation[] = [];
  for (const s of list) {
    const lat = Number(s?.lat), lng = Number(s?.lon);
    const name = typeof s?.name === 'string' ? s.name : Array.isArray(s?.name) ? s.name[0]?.text : '';
    if (!s?.station_id || !name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    out.push({ id: String(s.station_id), name: String(name).trim(), lat, lng });
  }
  return out;
}

export function parseStationStatus(json: any): Map<string, CitiBikeStatus> {
  const map = new Map<string, CitiBikeStatus>();
  const list: any[] = Array.isArray(json?.data?.stations) ? json.data.stations : [];
  for (const s of list) {
    if (!s?.station_id) continue;
    map.set(String(s.station_id), {
      bikes: Math.max(0, Math.floor(Number(s.num_bikes_available ?? s.num_vehicles_available) || 0)),
      docks: Math.max(0, Math.floor(Number(s.num_docks_available) || 0)),
      renting: flag(s.is_renting),
      returning: flag(s.is_returning),
      installed: s.is_installed === undefined ? true : flag(s.is_installed),
    });
  }
  return map;
}

export function gbfsUpdatedAt(json: any): number | null {
  const v = json?.last_updated;
  if (typeof v === 'number') return v * 1000;
  if (typeof v === 'string') { const t = Date.parse(v); return Number.isFinite(t) ? t : null; }
  return null;
}

export function formatCitiBikeCounts(bikes: number, docks: number): string {
  const b = Math.max(0, Math.floor(bikes || 0));
  const d = Math.max(0, Math.floor(docks || 0));
  return b + (b === 1 ? ' bike' : ' bikes') + ' · ' + d + (d === 1 ? ' dock' : ' docks');
}

export function nearestCitiBike(origin: GeoPoint, stations: CitiBikeStation[], accept?: (s: CitiBikeStation) => boolean): CitiBikeDock | null {
  let best: CitiBikeStation | null = null;
  let bestM = Infinity;
  for (const s of stations) {
    if (Math.abs(s.lat - origin.lat) > 0.02 || Math.abs(s.lng - origin.lng) > 0.025) continue;
    if (accept && !accept(s)) continue;
    const m = haversineMeters(origin, s);
    if (m < bestM) { bestM = m; best = s; }
  }
  if (!best) return null;
  const walkMin = walkMinutesFor(bestM);
  if (walkMin > CITIBIKE_MAX_WALK_MIN) return null;
  return { ...best, meters: bestM, walkMin, time: travelTime(walkMin) };
}

export function liveCitiBike(origin: GeoPoint, stations: CitiBikeStation[], status: Map<string, CitiBikeStatus>, updatedAt: number | null, now = Date.now()): CitiBikeLive | null {
  if (updatedAt == null || now - updatedAt > CITIBIKE_STALE_MS) return null;
  const dock = nearestCitiBike(origin, stations, (s) => {
    const st = status.get(s.id);
    return !!st && st.installed && st.renting && st.returning;
  });
  if (!dock) return null;
  const st = status.get(dock.id)!;
  return { ...dock, bikes: st.bikes, docks: st.docks, statusLabel: formatCitiBikeCounts(st.bikes, st.docks) };
}

async function getJson(url: string, fetchFn: FetchFn): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetchFn(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error('gbfs');
    return await res.json();
  } finally { clearTimeout(t); }
}

let feeds: { info: string; status: string } | null = null;
let infoCache: { at: number; stations: CitiBikeStation[] } | null = null;
let infoPending: Promise<CitiBikeStation[] | null> | null = null;
type StatusCache = { at: number; updatedAt: number | null; status: Map<string, CitiBikeStatus> };
let statusCache: StatusCache | null = null;
let statusPending: Promise<StatusCache | null> | null = null;

export function __resetCitiBikeCache() { feeds = null; infoCache = null; infoPending = null; statusCache = null; statusPending = null; }

const defaultFetch: FetchFn = (u, i) => fetch(u, i);

async function loadFeeds(fetchFn: FetchFn) {
  if (!feeds) feeds = parseGbfsFeeds(await getJson(CITIBIKE_GBFS_URL, fetchFn));
  if (!feeds) throw new Error('gbfs feeds');
  return feeds;
}

export async function loadCitiBikeStations(fetchFn: FetchFn = defaultFetch): Promise<CitiBikeStation[] | null> {
  if (infoCache && Date.now() - infoCache.at < INFO_TTL_MS) return infoCache.stations;
  if (!infoPending) {
    infoPending = (async () => {
      try {
        const f = await loadFeeds(fetchFn);
        const stations = parseStationInformation(await getJson(f.info, fetchFn));
        if (!stations.length) return null;
        infoCache = { at: Date.now(), stations };
        return stations;
      } catch { return infoCache?.stations ?? null; } finally { infoPending = null; }
    })();
  }
  return infoPending;
}

async function loadStatus(fetchFn: FetchFn, force: boolean) {
  if (!force && statusCache && Date.now() - statusCache.at < STATUS_TTL_MS) return statusCache;
  if (!statusPending) {
    statusPending = (async () => {
      try {
        const f = await loadFeeds(fetchFn);
        const json = await getJson(f.status, fetchFn);
        statusCache = { at: Date.now(), updatedAt: gbfsUpdatedAt(json), status: parseStationStatus(json) };
        return statusCache;
      } catch { return statusCache; } finally { statusPending = null; }
    })();
  }
  return statusPending;
}

/** Walk time only (Location & transit). Does not fetch live status. */
export async function fetchNearestCitiBike(origin: GeoPoint | null | undefined, fetchFn: FetchFn = defaultFetch): Promise<CitiBikeDock | null> {
  if (!inCitiBikeArea(origin)) return null;
  const stations = await loadCitiBikeStations(fetchFn);
  return stations ? nearestCitiBike(origin, stations) : null;
}

/** Live bikes and docks (Area Spotlight Transit list only). */
export async function fetchLiveCitiBike(origin: GeoPoint | null | undefined, opts?: { force?: boolean; fetchFn?: FetchFn }): Promise<CitiBikeLive | null> {
  if (!inCitiBikeArea(origin)) return null;
  const fetchFn = opts?.fetchFn ?? defaultFetch;
  const stations = await loadCitiBikeStations(fetchFn);
  if (!stations) return null;
  const st = await loadStatus(fetchFn, !!opts?.force);
  return st ? liveCitiBike(origin, stations, st.status, st.updatedAt) : null;
}
