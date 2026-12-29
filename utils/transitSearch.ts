/**
 * Subway line and station search (Dec 29 2026, Errol). Shared by mobile web, desktop web, native iOS and native Android.
 *
 * - Line queries: "L train", "L line", "L subway", "the L" and bare "L" all mean the L line (every NYC line: 1-7, A-Z, S, SIR).
 * - Station queries: "Bedford L" / "Bedford Av L" mean Bedford Av on the L; a station name alone ("Bedford", "Bedford Av")
 *   means that station on any line. Stations come from the bundled MTA GTFS graph (constants/subwayGraph.ts).
 * - A listing matches when it is within a 15-minute walk of a matching station, using Area Spotlight's walking formula
 *   (80 m per minute, straight-line; PI_WALK_LIMIT_MIN = 15), so the cutoff agrees with the walk times cards show.
 * - Listing coordinates first; saved transit_info.stops only when the listing has no coordinates.
 * - Matches sort by shortest walk.
 * Pure functions, no network, no database changes.
 */
import { SUBWAY_NODES } from '../constants/subwayGraph';
import { PI_WALK_LIMIT_MIN, PI_WALK_METERS_PER_MIN } from '../supabase/functions/_shared/piProximity';
import { cityAreaForSearch } from './cityAreaSearch';
import { cityNamedInSearch } from '../constants/launchCities';

export const TRANSIT_SEARCH_MAX_WALK_MIN = PI_WALK_LIMIT_MIN;

export type TransitSearchQuery =
  | { kind: 'line'; line: string; label: string }
  | { kind: 'station'; stations: number[]; line: string | null; label: string };

export interface TransitSearchListing {
  lat?: number | null;
  lng?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  coordinates?: any;
  transitInfo?: any;
  transit_info?: any;
}

export interface TransitSearchHit {
  walkMin: number;
  meters: number;
  station: string;
  lines: string[];
  /** Short card line, e.g. "5 min walk to Bedford Av (L)". */
  label: string;
}

const LINE_WORDS = new Set(['train', 'trains', 'line', 'lines', 'subway']);
const STATION_WORDS = new Set(['station', 'stop']);
const KNOWN_LINES = new Set(['1', '2', '3', '4', '5', '6', '7', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'J', 'L', 'M', 'N', 'Q', 'R', 'S', 'W', 'Z', 'SIR']);

/** Z shares the J line's stations; the graph stores them as J. SIR has no graph nodes. */
const graphLine = (line: string) => (line === 'Z' ? 'J' : line);

function cleanQuery(raw: string): string {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^the\s+/, '');
}

function normStation(v: string): string {
  return String(v ?? '')
    .toLowerCase()
    .replace(/\bavenue\b|\bave\b/g, 'av')
    .replace(/\bstreet\b/g, 'st')
    .replace(/\bsquare\b/g, 'sq')
    .replace(/\bparkway\b/g, 'pkwy')
    .replace(/\bsaint\b/g, 'st')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const nodeLines = (i: number) => SUBWAY_NODES[i][3].split('');
const nodeName = (i: number) => SUBWAY_NODES[i][0];

let stationIndex: Array<{ i: number; norm: string; parts: string[] }> | null = null;
function stations() {
  if (!stationIndex) {
    stationIndex = SUBWAY_NODES.map((n, i) => {
      const norm = normStation(n[0]);
      return { i, norm, parts: norm.split(' ') };
    });
  }
  return stationIndex;
}

function asLine(token: string): string | null {
  const up = token.toUpperCase();
  return KNOWN_LINES.has(up) ? up : null;
}

/** Station nodes whose name matches the text: exact, name prefix, or a whole word inside the name ("bedford" -> "Bedford Av"). */
function stationsMatching(text: string, line: string | null): number[] {
  const q = normStation(text);
  if (q.length < 3 && !/^\d/.test(q)) return [];
  const all = stations();
  const serves = (i: number) => !line || nodeLines(i).includes(graphLine(line));
  const exact = all.filter((s) => s.norm === q && serves(s.i));
  if (exact.length) return exact.map((s) => s.i);
  const prefix = all.filter((s) => s.norm.startsWith(q + ' ') && serves(s.i));
  if (prefix.length) return prefix.map((s) => s.i);
  const word = all.filter((s) => s.parts.includes(q) && serves(s.i));
  return word.map((s) => s.i);
}

const parseCache = new Map<string, TransitSearchQuery | null>();

/** Interpret a search string as a subway line or station query, or null when it is ordinary text. */
export function parseTransitSearchQuery(raw: string | null | undefined): TransitSearchQuery | null {
  const key = String(raw ?? '');
  if (parseCache.has(key)) return parseCache.get(key) ?? null;
  const out = parseUncached(key);
  if (parseCache.size > 200) parseCache.clear();
  parseCache.set(key, out);
  return out;
}

function parseUncached(raw: string): TransitSearchQuery | null {
  let q = cleanQuery(raw);
  if (!q) return null;
  // Boroughs, cities and city areas ("Brooklyn", "Queens", "Manhattan") keep their existing area search.
  if (cityAreaForSearch(raw) || cityNamedInSearch(raw)) return null;
  let tokens = q.split(' ');
  let hadLineWord = false;
  while (tokens.length > 1 && LINE_WORDS.has(tokens[tokens.length - 1])) { tokens.pop(); hadLineWord = true; }
  while (tokens.length > 1 && STATION_WORDS.has(tokens[tokens.length - 1])) tokens.pop();
  if (tokens.length === 1) {
    const line = asLine(tokens[0]);
    if (line) return { kind: 'line', line, label: line + ' train' };
    if (hadLineWord) return null;
  }
  // "<station> <line>", e.g. "bedford l", "bedford av l", "bedford av l train".
  if (tokens.length >= 2) {
    const line = asLine(tokens[tokens.length - 1]);
    if (line) {
      const name = tokens.slice(0, -1).join(' ');
      const hits = stationsMatching(name, line);
      if (hits.length) return { kind: 'station', stations: hits, line, label: stationLabel(hits, line) };
      // "bedford l" where the station text itself is unknown: not a transit query.
      if (!hadLineWord && stationsMatching(tokens.join(' '), null).length === 0) return null;
    }
  }
  if (hadLineWord) return null;
  const text = tokens.join(' ');
  // Plain text only counts as a station when it names one clearly; very short words are left to text search.
  const hits = stationsMatching(text, null);
  if (hits.length) return { kind: 'station', stations: hits, line: null, label: stationLabel(hits, null) };
  return null;
}

function stationLabel(hits: number[], line: string | null): string {
  const names = [...new Set(hits.map(nodeName))];
  return names[0] + (line ? ' (' + line + ')' : '');
}

/** True for a line query such as "L" or "L train" (these must never fall back to substring matching). */
export function isTransitLineQuery(raw: string | null | undefined): boolean {
  return parseTransitSearchQuery(raw)?.kind === 'line';
}

function metersBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function transitSearchWalkMinutes(meters: number): number {
  return Math.max(1, Math.round(Math.max(0, meters) / PI_WALK_METERS_PER_MIN));
}

function listingCoords(l: TransitSearchListing): { lat: number; lng: number } | null {
  const c = l.coordinates;
  const lat = Number(l.lat ?? l.latitude ?? c?.lat ?? c?.latitude ?? (Array.isArray(c) ? c[1] : undefined));
  const lng = Number(l.lng ?? l.longitude ?? c?.lng ?? c?.longitude ?? (Array.isArray(c) ? c[0] : undefined));
  if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) return { lat, lng };
  return null;
}

function hit(walkMin: number, meters: number, station: string, lines: string[], q: TransitSearchQuery): TransitSearchHit {
  const shown = q.kind === 'line' ? [q.line] : q.line ? [q.line] : lines;
  return { walkMin, meters, station, lines, label: walkMin + ' min walk to ' + station + (shown.length ? ' (' + shown.join(', ') + ')' : '') };
}

function matchByCoords(p: { lat: number; lng: number }, q: TransitSearchQuery, maxWalk: number): TransitSearchHit | null {
  let best: { i: number; m: number } | null = null;
  const candidates = q.kind === 'station' ? q.stations : SUBWAY_NODES.map((_, i) => i).filter((i) => nodeLines(i).includes(graphLine(q.line)));
  for (const i of candidates) {
    const m = metersBetween(p.lat, p.lng, SUBWAY_NODES[i][1], SUBWAY_NODES[i][2]);
    if (!best || m < best.m) best = { i, m };
  }
  if (!best) return null;
  const walk = transitSearchWalkMinutes(best.m);
  if (walk > maxWalk) return null;
  return hit(walk, best.m, nodeName(best.i), nodeLines(best.i), q);
}

const stopKey = (n: string) => normStation(String(n || '').replace(/\s*\([^)]*\)\s*$/, '')).replace(/ /g, '');

function matchBySavedStops(l: TransitSearchListing, q: TransitSearchQuery, maxWalk: number): TransitSearchHit | null {
  const info = l.transitInfo ?? l.transit_info;
  const stops: any[] = Array.isArray(info?.stops) ? info.stops : [];
  let best: TransitSearchHit | null = null;
  const stationKeys = q.kind === 'station' ? q.stations.map((i) => ({ key: stopKey(nodeName(i)), name: nodeName(i) })) : [];
  for (const s of stops) {
    if (!s?.name) continue;
    if (String(s.type || 'subway').toLowerCase().includes('bus')) continue;
    const lines: string[] = (Array.isArray(s.lines) ? s.lines : []).map((x: any) => String(x).toUpperCase());
    const key = stopKey(s.name);
    let station: string | null = null;
    if (q.kind === 'line') {
      if (!lines.map(graphLine).includes(graphLine(q.line))) continue;
      station = String(s.name);
    } else {
      const found = stationKeys.find((k) => key === k.key || key.startsWith(k.key));
      if (!found) continue;
      if (q.line && lines.length && !lines.map(graphLine).includes(graphLine(q.line))) continue;
      station = found.name;
    }
    const miles = Number(s.distanceMiles ?? s.distanceMi);
    const meters = Number.isFinite(miles) && miles >= 0 ? miles * 1609.344 : NaN;
    const walk = Number.isFinite(meters) ? transitSearchWalkMinutes(meters) : Number(s.walkMinutes);
    if (!Number.isFinite(walk) || walk > maxWalk) continue;
    if (!best || walk < best.walkMin) best = hit(Math.max(1, Math.round(walk)), Number.isFinite(meters) ? meters : walk * PI_WALK_METERS_PER_MIN, station, lines, q);
  }
  return best;
}

/** The closest matching station within the walk cutoff, or null. */
export function transitSearchMatch(
  listing: TransitSearchListing,
  query: TransitSearchQuery | string | null | undefined,
  maxWalkMin: number = TRANSIT_SEARCH_MAX_WALK_MIN,
): TransitSearchHit | null {
  const q = typeof query === 'string' || query == null ? parseTransitSearchQuery(query) : query;
  if (!q || !listing) return null;
  const p = listingCoords(listing);
  return p ? matchByCoords(p, q, maxWalkMin) : matchBySavedStops(listing, q, maxWalkMin);
}

/**
 * Filter and sort a list for a transit query: transit matches by shortest walk first, then (station queries only)
 * listings that match the text but are not near the station, in their existing order. Line queries never use text.
 */
export function applyTransitSearch<T extends TransitSearchListing>(
  list: T[],
  query: TransitSearchQuery,
  textMatch?: (item: T) => boolean,
): T[] {
  const hits: Array<{ item: T; hit: TransitSearchHit; idx: number }> = [];
  const rest: T[] = [];
  list.forEach((item, idx) => {
    const h = transitSearchMatch(item, query);
    if (h) hits.push({ item, hit: h, idx });
    else if (query.kind === 'station' && textMatch && textMatch(item)) rest.push(item);
  });
  hits.sort((a, b) => a.hit.meters - b.hit.meters || a.idx - b.idx);
  return [...hits.map((h) => h.item), ...rest];
}
