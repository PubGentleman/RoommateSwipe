/**
 * Places filters: shared filter state model (StreetEasy-level renter filters, Dec 29 2026).
 *
 * One model for all four surfaces (mobile web, desktop web, native iOS, native Android).
 * Pure functions only: no React, no Supabase, no UI. The UI binds to PlacesFilterState through
 * hooks/usePlacesFilters.ts.
 *
 * Fair Housing: the model has no field for any protected trait (race, color, religion, national
 * origin, sex, gender, sexual orientation, disability of a person, age, familial / family status,
 * marital status, citizenship, source of income, military status) and no field about the people
 * who live in a home. Unknown keys (including such keys arriving from a URL or saved search) are
 * dropped by sanitizePlacesFilters(). Keyword text that names a protected trait is ignored.
 * "Wheelchair access" is a building accessibility feature, not a trait of a person.
 */
import { PLACES_AMENITY_IDS } from './amenityCatalog';
import { HOST_FILTERS_ENABLED } from './hostFilters';

export { HOST_FILTERS_ENABLED };

export type PlacesPriceMode = 'total' | 'per_person';
/** 0 = Studio, 1..3 = exactly that many, 4 = 4 or more. Multi-select (StreetEasy style). */
export type PlacesBedOption = 0 | 1 | 2 | 3 | 4;
export type PlacesPet = 'dogs' | 'cats';
export type PlacesBuildingAge = 'prewar' | 'new';
export type PlacesRoomType = 'entire' | 'room' | 'shared_room';
export type PlacesLeaseKind = 'any' | 'lease' | 'sublet';
export type PlacesHostType = 'any' | 'individual' | 'landlord' | 'agent' | 'company';
export type PlacesSort = 'newest' | 'price_low' | 'price_high';
export type AmenityImportance = 'must' | 'nice';

export interface PlacesFilterState {
  /** Neighborhood labels (e.g. "Williamsburg"). Borough names (e.g. "Brooklyn") are also accepted and match listings.city. */
  neighborhoods: string[];
  priceMin: number | null;
  priceMax: number | null;
  /** 'per_person' makes priceMin/priceMax compare the rent per person (rent / bedrooms; rooms: room rent). */
  priceMode: PlacesPriceMode;
  /** Designer's separate "Rent per person: up to" cap. Independent of priceMin/priceMax. */
  perPersonMax: number | null;
  beds: PlacesBedOption[];
  /** Minimum bathrooms (1, 1.5, 2, ...). Stored bathrooms are whole numbers today. */
  bathsMin: number | null;
  /** Listing must allow at least one of the selected pets (dogs / cats). */
  pets: PlacesPet[];
  /** Designer's "Pets OK": listing allows any pet. Combined with pets as OR. */
  petsOk: boolean;
  /** ISO date YYYY-MM-DD: show places available on or before this date (null available_date = available now). */
  moveInBy: string | null;
  /** Subway lines, e.g. ['L', 'G']. Matched against stored listings.transit_info stops. */
  subwayLines: string[];
  /** Max walk minutes to a stop on a selected line. null = any stop stored for the listing (default 15 in SQL when lines set? no: null = no walk limit). */
  maxWalkToSubwayMin: number | null;
  buildingAge: PlacesBuildingAge[];
  /** Keyword searched in title and description only. */
  keyword: string;
  subletsOnly: boolean;
  /** Designer's "Lease or sublet": 'lease' = not a sublet, 'sublet' = sublets only (same as subletsOnly). */
  leaseKind: PlacesLeaseKind;
  /** Lease lengths wanted (month_to_month / 6_months / 12_months / 24_months). */
  leaseLengths: string[];
  /** Commute to the renter's saved work/school, minutes max (30 / 45 / 60). Needs the renter's commute data; see matcher opts. */
  commuteMaxMin: number | null;
  roomTypes: PlacesRoomType[];
  /** Host type (kept per parent instruction; Designer's spec lists it as an open question). 'any' = no filter. */
  hostType: PlacesHostType;
  /** Minimum host rating (kept per parent instruction). */
  minHostRating: number | null;
  /** amenity filter id -> must (hard filter) or nice (boosts sort only). */
  amenities: Record<string, AmenityImportance>;
  sort: PlacesSort;
}

export const DEFAULT_PLACES_FILTERS: Readonly<PlacesFilterState> = Object.freeze({
  neighborhoods: [],
  priceMin: null,
  priceMax: null,
  priceMode: 'total',
  beds: [],
  bathsMin: null,
  pets: [],
  petsOk: false,
  perPersonMax: null,
  moveInBy: null,
  subwayLines: [],
  maxWalkToSubwayMin: null,
  buildingAge: [],
  keyword: '',
  subletsOnly: false,
  leaseKind: 'any',
  leaseLengths: [],
  commuteMaxMin: null,
  roomTypes: [],
  hostType: 'any',
  minHostRating: null,
  amenities: {},
  sort: 'newest',
});

export const PLACES_SUBWAY_LINES: readonly string[] = [
  '1', '2', '3', '4', '5', '6', '7', 'A', 'C', 'E', 'B', 'D', 'F', 'M', 'G', 'J', 'Z', 'L', 'N', 'Q', 'R', 'W', 'S', 'SIR',
];

export const LEASE_LENGTHS: readonly string[] = ['month_to_month', '6_months', '12_months', '24_months'];
export const PLACES_PRICE_NO_LIMIT = 10000;
export const KEYWORD_MAX_LEN = 80;

/** Keys that must never become filters. Checked case-insensitively, ignoring _ - and spaces. */
export const PROTECTED_FILTER_KEYS: readonly string[] = [
  'gender', 'sex', 'preferredgender', 'preferredtenantgender', 'genderpreference', 'householdgenderpreference',
  'race', 'color', 'ethnicity', 'religion', 'creed', 'nationalorigin', 'nationality', 'citizenship', 'immigrationstatus',
  'sexualorientation', 'orientation', 'age', 'agerange', 'birthdate', 'birthday', 'familialstatus', 'familial',
  'familystatus', 'children', 'kids', 'haskids', 'maritalstatus', 'partner', 'disability', 'sourceofincome',
  'income_source', 'militarystatus', 'veteran', 'occupation', 'zodiac',
];

const normKey = (k: string) => k.toLowerCase().replace(/[^a-z]/g, '');
const PROTECTED_SET = new Set(PROTECTED_FILTER_KEYS.map(normKey));

export function isProtectedFilterKey(key: string): boolean {
  return PROTECTED_SET.has(normKey(key));
}

/** Words that make a keyword a protected-trait search. Such keywords are ignored (treated as empty). */
const PROTECTED_KEYWORD_RE = new RegExp(
  [
    '\\b(male|female|men|women|man|woman|guy|guys|girl|girls|boy|boys|gender)\\b',
    '\\b(race|racial|black|white|asian|hispanic|latino|latina|ethnic)\\b',
    '\\b(christian|jewish|muslim|catholic|church|synagogue|mosque|religion|religious)\\b',
    '\\b(gay|lesbian|queer|lgbtq?|straight)\\b',
    '\\b(kids?|children|child|families|family|married|couples? only|adults? only)\\b',
    '\\b(no section 8|section 8|voucher)\\b',
    '\\b(young professionals?|students? only|seniors? only|over \\d+|under \\d+ years)\\b',
    '\\b(nationality|immigra\\w*|citizen\\w*)\\b',
  ].join('|'),
  'i',
);

export function keywordHasProtectedTrait(keyword: string | null | undefined): boolean {
  if (!keyword) return false;
  return PROTECTED_KEYWORD_RE.test(String(keyword));
}

const uniq = <T,>(arr: T[]): T[] => Array.from(new Set(arr));

function strList(v: unknown, max = 50): string[] {
  if (!Array.isArray(v)) return [];
  return uniq(v.filter((x) => typeof x === 'string').map((x) => x.trim()).filter(Boolean)).slice(0, max);
}

function money(v: unknown): number | null {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) return null;
  if (n >= PLACES_PRICE_NO_LIMIT) return null; // 10001 (BUDGET_NO_LIMIT) and anything >= 10000 = no limit
  return Math.round(n);
}

export function isIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function normalizeSubwayLine(raw: unknown): string | null {
  const s = String(raw ?? '').trim().toUpperCase().replace(/\s*TRAIN$/, '');
  if (s === 'SI' || s === 'STATEN ISLAND RAILWAY') return 'SIR';
  return PLACES_SUBWAY_LINES.includes(s) ? s : null;
}

/**
 * Coerce any object (saved state, partial UI update, legacy filters) into a valid PlacesFilterState.
 * Unknown and protected keys are dropped. Invalid values fall back to defaults.
 */
export function sanitizePlacesFilters(raw: unknown): PlacesFilterState {
  const r: Record<string, unknown> = raw && typeof raw === 'object' ? { ...(raw as Record<string, unknown>) } : {};
  for (const k of Object.keys(r)) if (isProtectedFilterKey(k)) delete r[k];
  const d = DEFAULT_PLACES_FILTERS;
  const out: PlacesFilterState = {
    neighborhoods: strList(r.neighborhoods),
    priceMin: money(r.priceMin),
    priceMax: money(r.priceMax),
    priceMode: r.priceMode === 'per_person' ? 'per_person' : 'total',
    beds: uniq((Array.isArray(r.beds) ? r.beds : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 4)).sort() as PlacesBedOption[],
    bathsMin: (() => {
      const n = Number(r.bathsMin);
      return Number.isFinite(n) && n > 0 && n <= 10 ? Math.round(n * 2) / 2 : null;
    })(),
    pets: uniq((Array.isArray(r.pets) ? r.pets : []).filter((p) => p === 'dogs' || p === 'cats')) as PlacesPet[],
    petsOk: r.petsOk === true || (Array.isArray(r.pets) && r.pets.includes('any_pet')),
    perPersonMax: money(r.perPersonMax),
    moveInBy: isIsoDate(r.moveInBy) ? r.moveInBy : null,
    subwayLines: uniq((Array.isArray(r.subwayLines) ? r.subwayLines : []).map(normalizeSubwayLine).filter(Boolean) as string[]),
    maxWalkToSubwayMin: (() => {
      const n = Number(r.maxWalkToSubwayMin);
      return Number.isFinite(n) && n > 0 && n <= 60 ? Math.round(n) : null;
    })(),
    buildingAge: uniq((Array.isArray(r.buildingAge) ? r.buildingAge : []).filter((b) => b === 'prewar' || b === 'new')) as PlacesBuildingAge[],
    keyword: typeof r.keyword === 'string' ? r.keyword.trim().slice(0, KEYWORD_MAX_LEN) : '',
    subletsOnly: r.subletsOnly === true || r.leaseKind === 'sublet',
    leaseKind: r.leaseKind === 'lease' ? 'lease' : (r.leaseKind === 'sublet' || r.subletsOnly === true) ? 'sublet' : 'any',
    leaseLengths: uniq((Array.isArray(r.leaseLengths) ? r.leaseLengths : []).filter((t) => typeof t === 'string' && LEASE_LENGTHS.includes(t))),
    commuteMaxMin: (() => {
      const n = Number(r.commuteMaxMin);
      return Number.isFinite(n) && n > 0 && n <= 180 ? Math.round(n) : null;
    })(),
    roomTypes: uniq((Array.isArray(r.roomTypes) ? r.roomTypes : []).map((t) => (t === 'private_room' ? 'room' : t)).filter((t) => t === 'entire' || t === 'room' || t === 'shared_room')) as PlacesRoomType[],
    amenities: {},
    hostType: (['individual', 'landlord', 'agent', 'company'] as string[]).includes(String(r.hostType)) ? (r.hostType as PlacesHostType) : 'any',
    minHostRating: (() => {
      const n = Number(r.minHostRating);
      return Number.isFinite(n) && n > 0 && n <= 5 ? Math.round(n * 2) / 2 : null;
    })(),
    sort: r.sort === 'price_low' || r.sort === 'price_high' ? r.sort : d.sort,
  };
  if (!HOST_FILTERS_ENABLED) {
    out.hostType = 'any';
    out.minHostRating = null;
  }
  if (keywordHasProtectedTrait(out.keyword)) out.keyword = '';
  if (r.amenities && typeof r.amenities === 'object' && !Array.isArray(r.amenities)) {
    for (const [id, imp] of Object.entries(r.amenities as Record<string, unknown>)) {
      if (PLACES_AMENITY_IDS.includes(id) && (imp === 'must' || imp === 'nice')) out.amenities[id] = imp;
    }
  }
  // Swap inverted price range rather than returning nothing.
  if (out.priceMin != null && out.priceMax != null && out.priceMin > out.priceMax) {
    [out.priceMin, out.priceMax] = [out.priceMax, out.priceMin];
  }
  return out;
}

export function resetPlacesFilters(): PlacesFilterState {
  return sanitizePlacesFilters({});
}

export function updatePlacesFilters(state: PlacesFilterState, patch: Partial<PlacesFilterState>): PlacesFilterState {
  return sanitizePlacesFilters({ ...state, ...patch });
}

/** Cycle an amenity: off -> must -> nice -> off (UI may instead set directly with setAmenityImportance). */
export function cycleAmenity(state: PlacesFilterState, id: string): PlacesFilterState {
  if (!PLACES_AMENITY_IDS.includes(id)) return state;
  const cur = state.amenities[id];
  const next: AmenityImportance | null = cur === undefined ? 'must' : cur === 'must' ? 'nice' : null;
  return setAmenityImportance(state, id, next);
}

export function setAmenityImportance(state: PlacesFilterState, id: string, importance: AmenityImportance | null): PlacesFilterState {
  if (!PLACES_AMENITY_IDS.includes(id)) return state;
  const amenities = { ...state.amenities };
  if (importance === null) delete amenities[id];
  else amenities[id] = importance;
  return { ...state, amenities };
}

export function mustHaveAmenities(state: PlacesFilterState): string[] {
  return PLACES_AMENITY_IDS.filter((id) => state.amenities[id] === 'must');
}

export function niceToHaveAmenities(state: PlacesFilterState): string[] {
  return PLACES_AMENITY_IDS.filter((id) => state.amenities[id] === 'nice');
}

/**
 * Active filter count for the Filters button badge.
 * Each dimension counts once; each must-have or nice-to-have amenity counts once.
 * Price mode is not a separate count (Designer spec). Sort never counts.
 */
export function countActivePlacesFilters(state: PlacesFilterState): number {
  const s = state;
  let n = 0;
  if (s.neighborhoods.length) n += 1;
  if (s.priceMin != null || s.priceMax != null) n += 1;
  if (s.beds.length) n += 1;
  if (s.bathsMin != null) n += 1;
  if (s.pets.length || s.petsOk) n += 1;
  if (s.perPersonMax != null) n += 1;
  if (s.moveInBy) n += 1;
  if (s.subwayLines.length) n += 1;
  if (s.maxWalkToSubwayMin != null) n += 1;
  if (s.buildingAge.length) n += 1;
  if (s.keyword) n += 1;
  if (s.leaseKind !== 'any') n += 1;
  if (s.leaseLengths.length) n += 1;
  if (s.commuteMaxMin != null) n += 1;
  if (s.roomTypes.length) n += 1;
  if (HOST_FILTERS_ENABLED && s.hostType !== 'any') n += 1;
  if (HOST_FILTERS_ENABLED && s.minHostRating != null) n += 1;
  n += mustHaveAmenities(s).length + niceToHaveAmenities(s).length;
  return n;
}

export function hasActivePlacesFilters(state: PlacesFilterState): boolean {
  return countActivePlacesFilters(state) > 0;
}

/** Stable JSON key for memoization / query caching. */
export function placesFiltersKey(state: PlacesFilterState): string {
  const s = sanitizePlacesFilters(state);
  const amenities = Object.keys(s.amenities).sort().map((k) => k + ':' + s.amenities[k]);
  return JSON.stringify({ ...s, amenities });
}
