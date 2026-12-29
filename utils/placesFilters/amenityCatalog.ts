/**
 * Places filters: amenity catalog (StreetEasy-level renter filters, Dec 29 2026).
 *
 * Shared by mobile web, desktop web, native iOS and native Android. Pure data + helpers, no UI.
 * Each filter amenity maps to the keys hosts can store in listings.amenities (text[]), plus a few
 * listing columns that also prove the amenity (e.g. parking_type).
 *
 * Stored amenity values are a mix of ids ('in_unit_laundry') and legacy labels ('Dishwasher',
 * 'In-unit laundry'), so matching always normalizes both sides with normalizeAmenityKey().
 */

export type PlacesAmenityGroup = 'unit' | 'building';

export interface PlacesAmenityDef {
  /** Stable filter id used in filter state and URL params. */
  id: string;
  /** Default English label. Designer may relabel in the UI; the id is the contract. */
  label: string;
  group: PlacesAmenityGroup;
  /** Normalized listings.amenities keys that satisfy this filter (any one is enough). */
  keys: string[];
  /** True when no listing-creation form offers this amenity yet (see REPORT schema gap table). */
  missingInCreation?: boolean;
  /** True when no existing amenity key represents it; hosts need a new key (draft migration adds it to the catalog only). */
  newKey?: boolean;
}

/** Normalize a stored amenity value (id or legacy label) to a comparable key. Mirrors constants/amenities.ts loosely. */
export function normalizeAmenityKey(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  let s = String(raw).trim().toLowerCase();
  if (!s) return '';
  s = s.replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const alias: Record<string, string> = {
    in_unit_laundry: 'in_unit_laundry',
    inunit_laundry: 'in_unit_laundry',
    washer_dryer_in_unit: 'in_unit_laundry',
    laundry_in_unit: 'in_unit_laundry',
    in_building_laundry: 'in_building_laundry',
    laundry_in_building: 'in_building_laundry',
    building_laundry: 'in_building_laundry',
    ac: 'air_conditioning',
    a_c: 'air_conditioning',
    air_conditioning: 'air_conditioning',
    central_air: 'central_ac',
    central_air_conditioning: 'central_ac',
    central_a_c: 'central_ac',
    pet_friendly: 'pet_friendly',
    petfriendly: 'pet_friendly',
    no_broker_fee: 'no_fee',
    no_fee: 'no_fee',
    rooftop_access: 'rooftop',
    roof_deck: 'rooftop',
    bike_room: 'bike_storage',
    storage_space: 'storage',
    wheelchair_accessible: 'wheelchair_accessible',
    wheelchair_access: 'wheelchair_accessible',
    doorman_security: 'doorman',
    doorman_concierge: 'doorman',
    outdoor_space: 'patio',
    wifi_included: 'wifi',
  };
  return alias[s] ?? s;
}

export const PLACES_FILTER_AMENITIES: readonly PlacesAmenityDef[] = [
  // Unit
  { id: 'washer_dryer_in_unit', label: 'Washer/dryer in unit', group: 'unit', keys: ['in_unit_laundry'] },
  { id: 'dishwasher', label: 'Dishwasher', group: 'unit', keys: ['dishwasher'] },
  /** Designer's amenity list uses "Air conditioning" (any AC), which maps to the stored air_conditioning key. */
  { id: 'air_conditioning', label: 'Air conditioning', group: 'unit', keys: ['air_conditioning', 'central_ac'] },
  { id: 'central_ac', label: 'Central AC', group: 'unit', keys: ['central_ac'], newKey: true, missingInCreation: true },
  { id: 'fireplace', label: 'Fireplace', group: 'unit', keys: ['fireplace'], newKey: true, missingInCreation: true },
  { id: 'private_outdoor_space', label: 'Private outdoor space', group: 'unit', keys: ['balcony', 'patio', 'private_outdoor_space'] },
  // Existing filters kept as tri-state rows under "In the unit" (Designer spec, parent instruction).
  { id: 'furnished', label: 'Furnished', group: 'unit', keys: ['furnished'] },
  { id: 'utilities_included', label: 'Utilities included', group: 'unit', keys: ['utilities_included'] },
  { id: 'views', label: 'Views', group: 'unit', keys: ['views'], newKey: true, missingInCreation: true },
  // Building
  { id: 'doorman', label: 'Doorman', group: 'building', keys: ['doorman'] },
  { id: 'elevator', label: 'Elevator', group: 'building', keys: ['elevator'] },
  { id: 'live_in_super', label: 'Live-in super', group: 'building', keys: ['live_in_super'] },
  { id: 'concierge', label: 'Concierge', group: 'building', keys: ['concierge'], newKey: true, missingInCreation: true },
  { id: 'gym', label: 'Gym', group: 'building', keys: ['gym'] },
  { id: 'pool', label: 'Pool', group: 'building', keys: ['pool'] },
  { id: 'laundry_in_building', label: 'Laundry in building', group: 'building', keys: ['in_building_laundry'] },
  { id: 'roof_deck', label: 'Roof deck', group: 'building', keys: ['rooftop'] },
  { id: 'bike_room', label: 'Bike room', group: 'building', keys: ['bike_storage'] },
  { id: 'storage', label: 'Storage', group: 'building', keys: ['storage'] },
  { id: 'package_room', label: 'Package room', group: 'building', keys: ['package_room'] },
  { id: 'parking', label: 'Parking', group: 'building', keys: ['parking'] },
  { id: 'media_room', label: 'Media room', group: 'building', keys: ['media_room'], newKey: true, missingInCreation: true },
  { id: 'smoke_free', label: 'Smoke-free', group: 'building', keys: ['smoke_free'] },
  { id: 'wheelchair_access', label: 'Wheelchair access', group: 'building', keys: ['wheelchair_accessible'] },
];

/** Order and grouping shown in Designer's 08-filters mocks (Any / Nice / Must rows). */
export const DESIGNER_AMENITY_ORDER: readonly string[] = [
  'washer_dryer_in_unit', 'dishwasher', 'air_conditioning', 'private_outdoor_space', 'furnished', 'utilities_included',
  'doorman', 'elevator', 'live_in_super', 'gym', 'pool', 'laundry_in_building', 'roof_deck', 'bike_room',
  'storage', 'package_room', 'parking', 'smoke_free', 'wheelchair_access',
];

export const PLACES_AMENITY_IDS: readonly string[] = PLACES_FILTER_AMENITIES.map((a) => a.id);

export function getPlacesAmenity(id: string): PlacesAmenityDef | undefined {
  return PLACES_FILTER_AMENITIES.find((a) => a.id === id);
}

export interface AmenityListingLike {
  amenities?: unknown;
  parking_type?: string | null;
  parkingType?: string | null;
}

/** Normalized amenity keys stored on a listing. */
export function listingAmenityKeys(listing: AmenityListingLike | null | undefined): Set<string> {
  const out = new Set<string>();
  const raw = listing?.amenities;
  if (Array.isArray(raw)) for (const a of raw) { const k = normalizeAmenityKey(a); if (k) out.add(k); }
  return out;
}

/** Does the listing have this filter amenity? Parking also counts when parking_type is set and not 'none'. */
export function listingHasPlacesAmenity(listing: AmenityListingLike | null | undefined, amenityId: string): boolean {
  const def = getPlacesAmenity(amenityId);
  if (!def || !listing) return false;
  const keys = listingAmenityKeys(listing);
  if (def.keys.some((k) => keys.has(k))) return true;
  if (amenityId === 'parking') {
    const pt = String(listing.parking_type ?? listing.parkingType ?? '').trim().toLowerCase();
    if (pt && pt !== 'none') return true;
  }
  return false;
}

/** Hidden until the listing data exists (Designer spec section 4, parent instruction). Never rendered. */
export const HIDDEN_UNTIL_DATA_AMENITIES: readonly string[] = ['fireplace', 'views', 'central_ac', 'concierge', 'media_room'];
/** Filters dropped by Errol (Dec 29 2026): No fee, By owner. Building age hidden until data exists. */
export const DROPPED_FILTERS: readonly string[] = ['no_fee', 'by_owner'];
