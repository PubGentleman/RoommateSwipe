/**
 * Free commute estimates: NYC subway (MTA GTFS static, see constants/subwayGraph.ts) plus walking from coordinates.
 * No routing API, no network call. Buses and exact door-to-door times are NOT modelled (a later paid option, e.g. Google Directions).
 *
 * Model: walk to a station (straight-line miles x 1.25 street detour at 3 mph), wait 4 min for the first train,
 * ride (median GTFS minutes per hop), 4 min per line change, walk from the last station to the destination.
 * The estimate is the best of up to 4 nearby start stations x 4 nearby end stations, or walking the whole way if that is quicker.
 */
import { SUBWAY_NODES, SUBWAY_EDGES } from '../constants/subwayGraph';

export interface LatLng { lat: number; lng: number }

export const WALK_MIN_PER_MILE = 25; // 3 mph with a 1.25 street-grid detour
export const BOARD_WAIT_MIN = 4;
export const TRANSFER_MIN = 4;
const MAX_STATION_WALK_MILES = 1.2;
const MAX_WALK_ONLY_MIN = 30;

export function haversineMiles(a: LatLng, b: LatLng): number {
  const R = 3958.8;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export const walkMinutes = (a: LatLng, b: LatLng): number => Math.round(haversineMiles(a, b) * WALK_MIN_PER_MILE);

export interface StationRef { index: number; name: string; lines: string[]; miles: number; walkMin: number }

const lat = (i: number) => SUBWAY_NODES[i][1];
const lng = (i: number) => SUBWAY_NODES[i][2];
export const stationLines = (i: number): string[] => SUBWAY_NODES[i][3].split('');
export const stationName = (i: number): string => SUBWAY_NODES[i][0];
export const stationCount = (): number => SUBWAY_NODES.length;

/** True when the point is inside the area the subway graph covers (NYC and a margin). */
export function inSubwayArea(p: LatLng): boolean {
  return p.lat > 40.45 && p.lat < 40.95 && p.lng > -74.3 && p.lng < -73.65;
}

export function nearestStations(p: LatLng, limit = 4, maxMiles = MAX_STATION_WALK_MILES): StationRef[] {
  const out: StationRef[] = [];
  for (let i = 0; i < SUBWAY_NODES.length; i++) {
    const miles = haversineMiles(p, { lat: lat(i), lng: lng(i) });
    if (miles <= maxMiles) out.push({ index: i, name: stationName(i), lines: stationLines(i), miles, walkMin: Math.max(1, Math.round(miles * WALK_MIN_PER_MILE)) });
  }
  return out.sort((a, b) => a.miles - b.miles).slice(0, limit);
}

// ---- graph ----
interface Arc { to: number; line: string; min: number }
const ADJ: Arc[][] = SUBWAY_NODES.map(() => []);
for (const [a, b, line, min] of SUBWAY_EDGES) {
  const m = Math.max(1, min);
  ADJ[a].push({ to: b, line, min: m });
  ADJ[b].push({ to: a, line, min: m });
}

class Heap {
  private a: Array<[number, number]> = [];
  push(k: number, v: number) {
    const a = this.a; a.push([k, v]);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop(): [number, number] | undefined {
    const a = this.a; if (!a.length) return undefined;
    const top = a[0]; const last = a.pop()!;
    if (a.length) {
      a[0] = last; let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top;
  }
  get size() { return this.a.length; }
}

/**
 * Minutes from standing at each station (before the first wait) to the destination, over the subway only.
 * Seeds: the stations near the destination, with the walk from there. State = (station, line) so line changes cost TRANSFER_MIN.
 */
function costToDestination(seeds: Array<{ index: number; walkMin: number }>): Float64Array {
  const lineIds = new Map<string, number>();
  const stateOf = (node: number, line: string) => {
    if (!lineIds.has(line)) lineIds.set(line, lineIds.size);
    return node * 64 + lineIds.get(line)!;
  };
  const dist = new Map<number, number>();
  const heap = new Heap();
  const decode = new Map<number, { node: number; line: string }>();
  const relax = (node: number, line: string, d: number) => {
    const s = stateOf(node, line);
    if (d < (dist.get(s) ?? Infinity)) { dist.set(s, d); decode.set(s, { node, line }); heap.push(d, s); }
  };
  for (const s of seeds) for (const l of stationLines(s.index)) relax(s.index, l, s.walkMin);
  while (heap.size) {
    const [d, s] = heap.pop()!;
    if (d > (dist.get(s) ?? Infinity)) continue;
    const { node, line } = decode.get(s)!;
    for (const arc of ADJ[node]) if (arc.line === line) relax(arc.to, line, d + arc.min);
    for (const other of stationLines(node)) if (other !== line) relax(node, other, d + TRANSFER_MIN);
  }
  const best = new Float64Array(SUBWAY_NODES.length).fill(Infinity);
  for (const [s, d] of dist) {
    const { node } = decode.get(s)!;
    if (d + BOARD_WAIT_MIN < best[node]) best[node] = d + BOARD_WAIT_MIN;
  }
  return best;
}

const cache = new Map<string, Float64Array>();
const keyOf = (p: LatLng) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`;
function tableFor(dest: LatLng): Float64Array {
  const k = keyOf(dest);
  let t = cache.get(k);
  if (!t) {
    const seeds = nearestStations(dest).map((s) => ({ index: s.index, walkMin: s.walkMin }));
    t = seeds.length ? costToDestination(seeds) : new Float64Array(SUBWAY_NODES.length).fill(Infinity);
    if (cache.size > 12) cache.delete(cache.keys().next().value as string);
    cache.set(k, t);
  }
  return t;
}

export interface CommuteEstimate {
  minutes: number;
  /** Walk from the start to the first station, minutes (0 when you walk the whole way). */
  walkToStationMin: number;
  boardStation?: string;
  walkOnly: boolean;
}

/** Estimated door-to-door minutes by subway + walking, or null when nothing reasonable exists (outside NYC, or no station within about 1.2 mi). */
export function estimateCommute(from: LatLng, to: LatLng): CommuteEstimate | null {
  if (!inSubwayArea(from) || !inSubwayArea(to)) {
    const w = walkMinutes(from, to);
    return w <= MAX_WALK_ONLY_MIN ? { minutes: Math.max(1, w), walkToStationMin: 0, walkOnly: true } : null;
  }
  const table = tableFor(to);
  let best: CommuteEstimate | null = null;
  for (const s of nearestStations(from)) {
    const c = table[s.index];
    if (!Number.isFinite(c)) continue;
    const total = s.walkMin + c;
    if (!best || total < best.minutes) best = { minutes: Math.round(total), walkToStationMin: s.walkMin, boardStation: s.name, walkOnly: false };
  }
  const w = walkMinutes(from, to);
  if (w <= MAX_WALK_ONLY_MIN && (!best || w <= best.minutes)) return { minutes: Math.max(1, w), walkToStationMin: 0, walkOnly: true };
  return best;
}

/** Stations from which `dest` is reachable in at most `maxMin` minutes (the person's own commute area). Used for roommate area overlap. */
export function stationsWithinCommute(dest: LatLng, maxMin: number): number[] {
  const t = tableFor(dest);
  const out: number[] = [];
  for (let i = 0; i < t.length; i++) if (Number.isFinite(t[i]) && t[i] <= maxMin) out.push(i);
  return out;
}

/** Find a station by (part of) its name, e.g. "Bedford Av" or "Times Sq". Returns the best match or null. */
export function findStationByName(query: string): { index: number; name: string; lat: number; lng: number } | null {
  const q = query.trim().toLowerCase().replace(/\bstation\b/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (q.length < 3) return null;
  let best = -1, bestScore = 0;
  for (let i = 0; i < SUBWAY_NODES.length; i++) {
    const n = SUBWAY_NODES[i][0].toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ');
    let score = 0;
    if (n === q) score = 100;
    else if (n.startsWith(q)) score = 80 - n.length / 10;
    else if (n.includes(q)) score = 60 - n.length / 10;
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return best >= 0 ? { index: best, name: stationName(best), lat: lat(best), lng: lng(best) } : null;
}

export function stationLatLng(i: number): LatLng { return { lat: lat(i), lng: lng(i) }; }
