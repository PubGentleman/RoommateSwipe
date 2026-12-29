/**
 * Places filters: server-side query builder.
 *
 * Builds the argument object for the draft RPCs
 *   search_places(p_filters jsonb, p_limit int, p_offset int, p_exclude_host uuid)
 *   count_places(p_filters jsonb, p_exclude_host uuid)
 * (supabase/drafts/filters-1229/227_places_filters_DRAFT_NOT_APPLIED.sql).
 *
 * The same JSON is the contract for web and native. Only whitelisted keys are emitted, so no
 * protected-trait key can reach the server even if a caller stuffs one into state.
 */
import { PLACES_AMENITY_IDS, getPlacesAmenity } from './amenityCatalog';
import {
  mustHaveAmenities,
  niceToHaveAmenities,
  sanitizePlacesFilters,
  type PlacesFilterState,
} from './model';

export const SEARCH_PLACES_RPC = 'search_places';
export const COUNT_PLACES_RPC = 'count_places';

export interface PlacesRpcFilters {
  neighborhoods?: string[];
  price_min?: number;
  price_max?: number;
  price_mode?: 'per_person';
  beds?: number[];
  baths_min?: number;
  pets?: string[];
  per_person_max?: number;
  lease_kind?: 'lease' | 'sublet';
  lease_lengths?: string[];
  move_in_by?: string;
  subway_lines?: string[];
  max_walk_min?: number;
  building_age?: string[];
  keyword?: string;
  sublets_only?: true;
  room_types?: string[];
  host_type?: string;
  min_host_rating?: number;
  /** Stored amenity keys; each inner array is OR, outer is AND. */
  must_amenities?: string[][];
  nice_amenities?: string[][];
  sort?: 'newest' | 'price_low' | 'price_high';
}

function amenityKeyGroups(ids: string[]): string[][] {
  return ids.map((id) => {
    const def = getPlacesAmenity(id)!;
    // parking also matches listings.parking_type <> 'none'; the SQL handles that marker.
    return id === 'parking' ? [...def.keys, '__parking_type__'] : [...def.keys];
  });
}

export function buildPlacesRpcFilters(raw: PlacesFilterState | unknown): PlacesRpcFilters {
  const f = sanitizePlacesFilters(raw);
  const out: PlacesRpcFilters = {};
  if (f.neighborhoods.length) out.neighborhoods = [...f.neighborhoods];
  if (f.priceMin != null) out.price_min = f.priceMin;
  if (f.priceMax != null) out.price_max = f.priceMax;
  if (f.priceMode === 'per_person' && (f.priceMin != null || f.priceMax != null)) out.price_mode = 'per_person';
  if (f.beds.length) out.beds = [...f.beds];
  if (f.bathsMin != null) out.baths_min = f.bathsMin;
  if (f.pets.length || f.petsOk) out.pets = f.petsOk ? ['any_pet'] : [...f.pets];
  if (f.perPersonMax != null) out.per_person_max = f.perPersonMax;
  if (f.moveInBy) out.move_in_by = f.moveInBy;
  if (f.subwayLines.length) out.subway_lines = [...f.subwayLines];
  if (f.maxWalkToSubwayMin != null) out.max_walk_min = f.maxWalkToSubwayMin;
  if (f.buildingAge.length) out.building_age = [...f.buildingAge];
  if (f.keyword) out.keyword = f.keyword;
  if (f.leaseKind === 'sublet') out.sublets_only = true;
  if (f.leaseKind === 'lease') out.lease_kind = 'lease';
  if (f.leaseLengths.length) out.lease_lengths = [...f.leaseLengths];
  if (f.roomTypes.length) out.room_types = [...f.roomTypes];
  if (f.hostType !== 'any') out.host_type = f.hostType;
  if (f.minHostRating != null) out.min_host_rating = f.minHostRating;
  const must = mustHaveAmenities(f).filter((id) => PLACES_AMENITY_IDS.includes(id));
  const nice = niceToHaveAmenities(f).filter((id) => PLACES_AMENITY_IDS.includes(id));
  if (must.length) out.must_amenities = amenityKeyGroups(must);
  if (nice.length) out.nice_amenities = amenityKeyGroups(nice);
  if (f.sort !== 'newest') out.sort = f.sort;
  return out;
}

export interface PlacesQueryOptions {
  limit?: number;
  offset?: number;
  excludeHostId?: string | null;
}

export function buildSearchPlacesArgs(f: PlacesFilterState | unknown, opts: PlacesQueryOptions = {}) {
  const limit = Math.max(1, Math.min(Math.floor(opts.limit ?? 50), 200));
  const offset = Math.max(0, Math.floor(opts.offset ?? 0));
  return {
    p_filters: buildPlacesRpcFilters(f),
    p_limit: limit,
    p_offset: offset,
    p_exclude_host: opts.excludeHostId ?? null,
  };
}

export function buildCountPlacesArgs(f: PlacesFilterState | unknown, opts: PlacesQueryOptions = {}) {
  return {
    p_filters: buildPlacesRpcFilters(f),
    p_exclude_host: opts.excludeHostId ?? null,
  };
}
