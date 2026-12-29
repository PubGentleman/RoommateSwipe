/**
 * Adapters from screen listing shapes (web WebListing, native Property) to the shared PlacesListingRow,
 * plus helpers the Places screens use to apply the shared filter model on the loaded feed.
 */
import type { PlacesListingRow } from './matcher';
import { listingMatchesPlacesFilters, niceToHaveScore, type MatchOptions } from './matcher';
import { niceToHaveAmenities, sanitizePlacesFilters, type PlacesFilterState } from './model';
import { parsePlacesFiltersFromSearch } from './url';

const bedsNum = (v: unknown): number | null => {
  if (v == null) return null;
  if (typeof v === 'number') return v;
  const s = String(v).toLowerCase();
  if (s === 'studio') return 0;
  if (s.startsWith('3+')) return 3;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/** Web Places card (screens/web/_listings.ts WebListing) -> shared row. */
export function webListingToPlacesRow(l: any): PlacesListingRow {
  const type = String(l.type ?? '');
  const roomType = l.roomTypeRaw ?? (type === 'Shared Room' ? 'shared_room' : type === 'Private Room' ? 'room' : type === 'Entire Unit' ? 'entire' : null);
  return {
    id: String(l.id),
    title: l.title ?? null,
    description: l.description ?? null,
    address: l.address ?? null,
    rent: l.rent ?? null,
    bedrooms: l.bedroomsNum ?? bedsNum(l.beds),
    bathrooms: l.bathrooms ?? null,
    city: l.city ?? null,
    neighborhood: l.neighborhood ?? null,
    room_type: roomType,
    listing_type: l.listingType ?? null,
    amenities: Array.isArray(l.amenityIds) && l.amenityIds.length ? l.amenityIds : (l.amenities ?? []),
    available_date: l.availableDate ?? null,
    property_type: l.propertyType ?? null,
    pet_policy: l.petPolicy ?? null,
    parking_type: l.parkingType ?? l.parking_type ?? null,
    transit_info: l.transitInfo ?? null,
    created_at: l.createdAt ?? null,
    lease_term: l.leaseTerm ?? null,
    lease_terms_offered: l.leaseTermsOffered ?? null,
    host_type: l.host?.hostType ?? null,
    average_rating: l.host?.avgRating ?? null,
    rooms: l.rooms ?? null,
    no_fee: l.noFee ?? null,
  };
}

/** Native listing (types/models Property) -> shared row. */
export function nativePropertyToPlacesRow(p: any, host?: any): PlacesListingRow {
  return {
    id: String(p.id),
    title: p.title ?? null,
    description: p.description ?? null,
    address: p.address ?? null,
    rent: p.price ?? p.rent ?? null,
    bedrooms: p.bedrooms ?? null,
    bathrooms: p.bathrooms ?? null,
    city: p.city ?? null,
    neighborhood: p.neighborhood ?? null,
    room_type: p.roomType ?? p.roomTypeRaw ?? null,
    listing_type: p.listing_type ?? null,
    amenities: p.amenities ?? [],
    available_date: p.availableDate ?? null,
    property_type: p.propertyType ?? p.property_type ?? null,
    pet_policy: p.petPolicy ?? p.pet_policy ?? null,
    parking_type: p.parkingType ?? p.parking_type ?? null,
    transit_info: p.transitInfo ?? p.transit_info ?? null,
    created_at: p.createdAt ?? p.created_at ?? null,
    lease_term: p.leaseTerm ?? p.lease_term ?? null,
    lease_terms_offered: p.leaseTermsOffered ?? null,
    host_type: host?.hostType ?? p.hostType ?? null,
    average_rating: p.average_rating ?? host?.hostAvgRating ?? null,
    rooms: p.rooms ?? null,
    no_fee: p.noFee ?? p.no_fee ?? null,
  };
}

function openRoomRents(rooms: unknown): number[] {
  if (!Array.isArray(rooms)) return [];
  return rooms
    .filter((r: any) => r && (r.status == null || r.status === 'open') && r.is_rented !== true)
    .map((r: any) => Number(r.rent))
    .filter((n) => Number.isFinite(n) && n > 0);
}

/**
 * Shared match, with the rooms-for-rent rule kept: a listing priced room by room matches the price
 * range when ANY open room is inside it.
 */
export function placesRowMatches(row: PlacesListingRow, f: PlacesFilterState, opts: MatchOptions = {}): boolean {
  const s = sanitizePlacesFilters(f);
  const roomRents = s.priceMode === 'total' ? openRoomRents((row as any).rooms) : [];
  if (roomRents.length && (s.priceMin != null || s.priceMax != null)) {
    const inBudget = roomRents.some((r) => (s.priceMin == null || r >= s.priceMin) && (s.priceMax == null || r <= s.priceMax));
    if (!inBudget) return false;
    return listingMatchesPlacesFilters(row, { ...s, priceMin: null, priceMax: null }, opts);
  }
  return listingMatchesPlacesFilters(row, s, opts);
}

/** Filter rows, keeping order, then apply nice-to-have ordering (boosted placement stays the screen's job). */
export function filterPlacesRows<T>(
  items: T[],
  toRow: (item: T) => PlacesListingRow,
  f: PlacesFilterState,
  opts: MatchOptions & { reorderNice?: boolean; explicitSort?: boolean } = {},
): T[] {
  const s = sanitizePlacesFilters(f);
  const kept = items.filter((it) => placesRowMatches(toRow(it), s, opts));
  const nice = niceToHaveAmenities(s);
  if (!nice.length || opts.reorderNice === false) return kept;
  const score = new Map(kept.map((it) => [it, niceToHaveScore(toRow(it), s)] as const));
  // Default order: more nice-to-haves first (stable). Explicit sorts are handled by the caller as tie-breakers.
  return kept
    .map((it, i) => ({ it, i }))
    .sort((a, b) => (score.get(b.it)! - score.get(a.it)!) || (a.i - b.i))
    .map((x) => x.it);
}

export function niceCountFor(row: PlacesListingRow, f: PlacesFilterState): number {
  return niceToHaveScore(row, sanitizePlacesFilters(f));
}

/** Old saved searches -> shared filters. Dropped filters (No fee, By owner) are ignored. */
export function placesFiltersFromSavedSearch(saved: Record<string, any> | null | undefined): PlacesFilterState {
  const f = saved ?? {};
  const p = new URLSearchParams();
  const put = (k: string, v: unknown) => {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return;
    p.set(k, Array.isArray(v) ? v.join(',') : String(v));
  };
  put('neighborhoods', f.neighborhoods ?? f.neighborhood);
  put('minPrice', f.minPrice);
  put('maxPrice', f.maxPrice);
  if (f.beds != null) put('beds', f.beds);
  else if (typeof f.minBedrooms === 'number') put('beds', f.minBedrooms === 0 ? 'studio' : f.minBedrooms >= 4 ? '4' : String(f.minBedrooms));
  put('minBathrooms', f.minBathrooms);
  if (f.petFriendly === true || f.petFriendly === '1') p.set('petFriendly', '1');
  put('roomType', f.roomType);
  put('maxPerPerson', f.maxPerPerson);
  if (f.availableNow === true || f.availableNow === '1') p.set('availableNow', '1');
  put('moveInDateEnd', f.moveInDateEnd);
  put('transitLines', f.transitLines);
  put('maxCommuteMin', f.maxCommuteMin);
  put('maxWalkToTransitMin', f.maxWalkToTransitMin ?? f.maxWalkToTransit);
  put('leaseType', f.leaseType);
  put('lease', f.lease ?? f.leaseLengths);
  put('kw', f.kw);
  if (Array.isArray(f.listingTypes) && f.listingTypes.length === 1) {
    const t = String(f.listingTypes[0]);
    if (t === 'Private Room') p.set('roomType', 'room');
    else if (t === 'Shared Room') p.set('roomType', 'shared_room');
    else if (t === 'Entire Unit') p.set('roomType', 'entire');
  }
  const amen = Array.isArray(f.amenities) ? f.amenities : [];
  const legacyPets = amen.some((a: string) => /pet/i.test(String(a)));
  if (legacyPets) p.set('petFriendly', '1');
  put('amenities', amen.filter((a: string) => !/pet|no.?fee/i.test(String(a))));
  put('niceAmenities', f.niceAmenities);
  put('hostType', f.hostType && f.hostType !== 'any' ? f.hostType : null);
  put('minHostRating', f.minHostRating);
  put('sortBy', f.sortBy);
  return parsePlacesFiltersFromSearch(p);
}
