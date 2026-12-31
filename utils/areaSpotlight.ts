/**
 * Area Spotlight model (Design Batch 1, Dec 28 2026). Shared by mobile web, desktop web, native iOS and native Android.
 * Only objective places and transit. Times follow the strict 15-minute rule; raw distances never reach the UI.
 */
import { PI_WALK_LIMIT_MIN, PI_WALK_METERS_PER_MIN, enforcePiProximity, piRideMinutes, piWalkMinutes } from '../supabase/functions/_shared/piProximity';
import { findDiscriminatoryListingPhrases } from '../supabase/functions/_shared/matching/housingRules';
import { inSubwayArea, nearestStations, stationLatLng } from './subwayCommute';
import { listingPoint } from './transitFit';
import { NEIGHBORHOODS } from './locationData';
import { parseTransitLines } from './transitLineParser';

export const WALK_LIMIT_MIN = PI_WALK_LIMIT_MIN;
export const WALK_METERS_PER_MIN = PI_WALK_METERS_PER_MIN;
export const HOST_NOTE_MAX = 280;
export const WRITEUP_MAX = 700;

export interface GeoPoint { lat: number; lng: number }

export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function walkMinutesFor(meters: number): number {
  return piWalkMinutes(meters);
}

export type TravelMode = 'walk' | 'car' | 'subway' | 'bus';
export interface TravelTime { mode: TravelMode; minutes: number; label: string }

/** <= 15 min walk -> "N min walk"; otherwise car / transit minutes. */
export function travelTime(walkMin: number, opts?: { mode?: Exclude<TravelMode, 'walk'>; via?: string | null }): TravelTime {
  const m = Math.max(1, Math.round(Number.isFinite(walkMin) ? walkMin : 1));
  if (m <= WALK_LIMIT_MIN) return { mode: 'walk', minutes: m, label: m + ' min walk' };
  const mode = opts?.mode ?? (opts?.via ? 'subway' : 'car');
  const r = piRideMinutes(m, mode);
  const label = opts?.via ? r + ' min via ' + opts.via : mode === 'car' ? r + ' min by car' : r + ' min by ' + mode;
  return { mode, minutes: r, label };
}

export function formatProximity(walkMin: number, opts?: { mode?: Exclude<TravelMode, 'walk'>; via?: string | null }): string {
  return travelTime(walkMin, opts).label;
}

export type SpotlightCategory = 'groceries' | 'restaurants' | 'bars' | 'parks' | 'transit';
export const SPOTLIGHT_CATEGORIES: ReadonlyArray<{ key: SpotlightCategory; label: string }> = [
  { key: 'groceries', label: 'Groceries' },
  { key: 'restaurants', label: 'Restaurants' },
  { key: 'bars', label: 'Bars' },
  { key: 'parks', label: 'Parks' },
  { key: 'transit', label: 'Transit' },
];

/** Toggle a category; at least one always stays on. */
export function toggleCategory(active: SpotlightCategory[], key: SpotlightCategory): SpotlightCategory[] {
  if (active.includes(key)) return active.length > 1 ? active.filter((k) => k !== key) : active;
  return SPOTLIGHT_CATEGORIES.map((c) => c.key).filter((k) => k === key || active.includes(k));
}

export interface SpotlightPoi {
  category: SpotlightCategory;
  name: string;
  street?: string | null;
  walkMin: number;
  lat?: number;
  lng?: number;
  lines?: string[];
  via?: string | null;
}

export function poiLabel(p: SpotlightPoi): string {
  if (p.category === 'transit') return stationLabel(p.name, p.lines);
  return p.street && !p.name.toLowerCase().includes(p.street.toLowerCase()) ? p.name + ', ' + p.street : p.name;
}

export function poiTime(p: SpotlightPoi): TravelTime {
  return travelTime(p.walkMin, p.via ? { mode: 'subway', via: p.via } : undefined);
}

export function stationName(raw: string): string {
  return String(raw || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
}

export function stationLabel(name: string, lines?: string[] | null): string {
  const n = stationName(name);
  return lines && lines.length ? n + ' (' + lines.join(', ') + ')' : n;
}

export interface SpotlightStation { name: string; lines: string[]; walkMin: number; lat?: number; lng?: number }

const stationKey = (n: string) => stationName(n).toLowerCase().replace(/\bavenue\b/g, 'ave').replace(/\bstreet\b/g, 'st').replace(/[^a-z0-9]/g, '');

/** One entry per station, nearest first, lines merged. */
export function dedupeStations(list: SpotlightStation[]): SpotlightStation[] {
  const by = new Map<string, SpotlightStation>();
  for (const s of [...list].sort((a, b) => a.walkMin - b.walkMin)) {
    const k = stationKey(s.name);
    if (!k) continue;
    const prev = by.get(k);
    if (prev) prev.lines = [...new Set([...prev.lines, ...s.lines])];
    else by.set(k, { ...s, name: stationName(s.name), lines: [...new Set(s.lines)] });
  }
  return [...by.values()];
}

export interface SpotlightListing {
  id?: string;
  neighborhood?: string | null;
  city?: string | null;
  coordinates?: any;
  lat?: number | null;
  lng?: number | null;
  transitInfo?: any;
}

export function spotlightPoint(l: SpotlightListing): (GeoPoint & { approx: boolean }) | null {
  return listingPoint({ lat: l.lat, lng: l.lng, coordinates: l.coordinates, neighborhood: l.neighborhood ?? null });
}

/** Nearby subway stations for a listing: saved stops first, else MTA GTFS stations around the listing point. */
export function listingStations(l: SpotlightListing, limit = 3): SpotlightStation[] {
  const point = spotlightPoint(l);
  const saved: any[] = Array.isArray(l.transitInfo?.stops) ? l.transitInfo.stops : [];
  const fromSaved: SpotlightStation[] = [];
  for (const s of saved) {
    if (!s?.name) continue;
    const type = String(s.type || 'subway').toLowerCase();
    if (type.includes('bus')) continue;
    const miles = Number(s.distanceMiles ?? s.distanceMi);
    const walk = Number(s.walkMinutes) > 0 ? Number(s.walkMinutes) : Number.isFinite(miles) && miles >= 0 ? walkMinutesFor(miles * 1609.344) : NaN;
    if (!Number.isFinite(walk)) continue;
    const lines = parseTransitLines('', Array.isArray(s.lines) ? s.lines : []).map((x) => x.line);
    fromSaved.push({ name: String(s.name), lines, walkMin: Math.round(walk) });
  }
  if (fromSaved.length) {
    if (point && inSubwayArea(point)) {
      const near = nearestStations(point, 12, 1.5);
      for (const s of fromSaved) {
        const hit = near.find((n) => stationKey(n.name) === stationKey(s.name));
        if (hit) Object.assign(s, stationLatLng(hit.index));
      }
    }
    return dedupeStations(fromSaved).slice(0, limit);
  }
  if (!point || !inSubwayArea(point)) return [];
  const near = nearestStations(point, 8, 1.2).map((n) => {
    const at = stationLatLng(n.index);
    return { name: n.name, lines: n.lines, walkMin: walkMinutesFor(haversineMeters(point, at)), ...at };
  });
  const all = dedupeStations(near);
  const close = all.filter((s) => s.walkMin <= WALK_LIMIT_MIN);
  return (close.length ? close : all.slice(0, 1)).slice(0, limit);
}

export function stationPois(stations: SpotlightStation[]): SpotlightPoi[] {
  const first = stations[0];
  return stations.map((s, i) => {
    const shared = i > 0 && first ? s.lines.find((x) => first.lines.includes(x)) : undefined;
    return { category: 'transit' as const, name: s.name, lines: s.lines, walkMin: s.walkMin, lat: s.lat, lng: s.lng, via: shared ? shared + ' train' : null };
  });
}

export interface RawPlace { name: string; category: string; lat: number; lng: number; street?: string | null }

const CATEGORY_MAP: Record<string, SpotlightCategory> = { grocery: 'groceries', restaurant: 'restaurants', cafe: 'restaurants', bar: 'bars', park: 'parks' };

/** Nearest named places per category (2 each), deduped by name. */
export function rankSpotlightPlaces(origin: GeoPoint, places: RawPlace[], perCategory = 2): SpotlightPoi[] {
  const out: SpotlightPoi[] = [];
  for (const cat of ['groceries', 'restaurants', 'bars', 'parks'] as SpotlightCategory[]) {
    const seen = new Set<string>();
    const ranked = places
      .filter((p) => CATEGORY_MAP[p.category] === cat && p.name && isObjectiveCopy(p.name))
      .map((p) => ({ p, m: haversineMeters(origin, p) }))
      .sort((a, b) => a.m - b.m);
    for (const { p, m } of ranked) {
      const k = p.name.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ category: cat, name: p.name, street: cat === 'parks' ? null : p.street ?? null, walkMin: walkMinutesFor(m), lat: p.lat, lng: p.lng });
      if (seen.size >= perCategory) break;
    }
  }
  return out;
}

const BANNED_COPY = /\b(safe|safest|safety|unsafe|crime|criminal|dangerous|verified|background[- ]checked|guaranteed matches|paywall|always free|free forever|free to use|message host free|demographic|demographics|ethnic|racial|school ratings?|top[- ]rated schools?|best schools?|good schools?|bad schools?)\b/i;
const RAW_COUNT = /\b\d{2,}\+?\s+(bars|restaurants|cafes|cafés|parks|grocery stores|groceries|shops|stores)\b/i;
const RENT_RANGE = /\$\s?\d[\d,]*\s*(?:-|–|to)\s*\$?\d[\d,]*/;

export function isObjectiveCopy(text: string | null | undefined): boolean {
  const t = String(text || '');
  if (!t.trim()) return true;
  return !BANNED_COPY.test(t) && !RAW_COUNT.test(t) && !RENT_RANGE.test(t) && findDiscriminatoryListingPhrases(t).length === 0;
}

export function spotlightCopyProblem(text: string | null | undefined): string | null {
  if (isObjectiveCopy(text)) return null;
  return 'Please stick to places, transit, parks and the look of the streets.';
}

export function cleanSpotlightText(text: string | null | undefined, max = WRITEUP_MAX): string {
  return enforcePiProximity(String(text || '').replace(/\s+/g, ' ').trim()).slice(0, max);
}

export function clampHostNote(text: string | null | undefined): string {
  return String(text || '').slice(0, HOST_NOTE_MAX);
}

export function boroughOf(neighborhood?: string | null, city?: string | null): string | null {
  const b = neighborhood ? NEIGHBORHOODS[neighborhood]?.borough : undefined;
  if (b) return b;
  return city && city !== neighborhood ? city : null;
}

export interface AreaSpotlight {
  label: string;
  teaser: string;
  writeup: string;
  /** True only when the displayed saved write-up differs from the generated one. */
  editedByHost?: boolean;
  highlights: SpotlightPoi[];
  pois: SpotlightPoi[];
  hostNote: string | null;
  development: string | null;
  origin: GeoPoint | null;
  exactOrigin: boolean;
}

export interface StoredSpotlight {
  status: 'published' | 'hidden';
  neighborhoodLabel: string | null;
  writeup: string | null;
  hostNote: string | null;
  hostNoteVisible: boolean;
  development: string | null;
  pois: SpotlightPoi[];
  hostEditedAt: string | null;
}

function joinList(xs: string[]): string {
  if (xs.length <= 1) return xs[0] || '';
  return xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
}

/** Objective, deterministic write-up built only from real nearby places and transit. */
export function buildAreaSpotlight(l: SpotlightListing, places: SpotlightPoi[], stored?: StoredSpotlight | null): AreaSpotlight {
  const hood = (l.neighborhood || l.city || 'This area').trim();
  const borough = boroughOf(l.neighborhood, l.city);
  const stations = listingStations(l);
  const transit = stationPois(stations);
  const base = places.length ? places : (stored?.pois || []).filter((p) => p.category !== 'transit');
  const pois = [...base.filter((p) => p.category !== 'transit'), ...transit];
  const first = (c: SpotlightCategory) => pois.find((p) => p.category === c);
  const st = first('transit');
  const groc = first('groceries');
  const park = first('parks');
  const rest = first('restaurants');
  const bar = first('bars');
  const highlights = [st, groc, park, rest, bar].filter(Boolean).slice(0, 3) as SpotlightPoi[];

  const near = [st ? stationLabel(st.name, st.lines) : null, park?.name ?? groc?.name ?? null].filter(Boolean) as string[];
  let teaser = near.length ? 'Near ' + joinList(near) + '.' : 'Places and transit around ' + hood + '.';
  if (teaser.length > 64 && st) teaser = 'Near ' + stationLabel(st.name, st.lines) + '.';
  if (teaser.length > 64) teaser = 'Places and transit around ' + hood + '.';

  const sentences: string[] = [];
  const where = borough ? hood + ' in ' + borough : hood;
  if (st) sentences.push(where + ' is served by the ' + stationLabel(st.name, st.lines) + ' station, ' + poiTime(st).label + ' from this listing.');
  else sentences.push('This listing is in ' + where + '.');
  const food = [groc, rest, bar].filter(Boolean).map((p) => p!.name);
  if (food.length) sentences.push('Nearby spots for groceries, food and drinks include ' + joinList(food) + '.');
  if (park) sentences.push(park.name + ' is the closest park, ' + poiTime(park).label + ' away.');

  const customWriteup = stored?.writeup && isObjectiveCopy(stored.writeup) ? cleanSpotlightText(stored.writeup) : '';
  const note = stored?.hostNoteVisible !== false && stored?.hostNote && isObjectiveCopy(stored.hostNote) ? clampHostNote(cleanSpotlightText(stored.hostNote, HOST_NOTE_MAX)) : '';
  const dev = stored?.development && isObjectiveCopy(stored.development) ? cleanSpotlightText(stored.development, 200) : '';
  const point = spotlightPoint(l);
  return {
    label: stored?.neighborhoodLabel?.trim() || hood,
    teaser,
    writeup: customWriteup || sentences.join(' '),
    editedByHost: !!customWriteup && customWriteup !== cleanSpotlightText(sentences.join(' ')),
    highlights,
    pois,
    hostNote: note || null,
    development: dev || null,
    origin: point ? { lat: point.lat, lng: point.lng } : null,
    exactOrigin: !!point && !point.approx,
  };
}

/** One-line legend: "This listing · <station> · <park>". */
export function mapLegend(s: AreaSpotlight): string[] {
  const st = s.pois.find((p) => p.category === 'transit');
  const park = s.pois.find((p) => p.category === 'parks');
  return ['This listing', ...[st?.name, park?.name].filter(Boolean) as string[]];
}

export function parseStoredSpotlight(row: any): StoredSpotlight | null {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const status = row.status === 'hidden' ? 'hidden' : row.status === 'published' ? 'published' : null;
  if (!status) return null;
  const pois: SpotlightPoi[] = (Array.isArray(row.pois) ? row.pois : []).filter((p: any) =>
    p && SPOTLIGHT_CATEGORIES.some((c) => c.key === p.category) && typeof p.name === 'string' && Number.isFinite(Number(p.walkMin)) && isObjectiveCopy(p.name),
  ).slice(0, 20).map((p: any) => ({ category: p.category, name: String(p.name).slice(0, 90), street: p.street ? String(p.street).slice(0, 80) : null, walkMin: Number(p.walkMin), lat: Number.isFinite(p.lat) ? p.lat : undefined, lng: Number.isFinite(p.lng) ? p.lng : undefined }));
  const str = (v: any) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  return {
    status,
    neighborhoodLabel: str(row.neighborhood_label),
    writeup: str(row.writeup),
    hostNote: str(row.host_note),
    hostNoteVisible: row.host_note_visible !== false,
    development: str(row.development),
    pois,
    hostEditedAt: str(row.host_edited_at),
  };
}
