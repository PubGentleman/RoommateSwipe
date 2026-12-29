/**
 * Places filters: URL query params (web) so filters persist across reloads and can be shared.
 * Native has no URL bar; native persists the same state with AsyncStorage (hooks/usePlacesFilters.ts).
 *
 * Designer spec 08 section 3: "Param names reuse existing state and saved-search keys."
 *   neighborhoods, minPrice, maxPrice, beds, minBathrooms, petFriendly, roomType, maxPerPerson,
 *   availableNow, moveInDateEnd, transitLines, maxCommuteMin, maxWalkToTransitMin, leaseType, lease,
 *   kw, amenities (must-have ids), niceAmenities, hostType, minHostRating, sortBy.
 * Lists are comma separated. ?q= (search text) and other params are preserved.
 * Protected-trait params are never read or written.
 * Dropped filters (No fee, By owner) and hidden ones (building age) are ignored if present in a URL.
 */
import { HOST_FILTERS_ENABLED } from './hostFilters';
import {
  DEFAULT_PLACES_FILTERS,
  isProtectedFilterKey,
  sanitizePlacesFilters,
  type PlacesFilterState,
} from './model';

export const PLACES_FILTER_URL_KEYS = [
  'neighborhoods', 'minPrice', 'maxPrice', 'beds', 'minBathrooms', 'petFriendly', 'pets', 'roomType',
  'maxPerPerson', 'availableNow', 'moveInDateEnd', 'transitLines', 'maxCommuteMin', 'maxWalkToTransitMin',
  'leaseType', 'lease', 'kw', 'amenities', 'niceAmenities', 'hostType', 'minHostRating', 'sortBy',
  // legacy / dropped params cleaned from the URL when filters are written
  'noFee', 'byOwner', 'buildingAge',
] as const;

const list = (v: string | null) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);

function localTodayIso(): string {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export function parsePlacesFiltersFromSearch(search: string | URLSearchParams | null | undefined, today: string = localTodayIso()): PlacesFilterState {
  const p = search instanceof URLSearchParams ? search : new URLSearchParams(String(search ?? '').replace(/^\?/, ''));
  const amenities: Record<string, string> = {};
  for (const id of list(p.get('niceAmenities'))) amenities[id] = 'nice';
  for (const id of list(p.get('amenities'))) amenities[id] = 'must'; // must wins if listed twice
  const pets = list(p.get('pets')).filter((x) => x === 'dogs' || x === 'cats');
  const raw: Record<string, unknown> = {
    neighborhoods: list(p.get('neighborhoods')),
    priceMin: p.get('minPrice'),
    priceMax: p.get('maxPrice'),
    beds: list(p.get('beds')).slice(0, 1).map((b) => (b.toLowerCase() === 'studio' ? 0 : b === '4+' || b === '3+' ? (b === '3+' ? 3 : 4) : Number(b))),
    bathsMin: p.get('minBathrooms'),
    pets,
    petsOk: p.get('petFriendly') === '1',
    perPersonMax: p.get('maxPerPerson'),
    moveInBy: p.get('availableNow') === '1' ? today : p.get('moveInDateEnd'),
    subwayLines: list(p.get('transitLines')),
    maxWalkToSubwayMin: p.get('maxWalkToTransitMin'),
    commuteMaxMin: p.get('maxCommuteMin'),
    keyword: p.get('kw') ?? '',
    leaseKind: p.get('leaseType') === 'lease' || p.get('leaseType') === 'sublet' ? p.get('leaseType') : 'any',
    leaseLengths: list(p.get('lease')),
    roomTypes: list(p.get('roomType')).slice(0, 1),
    hostType: p.get('hostType') ?? 'any',
    minHostRating: p.get('minHostRating'),
    amenities,
    sort: p.get('sortBy') === 'price_asc' ? 'price_low' : p.get('sortBy') === 'price_desc' ? 'price_high' : p.get('sortBy'),
  };
  return sanitizePlacesFilters(raw);
}

/** Serialize filters to params (defaults omitted). */
export function placesFiltersToParams(raw: PlacesFilterState, today: string = localTodayIso()): Record<string, string> {
  const f = sanitizePlacesFilters(raw);
  const out: Record<string, string> = {};
  if (f.neighborhoods.length) out.neighborhoods = f.neighborhoods.join(',');
  if (f.priceMin != null) out.minPrice = String(f.priceMin);
  if (f.priceMax != null) out.maxPrice = String(f.priceMax);
  if (f.beds.length) out.beds = f.beds.map((b) => (b === 0 ? 'studio' : String(b))).join(',');
  if (f.bathsMin != null) out.minBathrooms = String(f.bathsMin);
  if (f.petsOk) out.petFriendly = '1';
  if (f.pets.length) out.pets = f.pets.join(',');
  if (f.perPersonMax != null) out.maxPerPerson = String(f.perPersonMax);
  if (f.moveInBy) {
    if (f.moveInBy <= today) out.availableNow = '1';
    else out.moveInDateEnd = f.moveInBy;
  }
  if (f.subwayLines.length) out.transitLines = f.subwayLines.join(',');
  if (f.maxWalkToSubwayMin != null) out.maxWalkToTransitMin = String(f.maxWalkToSubwayMin);
  if (f.commuteMaxMin != null) out.maxCommuteMin = String(f.commuteMaxMin);
  if (f.leaseKind !== 'any') out.leaseType = f.leaseKind;
  if (f.leaseLengths.length) out.lease = f.leaseLengths.join(',');
  if (f.keyword) out.kw = f.keyword;
  if (f.roomTypes.length) out.roomType = f.roomTypes[0];
  if (f.hostType !== 'any') out.hostType = f.hostType;
  if (f.minHostRating != null) out.minHostRating = String(f.minHostRating);
  const must = Object.keys(f.amenities).filter((k) => f.amenities[k] === 'must').sort();
  const nice = Object.keys(f.amenities).filter((k) => f.amenities[k] === 'nice').sort();
  if (must.length) out.amenities = must.join(',');
  if (nice.length) out.niceAmenities = nice.join(',');
  if (f.sort !== DEFAULT_PLACES_FILTERS.sort) out.sortBy = f.sort === 'price_low' ? 'price_asc' : 'price_desc';
  return out;
}

/** Returns the new search string ("?a=b" or "") with filter params replaced and all other params kept. */
export function writePlacesFiltersToSearch(currentSearch: string, filters: PlacesFilterState, today?: string): string {
  const p = new URLSearchParams(String(currentSearch ?? '').replace(/^\?/, ''));
  for (const k of PLACES_FILTER_URL_KEYS) p.delete(k);
  for (const k of Array.from(p.keys())) if (isProtectedFilterKey(k)) p.delete(k);
  for (const [k, v] of Object.entries(placesFiltersToParams(filters, today))) p.set(k, v);
  const s = p.toString();
  return s ? '?' + s : '';
}

export function hasPlacesFilterParams(search: string | null | undefined): boolean {
  const p = new URLSearchParams(String(search ?? '').replace(/^\?/, ''));
  return PLACES_FILTER_URL_KEYS.some((k) => p.has(k) && k !== 'noFee' && k !== 'byOwner' && k !== 'buildingAge'
    && (HOST_FILTERS_ENABLED || (k !== 'hostType' && k !== 'minHostRating')));
}

/**
 * Saved searches: amenities stored as must-haves, nice-to-haves in niceAmenities.
 * Old saved amenities (labels like 'Pet Friendly', 'Laundry', ids) map to must-have.
 */
export function placesFiltersToSavedSearch(raw: PlacesFilterState): Record<string, unknown> {
  const f = sanitizePlacesFilters(raw);
  const out: Record<string, unknown> = { ...placesFiltersToParams(f) };
  const must = Object.keys(f.amenities).filter((k) => f.amenities[k] === 'must').sort();
  const nice = Object.keys(f.amenities).filter((k) => f.amenities[k] === 'nice').sort();
  delete out.amenities;
  delete out.niceAmenities;
  if (must.length) out.amenities = must;
  if (nice.length) out.niceAmenities = nice;
  if (f.neighborhoods.length) out.neighborhood = f.neighborhoods.join(',');
  if (f.priceMin != null) out.minPrice = f.priceMin;
  if (f.priceMax != null) out.maxPrice = f.priceMax;
  return out;
}
