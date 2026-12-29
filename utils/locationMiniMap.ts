/**
 * Location mini map (Option A, approved Dec 29 2026). Shared by mobile web, desktop web, native iOS and native Android.
 * Pure helpers: category toggles, nearby-place parsing/ranking, walk minutes, cache records, bus stops, tile math.
 * Walk minutes use the Area Spotlight formula (max(1, round(meters / 80))); raw distances never reach the UI.
 */
import { parseOverpass, type NearbyCategory, type NearbyPlace } from '../supabase/functions/_shared/piNearbyPlaces';
import { haversineMeters, walkMinutesFor, type GeoPoint } from './areaSpotlight';

export type MiniMapCategory = 'transit' | 'restaurants' | 'cafes' | 'bars' | 'groceries' | 'laundry' | 'parks' | 'dogparks' | 'vets';
export type PlaceCategory = Exclude<MiniMapCategory, 'transit'>;

export const MINIMAP_CATEGORIES: ReadonlyArray<{ key: MiniMapCategory; label: string }> = [
  { key: 'transit', label: 'Transit' },
  { key: 'restaurants', label: 'Restaurants' },
  { key: 'cafes', label: 'Cafes' },
  { key: 'bars', label: 'Bars' },
  { key: 'groceries', label: 'Groceries' },
  { key: 'laundry', label: 'Laundry' },
  { key: 'parks', label: 'Parks' },
  { key: 'dogparks', label: 'Dog parks' },
  { key: 'vets', label: 'Veterinarians' },
];

export const PLACE_CATEGORIES: readonly PlaceCategory[] = ['restaurants', 'cafes', 'bars', 'groceries', 'laundry', 'parks', 'dogparks', 'vets'];
/** Pet categories: only shown to signed-in renters whose own profile says they have a pet. */
export const PET_CATEGORIES: readonly PlaceCategory[] = ['dogparks', 'vets'];

export const CATEGORY_COLOR: Record<PlaceCategory, string> = {
  restaurants: '#A35219',
  cafes: '#76513B',
  bars: '#82478E',
  groceries: '#287A46',
  laundry: '#4055A6',
  parks: '#2F7D4F',
  dogparks: '#8A5A2B',
  vets: '#2B6C8A',
};

/** Closest places per category, within a 10-minute walk. */
export const PLACE_MAX_WALK_MIN = 10;
/** Map pins per category (performance cap). */
export const PLACE_LIMIT = 8;
export const BUS_MAX_WALK_MIN = 5;
export const BUS_LIMIT = 3;
export const PLACES_LOAD_ERROR = "Couldn't load nearby places";

/** Toggle a category on/off. Unlike Area Spotlight, all categories may be off. */
export function toggleMiniMapCategory(active: MiniMapCategory[], key: MiniMapCategory): MiniMapCategory[] {
  const next = active.includes(key) ? active.filter((k) => k !== key) : [...active, key];
  return MINIMAP_CATEGORIES.map((c) => c.key).filter((k) => next.includes(k));
}

export function miniMapWalkMinutes(meters: number): number {
  return walkMinutesFor(meters);
}

export interface MiniMapPlace {
  category: PlaceCategory;
  name: string;
  lat: number;
  lng: number;
  walkMin: number;
}

export type PlacesByCategory = Record<PlaceCategory, MiniMapPlace[]>;

export const emptyPlaces = (): PlacesByCategory => ({ restaurants: [], cafes: [], bars: [], groceries: [], laundry: [], parks: [], dogparks: [], vets: [] });

const OSM_TO_PLACE: Partial<Record<NearbyCategory, PlaceCategory>> = {
  restaurant: 'restaurants',
  cafe: 'cafes',
  bar: 'bars',
  grocery: 'groceries',
  laundromat: 'laundry',
  park: 'parks',
};

/** OSM categories requested from the shared Pi nearby-places definitions (laundry lives there too). */
export const MINIMAP_OSM_CATEGORIES: NearbyCategory[] = ['restaurant', 'cafe', 'bar', 'grocery', 'laundromat', 'park'];

export const PHOTON_REVERSE = 'https://photon.komoot.io/reverse';
/** Photon tag groups; laundry is added from piNearbyPlaces' laundromat tags (shop=laundry, shop=dry_cleaning). */
export const MINIMAP_PHOTON_GROUPS: string[][] = [
  ['amenity:restaurant'],
  ['amenity:cafe'],
  ['amenity:bar', 'amenity:pub'],
  ['shop:supermarket', 'shop:grocery'],
  ['shop:laundry', 'shop:dry_cleaning'],
  ['leisure:park'],
  ['leisure:dog_park'],
  ['amenity:veterinary'],
];
export const MINIMAP_RADIUS_M = 1000;

export function miniMapPhotonUrl(origin: GeoPoint, tags: string[]): string {
  return PHOTON_REVERSE + '?lat=' + origin.lat.toFixed(5) + '&lon=' + origin.lng.toFixed(5) + '&radius=' + MINIMAP_RADIUS_M / 1000 + '&limit=20&'
    + tags.map((t) => 'osm_tag=' + t).join('&');
}

/**
 * Photon GeoJSON -> Overpass-shaped elements. Unlike the Area Spotlight converter, unnamed laundromats are kept
 * (many NYC laundromats have no name in OSM); they are labelled from their street or "Laundromat".
 */
export function miniMapPhotonToOverpass(json: any): { elements: any[] } | null {
  if (!Array.isArray(json?.features)) return null;
  const elements = json.features.map((f: any) => {
    const p = f?.properties || {};
    const c = f?.geometry?.coordinates;
    if (!Array.isArray(c) || !p.osm_key || !p.osm_value) return null;
    const laundry = p.osm_key === 'shop' && /^(laundry|dry_cleaning)$/.test(String(p.osm_value));
    const petOrPark = (p.osm_key === 'leisure' && p.osm_value === 'dog_park') || (p.osm_key === 'amenity' && p.osm_value === 'veterinary');
    if (!p.name && !laundry && !petOrPark) return null;
    const tags: Record<string, string> = { [String(p.osm_key)]: String(p.osm_value) };
    if (p.name) tags.name = String(p.name);
    if (p.street) tags['addr:street'] = String(p.street);
    if (p.housenumber && laundry) tags['addr:housenumber'] = String(p.housenumber);
    const el: any = { lat: Number(c[1]), lon: Number(c[0]), tags };
    // Photon extent [west, north, east, south] approximates a park's outline for the nearest-edge walk.
    if (Array.isArray(p.extent) && p.extent.length === 4 && p.extent.every((n: any) => Number.isFinite(Number(n)))) {
      el.bounds = { minlon: Number(p.extent[0]), maxlat: Number(p.extent[1]), maxlon: Number(p.extent[2]), minlat: Number(p.extent[3]) };
    }
    return el;
  }).filter((e: any) => e && Number.isFinite(e.lat) && Number.isFinite(e.lon));
  return { elements };
}

/** Raw Overpass JSON (or converted Photon) -> places with a category, keeping unnamed laundries. */
export interface RawMiniMapPlace { category: PlaceCategory; name: string; lat: number; lng: number; bounds?: Bounds; geometry?: GeoPoint[]; entrances?: GeoPoint[] }
export interface Bounds { minlat: number; minlon: number; maxlat: number; maxlon: number }

export function parseMiniMapElements(json: any): RawMiniMapPlace[] {
  const els: any[] = Array.isArray(json?.elements) ? json.elements : [];
  // Groceries means supermarkets and grocery stores, not convenience stores / bodegas.
  const named = parseOverpass({ elements: els.filter((el) => el?.tags?.shop !== 'convenience') }, MINIMAP_OSM_CATEGORIES);
  const out: RawMiniMapPlace[] = [];
  const parkBounds = new Map<string, Bounds>();
  for (const el of els) if (el?.tags?.leisure === 'park' && el.bounds) parkBounds.set(Number(el.lat ?? el.center?.lat).toFixed(6) + ',' + Number(el.lon ?? el.center?.lon).toFixed(6), el.bounds);
  for (const p of named as NearbyPlace[]) {
    // Groceries means supermarkets and grocery stores, not convenience stores / bodegas.
    const cat = OSM_TO_PLACE[p.category];
    if (cat === 'parks') {
      const src = els.find((el) => el?.tags?.leisure === 'park' && (el.tags.name || '').trim() === p.name);
      out.push({ category: cat, name: p.name, lat: p.lat, lng: p.lng, bounds: parkBounds.get(p.lat.toFixed(6) + ',' + p.lng.toFixed(6)), geometry: parkGeometry(src), entrances: undefined });
    } else if (cat) out.push({ category: cat, name: p.name, lat: p.lat, lng: p.lng });
  }
  // Unnamed laundromats are dropped by parseOverpass; add them back with a neutral label.
  for (const el of els) {
    const tags = el?.tags && typeof el.tags === 'object' ? el.tags : {};
    if (!/^(laundry|dry_cleaning)$/.test(String(tags.shop ?? ''))) continue;
    if (typeof tags.name === 'string' && tags.name.trim()) continue;
    const lat = Number(el?.lat ?? el?.center?.lat), lng = Number(el?.lon ?? el?.center?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const street = typeof tags['addr:street'] === 'string' ? tags['addr:street'].trim() : '';
    const self = tags.self_service === 'yes' || tags.laundry === 'self_service';
    const name = self ? 'Self-service laundry' : street ? 'Laundry, ' + street : tags.shop === 'dry_cleaning' ? 'Dry cleaner' : 'Laundromat';
    out.push({ category: 'laundry', name, lat, lng });
  }
  // Dog parks and veterinarians (not in the shared parser's category set).
  for (const el of els) {
    const tags = el?.tags && typeof el.tags === 'object' ? el.tags : {};
    const cat: PlaceCategory | null = tags.leisure === 'dog_park' ? 'dogparks' : tags.amenity === 'veterinary' ? 'vets' : null;
    if (!cat) continue;
    const lat = Number(el?.lat ?? el?.center?.lat), lng = Number(el?.lon ?? el?.center?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const nm = typeof tags.name === 'string' && tags.name.trim() ? tags.name.trim() : cat === 'dogparks' ? 'Dog park' : 'Veterinarian';
    out.push({ category: cat, name: nm, lat, lng, bounds: el.bounds, geometry: cat === 'dogparks' ? parkGeometry(el) : undefined });
  }
  // Park entrances mapped as nodes (barrier=entrance / entrance=*) are attached later by nearest park if present.
  const entrances: GeoPoint[] = els.filter((el) => el?.tags && (el.tags.barrier === 'entrance' || el.tags.entrance) && !el.tags.amenity && !el.tags.shop)
    .map((el) => ({ lat: Number(el.lat), lng: Number(el.lon) })).filter((e) => Number.isFinite(e.lat) && Number.isFinite(e.lng));
  if (entrances.length) for (const p of out) if (p.category === 'parks' || p.category === 'dogparks') p.entrances = entrances;
  return out;
}

function parkGeometry(el: any): GeoPoint[] | undefined {
  const g = Array.isArray(el?.geometry) ? el.geometry : Array.isArray(el?.members) ? el.members.flatMap((m: any) => (Array.isArray(m?.geometry) ? m.geometry : [])) : null;
  if (!g) return undefined;
  const pts = g.map((q: any) => ({ lat: Number(q?.lat), lng: Number(q?.lon) })).filter((q: GeoPoint) => Number.isFinite(q.lat) && Number.isFinite(q.lng));
  return pts.length >= 2 ? pts : undefined;
}

/**
 * Walk distance to a park: nearest entrance if mapped, else nearest point on its outline, else nearest point of its
 * bounding box (Photon extent), else its center. Also returns that nearest point so the pin sits on the edge.
 */
export function parkNearestPoint(origin: GeoPoint, p: RawMiniMapPlace): { meters: number; at: GeoPoint } {
  const cand: Array<{ meters: number; at: GeoPoint }> = [];
  if (p.entrances?.length && (p.geometry || p.bounds)) {
    for (const e of p.entrances) {
      const onEdge = p.geometry ? distanceToPolyline(e, p.geometry) : boundsDistance(e, p.bounds!);
      if (onEdge <= 25) cand.push({ meters: haversineMeters(origin, e), at: e });
    }
    if (cand.length) return cand.sort((a, b) => a.meters - b.meters)[0];
  }
  if (p.geometry?.length) {
    if (pointInPolygon(origin, p.geometry)) return { meters: 0, at: origin };
    let best = { meters: Infinity, at: { lat: p.lat, lng: p.lng } };
    for (let i = 0; i < p.geometry.length - 1; i++) {
      const q = nearestOnSegment(origin, p.geometry[i], p.geometry[i + 1]);
      const m = haversineMeters(origin, q);
      if (m < best.meters) best = { meters: m, at: q };
    }
    return best;
  }
  if (p.bounds) {
    const b = p.bounds;
    const at = { lat: Math.min(Math.max(origin.lat, b.minlat), b.maxlat), lng: Math.min(Math.max(origin.lng, b.minlon), b.maxlon) };
    return { meters: haversineMeters(origin, at), at };
  }
  return { meters: haversineMeters(origin, p), at: { lat: p.lat, lng: p.lng } };
}

function boundsDistance(p: GeoPoint, b: Bounds): number {
  const at = { lat: Math.min(Math.max(p.lat, b.minlat), b.maxlat), lng: Math.min(Math.max(p.lng, b.minlon), b.maxlon) };
  return haversineMeters(p, at);
}

function nearestOnSegment(p: GeoPoint, a: GeoPoint, b: GeoPoint): GeoPoint {
  const kx = Math.cos((p.lat * Math.PI) / 180);
  const ax = a.lng * kx, ay = a.lat, bx = b.lng * kx, by = b.lat, px = p.lng * kx, py = p.lat;
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return { lat: ay + t * dy, lng: (ax + t * dx) / kx };
}

function distanceToPolyline(p: GeoPoint, line: GeoPoint[]): number {
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) best = Math.min(best, haversineMeters(p, nearestOnSegment(p, line[i], line[i + 1])));
  return best;
}

function pointInPolygon(p: GeoPoint, poly: GeoPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.lat > p.lat) !== (b.lat > p.lat) && p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng) inside = !inside;
  }
  return inside;
}

/** Nearest first, within a 10-minute walk, deduped by name, up to PLACE_LIMIT per category. */
export function rankMiniMapPlaces(origin: GeoPoint, raw: RawMiniMapPlace[], limit = PLACE_LIMIT): PlacesByCategory {
  const out = emptyPlaces();
  for (const cat of PLACE_CATEGORIES) {
    const seen = new Set<string>();
    const ranked = raw
      .filter((p) => p.category === cat && p.name)
      .map((p) => {
        if (p.category === 'parks' || p.category === 'dogparks') { const n = parkNearestPoint(origin, p); return { p, m: n.meters, at: n.at }; }
        return { p, m: haversineMeters(origin, p), at: { lat: p.lat, lng: p.lng } };
      })
      .sort((a, b) => a.m - b.m);
    for (const { p, m, at } of ranked) {
      const walkMin = miniMapWalkMinutes(m);
      if (walkMin > PLACE_MAX_WALK_MIN) break;
      const k = p.name.toLowerCase().trim();
      if (seen.has(k)) continue;
      seen.add(k);
      out[cat].push({ category: cat, name: p.name.trim().slice(0, 60), lat: at.lat, lng: at.lng, walkMin });
      if (out[cat].length >= limit) break;
    }
  }
  return out;
}

// ---- cache records ----
export const PLACES_CACHE_TTL_MS = 7 * 24 * 3600 * 1000;
export const PLACES_CACHE_PREFIX = 'rhome.locationMiniMap.v2.';

export function placesCacheKey(listingId: string | null | undefined, origin: GeoPoint): string {
  return PLACES_CACHE_PREFIX + (listingId ? 'id.' + listingId : 'pt.' + origin.lat.toFixed(4) + ',' + origin.lng.toFixed(4));
}

export function encodePlacesCache(places: PlacesByCategory, at = Date.now()): string {
  return JSON.stringify({ at, places });
}

/** Returns cached places if the record is well formed and younger than 7 days. */
export function decodePlacesCache(raw: string | null | undefined, now = Date.now()): PlacesByCategory | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v.at !== 'number' || now - v.at > PLACES_CACHE_TTL_MS || now < v.at - 60000) return null;
    const out = emptyPlaces();
    for (const cat of PLACE_CATEGORIES) {
      const list = Array.isArray(v.places?.[cat]) ? v.places[cat] : null;
      if (!list) return null;
      out[cat] = list.filter((p: any) => p && typeof p.name === 'string' && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Number.isFinite(p.walkMin))
        .map((p: any) => ({ category: cat, name: p.name, lat: p.lat, lng: p.lng, walkMin: p.walkMin }));
    }
    return out;
  } catch { return null; }
}

// ---- bus stops (MTA GTFS static, bundled; loaded lazily) ----
export interface BusStopData { routes: string[]; stops: Array<[number, number, number[]]> }
export interface NearbyBusRoute { route: string; lat: number; lng: number; walkMin: number }

/** Nearest stop for each bus route within a 5-minute walk, closest route first. */
export function nearbyBusRoutes(origin: GeoPoint, data: BusStopData | null | undefined, maxWalk = BUS_MAX_WALK_MIN, limit = BUS_LIMIT): NearbyBusRoute[] {
  if (!data || !Array.isArray(data.stops)) return [];
  const best = new Map<number, { m: number; lat: number; lng: number }>();
  for (const s of data.stops) {
    if (Math.abs(s[0] - origin.lat) > 0.006 || Math.abs(s[1] - origin.lng) > 0.008) continue;
    const m = haversineMeters(origin, { lat: s[0], lng: s[1] });
    for (const ri of s[2]) {
      const prev = best.get(ri);
      if (!prev || m < prev.m) best.set(ri, { m, lat: s[0], lng: s[1] });
    }
  }
  return [...best.entries()]
    .map(([ri, v]) => ({ route: String(data.routes[ri] ?? '').replace(/-SBS$/, ' SBS'), lat: v.lat, lng: v.lng, walkMin: miniMapWalkMinutes(v.m), m: v.m }))
    .filter((b) => b.route && b.walkMin <= maxWalk)
    .sort((a, b) => a.m - b.m)
    .slice(0, limit)
    .map(({ m, ...b }) => b);
}

// ---- slippy map math (Web Mercator, 256 px tiles) ----
export const TILE_SIZE = 256;

export function projectPx(p: GeoPoint, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const s = Math.sin((p.lat * Math.PI) / 180);
  return { x: ((p.lng + 180) / 360) * scale, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale };
}

export interface MapView { zoom: number; center: GeoPoint; width: number; height: number }

/** Largest zoom (fractional) that fits every point, keeping the view centered on the listing. */
export function fitZoom(home: GeoPoint, points: GeoPoint[], width: number, height: number, pad = { top: 34, bottom: 26, side: 40 }, maxZoom = 17, minZoom = 12): number {
  let z = maxZoom;
  for (const p of points) {
    const a = projectPx(home, 0), b = projectPx(p, 0);
    const dx = Math.abs(b.x - a.x), dy = b.y - a.y;
    if (dx > 0) z = Math.min(z, Math.log2((width / 2 - pad.side) / dx));
    if (dy < 0) z = Math.min(z, Math.log2((height / 2 - pad.top) / -dy));
    if (dy > 0) z = Math.min(z, Math.log2((height / 2 - pad.bottom) / dy));
  }
  return Math.max(minZoom, Math.min(maxZoom, Math.floor(z * 100) / 100));
}

/** Pixel position of a point inside the map view. */
export function toViewPx(p: GeoPoint, view: MapView): { x: number; y: number } {
  const a = projectPx(view.center, view.zoom), b = projectPx(p, view.zoom);
  return { x: view.width / 2 + (b.x - a.x), y: view.height / 2 + (b.y - a.y) };
}

export interface TileRef { key: string; url: string; left: number; top: number; size: number }

/** OpenStreetMap tiles covering the view (fractional zoom = scaled tiles). */
export function tilesForView(view: MapView): TileRef[] {
  const z = Math.max(0, Math.min(19, Math.round(view.zoom)));
  const scale = Math.pow(2, view.zoom - z);
  const size = TILE_SIZE * scale;
  const c = projectPx(view.center, z);
  const originX = c.x - view.width / 2 / scale, originY = c.y - view.height / 2 / scale;
  const n = Math.pow(2, z);
  const out: TileRef[] = [];
  for (let tx = Math.floor(originX / TILE_SIZE); tx <= Math.floor((originX + view.width / scale) / TILE_SIZE); tx++) {
    for (let ty = Math.floor(originY / TILE_SIZE); ty <= Math.floor((originY + view.height / scale) / TILE_SIZE); ty++) {
      if (ty < 0 || ty >= n) continue;
      const wx = ((tx % n) + n) % n;
      out.push({
        key: z + '/' + wx + '/' + ty,
        url: 'https://tile.openstreetmap.org/' + z + '/' + wx + '/' + ty + '.png',
        left: (tx * TILE_SIZE - originX) * scale,
        top: (ty * TILE_SIZE - originY) * scale,
        size,
      });
    }
  }
  return out;
}

export interface PetViewer {
  role?: string | null;
  profileData?: { preferences?: { hasPets?: boolean; petKinds?: string[] | null; pets?: string | null } | null } | null;
}

/**
 * Pet categories for the signed-in viewer. Only renters whose own profile says they have a pet.
 * Veterinarians: any pet owner. Dog parks: dog owners; if the profile has pets but no kinds recorded, any pet owner.
 * Hosts, admins, signed-out visitors and renters without pets see neither.
 */
export function petCategoryVisibility(viewer: PetViewer | null | undefined): { dogparks: boolean; vets: boolean } {
  const none = { dogparks: false, vets: false };
  if (!viewer || viewer.role !== 'renter') return none;
  const prefs = viewer.profileData?.preferences;
  if (!prefs) return none;
  const hasPet = prefs.hasPets === true || (prefs.hasPets == null && prefs.pets === 'have_pets');
  if (!hasPet) return none;
  const kinds = Array.isArray(prefs.petKinds) ? prefs.petKinds : null;
  const dog = !kinds || kinds.length === 0 ? true : kinds.includes('dog');
  return { dogparks: dog, vets: true };
}

/** Categories shown in the line under the map / as pins, honoring pet visibility. */
export function visiblePlaceCategories(viewer: PetViewer | null | undefined): PlaceCategory[] {
  const v = petCategoryVisibility(viewer);
  return PLACE_CATEGORIES.filter((c) => (c === 'dogparks' ? v.dogparks : c === 'vets' ? v.vets : true));
}
