/**
 * Places filters: client-side matcher and sorter. Mirrors the SQL in
 * supabase/drafts/filters-1229/227_places_filters_DRAFT_NOT_APPLIED.sql so the fallback path
 * (RPC not yet applied in prod) returns the same places as the server-side query.
 *
 * Used for: live preview counts before the RPC exists, unit tests, and parity checks.
 */
import { listingHasPlacesAmenity, normalizeAmenityKey } from './amenityCatalog';
import {
  mustHaveAmenities,
  niceToHaveAmenities,
  sanitizePlacesFilters,
  type PlacesFilterState,
} from './model';
import { getNeighborhoodsForCity } from '../../constants/neighborhoods';

export interface PlacesListingRow {
  id: string;
  title?: string | null;
  description?: string | null;
  rent?: number | null;
  price?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  city?: string | null;
  neighborhood?: string | null;
  room_type?: string | null;
  listing_type?: string | null;
  amenities?: unknown;
  available_date?: string | null;
  property_type?: string | null;
  pet_policy?: string | null;
  parking_type?: string | null;
  transit_info?: unknown;
  created_at?: string | null;
  /** Added by draft migration 227 (not applied). */
  no_fee?: boolean | null;
  building_era?: string | null;
  year_built?: number | null;
  /** Host type joined by the caller (users.host_type). Optional: unknown host type never excludes a listing unless a host type filter is set. */
  host_type?: string | null;
  hostType?: string | null;
  [k: string]: unknown;
}

export const BOROUGHS: readonly string[] = ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island'];
export const PREWAR_BEFORE_YEAR = 1945;
export const NEW_BUILDING_FROM_YEAR = 2010;
/** Default walk limit for "near subway line" when the renter sets none. */
export const DEFAULT_SUBWAY_WALK_MIN = 15;

const lc = (v: unknown) => String(v ?? '').trim().toLowerCase();

export function listingRent(l: PlacesListingRow): number | null {
  const n = Number(l.rent ?? l.price);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function listingRoomKind(l: PlacesListingRow): 'entire' | 'room' | 'shared_room' {
  const rt = lc(l.room_type);
  if (rt === 'shared_room' || rt === 'shared') return 'shared_room';
  if (rt === 'room' || rt === 'private_room' || rt === 'roommate') return 'room';
  if (rt === 'entire' || rt === 'entire_unit' || rt === 'entire_apartment') return 'entire';
  return lc(l.listing_type) === 'room' ? 'room' : 'entire';
}

/** Rent per person: rooms are already priced per person; whole units divide by bedrooms (Studio = 1). */
export function listingPerPersonRent(l: PlacesListingRow): number | null {
  const rent = listingRent(l);
  if (rent == null) return null;
  if (listingRoomKind(l) !== 'entire') return rent;
  const beds = Number(l.bedrooms);
  const denom = Number.isFinite(beds) && beds >= 1 ? Math.floor(beds) : 1;
  return Math.round(rent / denom);
}

export function listingAllowsPet(l: PlacesListingRow, pet: 'dogs' | 'cats'): boolean {
  const p = lc(l.pet_policy);
  if (p === 'all_pets' || p === 'cats_and_dogs') return true;
  if (pet === 'dogs' && p === 'dogs_only') return true;
  if (pet === 'cats' && p === 'cats_only') return true;
  if (p === 'no_pets' || p === 'cats_only' || p === 'dogs_only') return false;
  // No policy stored: fall back to the legacy "Pet friendly" amenity (either pet).
  const keys = Array.isArray(l.amenities) ? l.amenities.map(normalizeAmenityKey) : [];
  return keys.includes('pet_friendly');
}

export function listingIsNoFee(l: PlacesListingRow): boolean {
  if (l.no_fee === true) return true;
  const keys = Array.isArray(l.amenities) ? l.amenities.map(normalizeAmenityKey) : [];
  return keys.includes('no_fee');
}

export function listingBuildingEra(l: PlacesListingRow): 'prewar' | 'postwar' | 'new' | null {
  const era = lc(l.building_era);
  if (era === 'prewar' || era === 'postwar' || era === 'new') return era;
  const y = Number(l.year_built);
  if (Number.isFinite(y) && y > 1600) {
    if (y < PREWAR_BEFORE_YEAR) return 'prewar';
    if (y >= NEW_BUILDING_FROM_YEAR) return 'new';
    return 'postwar';
  }
  return null;
}

export interface TransitStopLike { type?: string | null; lines?: unknown; walkMinutes?: number | null; distanceMi?: number | null }

export function listingSubwayStops(l: PlacesListingRow): TransitStopLike[] {
  const ti: any = l.transit_info;
  const stops = ti && typeof ti === 'object' && Array.isArray(ti.stops) ? ti.stops : [];
  return stops.filter((s: any) => s && typeof s === 'object' && (s.type == null || lc(s.type) === 'subway'));
}

function stopWalkMinutes(s: TransitStopLike): number | null {
  if (typeof s.walkMinutes === 'number' && Number.isFinite(s.walkMinutes)) return s.walkMinutes;
  if (typeof s.distanceMi === 'number' && Number.isFinite(s.distanceMi)) return Math.round(s.distanceMi * 20);
  return null;
}

export function listingNearSubwayLines(l: PlacesListingRow, lines: string[], maxWalkMin: number | null): boolean {
  if (!lines.length) return true;
  const want = new Set(lines.map((x) => x.toUpperCase()));
  const limit = maxWalkMin ?? DEFAULT_SUBWAY_WALK_MIN;
  return listingSubwayStops(l).some((s) => {
    const ls = Array.isArray(s.lines) ? s.lines.map((x) => String(x).toUpperCase()) : [];
    if (!ls.some((x) => want.has(x))) return false;
    const w = stopWalkMinutes(s);
    return w == null ? false : w <= limit;
  });
}

function neighborhoodMatches(l: PlacesListingRow, wanted: string[]): boolean {
  if (!wanted.length) return true;
  const hood = lc(l.neighborhood);
  const city = lc(l.city);
  const all = getNeighborhoodsForCity('new york');
  return wanted.some((w) => {
    const want = lc(w);
    if (!want) return false;
    if (hood === want) return true;
    // Borough selection: listings.city stores the borough for NYC listings.
    const borough = BOROUGHS.find((b) => lc(b) === want);
    if (borough) {
      if (city === want) return true;
      const inBorough = all.find((n) => lc(n.label) === hood);
      return !!inBorough && lc(inBorough.borough) === want;
    }
    return false;
  });
}

function bedsMatch(l: PlacesListingRow, beds: number[]): boolean {
  if (!beds.length) return true;
  const b = Number(l.bedrooms);
  if (!Number.isFinite(b)) return false;
  return beds.some((opt) => (opt >= 4 ? b >= 4 : b === opt));
}

function dateOnly(v: unknown): string | null {
  if (!v) return null;
  const s = String(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

export function todayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const OWNER_HOST_TYPES = new Set(['individual', 'landlord', 'live_in', 'live_in_host']);

export function listingIsByOwner(l: PlacesListingRow): boolean {
  const ht = lc(l.host_type ?? l.hostType);
  // Unknown host type: legacy rows default to individual hosts.
  if (!ht) return true;
  return OWNER_HOST_TYPES.has(ht);
}

export interface MatchOptions {
  today?: string;
  /** Commute minutes from this listing to the renter's saved work/school (computed on device). null/undefined = unknown, never excludes. */
  commuteMinOf?: (l: PlacesListingRow) => number | null | undefined;
}

function listingLeaseTermsOf(l: PlacesListingRow): string[] {
  const offered = (l as any).lease_terms_offered ?? (l as any).leaseTermsOffered;
  if (Array.isArray(offered) && offered.length) return offered.map(String);
  const one = (l as any).lease_term ?? (l as any).leaseTerm;
  return one ? [String(one)] : [];
}

/** Walk limit applies to the selected lines, or to any subway stop when no line is selected. */
export function listingWalkToSubwayOk(l: PlacesListingRow, lines: string[], maxWalkMin: number | null): boolean {
  if (!lines.length && maxWalkMin == null) return true;
  if (lines.length) return listingNearSubwayLines(l, lines, maxWalkMin);
  return listingSubwayStops(l).some((s) => {
    const w = stopWalkMinutes(s);
    return w != null && w <= (maxWalkMin as number);
  });
}

/** Hard-filter check (nice-to-have amenities never exclude). */
export function listingMatchesPlacesFilters(l: PlacesListingRow, rawFilters: PlacesFilterState, opts: MatchOptions = {}): boolean {
  const f = sanitizePlacesFilters(rawFilters);
  if (!neighborhoodMatches(l, f.neighborhoods)) return false;

  if (f.priceMin != null || f.priceMax != null) {
    const p = f.priceMode === 'per_person' ? listingPerPersonRent(l) : listingRent(l);
    if (p == null) return false;
    if (f.priceMin != null && p < f.priceMin) return false;
    if (f.priceMax != null && p > f.priceMax) return false;
  }

  if (!bedsMatch(l, f.beds)) return false;

  if (f.bathsMin != null) {
    const b = Number(l.bathrooms);
    if (!Number.isFinite(b) || b < f.bathsMin) return false;
  }

  if (f.pets.length || f.petsOk) {
    const ok = f.pets.some((pet) => listingAllowsPet(l, pet)) || (f.petsOk && (listingAllowsPet(l, 'dogs') || listingAllowsPet(l, 'cats')));
    if (!ok) return false;
  }

  if (f.perPersonMax != null) {
    const pp = listingPerPersonRent(l);
    if (pp == null || pp > f.perPersonMax) return false;
  }

  if (f.moveInBy) {
    const avail = dateOnly(l.available_date);
    if (avail && avail > f.moveInBy) return false;
  }

  if (!listingWalkToSubwayOk(l, f.subwayLines, f.maxWalkToSubwayMin)) return false;

  if (f.commuteMaxMin != null && opts.commuteMinOf) {
    const m = opts.commuteMinOf(l);
    if (m != null && Number.isFinite(m) && m > f.commuteMaxMin) return false;
  }

  if (f.leaseLengths.length) {
    const offered = listingLeaseTermsOf(l);
    if (offered.length && !offered.some((t) => f.leaseLengths.includes(t))) return false;
  }

  if (f.buildingAge.length) {
    const era = listingBuildingEra(l);
    if (!era || !f.buildingAge.includes(era as any)) return false;
  }

  if (f.keyword) {
    const q = f.keyword.toLowerCase();
    const hay = `${l.title ?? ''} \n ${l.description ?? ''} \n ${l.address ?? ''}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }

  if (f.leaseKind === 'sublet' && lc(l.property_type) !== 'sublet') return false;
  if (f.leaseKind === 'lease' && lc(l.property_type) === 'sublet') return false;
  if (f.roomTypes.length && !f.roomTypes.includes(listingRoomKind(l))) return false;

  if (f.hostType !== 'any') {
    const ht = lc(l.host_type ?? l.hostType) || 'individual';
    if (ht !== f.hostType) return false;
  }
  if (f.minHostRating != null) {
    const rating = Number((l as any).average_rating ?? (l as any).averageRating ?? 0);
    if (!(rating >= f.minHostRating)) return false;
  }

  for (const id of mustHaveAmenities(f)) if (!listingHasPlacesAmenity(l, id)) return false;
  return true;
}

/** How many nice-to-have amenities the listing has (sort boost). */
export function niceToHaveScore(l: PlacesListingRow, f: PlacesFilterState): number {
  return niceToHaveAmenities(f).filter((id) => listingHasPlacesAmenity(l, id)).length;
}

export function sortPlacesListings<T extends PlacesListingRow>(rows: T[], rawFilters: PlacesFilterState): T[] {
  const f = sanitizePlacesFilters(rawFilters);
  const priceOf = (l: T) => (f.priceMode === 'per_person' ? listingPerPersonRent(l) : listingRent(l));
  const base = (a: T, b: T) => {
    if (f.sort === 'price_low' || f.sort === 'price_high') {
      const pa = priceOf(a), pb = priceOf(b);
      if (pa == null && pb == null) return 0;
      if (pa == null) return 1;
      if (pb == null) return -1;
      if (pa !== pb) return f.sort === 'price_low' ? pa - pb : pb - pa;
    }
    return String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''));
  };
  return rows
    .map((row, i) => ({ row, i, nice: niceToHaveScore(row, f) }))
    .sort((x, y) => {
      if (f.sort === 'price_low' || f.sort === 'price_high') return base(x.row, y.row) || (y.nice - x.nice) || (x.i - y.i);
      return (y.nice - x.nice) || base(x.row, y.row) || (x.i - y.i);
    })
    .map((x) => x.row);
}

export function applyPlacesFiltersClient<T extends PlacesListingRow>(rows: T[], f: PlacesFilterState, opts: MatchOptions = {}): T[] {
  return sortPlacesListings(rows.filter((l) => listingMatchesPlacesFilters(l, f, opts)), f);
}

export function countPlacesClient(rows: PlacesListingRow[], f: PlacesFilterState, opts: MatchOptions = {}): number {
  return rows.reduce((n, l) => n + (listingMatchesPlacesFilters(l, f, opts) ? 1 : 0), 0);
}
