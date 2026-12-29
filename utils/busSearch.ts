/**
 * Bus route search (Dec 29 2026, Errol). Shared by mobile web, desktop web, native iOS and native Android.
 * Data: assets/data/bus-stops.json, generated from the free MTA GTFS static bus feeds (Brooklyn, Bronx, Manhattan,
 * Queens, Staten Island, MTA Bus Company): each stop's rounded coordinates and the routes that serve it.
 * Loaded lazily (dynamic import) only when a query looks like a bus route, so it stays out of the startup bundle.
 * A listing matches within a 5-minute walk of a stop on that route (Area Spotlight formula, 80 m/min straight-line).
 * Listing coordinates only; no database changes.
 */
import { transitSearchWalkMinutes, type TransitSearchListing } from './transitSearch';

export const BUS_SEARCH_MAX_WALK_MIN = 5;

export interface BusRouteQuery { kind: 'bus'; routes: string[]; label: string }
export interface BusStopData { routes: string[]; stops: Array<[number, number, number[]]> }
export interface BusSearchHit { walkMin: number; meters: number; route: string }

const BUS_RE = /^(bx|bm|bxm|qm|sim|b|m|q|s|x)\s?(\d{1,3})\s?([a-d])?\s?(\+|sbs|-sbs|\s+sbs)?$/i;

/** "B44", "B44 SBS", "B44+", "Bx12", "M15", "Q58", "S79", "B62 bus" -> route query, else null. */
export function parseBusRouteQuery(raw: string | null | undefined): BusRouteQuery | null {
  let q = String(raw ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  q = q.replace(/^(the)\s+/, '').replace(/\s+(bus|buses)$/, '');
  const m = BUS_RE.exec(q.replace(/\s+sbs$/, ' sbs'));
  if (!m) return null;
  const prefixRaw = m[1];
  const prefix = prefixRaw === 'bx' || prefixRaw === 'bxm' ? prefixRaw[0].toUpperCase() + 'x' : prefixRaw.toUpperCase();
  const base = prefix + m[2] + (m[3] ? m[3].toUpperCase() : '');
  const sbs = !!m[4];
  // "B44" covers the local B44 and the B44-SBS; "B44 SBS" / "B44+" means the SBS route (falls back to local if none).
  const routes = sbs ? [base + '-SBS', base] : [base, base + '-SBS'];
  return { kind: 'bus', routes, label: base + (sbs ? ' SBS' : '') };
}

let dataPromise: Promise<BusStopData | null> | null = null;
let loaded: BusStopData | null = null;

export function loadedBusStops(): BusStopData | null { return loaded; }

/** Test hook / preloaded data. */
export function setBusStopsForTest(d: BusStopData | null) { loaded = d; dataPromise = d ? Promise.resolve(d) : null; }

export function loadBusStops(): Promise<BusStopData | null> {
  if (!dataPromise) {
    dataPromise = import('../assets/data/bus-stops.json')
      .then((mod: any) => { loaded = (mod?.default ?? mod) as BusStopData; return loaded; })
      .catch(() => null);
  }
  return dataPromise;
}

function coords(l: TransitSearchListing): { lat: number; lng: number } | null {
  const c: any = l.coordinates;
  const lat = Number(l.lat ?? l.latitude ?? c?.lat ?? c?.latitude);
  const lng = Number(l.lng ?? l.longitude ?? c?.lng ?? c?.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) return { lat, lng };
  return null;
}

function metersBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function busSearchMatch(listing: TransitSearchListing, q: BusRouteQuery, data: BusStopData | null = loaded, maxWalk = BUS_SEARCH_MAX_WALK_MIN): BusSearchHit | null {
  if (!data || !listing) return null;
  const p = coords(listing);
  if (!p) return null;
  for (const route of q.routes) {
    const ri = data.routes.indexOf(route);
    if (ri < 0) continue;
    let best = Infinity;
    for (const s of data.stops) {
      if (!s[2].includes(ri)) continue;
      if (Math.abs(s[0] - p.lat) > 0.01 || Math.abs(s[1] - p.lng) > 0.013) continue;
      const m = metersBetween(p.lat, p.lng, s[0], s[1]);
      if (m < best) best = m;
    }
    if (best === Infinity) continue;
    const walk = transitSearchWalkMinutes(best);
    if (walk <= maxWalk) return { walkMin: walk, meters: best, route };
    // SBS requested but only local nearby: keep looking at the fallback route.
  }
  return null;
}

export function applyBusSearch<T extends TransitSearchListing>(list: T[], q: BusRouteQuery, data: BusStopData | null = loaded): T[] {
  const hits: Array<{ item: T; m: number; idx: number }> = [];
  list.forEach((item, idx) => {
    const h = busSearchMatch(item, q, data);
    if (h) hits.push({ item, m: h.meters, idx });
  });
  hits.sort((a, b) => a.m - b.m || a.idx - b.idx);
  return hits.map((h) => h.item);
}
