/**
 * Places filters: applied-filter chips and zero-results hints (data only; Designer styles them).
 * Chip labels follow Designer's 08-filters feed mocks:
 *   "Williamsburg, Bed-Stuy +1", "$1,200 – $2,200", "Pets OK", "Elevator · Must", "Dishwasher · Nice", "L train".
 */
import { getPlacesAmenity } from './amenityCatalog';
import {
  mustHaveAmenities,
  niceToHaveAmenities,
  sanitizePlacesFilters,
  type PlacesFilterState,
} from './model';

export interface PlacesFilterChip {
  key: string;
  label: string;
  kind: 'default' | 'must' | 'nice';
  /** Returns the state with this chip's filter removed. */
  clear: (s: PlacesFilterState) => PlacesFilterState;
}

const SHORT_HOODS: Record<string, string> = { 'Bedford-Stuyvesant': 'Bed-Stuy', 'Bed-Stuy': 'Bed-Stuy' };
const money = (n: number) => '$' + n.toLocaleString('en-US');

export function neighborhoodsChipLabel(hoods: string[]): string {
  const short = hoods.map((h) => SHORT_HOODS[h] ?? h);
  if (short.length <= 2) return short.join(', ');
  return short.slice(0, 2).join(', ') + ' +' + (short.length - 2);
}

export function priceChipLabel(s: PlacesFilterState): string | null {
  const suffix = s.priceMode === 'per_person' ? ' per person' : '';
  if (s.priceMin != null && s.priceMax != null) return money(s.priceMin) + ' – ' + money(s.priceMax) + suffix;
  if (s.priceMin != null) return money(s.priceMin) + '+' + suffix;
  if (s.priceMax != null) return 'Up to ' + money(s.priceMax) + suffix;
  return null;
}

const ROOM_LABEL: Record<string, string> = { room: 'Private room', shared_room: 'Shared room', entire: 'Whole apartment' };
const LEASE_LABEL: Record<string, string> = { month_to_month: 'Month-to-month', '6_months': '6 months', '12_months': '12 months', '24_months': '24 months' };

function moveInLabel(isoDate: string, today: string): string {
  if (isoDate <= today) return 'Available now';
  const d = new Date(isoDate + 'T00:00:00');
  return 'By ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function placesFilterChips(raw: PlacesFilterState, today: string = new Date().toISOString().slice(0, 10)): PlacesFilterChip[] {
  const s = sanitizePlacesFilters(raw);
  const chips: PlacesFilterChip[] = [];
  const set = (patch: Partial<PlacesFilterState>) => (cur: PlacesFilterState) => sanitizePlacesFilters({ ...cur, ...patch });
  if (s.neighborhoods.length) chips.push({ key: 'neighborhoods', label: neighborhoodsChipLabel(s.neighborhoods), kind: 'default', clear: set({ neighborhoods: [] }) });
  const price = priceChipLabel(s);
  if (price) chips.push({ key: 'price', label: price, kind: 'default', clear: set({ priceMin: null, priceMax: null, priceMode: 'total' }) });
  if (s.perPersonMax != null) chips.push({ key: 'perPersonMax', label: 'Up to ' + money(s.perPersonMax) + ' per person', kind: 'default', clear: set({ perPersonMax: null }) });
  if (s.beds.length) chips.push({ key: 'beds', label: s.beds.map((b) => (b === 0 ? 'Studio' : b >= 4 ? '4+ beds' : b + (b === 1 ? ' bed' : ' beds'))).join(', '), kind: 'default', clear: set({ beds: [] }) });
  if (s.bathsMin != null) chips.push({ key: 'baths', label: s.bathsMin + '+ baths', kind: 'default', clear: set({ bathsMin: null }) });
  if (s.petsOk || s.pets.length) {
    const label = s.petsOk ? 'Pets OK' : s.pets.map((p) => (p === 'dogs' ? 'Dogs OK' : 'Cats OK')).join(', ');
    chips.push({ key: 'pets', label, kind: 'default', clear: set({ pets: [], petsOk: false }) });
  }
  if (s.roomTypes.length) chips.push({ key: 'roomTypes', label: s.roomTypes.map((t) => ROOM_LABEL[t]).join(', '), kind: 'default', clear: set({ roomTypes: [] }) });
  if (s.moveInBy) chips.push({ key: 'moveIn', label: moveInLabel(s.moveInBy, today), kind: 'default', clear: set({ moveInBy: null }) });
  if (s.subwayLines.length) chips.push({ key: 'lines', label: s.subwayLines.join(', ') + ' train', kind: 'default', clear: set({ subwayLines: [], maxWalkToSubwayMin: null }) });
  if (s.maxWalkToSubwayMin != null) chips.push({ key: 'walk', label: s.maxWalkToSubwayMin + ' min walk to subway', kind: 'default', clear: set({ maxWalkToSubwayMin: null }) });
  if (s.commuteMaxMin != null) chips.push({ key: 'commute', label: 'Under ' + s.commuteMaxMin + ' min commute', kind: 'default', clear: set({ commuteMaxMin: null }) });
  if (s.leaseKind !== 'any') chips.push({ key: 'leaseKind', label: s.leaseKind === 'sublet' ? 'Sublet' : 'Lease', kind: 'default', clear: set({ leaseKind: 'any', subletsOnly: false }) });
  if (s.leaseLengths.length) chips.push({ key: 'leaseLengths', label: s.leaseLengths.map((t) => LEASE_LABEL[t] ?? t).join(', '), kind: 'default', clear: set({ leaseLengths: [] }) });
  if (s.buildingAge.length) chips.push({ key: 'buildingAge', label: s.buildingAge.map((b) => (b === 'prewar' ? 'Prewar' : 'New building')).join(', '), kind: 'default', clear: set({ buildingAge: [] }) });
  if (s.keyword) chips.push({ key: 'keyword', label: '“' + s.keyword + '”', kind: 'default', clear: set({ keyword: '' }) });
  if (s.hostType !== 'any') chips.push({ key: 'hostType', label: s.hostType.charAt(0).toUpperCase() + s.hostType.slice(1) + ' host', kind: 'default', clear: set({ hostType: 'any' }) });
  if (s.minHostRating != null) chips.push({ key: 'minHostRating', label: s.minHostRating + '+ host rating', kind: 'default', clear: set({ minHostRating: null }) });
  for (const id of mustHaveAmenities(s)) chips.push({ key: 'must:' + id, label: (getPlacesAmenity(id)?.label ?? id) + ' · Must', kind: 'must', clear: (cur) => ({ ...cur, amenities: Object.fromEntries(Object.entries(cur.amenities).filter(([k]) => k !== id)) }) });
  for (const id of niceToHaveAmenities(s)) chips.push({ key: 'nice:' + id, label: (getPlacesAmenity(id)?.label ?? id) + ' · Nice', kind: 'nice', clear: (cur) => ({ ...cur, amenities: Object.fromEntries(Object.entries(cur.amenities).filter(([k]) => k !== id)) }) });
  return chips;
}

/** Card hint under a listing: "Has 2 of your nice-to-haves" (null when none or no nice-to-haves chosen). */
export function niceToHaveHint(niceCount: number, chosenNiceCount: number): string | null {
  if (!chosenNiceCount || niceCount <= 0) return null;
  return 'Has ' + niceCount + ' of your nice-to-have' + (chosenNiceCount === 1 ? '' : 's');
}

/** "Filters · 6" pill label. */
export function filtersPillLabel(activeCount: number, base = 'Filters'): string {
  return activeCount > 0 ? base + ' · ' + activeCount : base;
}
