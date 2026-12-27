/**
 * Pi nearby places for an apartment listing (CTO-187, Dec 27 2026).
 *
 * When a renter opens "Ask Pi" from a listing and asks how close the nearest grocery store, park, bar, restaurant,
 * cafe, gym, pharmacy, laundromat or subway/bus is, pi-live-qa looks up REAL places server-side and answers with a
 * deterministic, verified list (no model generation, so nothing can be invented).
 *
 * Providers (server-side only, never sent to any client):
 *   1. Google Places API (New) searchNearby, only if GOOGLE_PLACES_API_KEY or GOOGLE_MAPS_API_KEY is configured.
 *   2. Free OpenStreetMap Overpass API, used directly when no Google key is configured and as the automatic fallback
 *      when Google fails, is denied, times out or returns nothing.
 *
 * Privacy: the listing's street address is never read into the answer. Distances are phrased "from this listing"
 * (or "from <Neighborhood>" when only the neighborhood centroid is known). Place street/vicinity is shown without
 * house numbers.
 * Fair Housing: only objective amenities and transit. Crime/safety, demographics, school quality and protected-class
 * questions are never answered with nearby data.
 */
import { getCoordinatesFromNeighborhood } from '../../../utils/locationData.ts';

export type NearbyCategory =
  | 'grocery' | 'park' | 'bar' | 'restaurant' | 'cafe' | 'gym' | 'pharmacy' | 'laundromat' | 'transit';

export const NEARBY_CATEGORY_LABEL: Record<NearbyCategory, { one: string; many: string }> = {
  grocery: { one: 'grocery store', many: 'Grocery stores' },
  park: { one: 'park', many: 'Parks' },
  bar: { one: 'bar', many: 'Bars' },
  restaurant: { one: 'restaurant', many: 'Restaurants' },
  cafe: { one: 'cafe', many: 'Cafes' },
  gym: { one: 'gym', many: 'Gyms' },
  pharmacy: { one: 'pharmacy', many: 'Pharmacies' },
  laundromat: { one: 'laundromat', many: 'Laundromats' },
  transit: { one: 'subway or bus stop', many: 'Subway & bus' },
};

export const NEARBY_UNAVAILABLE_MESSAGE =
  'Live nearby-place lookup was unavailable just now, so I can\'t give you verified nearby places or distances for this listing. Please try again in a minute.';
export const NEARBY_NO_LOCATION_MESSAGE =
  'I don\'t have a map location for this listing yet, so I can\'t look up verified nearby places or distances.';
export const NEARBY_NEEDS_LISTING_MESSAGE =
  'To check nearby places, open the apartment and tap "Ask Pi about this apartment", then ask me again. That way I look up places around that listing.';
export const NEARBY_FAIR_HOUSING_MESSAGE =
  'I can only share objective nearby amenities and transit for a listing, like grocery stores, parks, restaurants, gyms, pharmacies, laundromats and subway or bus stops. I don\'t rate safety or crime, describe who lives in an area, or rank schools.';

// ---------------------------------------------------------------------------
// Intent detection
// ---------------------------------------------------------------------------
const CATEGORY_PATTERNS: Array<[NearbyCategory, RegExp]> = [
  ['grocery', /\b(grocery|groceries|supermarket|super market|food store|bodega|trader joe'?s|whole foods|key food|c-town)\b/i],
  ['park', /\b(parks?|playgrounds?|green ?space)\b/i],
  ['bar', /\b(bars?|pubs?|nightlife|cocktail)\b/i],
  ['restaurant', /\b(restaurants?|dining|places? to eat|food spots?|eateries|takeout|take-out)\b/i],
  ['cafe', /\b(cafes?|cafés?|coffee)\b/i],
  ['gym', /\b(gyms?|fitness|workout)\b/i],
  ['pharmacy', /\b(pharmacy|pharmacies|drug ?stores?|cvs|walgreens|duane reade)\b/i],
  ['laundromat', /\b(laundromats?|laundry|laundr(?:y|ies))\b/i],
  ['transit', /\b(subway|train station|trains?|metro|bus(?:es)?|bus stop|transit|public transportation|station)\b/i],
];

const PROXIMITY_RE =
  /\b(near(?:est|by)?|close(?:st| by)?|around|walking distance|walk(?:ing)? to|how far|distance|within|minutes? (?:away|walk)|blocks? (?:away|from)|next to|neighbou?rhood amenities|amenities)\b/i;
const AMENITY_WORD_RE = /\b(amenities|shops?|stores?|places|spots)\b/i;

/** Topics Pi must never answer with neighborhood judgments (Fair Housing). */
export const FAIR_HOUSING_NEARBY_BLOCK_RE =
  /\b(crime|crimes|safe|safety|safer|safest|unsafe|dangerous|sketchy|rough area|demographics?|racial|race|ethnic\w*|neighbou?rhood (?:make ?up|composition)|who lives|kind of people|type of people|families|family[- ]friendly|schools?|school (?:district|rating|quality)|good for (?:kids|children|families)|gentrif\w*|income level|religio\w*|church|mosque|synagogue|immigra\w*)\b/i;

export type NearbyIntent =
  | { kind: 'none' }
  | { kind: 'nearby'; categories: NearbyCategory[]; general: boolean }
  | { kind: 'blocked' };

/**
 * Detects a nearby-places question. `hasListing` lets bare questions ("nearest grocery?") count when the renter came
 * from a listing; without a listing, a proximity word or "nearby" is required so ordinary Pi questions are untouched.
 */
export function detectNearbyIntent(question: string | null | undefined, hasListing: boolean): NearbyIntent {
  const q = String(question ?? '').trim();
  if (!q) return { kind: 'none' };
  const cats: NearbyCategory[] = [];
  for (const [cat, re] of CATEGORY_PATTERNS) if (re.test(q)) cats.push(cat);
  const proximity = PROXIMITY_RE.test(q);
  const generalNearby = proximity && (AMENITY_WORD_RE.test(q) || /\bwhat(?:'s| is) (?:near|around|close)\b|\bneighbou?rhood\b/i.test(q));
  // A bare category ("grocery stores?") counts only in listing context and only for short questions, so ordinary
  // listing questions that merely mention a park, commute, etc. stay on the normal Pi path.
  const words = q.replace(/[?.!,]/g, ' ').trim().split(/\s+/).filter(Boolean);
  const shortBare = hasListing && words.length <= 4 && !/\b(view|views|photo|picture)\b/i.test(q);
  const asksNearby = cats.length > 0 && (proximity || shortBare);
  const general = /\bwhat(?:'s| is) (?:nearby|near here|around here|close by)\b|\banything (?:nearby|around)\b/i.test(q);
  if (!asksNearby && !general && !(generalNearby && (hasListing || /\bnear(?:by)?\b|\baround\b/i.test(q)))) return { kind: 'none' };
  if (FAIR_HOUSING_NEARBY_BLOCK_RE.test(q)) return { kind: 'blocked' };
  if (!cats.length || general) return { kind: 'nearby', categories: ['grocery', 'park', 'restaurant', 'transit'], general: true };
  return { kind: 'nearby', categories: cats.slice(0, 4), general: false };
}

// ---------------------------------------------------------------------------
// Geometry + formatting
// ---------------------------------------------------------------------------
export type LatLng = { lat: number; lng: number };

export function haversineMeters(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Walking pace used for estimates: ~80 m per minute (about 3 mph). */
export const WALK_METERS_PER_MIN = 80;
export function walkingMinutes(meters: number): number {
  return Math.max(1, Math.round(meters / WALK_METERS_PER_MIN));
}

const METERS_PER_MILE = 1609.344;
/** NYC short blocks are ~264 ft (about 1/20 mile); used only as a friendly "about N blocks" hint under 1 mile. */
export function formatDistance(meters: number): string {
  const miles = meters / METERS_PER_MILE;
  if (miles < 0.1) return `${Math.max(10, Math.round((meters * 3.28084) / 10) * 10)} ft`;
  const mi = `${miles.toFixed(miles < 10 ? 1 : 0)} mi`;
  if (miles < 1) {
    const blocks = Math.max(1, Math.round(meters / 80));
    return `${mi} (about ${blocks} block${blocks === 1 ? '' : 's'})`;
  }
  return mi;
}

export function formatWalk(meters: number): string {
  const m = walkingMinutes(meters);
  return `${m} min walk`;
}

// ---------------------------------------------------------------------------
// Listing origin (server-side)
// ---------------------------------------------------------------------------
export type NearbyOrigin = { point: LatLng; approx: boolean; neighborhood: string | null };

function num(v: unknown): number | null {
  const n = typeof v === 'string' && v.trim() ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
}

export function coordsFrom(raw: unknown): LatLng | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const lat = num(o.lat ?? o.latitude);
  const lng = num(o.lng ?? o.lon ?? o.longitude);
  if (lat == null || lng == null || lat === 0 || lng === 0) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function centroidFor(neighborhood: string | null | undefined): LatLng | null {
  const n = typeof neighborhood === 'string' ? neighborhood.trim() : '';
  if (!n) return null;
  try {
    const direct = getCoordinatesFromNeighborhood(n);
    if (direct) return direct;
    // Case-insensitive match.
    const lower = n.toLowerCase();
    return lookupInsensitive(lower);
  } catch { return null; }
}

// locationData has exact keys; do a light case-insensitive pass through the exported getter by trying common casings.
import { NEIGHBORHOODS } from '../../../utils/locationData.ts';
function lookupInsensitive(lower: string): LatLng | null {
  for (const k of Object.keys(NEIGHBORHOODS)) {
    if (k.toLowerCase() === lower) return NEIGHBORHOODS[k].coordinates ?? null;
  }
  return null;
}

/**
 * Resolve where to measure from: listing row coordinates (listings.coordinates) -> coordinates passed in listing
 * context -> neighborhood centroid (approximate). Never uses or returns the street address.
 */
export function resolveListingOrigin(
  row: Record<string, unknown> | null | undefined,
  context?: Record<string, unknown> | null,
): NearbyOrigin | null {
  const neighborhood =
    (typeof row?.neighborhood === 'string' && row.neighborhood.trim()) ||
    (typeof context?.neighborhood === 'string' && String(context.neighborhood).trim()) || null;
  const fromRow = coordsFrom(row?.coordinates) ?? coordsFrom(row);
  if (fromRow) return { point: fromRow, approx: false, neighborhood };
  const fromCtx = coordsFrom(context?.coordinates) ?? coordsFrom(context);
  if (fromCtx) return { point: fromCtx, approx: false, neighborhood };
  const c = centroidFor(neighborhood);
  if (c) return { point: c, approx: true, neighborhood };
  return null;
}

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------
export type NearbyPlace = {
  name: string;
  category: NearbyCategory;
  lat: number;
  lng: number;
  /** Public street / vicinity, house number removed. */
  street: string | null;
  /** Transit detail, e.g. subway lines or "Bus stop". */
  detail?: string | null;
};

export type FetchLike = (url: string, init?: any) => Promise<{ ok: boolean; status: number; json: () => Promise<any>; text?: () => Promise<string> }>;

const GOOGLE_TYPES: Record<NearbyCategory, string[]> = {
  grocery: ['supermarket', 'grocery_store'],
  park: ['park'],
  bar: ['bar'],
  restaurant: ['restaurant'],
  cafe: ['cafe', 'coffee_shop'],
  gym: ['gym'],
  pharmacy: ['pharmacy', 'drugstore'],
  laundromat: ['laundry'],
  transit: ['subway_station', 'bus_station', 'transit_station'],
};

const OVERPASS_FILTERS: Record<NearbyCategory, string[]> = {
  grocery: ['["shop"~"^(supermarket|grocery|convenience)$"]'],
  park: ['["leisure"="park"]'],
  bar: ['["amenity"~"^(bar|pub|biergarten)$"]'],
  restaurant: ['["amenity"="restaurant"]'],
  cafe: ['["amenity"="cafe"]'],
  gym: ['["leisure"="fitness_centre"]', '["amenity"="gym"]'],
  pharmacy: ['["amenity"="pharmacy"]'],
  laundromat: ['["shop"~"^(laundry|dry_cleaning)$"]'],
  transit: ['["railway"="station"]["station"="subway"]', '["railway"="subway_entrance"]', '["highway"="bus_stop"]', '["amenity"="bus_station"]'],
};

export const NEARBY_RADIUS_M = 1600;
const TIMEOUT_MS = 9000;
/** Whole Overpass lookup budget across mirrors and retries (edge functions have a wall-clock limit). */
const OVERPASS_BUDGET_MS = 24000;

/** Remove a leading house number so only the public street / vicinity is shown. */
export function streetOnly(addr: string | null | undefined): string | null {
  if (!addr || typeof addr !== 'string') return null;
  let s = addr.split(',')[0].trim();
  s = s.replace(/^\d+[\w-]*\s+/, '').trim();
  if (!s || /^\d/.test(s)) return null;
  return s.slice(0, 80);
}

function osmStreet(tags: Record<string, string>): string | null {
  const st = tags['addr:street'];
  return st ? streetOnly(st) : null;
}

export function parseOverpass(json: any, categories: NearbyCategory[]): NearbyPlace[] {
  const els: any[] = Array.isArray(json?.elements) ? json.elements : [];
  const out: NearbyPlace[] = [];
  for (const el of els) {
    const tags: Record<string, string> = el?.tags && typeof el.tags === 'object' ? el.tags : {};
    const lat = num(el?.lat ?? el?.center?.lat);
    const lng = num(el?.lon ?? el?.center?.lon);
    if (lat == null || lng == null) continue;
    const cat = classifyOsm(tags, categories);
    if (!cat) continue;
    let name = typeof tags.name === 'string' ? tags.name.trim() : '';
    let detail: string | null = null;
    if (cat === 'transit') {
      const subway = tags.station === 'subway' || tags.railway === 'subway_entrance' || tags.subway === 'yes';
      if (!name && subway) continue; // unnamed subway entrances are not useful
      if (!name) name = 'Bus stop';
      detail = subway ? 'Subway' : 'Bus stop';
    }
    if (!name) continue;
    out.push({ name: name.slice(0, 90), category: cat, lat, lng, street: osmStreet(tags), detail });
  }
  return out;
}

function classifyOsm(tags: Record<string, string>, categories: NearbyCategory[]): NearbyCategory | null {
  const has = (c: NearbyCategory) => categories.includes(c);
  if (has('transit') && (tags.station === 'subway' || tags.railway === 'subway_entrance' || tags.highway === 'bus_stop' || tags.amenity === 'bus_station')) return 'transit';
  if (has('grocery') && /^(supermarket|grocery|convenience)$/.test(tags.shop ?? '')) return 'grocery';
  if (has('park') && tags.leisure === 'park') return 'park';
  if (has('bar') && /^(bar|pub|biergarten)$/.test(tags.amenity ?? '')) return 'bar';
  if (has('restaurant') && tags.amenity === 'restaurant') return 'restaurant';
  if (has('cafe') && tags.amenity === 'cafe') return 'cafe';
  if (has('gym') && (tags.leisure === 'fitness_centre' || tags.amenity === 'gym')) return 'gym';
  if (has('pharmacy') && tags.amenity === 'pharmacy') return 'pharmacy';
  if (has('laundromat') && /^(laundry|dry_cleaning)$/.test(tags.shop ?? '')) return 'laundromat';
  return null;
}

export function buildOverpassQuery(origin: LatLng, categories: NearbyCategory[], radius = NEARBY_RADIUS_M): string {
  const at = `(around:${radius},${origin.lat.toFixed(6)},${origin.lng.toFixed(6)})`;
  const parts: string[] = [];
  for (const c of categories) for (const f of OVERPASS_FILTERS[c]) parts.push(`nwr${at}${f};`);
  return `[out:json][timeout:7];(${parts.join('')});out center tags;`;
}

async function withTimeout<T>(p: (signal: AbortSignal) => Promise<T>, ms = TIMEOUT_MS): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await p(ctrl.signal); } finally { clearTimeout(t); }
}

export async function fetchOverpass(
  origin: LatLng, categories: NearbyCategory[], fetchFn: FetchLike, endpoints = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'],
): Promise<NearbyPlace[] | null> {
  const body = 'data=' + encodeURIComponent(buildOverpassQuery(origin, categories));
  // Public Overpass servers are occasionally busy or drop connections; rotate mirrors until the budget runs out.
  const deadline = Date.now() + OVERPASS_BUDGET_MS;
  for (let i = 0; i < endpoints.length * 3 && Date.now() < deadline - 1500; i++) {
    const url = endpoints[i % endpoints.length];
    try {
      const res = await withTimeout((signal) => fetchFn(url, {
        method: 'POST', signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'RhomePiNearby/1.0 (https://rhome.app)' },
        body,
      }), Math.min(TIMEOUT_MS, Math.max(2000, deadline - Date.now())));
      if (!res.ok) continue;
      const json = await res.json();
      if (!json || !Array.isArray(json.elements)) continue;
      return parseOverpass(json, categories);
    } catch { /* try next mirror */ }
  }
  return null;
}

export function parseGoogleNearby(json: any, category: NearbyCategory): NearbyPlace[] {
  const places: any[] = Array.isArray(json?.places) ? json.places : [];
  const out: NearbyPlace[] = [];
  for (const p of places) {
    const name = typeof p?.displayName?.text === 'string' ? p.displayName.text.trim() : '';
    const lat = num(p?.location?.latitude);
    const lng = num(p?.location?.longitude);
    if (!name || lat == null || lng == null) continue;
    if (p?.businessStatus && p.businessStatus !== 'OPERATIONAL') continue;
    out.push({
      name: name.slice(0, 90), category, lat, lng,
      street: streetOnly(p?.shortFormattedAddress ?? p?.formattedAddress ?? null),
      detail: category === 'transit' ? (Array.isArray(p?.types) && p.types.includes('subway_station') ? 'Subway' : 'Transit') : null,
    });
  }
  return out;
}

/** Google Places API (New) Nearby Search, one request per category. Returns null if any request fails. */
export async function fetchGoogleNearby(
  origin: LatLng, categories: NearbyCategory[], apiKey: string, fetchFn: FetchLike,
): Promise<NearbyPlace[] | null> {
  try {
    const results = await Promise.all(categories.map(async (category) => {
      const res = await withTimeout((signal) => fetchFn('https://places.googleapis.com/v1/places:searchNearby', {
        method: 'POST', signal,
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'places.displayName,places.location,places.shortFormattedAddress,places.formattedAddress,places.types,places.businessStatus',
        },
        body: JSON.stringify({
          includedTypes: GOOGLE_TYPES[category],
          maxResultCount: 10,
          rankPreference: 'DISTANCE',
          locationRestriction: { circle: { center: { latitude: origin.lat, longitude: origin.lng }, radius: NEARBY_RADIUS_M } },
        }),
      }));
      if (!res.ok) throw new Error('google ' + res.status);
      return parseGoogleNearby(await res.json(), category);
    }));
    return results.flat();
  } catch {
    return null;
  }
}

export type NearbyLookupResult =
  | { ok: true; provider: 'google' | 'overpass'; places: NearbyPlace[] }
  | { ok: false; provider: null; places: [] };

/** Google first when a server key exists; Overpass otherwise or as automatic fallback. */
export async function lookupNearbyPlaces(
  origin: LatLng, categories: NearbyCategory[], opts: { googleKey?: string | null; fetchFn?: FetchLike },
): Promise<NearbyLookupResult> {
  const fetchFn = opts.fetchFn ?? ((globalThis as any).fetch as FetchLike);
  const key = (opts.googleKey ?? '').trim();
  if (key) {
    const g = await fetchGoogleNearby(origin, categories, key, fetchFn);
    if (g && g.length) return { ok: true, provider: 'google', places: g };
  }
  const o = await fetchOverpass(origin, categories, fetchFn);
  if (o) return { ok: true, provider: 'overpass', places: o };
  return { ok: false, provider: null, places: [] };
}

// ---------------------------------------------------------------------------
// Answer
// ---------------------------------------------------------------------------
export type RankedPlace = NearbyPlace & { meters: number };

export function rankPlaces(origin: LatLng, places: NearbyPlace[], category: NearbyCategory, limit = 4, prefer?: 'subway' | 'bus' | null): RankedPlace[] {
  const seen = new Set<string>();
  return places
    .filter((p) => p.category === category)
    .map((p) => ({ ...p, meters: haversineMeters(origin, { lat: p.lat, lng: p.lng }) }))
    .filter((p) => p.meters <= NEARBY_RADIUS_M * 1.05)
    .sort((a, b) => {
      if (category === 'transit' && prefer) {
        const rank = (p: NearbyPlace) => (prefer === 'subway' ? p.detail === 'Subway' : p.detail === 'Bus stop') ? 0 : 1;
        if (rank(a) !== rank(b)) return rank(a) - rank(b);
      }
      return a.meters - b.meters;
    })
    .filter((p) => {
      const k = p.name.toLowerCase().replace(/[^a-z0-9]/g, '') + (p.category === 'transit' ? '' : '');
      // Subway stations appear as a station node plus entrances; keep one per name.
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, limit);
}

function placeLine(p: RankedPlace): string {
  const where = p.street ? ` on ${p.street}` : '';
  const detail = p.detail && p.category === 'transit' && p.detail !== 'Bus stop' ? ` (${p.detail})` : '';
  return `• ${p.name}${detail}${where}: ${formatDistance(p.meters)}, about ${formatWalk(p.meters)}`;
}

export function buildNearbyAnswer(args: {
  origin: NearbyOrigin;
  categories: NearbyCategory[];
  general: boolean;
  lookup: NearbyLookupResult;
  /** "closest subway" lists subway stations first; "nearest bus" lists bus stops first. */
  transitPrefer?: 'subway' | 'bus' | null;
}): string {
  const { origin, lookup } = args;
  if (!lookup.ok) return NEARBY_UNAVAILABLE_MESSAGE;
  const from = origin.approx && origin.neighborhood ? `from ${origin.neighborhood}` : 'from this listing';
  const limit = args.general || args.categories.length > 1 ? 3 : 4;
  const sections: string[] = [];
  for (const cat of args.categories) {
    const ranked = rankPlaces(origin.point, lookup.places, cat, limit, args.transitPrefer ?? null);
    const label = NEARBY_CATEGORY_LABEL[cat];
    if (!ranked.length) {
      sections.push(`No ${label.one} was found in the map data within about 1 mile ${from}.`);
      continue;
    }
    const head = ranked.length === 1 ? `Nearest ${label.one} ${from}:` : `Closest ${label.many.toLowerCase()} ${from}:`;
    sections.push([head, ...ranked.map(placeLine)].join('\n'));
  }
  const note = origin.approx && origin.neighborhood
    ? `Distances are measured from ${origin.neighborhood} (the neighborhood's center point, since this listing has no exact map pin)`
    : 'Distances are straight-line from this listing';
  return `${sections.join('\n\n')}\n\n${note}; walking times are estimates at about 80 m per minute. Place data: ${lookup.provider === 'google' ? 'Google Maps' : 'OpenStreetMap'}.`;
}

/** Guard the final text: never leak a street address with a house number or coordinates. */
export function nearbyAnswerIsSafe(answer: string, listingAddress?: string | null): boolean {
  if (/-?\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}/.test(answer)) return false;
  const a = typeof listingAddress === 'string' ? listingAddress.trim() : '';
  if (a.length >= 6 && answer.toLowerCase().includes(a.toLowerCase())) return false;
  return true;
}
