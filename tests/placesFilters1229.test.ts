import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PLACES_FILTERS,
  countActivePlacesFilters,
  cycleAmenity,
  isProtectedFilterKey,
  keywordHasProtectedTrait,
  resetPlacesFilters,
  sanitizePlacesFilters,
  setAmenityImportance,
} from '../utils/placesFilters/model';
import { DESIGNER_AMENITY_ORDER, PLACES_FILTER_AMENITIES, listingHasPlacesAmenity, normalizeAmenityKey } from '../utils/placesFilters/amenityCatalog';
import {
  applyPlacesFiltersClient,
  countPlacesClient,
  listingMatchesPlacesFilters,
  listingPerPersonRent,
  type PlacesListingRow,
} from '../utils/placesFilters/matcher';
import { buildCountPlacesArgs, buildPlacesRpcFilters, buildSearchPlacesArgs } from '../utils/placesFilters/query';
import {
  hasPlacesFilterParams,
  parsePlacesFiltersFromSearch,
  placesFiltersToParams,
  writePlacesFiltersToSearch,
} from '../utils/placesFilters/url';
import { isMissingRpcError, showPlacesLabel } from '../services/placesFilterService';

const today = new Date();
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plusDays = (n: number) => { const d = new Date(today); d.setDate(d.getDate() + n); return iso(d); };

const A: PlacesListingRow = {
  id: 'a', title: 'Sunny loft', description: 'Bright Williamsburg loft', rent: 3000, bedrooms: 2, bathrooms: 1,
  city: 'Brooklyn', neighborhood: 'Williamsburg', room_type: 'entire', listing_type: 'entire_apartment',
  amenities: ['elevator', 'Dishwasher', 'no_fee'], available_date: iso(today), property_type: 'lease', pet_policy: 'cats_and_dogs',
  transit_info: { stops: [{ name: 'Bedford Av', type: 'subway', lines: ['L'], walkMinutes: 4 }] },
  host_type: 'individual', year_built: 1920, created_at: '2026-12-01T00:00:00Z',
};
const B: PlacesListingRow = {
  id: 'b', title: 'Room near park', description: 'Quiet room', rent: 1200, bedrooms: 1, bathrooms: 1,
  city: 'Queens', neighborhood: 'Astoria', room_type: 'room', listing_type: 'room',
  amenities: ['gym'], available_date: plusDays(60), property_type: 'sublet', pet_policy: 'no_pets',
  transit_info: { stops: [{ name: 'Astoria Blvd', type: 'subway', lines: ['N', 'W'], walkMinutes: 7 }] },
  host_type: 'agent', year_built: 2018, created_at: '2026-12-03T00:00:00Z',
};
const C: PlacesListingRow = {
  id: 'c', title: 'Studio with parking', description: 'Cozy studio', rent: 2200, bedrooms: 0, bathrooms: 1,
  city: 'Brooklyn', neighborhood: 'Williamsburg', room_type: 'entire', listing_type: 'entire_apartment',
  amenities: ['central_ac'], available_date: plusDays(10), property_type: 'lease', pet_policy: 'cats_only', parking_type: 'garage',
  host_type: 'landlord', created_at: '2026-12-02T00:00:00Z',
};
const ALL = [A, B, C];
const ids = (rows: PlacesListingRow[]) => rows.map((r) => r.id).sort();
const f = (patch: Record<string, unknown>) => sanitizePlacesFilters(patch);
const match = (patch: Record<string, unknown>) => ids(ALL.filter((l) => listingMatchesPlacesFilters(l, f(patch))));

describe('amenity catalog', () => {
  it('covers every requested amenity', () => {
    const idsAll = PLACES_FILTER_AMENITIES.map((a) => a.id);
    for (const id of ['washer_dryer_in_unit', 'dishwasher', 'central_ac', 'fireplace', 'private_outdoor_space', 'views',
      'doorman', 'elevator', 'live_in_super', 'concierge', 'gym', 'pool', 'laundry_in_building', 'roof_deck', 'bike_room',
      'storage', 'package_room', 'parking', 'media_room', 'smoke_free', 'wheelchair_access']) {
      expect(idsAll).toContain(id);
    }
    expect(PLACES_FILTER_AMENITIES.filter((a) => a.group === 'unit')).toHaveLength(9);
    expect(PLACES_FILTER_AMENITIES.filter((a) => a.group === 'building')).toHaveLength(15);
  });
  it('normalizes legacy labels and ids', () => {
    expect(normalizeAmenityKey('Dishwasher')).toBe('dishwasher');
    expect(normalizeAmenityKey('In-unit laundry')).toBe('in_unit_laundry');
    expect(normalizeAmenityKey('Roof Deck')).toBe('rooftop');
    expect(normalizeAmenityKey('Central Air')).toBe('central_ac');
  });
  it('does not treat generic AC as central AC', () => {
    expect(listingHasPlacesAmenity({ amenities: ['air_conditioning'] }, 'central_ac')).toBe(false);
    expect(listingHasPlacesAmenity({ amenities: ['AC'] }, 'central_ac')).toBe(false);
  });
  it('private outdoor space matches balcony or patio; parking matches parking_type', () => {
    expect(listingHasPlacesAmenity({ amenities: ['balcony'] }, 'private_outdoor_space')).toBe(true);
    expect(listingHasPlacesAmenity({ amenities: [], parking_type: 'garage' }, 'parking')).toBe(true);
    expect(listingHasPlacesAmenity({ amenities: [], parking_type: 'none' }, 'parking')).toBe(false);
  });
});

describe('filter model', () => {
  it('defaults have zero active filters', () => {
    expect(countActivePlacesFilters(resetPlacesFilters())).toBe(0);
    expect(DEFAULT_PLACES_FILTERS.sort).toBe('newest');
  });
  it('sanitizes invalid values and swaps inverted prices', () => {
    const s = sanitizePlacesFilters({ priceMin: 3000, priceMax: 1000, beds: [0, 2, 9, 'x'], bathsMin: -1, moveInBy: '2026-02-30', subwayLines: ['l', 'PATH', 'Q train'], pets: ['dogs', 'iguanas'] });
    expect(s.priceMin).toBe(1000);
    expect(s.priceMax).toBe(3000);
    expect(s.beds).toEqual([0, 2]);
    expect(s.bathsMin).toBeNull();
    expect(s.moveInBy).toBeNull();
    expect(s.subwayLines).toEqual(['L', 'Q']);
    expect(s.pets).toEqual(['dogs']);
  });
  it('counts each dimension once and each amenity once; sort never counts', () => {
    const s = f({ neighborhoods: ['Astoria'], priceMin: 1000, priceMode: 'per_person', beds: [0, 1], amenities: { elevator: 'must', gym: 'nice' }, sort: 'price_low' });
    expect(countActivePlacesFilters(s)).toBe(5);
    expect(countActivePlacesFilters(f({ priceMode: 'per_person' }))).toBe(0);
  });
  it('cycles amenity off -> must -> nice -> off and ignores unknown ids', () => {
    let s = resetPlacesFilters();
    s = cycleAmenity(s, 'elevator'); expect(s.amenities.elevator).toBe('must');
    s = cycleAmenity(s, 'elevator'); expect(s.amenities.elevator).toBe('nice');
    s = cycleAmenity(s, 'elevator'); expect(s.amenities.elevator).toBeUndefined();
    expect(cycleAmenity(s, 'gender').amenities).toEqual({});
    expect(setAmenityImportance(s, 'pool', 'nice').amenities.pool).toBe('nice');
  });
  it('reset clears everything', () => {
    expect(resetPlacesFilters()).toEqual(sanitizePlacesFilters({}));
  });
});

describe('Fair Housing', () => {
  it('drops protected-trait keys from any input', () => {
    for (const k of ['gender', 'preferred_tenant_gender', 'race', 'religion', 'age', 'familial_status', 'children', 'sexualOrientation', 'national_origin', 'disability']) {
      expect(isProtectedFilterKey(k)).toBe(true);
    }
    const s: any = sanitizePlacesFilters({ gender: 'female', familialStatus: 'kids', age: 30, petsOk: true });
    expect(Object.keys(s).some((k) => isProtectedFilterKey(k))).toBe(false);
    expect(s.petsOk).toBe(true);
  });
  it('ignores keywords that name protected traits', () => {
    expect(keywordHasProtectedTrait('female roommate')).toBe(true);
    expect(keywordHasProtectedTrait('no kids')).toBe(true);
    expect(keywordHasProtectedTrait('sunny loft')).toBe(false);
    expect(sanitizePlacesFilters({ keyword: 'women only' }).keyword).toBe('');
    expect(sanitizePlacesFilters({ keyword: 'sunny' }).keyword).toBe('sunny');
  });
  it('model has no protected fields', () => {
    const keys = Object.keys(DEFAULT_PLACES_FILTERS);
    expect(keys.filter(isProtectedFilterKey)).toEqual([]);
  });
  it('never emits protected keys to the RPC or URL', () => {
    const s: any = { ...f({ petsOk: true }), gender: 'female', age: 25 };
    expect(JSON.stringify(buildPlacesRpcFilters(s))).not.toMatch(/gender|age/);
    expect(JSON.stringify(placesFiltersToParams(s))).not.toMatch(/gender|age/);
    expect(writePlacesFiltersToSearch('?gender=female&q=soho', f({}))).toBe('?q=soho');
  });
});

describe('client matcher (parity with pg test fixtures)', () => {
  it('matches the same counts as the SQL test', () => {
    expect(match({})).toEqual(['a', 'b', 'c']);
    expect(match({ neighborhoods: ['williamsburg'] })).toEqual(['a', 'c']);
    expect(match({ neighborhoods: ['Brooklyn'] })).toEqual(['a', 'c']);
    expect(match({ priceMax: 2200 })).toEqual(['b', 'c']);
    expect(match({ priceMax: 1500, priceMode: 'per_person' })).toEqual(['a', 'b']);
    expect(match({ beds: [0] })).toEqual(['c']);
    expect(match({ beds: [0, 2] })).toEqual(['a', 'c']);
    expect(match({ bathsMin: 2 })).toEqual([]);
    expect(match({ pets: ['dogs'] })).toEqual(['a']);
    expect(match({ pets: ['cats'] })).toEqual(['a', 'c']);
    expect(match({ moveInBy: plusDays(30) })).toEqual(['a', 'c']);
    expect(match({ subwayLines: ['L'] })).toEqual(['a']);
    expect(match({ subwayLines: ['W'] })).toEqual(['b']);
    expect(match({ subwayLines: ['L'], maxWalkToSubwayMin: 3 })).toEqual([]);
    expect(match({ buildingAge: ['prewar'] })).toEqual(['a']);
    expect(match({ buildingAge: ['new'] })).toEqual(['b']);
    expect(match({ keyword: 'STUDIO' })).toEqual(['c']);
    expect(match({ keyword: 'quiet room' })).toEqual(['b']);
    expect(match({ keyword: '%' })).toEqual([]);
    // No fee and By owner were dropped by Errol: ignored even if present in old state.
    expect(match({ noFee: true } as any)).toEqual(['a', 'b', 'c']);
    expect(match({ byOwner: true } as any)).toEqual(['a', 'b', 'c']);
    expect(match({ subletsOnly: true })).toEqual(['b']);
    expect(match({ roomTypes: ['room'] })).toEqual(['b']);
    expect(match({ amenities: { elevator: 'must' } })).toEqual(['a']);
    expect(match({ amenities: { dishwasher: 'must' } })).toEqual(['a']);
    expect(match({ amenities: { parking: 'must' } })).toEqual(['c']);
    expect(match({ amenities: { elevator: 'must', gym: 'must' } })).toEqual([]);
    expect(match({ amenities: { gym: 'nice' } })).toEqual(['a', 'b', 'c']);
  });
  it('per-person rent: rooms as listed, whole units divided by bedrooms, studio = 1', () => {
    expect(listingPerPersonRent(A)).toBe(1500);
    expect(listingPerPersonRent(B)).toBe(1200);
    expect(listingPerPersonRent(C)).toBe(2200);
  });
  it('keyword searches title, description and address, not neighborhood', () => {
    expect(ids([{ ...A, address: '12 Berry St' } as any].filter((l) => listingMatchesPlacesFilters(l, f({ keyword: 'berry' }))))).toEqual(['a']);
    expect(match({ keyword: 'astoria' })).toEqual([]);
  });
  it('nice-to-have boosts sort only', () => {
    const sorted = applyPlacesFiltersClient(ALL, f({ amenities: { gym: 'nice' } }));
    expect(sorted[0].id).toBe('b');
    expect(sorted).toHaveLength(3);
    const newest = applyPlacesFiltersClient(ALL, f({}));
    expect(newest.map((r) => r.id)).toEqual(['b', 'c', 'a']);
    const low = applyPlacesFiltersClient(ALL, f({ sort: 'price_low' }));
    expect(low.map((r) => r.id)).toEqual(['b', 'c', 'a']);
  });
  it('counts', () => {
    expect(countPlacesClient(ALL, f({ petsOk: true }))).toBe(2);
  });
});

describe('query builder', () => {
  it('emits only set filters with stored amenity keys', () => {
    expect(buildPlacesRpcFilters(f({}))).toEqual({});
    const q = buildPlacesRpcFilters(f({
      neighborhoods: ['Astoria'], priceMin: 1000, priceMax: 2000, priceMode: 'per_person', beds: [0, 4], bathsMin: 1.5,
      pets: ['cats'], moveInBy: '2027-02-01', subwayLines: ['L'], maxWalkToSubwayMin: 10, buildingAge: ['new'],
      keyword: 'loft', subletsOnly: true, roomTypes: ['entire'],
      amenities: { washer_dryer_in_unit: 'must', parking: 'must', roof_deck: 'nice' }, sort: 'price_high',
    }));
    expect(q).toEqual({
      neighborhoods: ['Astoria'], price_min: 1000, price_max: 2000, price_mode: 'per_person', beds: [0, 4], baths_min: 1.5,
      pets: ['cats'], move_in_by: '2027-02-01', subway_lines: ['L'], max_walk_min: 10, building_age: ['new'],
      keyword: 'loft', sublets_only: true, room_types: ['entire'],
      must_amenities: [['in_unit_laundry'], ['parking', '__parking_type__']], nice_amenities: [['rooftop']], sort: 'price_high',
    });
  });
  it('omits per-person mode when no price bound is set; a walk limit alone is sent', () => {
    expect(buildPlacesRpcFilters(f({ priceMode: 'per_person' }))).toEqual({});
    expect(buildPlacesRpcFilters(f({ maxWalkToSubwayMin: 5 }))).toEqual({ max_walk_min: 5 });
  });
  it('builds rpc args with clamped paging', () => {
    expect(buildSearchPlacesArgs(f({ petsOk: true }), { limit: 999, offset: -3, excludeHostId: 'h' })).toEqual({ p_filters: { pets: ['any_pet'] }, p_limit: 200, p_offset: 0, p_exclude_host: 'h' });
    expect(buildCountPlacesArgs(f({}))).toEqual({ p_filters: {}, p_exclude_host: null });
  });
  it('detects a missing RPC for the fallback', () => {
    expect(isMissingRpcError({ code: 'PGRST202' })).toBe(true);
    expect(isMissingRpcError({ code: '42883' })).toBe(true);
    expect(isMissingRpcError({ code: '42501', message: 'permission denied' })).toBe(false);
  });
  it('labels the live count', () => {
    expect(showPlacesLabel(12)).toBe('Show 12 places');
    expect(showPlacesLabel(1)).toBe('Show 1 place');
    expect(showPlacesLabel(0)).toBe('Show 0 places');
    expect(showPlacesLabel(null)).toBe('Show places');
  });
});

describe('Designer 08-filters controls', () => {
  it('Pets OK matches any listing that allows dogs or cats', () => {
    expect(match({ petsOk: true })).toEqual(['a', 'c']);
  });
  it('separate per-person cap', () => {
    expect(match({ perPersonMax: 1500 })).toEqual(['a', 'b']);
    expect(buildPlacesRpcFilters(f({ perPersonMax: 1500 }))).toEqual({ per_person_max: 1500 });
  });
  it('lease or sublet', () => {
    expect(match({ leaseKind: 'lease' })).toEqual(['a', 'c']);
    expect(match({ leaseKind: 'sublet' })).toEqual(['b']);
    expect(f({ subletsOnly: true }).leaseKind).toBe('sublet');
    expect(buildPlacesRpcFilters(f({ leaseKind: 'lease' }))).toEqual({ lease_kind: 'lease' });
  });
  it('lease length: listings without lease info pass', () => {
    expect(match({ leaseLengths: ['6_months'] })).toEqual(['a', 'b', 'c']);
    expect(ids([A, { ...B, lease_term: '12_months' } as any].filter((l) => listingMatchesPlacesFilters(l, f({ leaseLengths: ['6_months'] }))))).toEqual(['a']);
  });
  it('walk to subway without a selected line', () => {
    expect(match({ maxWalkToSubwayMin: 5 })).toEqual(['a']);
    expect(match({ maxWalkToSubwayMin: 10 })).toEqual(['a', 'b']);
  });
  it('commute uses the caller-provided minutes and never excludes unknown', () => {
    const rows = ALL.filter((l) => listingMatchesPlacesFilters(l, f({ commuteMaxMin: 30 }), { commuteMinOf: (x) => (x.id === 'a' ? 50 : null) }));
    expect(ids(rows)).toEqual(['b', 'c']);
    expect(match({ commuteMaxMin: 30 })).toEqual(['a', 'b', 'c']);
  });
  it('Designer amenity order has 19 rows and air conditioning maps to stored AC', () => {
    expect(DESIGNER_AMENITY_ORDER).toHaveLength(19);
    for (const h of ['fireplace', 'views', 'central_ac', 'concierge', 'media_room']) expect(DESIGNER_AMENITY_ORDER).not.toContain(h);
    expect(listingHasPlacesAmenity({ amenities: ['AC'] }, 'air_conditioning')).toBe(true);
  });
});

describe('URL params (Designer spec names)', () => {
  const full = f({
    neighborhoods: ['Williamsburg', 'Astoria'], priceMin: 1200, priceMax: 3000, beds: [2],
    bathsMin: 1.5, pets: ['dogs'], moveInBy: '2027-03-01', subwayLines: ['L', 'G'], maxWalkToSubwayMin: 10,
    keyword: 'loft', roomTypes: ['room'],
    amenities: { elevator: 'must', gym: 'nice' }, sort: 'price_low',
    petsOk: true, perPersonMax: 1800, leaseKind: 'lease', leaseLengths: ['12_months'], commuteMaxMin: 45,
    hostType: 'landlord', minHostRating: 4,
  });
  it('round trips every filter with spec param names', () => {
    const search = writePlacesFiltersToSearch('', full);
    expect(parsePlacesFiltersFromSearch(search)).toEqual(full);
    const p = new URLSearchParams(search);
    expect(p.get('beds')).toBe('2');
    expect(p.get('minPrice')).toBe('1200');
    expect(p.get('petFriendly')).toBe('1');
    expect(p.get('maxPerPerson')).toBe('1800');
    expect(p.get('transitLines')).toBe('L,G');
    expect(p.get('amenities')).toBe('elevator');
    expect(p.get('niceAmenities')).toBe('gym');
    expect(p.get('sortBy')).toBe('price_asc');
    expect(p.get('kw')).toBe('loft');
  });
  it('beds are single-select in the Designer UI', () => {
    expect(parsePlacesFiltersFromSearch('?beds=studio,2,4').beds).toHaveLength(1);
    expect(parsePlacesFiltersFromSearch('?beds=studio').beds).toEqual([0]);
  });
  it('availableNow=1 means move in by today', () => {
    const s = parsePlacesFiltersFromSearch('?availableNow=1', '2026-12-29');
    expect(s.moveInBy).toBe('2026-12-29');
    expect(new URLSearchParams(writePlacesFiltersToSearch('', f({ moveInBy: '2026-12-01' }), '2026-12-29')).get('availableNow')).toBe('1');
  });
  it('dropped No fee / By owner and hidden building age params are ignored and cleaned', () => {
    const s: any = parsePlacesFiltersFromSearch('?noFee=1&byOwner=1&buildingAge=prewar');
    expect(s.noFee).toBeUndefined();
    expect(s.byOwner).toBeUndefined();
    expect(s.buildingAge).toEqual([]);
    expect(hasPlacesFilterParams('?noFee=1&byOwner=1')).toBe(false);
    const next = writePlacesFiltersToSearch('?q=soho&noFee=1&byOwner=1&buildingAge=prewar&must=gym', f({ petsOk: true }));
    const p = new URLSearchParams(next);
    expect(p.get('q')).toBe('soho');
    for (const k of ['noFee', 'byOwner', 'buildingAge']) expect(p.get(k)).toBeNull();
    expect(p.get('petFriendly')).toBe('1');
  });
  it('default filters produce no params', () => {
    expect(writePlacesFiltersToSearch('', resetPlacesFilters())).toBe('');
    expect(hasPlacesFilterParams('?q=soho')).toBe(false);
    expect(hasPlacesFilterParams('?beds=studio')).toBe(true);
  });
  it('accepts studio and 4+ tokens and drops junk', () => {
    const s = parsePlacesFiltersFromSearch('?beds=studio,4%2B,abc,7&pets=dogs,snakes&moveInDateEnd=tomorrow');
    expect(s.beds).toEqual([0]);
    expect(s.pets).toEqual(['dogs']);
    expect(s.moveInBy).toBeNull();
  });
});

describe('dropped filters', () => {
  it('model has no No fee or By owner fields', () => {
    const keys = Object.keys(DEFAULT_PLACES_FILTERS);
    expect(keys).not.toContain('noFee');
    expect(keys).not.toContain('byOwner');
  });
});
