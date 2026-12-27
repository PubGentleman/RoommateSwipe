/**
 * Rhome Pi Smart Pricing engine (CTO-124, Dec 25 2026). Pure, deterministic, $0 AI cost.
 *
 * Suggests an optimal monthly rent range (low / recommended / high) for a host's room or listing from REAL comparable
 * active Rhome listings: same room type, weighted by exact neighborhood match > same borough, plus objective amenity
 * overlap. With thin beta inventory (0-1 same-area comps) it falls back transparently to labeled NYC borough /
 * room-type reference ranges and says so. It never invents comparable listings or counts.
 *
 * Honesty: compCount is always the number of real comparable listings actually used.
 * Fair Housing: only logistics (neighborhood, borough, room type, objective amenities, transit score) are read, and
 * every line of copy passes piSafeText(). No demographics, no neighborhood "vibe"/"safety", no occupant attributes.
 * NY law: the security deposit note never suggests more than one month's rent.
 */
import { piSafeText } from '../services/piDailyFeedModel';
import { NEIGHBORHOODS } from './locationData';
import { RENT_MIN, RENT_MAX, NY_DEPOSIT_CAP_NOTE } from './money';

export type SmartPricingRoomType = 'private_room' | 'shared_room' | 'entire_place';
export type SmartPricingBorough = 'Manhattan' | 'Brooklyn' | 'Queens' | 'Bronx' | 'Staten Island';
export type SmartPricingConfidence = 'high' | 'medium' | 'low' | 'baseline';
export type SmartPricingBasis = 'neighborhood_comps' | 'borough_comps' | 'nyc_reference';

export const NYC_REFERENCE_DISCLOSURE =
  'Based on NYC reference ranges — live local comps will refine this as beta listings grow';

export const SMART_PRICING_HIGH_MIN_COMPS = 5;
export const SMART_PRICING_MEDIUM_MIN_COMPS = 2;

export interface SmartPricingSubject {
  /** Listing being edited, excluded from its own comps. */
  listingId?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  borough?: string | null;
  zip?: string | null;
  roomType?: string | null;
  amenities?: readonly string[] | null;
  bedrooms?: number | string | null;
  /** Open rooms the rent field covers (room listings). The rent field is the total for these rooms when > 1. */
  openRooms?: number | null;
  transitScore?: number | null;
}

/** A row from public.listings (snake_case) or an app Property (camelCase). Only logistics fields are read. */
export interface SmartPricingCompRow {
  id?: string | null;
  rent?: number | string | null;
  price?: number | string | null;
  neighborhood?: string | null;
  city?: string | null;
  borough?: string | null;
  zip_code?: string | null;
  zipCode?: string | null;
  room_type?: string | null;
  roomType?: string | null;
  amenities?: readonly string[] | null;
  bedrooms?: number | string | null;
  rooms_available?: number | string | null;
  open_rooms_count?: number | string | null;
  rooms_from_rent?: number | string | null;
  transit_score?: number | string | null;
  is_active?: boolean | null;
  is_paused?: boolean | null;
  is_rented?: boolean | null;
  is_archived?: boolean | null;
  auto_hidden?: boolean | null;
  hidden_by_account_deletion?: boolean | null;
}

export interface SmartPricingResult {
  low: number;
  recommended: number;
  high: number;
  /** Real comparable active listings used for the suggestion. Never estimated. */
  compCount: number;
  /** Real same-neighborhood comps (subset of compCount). */
  neighborhoodCompCount: number;
  /** Real same-borough comps outside the neighborhood (subset of compCount). */
  boroughCompCount: number;
  confidence: SmartPricingConfidence;
  basis: SmartPricingBasis;
  /** How many rooms the suggested rent covers (1 unless the rent field is a total for several open rooms). */
  roomsCovered: number;
  roomType: SmartPricingRoomType;
  borough: SmartPricingBorough | null;
  neighborhood: string | null;
  headline: string;
  confidenceLabel: string;
  explanation: string[];
  disclosure: string | null;
  depositNote: string;
  /** Max security deposit Pi mentions: never more than one month of the recommended rent. */
  maxDeposit: number;
  applyLabel: string;
  /** Value the one-tap Apply button writes into the rent input. */
  applyRent: number;
}

// ---------------------------------------------------------------------------------------------------------------
// Normalizers
// ---------------------------------------------------------------------------------------------------------------

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export function normalizeRoomType(v: unknown): SmartPricingRoomType {
  const s = String(v ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (s === 'shared_room' || s === 'shared') return 'shared_room';
  if (s === 'room' || s === 'private' || s === 'private_room') return 'private_room';
  return 'entire_place';
}

export const roomTypeLabel = (t: SmartPricingRoomType) =>
  t === 'private_room' ? 'private room' : t === 'shared_room' ? 'shared room' : 'entire place';

const normName = (v: unknown) =>
  String(v ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const NEIGHBORHOOD_ALIASES: Record<string, string> = {
  'bedford stuyvesant': 'bed stuy',
  bedstuy: 'bed stuy',
  'bed stuy': 'bed stuy',
  'hells kitchen': 'hells kitchen',
  clinton: 'hells kitchen',
  'downtown bk': 'downtown brooklyn',
  dumbo: 'dumbo',
  'long island city': 'long island city',
  lic: 'long island city',
};

/** Canonical neighborhood key. Exact-name match only: "Harlem" never equals "East Harlem". */
export function neighborhoodKey(v: unknown): string | null {
  const n = normName(v);
  if (!n) return null;
  return NEIGHBORHOOD_ALIASES[n] ?? n;
}

const BOROUGHS: SmartPricingBorough[] = ['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island'];

function boroughFromText(v: unknown): SmartPricingBorough | null {
  const n = normName(v);
  if (!n) return null;
  if (n === 'manhattan' || n === 'new york county') return 'Manhattan';
  if (n === 'brooklyn' || n === 'kings county') return 'Brooklyn';
  if (n === 'queens' || n === 'queens county') return 'Queens';
  if (n === 'bronx' || n === 'the bronx' || n === 'bronx county') return 'Bronx';
  if (n === 'staten island' || n === 'richmond county') return 'Staten Island';
  return null;
}

export function boroughFromZip(zip: unknown): SmartPricingBorough | null {
  const z = String(zip ?? '').trim().slice(0, 5);
  if (!/^[0-9]{5}$/.test(z)) return null;
  const n = parseInt(z, 10);
  if (n >= 10001 && n <= 10299) return 'Manhattan';
  if (n >= 10301 && n <= 10314) return 'Staten Island';
  if (n >= 10451 && n <= 10475) return 'Bronx';
  if (n === 11004 || n === 11005 || (n >= 11101 && n <= 11120) || (n >= 11351 && n <= 11499) || (n >= 11690 && n <= 11697)) return 'Queens';
  if (n >= 11201 && n <= 11256) return 'Brooklyn';
  return null;
}

const NEIGHBORHOOD_BOROUGH: Map<string, SmartPricingBorough> = (() => {
  const m = new Map<string, SmartPricingBorough>();
  for (const [name, n] of Object.entries(NEIGHBORHOODS)) {
    const b = boroughFromText(n.borough);
    const k = neighborhoodKey(name);
    if (b && k && !m.has(k)) m.set(k, b);
  }
  return m;
})();

/** Borough from an explicit borough, the ZIP, the city (hosts often store the borough as city), then the neighborhood. */
export function resolveBorough(x: { borough?: string | null; zip?: string | null; city?: string | null; neighborhood?: string | null }): SmartPricingBorough | null {
  return (
    boroughFromText(x.borough) ??
    boroughFromZip(x.zip) ??
    boroughFromText(x.city) ??
    (neighborhoodKey(x.neighborhood) ? NEIGHBORHOOD_BOROUGH.get(neighborhoodKey(x.neighborhood)!) ?? null : null)
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Objective amenities
// ---------------------------------------------------------------------------------------------------------------

type AmenityKey = 'in_unit_laundry' | 'building_laundry' | 'elevator' | 'ac' | 'dishwasher' | 'private_bath' | 'utilities' | 'doorman' | 'gym' | 'outdoor';

const AMENITY_PATTERNS: Array<[AmenityKey, RegExp, string]> = [
  ['in_unit_laundry', /(in[ _-]?unit[ _-]?(laundry|washer)|washer[ _/-]?dryer in unit|washer and dryer in unit)/i, 'in-unit laundry'],
  ['building_laundry', /(in[ _-]?building[ _-]?laundry|laundry[ _-]?(room|on floor|on[ _-]?site)|building laundry|shared laundry)/i, 'building laundry'],
  ['elevator', /elevator/i, 'an elevator'],
  ['ac', /(^|[^a-z])(ac|a\/c)([^a-z]|$)|air[ _-]?condition|central air/i, 'air conditioning'],
  ['dishwasher', /dishwasher/i, 'a dishwasher'],
  ['private_bath', /(private|en[ _-]?suite)[ _-]?(bath|bathroom)/i, 'a private bathroom'],
  ['utilities', /(utilities|all utilities|heat|hot water|electric|gas|water)[ _-]?included|utilities_included|heat_included|hot_water_included/i, 'utilities included'],
  ['doorman', /doorman|concierge/i, 'a doorman'],
  ['gym', /gym|fitness/i, 'a gym'],
  ['outdoor', /balcony|terrace|rooftop|roof deck|patio|backyard|yard/i, 'outdoor space'],
];

/** Relative rent value of each objective amenity (fraction). Small, capped in total. */
const AMENITY_VALUE: Record<AmenityKey, number> = {
  in_unit_laundry: 0.04,
  building_laundry: 0.015,
  elevator: 0.03,
  ac: 0.025,
  dishwasher: 0.02,
  private_bath: 0.06,
  utilities: 0.07,
  doorman: 0.03,
  gym: 0.015,
  outdoor: 0.02,
};

export const MAX_AMENITY_ADJUSTMENT = 0.12;

function amenitySet(list: readonly string[] | null | undefined): Set<AmenityKey> {
  const out = new Set<AmenityKey>();
  for (const a of list ?? []) {
    if (typeof a !== 'string') continue;
    for (const [k, re] of AMENITY_PATTERNS) if (re.test(a)) out.add(k);
  }
  return out;
}

const amenityLabel = (k: AmenityKey) => AMENITY_PATTERNS.find((p) => p[0] === k)![2];

function amenityValue(set: Set<AmenityKey>, transitScore: number | null): number {
  let v = 0;
  for (const k of set) v += AMENITY_VALUE[k];
  if (transitScore != null && transitScore >= 70) v += 0.02;
  return v;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const roundTo = (v: number, step: number) => Math.round(v / step) * step;
export const usd = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

// ---------------------------------------------------------------------------------------------------------------
// NYC reference ranges (monthly, per room for room listings, per unit for entire places)
// ---------------------------------------------------------------------------------------------------------------

type Range = { low: number; recommended: number; high: number };

/**
 * Labeled reference ranges used ONLY when there are fewer than 2 real same-area comps. These are planning ranges for
 * the beta, not live market statistics, and the UI always discloses that.
 */
export const NYC_REFERENCE_RANGES: Record<SmartPricingBorough | 'NYC', Record<SmartPricingRoomType, Range>> = {
  Manhattan: {
    private_room: { low: 1400, recommended: 1800, high: 2300 },
    shared_room: { low: 900, recommended: 1150, high: 1400 },
    entire_place: { low: 2800, recommended: 3800, high: 5200 },
  },
  Brooklyn: {
    private_room: { low: 1100, recommended: 1450, high: 1850 },
    shared_room: { low: 750, recommended: 950, high: 1200 },
    entire_place: { low: 2300, recommended: 3100, high: 4200 },
  },
  Queens: {
    private_room: { low: 1000, recommended: 1300, high: 1650 },
    shared_room: { low: 700, recommended: 900, high: 1100 },
    entire_place: { low: 2100, recommended: 2700, high: 3600 },
  },
  Bronx: {
    private_room: { low: 850, recommended: 1100, high: 1400 },
    shared_room: { low: 650, recommended: 800, high: 1000 },
    entire_place: { low: 1800, recommended: 2300, high: 3000 },
  },
  'Staten Island': {
    private_room: { low: 850, recommended: 1050, high: 1350 },
    shared_room: { low: 600, recommended: 775, high: 950 },
    entire_place: { low: 1700, recommended: 2200, high: 2900 },
  },
  NYC: {
    private_room: { low: 1000, recommended: 1400, high: 1900 },
    shared_room: { low: 700, recommended: 900, high: 1200 },
    entire_place: { low: 2100, recommended: 2900, high: 4200 },
  },
};

/** Entire-place reference ranges scale with bedrooms (the table is for a typical 1-bedroom). */
function bedroomFactor(bedrooms: number | null): number {
  if (bedrooms == null) return 1;
  if (bedrooms <= 0) return 0.85; // studio
  if (bedrooms === 1) return 1;
  if (bedrooms === 2) return 1.35;
  if (bedrooms === 3) return 1.7;
  return 2.0;
}

// ---------------------------------------------------------------------------------------------------------------
// Comps
// ---------------------------------------------------------------------------------------------------------------

interface NormalizedComp {
  id: string | null;
  perUnitRent: number;
  neighborhoodKey: string | null;
  borough: SmartPricingBorough | null;
  amenities: Set<AmenityKey>;
  transitScore: number | null;
  bedrooms: number | null;
}

function isLiveComp(r: SmartPricingCompRow): boolean {
  if (r.is_active === false) return false;
  if (r.is_paused === true || r.is_rented === true || r.is_archived === true) return false;
  if (r.auto_hidden === true || r.hidden_by_account_deletion === true) return false;
  return true;
}

/** Monthly rent for one room (room listings) or the unit (entire places). */
export function compPerUnitRent(r: SmartPricingCompRow, type: SmartPricingRoomType): number | null {
  const rent = num(r.rent) ?? num(r.price);
  if (type === 'entire_place') return rent != null && rent > 0 ? rent : null;
  const fromRoom = num(r.rooms_from_rent);
  if (fromRoom != null && fromRoom > 0) return fromRoom;
  if (rent == null || rent <= 0) return null;
  const open = num(r.open_rooms_count) ?? num(r.rooms_available);
  if (open != null && open > 1) return rent / open;
  return rent;
}

function normalizeComp(r: SmartPricingCompRow, type: SmartPricingRoomType): NormalizedComp | null {
  if (!isLiveComp(r)) return null;
  if (normalizeRoomType(r.room_type ?? r.roomType) !== type) return null;
  const perUnitRent = compPerUnitRent(r, type);
  if (perUnitRent == null || perUnitRent < RENT_MIN / 2 || perUnitRent > RENT_MAX) return null;
  return {
    id: r.id ?? null,
    perUnitRent,
    neighborhoodKey: neighborhoodKey(r.neighborhood),
    borough: resolveBorough({ borough: r.borough, zip: r.zip_code ?? r.zipCode, city: r.city, neighborhood: r.neighborhood }),
    amenities: amenitySet(r.amenities),
    transitScore: num(r.transit_score),
    bedrooms: num(r.bedrooms),
  };
}

function weightedQuantile(items: Array<{ v: number; w: number }>, q: number): number {
  const sorted = [...items].sort((a, b) => a.v - b.v);
  const total = sorted.reduce((s, x) => s + x.w, 0);
  if (!sorted.length || total <= 0) return 0;
  const target = q * total;
  let acc = 0;
  for (const x of sorted) {
    acc += x.w;
    if (acc >= target - 1e-9) return x.v;
  }
  return sorted[sorted.length - 1].v;
}

function jaccard(a: Set<AmenityKey>, b: Set<AmenityKey>): number {
  if (!a.size && !b.size) return 1;
  let inter = 0;
  for (const k of a) if (b.has(k)) inter++;
  const union = a.size + b.size - inter;
  return union ? inter / union : 1;
}

const safeLines = (lines: Array<string | null | undefined>) =>
  lines.map((l) => piSafeText(l)).filter((l): l is string => !!l);

// ---------------------------------------------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------------------------------------------

export function suggestSmartPrice(subject: SmartPricingSubject, comps: readonly SmartPricingCompRow[] | null | undefined): SmartPricingResult {
  const roomType = normalizeRoomType(subject.roomType);
  const subjNeighborhoodKey = neighborhoodKey(subject.neighborhood);
  const neighborhood = subject.neighborhood && String(subject.neighborhood).trim() ? String(subject.neighborhood).trim() : null;
  const borough = resolveBorough({ borough: subject.borough, zip: subject.zip, city: subject.city, neighborhood: subject.neighborhood });
  const subjAmenities = amenitySet(subject.amenities);
  const subjTransit = num(subject.transitScore);
  const bedrooms = num(subject.bedrooms);
  const openRooms = num(subject.openRooms);
  const roomsCovered = roomType !== 'entire_place' && openRooms != null && openRooms > 1 ? Math.round(openRooms) : 1;

  const seen = new Set<string>();
  const pool: Array<NormalizedComp & { area: 'neighborhood' | 'borough' }> = [];
  for (const row of comps ?? []) {
    if (!row) continue;
    if (subject.listingId && row.id && row.id === subject.listingId) continue;
    if (row.id) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
    }
    const c = normalizeComp(row, roomType);
    if (!c) continue;
    const sameNeighborhood = !!subjNeighborhoodKey && c.neighborhoodKey === subjNeighborhoodKey;
    const sameBorough = !!borough && c.borough === borough;
    if (sameNeighborhood) pool.push({ ...c, area: 'neighborhood' });
    else if (sameBorough) pool.push({ ...c, area: 'borough' });
  }

  // Outlier clamping: drop comps far from the pool median (e.g. a data-entry typo) when there are enough comps.
  let used = pool;
  let outliersRemoved = 0;
  if (pool.length >= 4) {
    const med = weightedQuantile(pool.map((c) => ({ v: c.perUnitRent, w: 1 })), 0.5);
    used = pool.filter((c) => c.perUnitRent >= med * 0.4 && c.perUnitRent <= med * 2.5);
    if (used.length < SMART_PRICING_MEDIUM_MIN_COMPS) used = pool;
    outliersRemoved = pool.length - used.length;
  }

  const compCount = used.length;
  const neighborhoodCompCount = used.filter((c) => c.area === 'neighborhood').length;
  const boroughCompCount = compCount - neighborhoodCompCount;

  let confidence: SmartPricingConfidence;
  let basis: SmartPricingBasis;
  let perUnit: Range;
  const explanation: Array<string | null> = [];
  let disclosure: string | null = null;
  const typeLabel = roomTypeLabel(roomType);
  const areaLabel = neighborhood ?? borough ?? 'NYC';

  if (compCount >= SMART_PRICING_MEDIUM_MIN_COMPS) {
    confidence = compCount >= SMART_PRICING_HIGH_MIN_COMPS ? 'high' : 'medium';
    basis = neighborhoodCompCount > 0 && neighborhoodCompCount >= boroughCompCount ? 'neighborhood_comps' : 'borough_comps';
    const weighted = used.map((c) => {
      const areaW = c.area === 'neighborhood' ? 1 : 0.55;
      const amenW = 0.8 + 0.4 * jaccard(subjAmenities, c.amenities);
      return { c, w: areaW * amenW };
    });
    const q = (p: number) => weightedQuantile(weighted.map((x) => ({ v: x.c.perUnitRent, w: x.w })), p);
    let low = q(0.25);
    let rec = q(0.5);
    let high = q(0.75);

    // Amenity adjustment: subject vs the weighted average amenity value of the comps, capped at ±12%.
    const totalW = weighted.reduce((s, x) => s + x.w, 0);
    const compAmenAvg = totalW > 0 ? weighted.reduce((s, x) => s + x.w * amenityValue(x.c.amenities, x.c.transitScore), 0) / totalW : 0;
    const adj = clamp(amenityValue(subjAmenities, subjTransit) - compAmenAvg, -MAX_AMENITY_ADJUSTMENT, MAX_AMENITY_ADJUSTMENT);
    low *= 1 + adj;
    rec *= 1 + adj;
    high *= 1 + adj;

    // Keep a usable spread even when comps cluster tightly.
    if (high - low < rec * 0.08) {
      low = Math.min(low, rec * 0.94);
      high = Math.max(high, rec * 1.06);
    }
    perUnit = { low, recommended: rec, high };

    const where = neighborhoodCompCount > 0
      ? (boroughCompCount > 0
        ? `${neighborhoodCompCount} in ${neighborhood} and ${boroughCompCount} elsewhere in ${borough ?? 'the same borough'}`
        : `in ${neighborhood}`)
      : `in ${borough ?? 'the same borough'}${neighborhood ? ` (none listed in ${neighborhood} yet)` : ''}`;
    explanation.push(`Based on ${compCount} comparable active ${typeLabel} ${compCount === 1 ? 'listing' : 'listings'} on Rhome ${where}.`);
    if (neighborhoodCompCount > 0 && boroughCompCount > 0) explanation.push(`Listings in ${neighborhood} count more than listings elsewhere in the borough.`);
    if (Math.abs(adj) >= 0.01) {
      const picked = [...subjAmenities].map(amenityLabel);
      explanation.push(`Adjusted ${adj > 0 ? 'up' : 'down'} ${Math.round(Math.abs(adj) * 100)}% for the amenities on your listing${picked.length ? ` (${picked.join(', ')})` : ''} compared with those listings.`);
    } else if (subjAmenities.size) {
      explanation.push('Your amenities are close to those of the comparable listings, so no amenity adjustment was needed.');
    }
    if (outliersRemoved > 0) explanation.push(`${outliersRemoved} listing${outliersRemoved === 1 ? '' : 's'} priced far outside the rest ${outliersRemoved === 1 ? 'was' : 'were'} left out.`);
  } else {
    confidence = compCount === 1 ? 'low' : 'baseline';
    basis = 'nyc_reference';
    const ref = NYC_REFERENCE_RANGES[borough ?? 'NYC'][roomType];
    const bf = roomType === 'entire_place' ? bedroomFactor(bedrooms) : 1;
    // Reference adjustment: amenities the host selected add a small, capped premium over the reference midpoint.
    const adj = clamp(amenityValue(subjAmenities, subjTransit) * 0.5, 0, MAX_AMENITY_ADJUSTMENT);
    perUnit = {
      low: ref.low * bf * (1 + adj * 0.5),
      recommended: ref.recommended * bf * (1 + adj),
      high: ref.high * bf * (1 + adj),
    };
    disclosure = NYC_REFERENCE_DISCLOSURE;
    const refWhere = borough ? `${borough}` : 'NYC';
    if (compCount === 1) {
      const only = used[0];
      const onlyWhere = only.area === 'neighborhood' && neighborhood ? neighborhood : (borough ?? 'the same borough');
      explanation.push(`Only 1 comparable active ${typeLabel} listing on Rhome in ${onlyWhere} so far (listed at ${usd(only.perUnitRent)}/mo${roomType !== 'entire_place' ? ' per room' : ''}), which isn't enough to set a range.`);
    } else {
      explanation.push(`No comparable active ${typeLabel} listings on Rhome in ${areaLabel}${neighborhood && borough ? ` or ${borough}` : ''} yet.`);
    }
    const article = /^[aeiou]/i.test(typeLabel) ? 'an' : 'a';
    explanation.push(`This range uses Rhome's ${refWhere} reference range for ${article} ${typeLabel}${roomType === 'entire_place' && bedrooms != null ? ` (${bedrooms <= 0 ? 'studio' : bedrooms + ' bedroom'})` : ''}.`);
    if (adj >= 0.01) explanation.push(`Raised slightly for the amenities you selected (${[...subjAmenities].map(amenityLabel).join(', ')}).`);
  }

  if (roomsCovered > 1) explanation.push(`Your rent field is the total for ${roomsCovered} open rooms, so the range is the per-room suggestion multiplied by ${roomsCovered}.`);
  explanation.push('Only location, room type, and objective amenities are used. You decide the final rent.');

  const finish = (v: number) => clamp(roundTo(v * roomsCovered, 25), RENT_MIN, RENT_MAX);
  let low = finish(perUnit.low);
  let recommended = finish(perUnit.recommended);
  let high = finish(perUnit.high);
  recommended = clamp(recommended, low, high);
  if (low > recommended) low = recommended;
  if (high < recommended) high = recommended;

  const confidenceLabel =
    confidence === 'high' ? `High confidence · ${compCount} local comps`
      : confidence === 'medium' ? `Medium confidence · ${compCount} local comps`
        : confidence === 'low' ? 'Low confidence · 1 local comp'
          : 'Reference range · 0 local comps';

  const maxDeposit = recommended; // one month of the recommended rent, never more
  const depositNote = `If you ask for a security deposit, NY law caps it at one month's rent (${usd(maxDeposit)} at the recommended rent).`;

  const explanationSafe = safeLines(explanation);
  return {
    low,
    recommended,
    high,
    compCount,
    neighborhoodCompCount,
    boroughCompCount,
    confidence,
    basis,
    roomsCovered,
    roomType,
    borough,
    neighborhood,
    headline: `${usd(low)} – ${usd(high)}/mo`,
    confidenceLabel: piSafeText(confidenceLabel) ?? 'Reference range',
    explanation: explanationSafe,
    disclosure: disclosure ? piSafeText(disclosure) : null,
    depositNote: piSafeText(depositNote) ?? NY_DEPOSIT_CAP_NOTE,
    maxDeposit,
    applyLabel: `Apply ${usd(recommended)}/mo`,
    applyRent: recommended,
  };
}

/**
 * One-tap Apply: returns the rent to put in the host's rent input. It only returns a number; it never saves,
 * publishes, or changes listing status. Returns null when the rent field is computed from per-room prices.
 */
export function smartPricingRentToApply(result: Pick<SmartPricingResult, 'applyRent'> | null | undefined, opts: { rentEditable?: boolean } = {}): number | null {
  if (!result || opts.rentEditable === false) return null;
  const n = Math.round(Number(result.applyRent));
  if (!Number.isFinite(n) || n < RENT_MIN || n > RENT_MAX) return null;
  return n;
}

export { BOROUGHS as SMART_PRICING_BOROUGHS };

// ---------------------------------------------------------------------------------------------------------------
// CTO-147 (Dec 26 2026): Smart Pricing comparable-listing helper.
//
// Uses ONLY real Rhome listings: active listings plus historical rented/filled listings. No reference ranges, no
// amenity adjustments, no invented numbers. Hierarchy: same neighborhood + room type (>= 3 comps) -> same borough +
// room type (>= 2 comps) -> explicit insufficient_data. Low / median / high are the 25th / 50th / 75th percentiles of
// the real comp rents, rounded to the nearest $25.
// ---------------------------------------------------------------------------------------------------------------

export const COMPARABLE_NEIGHBORHOOD_MIN_COMPS = 3;
export const COMPARABLE_MIN_COMPS = 2;
export const COMPARABLE_INSUFFICIENT_MESSAGE = 'Not enough comparable listings in this area yet to suggest a price';

export type ComparableCompRow = SmartPricingCompRow & {
  title?: string | null;
  rented_date?: string | null;
  status?: string | null;
  available?: boolean | null;
};

export interface ComparablePricingSubject extends SmartPricingSubject {
  /** Rent the host has typed (the rent field value, a total when the field covers several open rooms). */
  enteredPrice?: number | string | null;
}

export type MarketPosition = 'below_market' | 'competitive' | 'above_market';
export type ComparableScope = 'neighborhood' | 'borough';

export interface ComparablePricingBase {
  compCount: number;
  activeCompCount: number;
  historicalFilledCount: number;
  scope: ComparableScope | null;
  scopeLabel: string | null;
  roomType: SmartPricingRoomType;
  roomTypeLabel: string;
  roomsCovered: number;
  streetEasyUrl: string;
}

export interface ComparablePricingOk extends ComparablePricingBase {
  status: 'ok';
  scope: ComparableScope;
  scopeLabel: string;
  suggestedLow: number;
  suggestedMedian: number;
  suggestedHigh: number;
  marketPosition: MarketPosition | null;
  /** Whole percent the entered price is below / above the median (0 when competitive or no price). */
  percentVsMedian: number | null;
  explanation: string;
  /** One-tap "Use $X/mo" value: the median. Prefill only. */
  useRent: number;
}

export interface ComparablePricingInsufficient extends ComparablePricingBase {
  status: 'insufficient_data';
  suggestedLow: null;
  suggestedMedian: null;
  suggestedHigh: null;
  marketPosition: null;
  percentVsMedian: null;
  explanation: string;
  useRent: null;
}

export type ComparablePricingResult = ComparablePricingOk | ComparablePricingInsufficient;

const TEST_TITLE = /\[\s*test\s*\]/i;
const DRAFT_OR_REJECTED_STATUS = /^(draft|deleted|rejected|removed|archived|pending|pending_review|declined)$/i;

/** "[TEST]" listings (title) are never comps. */
export function isTestListing(r: ComparableCompRow): boolean {
  return TEST_TITLE.test(String(r.title ?? ''));
}

/**
 * 'active' for a live listing, 'filled' for a historical rented/filled listing, null when the row must not be a comp
 * (draft, paused, archived/deleted, auto-hidden/rejected, hidden by account deletion, [TEST]).
 */
export function comparableCompKind(r: ComparableCompRow): 'active' | 'filled' | null {
  if (!r) return null;
  if (isTestListing(r)) return null;
  if (r.status && DRAFT_OR_REJECTED_STATUS.test(String(r.status).trim())) return null;
  if (r.is_archived === true || r.auto_hidden === true) return null;
  if (r.hidden_by_account_deletion != null && r.hidden_by_account_deletion !== (false as unknown)) return null;
  const filled = r.is_rented === true || !!r.rented_date || /^(rented|filled|leased)$/i.test(String(r.status ?? '').trim());
  if (filled) return 'filled';
  if (r.is_active !== true) return null; // drafts / unpublished
  if (r.is_paused === true) return null;
  if (r.available === false) return null;
  return 'active';
}

/** Linear-interpolated percentile of an ascending-sorted list. */
export function percentileOf(sortedAsc: readonly number[], p: number): number {
  if (!sortedAsc.length) return NaN;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = (sortedAsc.length - 1) * Math.min(1, Math.max(0, p));
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * (idx - lo);
}

export const roundTo25 = (v: number) => Math.round(v / 25) * 25;

const pluralRoomLabel = (t: SmartPricingRoomType, n: number) => {
  const one = roomTypeLabel(t);
  if (n === 1) return one;
  return t === 'entire_place' ? 'entire places' : one + 's';
};

/** StreetEasy area slug: lowercase, hyphens, non-alphanumerics stripped. */
export function streetEasyAreaSlug(v: unknown): string | null {
  const s = String(v ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || null;
}

/**
 * External StreetEasy rentals search link (reference only; Rhome never scrapes StreetEasy).
 * Neighborhood first, then borough, then "nyc". Adds /beds:<n> only when bedrooms >= 1.
 */
export function buildStreetEasyCompsUrl(input: { neighborhood?: string | null; borough?: string | null; bedrooms?: number | string | null }): string {
  const area = streetEasyAreaSlug(input?.neighborhood) ?? streetEasyAreaSlug(input?.borough) ?? 'nyc';
  const beds = num(input?.bedrooms);
  const base = 'https://streeteasy.com/for-rent/' + area;
  return beds != null && beds >= 1 ? base + '/beds:' + Math.floor(beds) : base;
}

interface ComparableNorm {
  id: string | null;
  perUnitRent: number;
  kind: 'active' | 'filled';
  neighborhoodKey: string | null;
  borough: SmartPricingBorough | null;
  bedrooms: number | null;
}

function normalizeComparable(r: ComparableCompRow, type: SmartPricingRoomType): ComparableNorm | null {
  const kind = comparableCompKind(r);
  if (!kind) return null;
  if (normalizeRoomType(r.room_type ?? r.roomType) !== type) return null;
  const raw = num(r.rent) ?? num(r.price);
  if (raw == null || raw <= 0) return null; // invalid / zero price
  const perUnitRent = compPerUnitRent(r, type);
  if (perUnitRent == null || perUnitRent <= 0 || perUnitRent > RENT_MAX) return null;
  return {
    id: r.id ?? null,
    perUnitRent,
    kind,
    neighborhoodKey: neighborhoodKey(r.neighborhood),
    borough: resolveBorough({ borough: r.borough, zip: r.zip_code ?? r.zipCode, city: r.city, neighborhood: r.neighborhood }),
    bedrooms: num(r.bedrooms),
  };
}

const bedroomsNearby = (a: number | null, b: number | null) => a == null || b == null || Math.abs(a - b) <= 1;

export function computeComparablePricing(
  subject: ComparablePricingSubject,
  comps: readonly ComparableCompRow[] | null | undefined,
): ComparablePricingResult {
  const roomType = normalizeRoomType(subject.roomType);
  const typeLabel = roomTypeLabel(roomType);
  const subjNKey = neighborhoodKey(subject.neighborhood);
  const neighborhood = subject.neighborhood && String(subject.neighborhood).trim() ? String(subject.neighborhood).trim() : null;
  const borough = resolveBorough({ borough: subject.borough, zip: subject.zip, city: subject.city, neighborhood: subject.neighborhood });
  const bedrooms = num(subject.bedrooms);
  const openRooms = num(subject.openRooms);
  const roomsCovered = roomType !== 'entire_place' && openRooms != null && openRooms > 1 ? Math.round(openRooms) : 1;
  const streetEasyUrl = buildStreetEasyCompsUrl({ neighborhood, borough, bedrooms });

  const seen = new Set<string>();
  const all: ComparableNorm[] = [];
  for (const row of comps ?? []) {
    if (!row) continue;
    if (subject.listingId && row.id && row.id === subject.listingId) continue;
    if (row.id) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
    }
    const c = normalizeComparable(row, roomType);
    if (c) all.push(c);
  }

  const inNeighborhood = subjNKey ? all.filter((c) => c.neighborhoodKey === subjNKey) : [];
  const inBorough = borough ? all.filter((c) => c.borough === borough || (!!subjNKey && c.neighborhoodKey === subjNKey)) : inNeighborhood;

  // Entire places: prefer matching / nearby bedroom counts when that still leaves enough real comps.
  const byBeds = (list: ComparableNorm[]) =>
    roomType === 'entire_place' && bedrooms != null ? list.filter((c) => bedroomsNearby(c.bedrooms, bedrooms)) : list;

  let used: ComparableNorm[] = [];
  let scope: ComparableScope | null = null;
  let scopeLabel: string | null = null;
  const nBeds = byBeds(inNeighborhood);
  if (neighborhood && nBeds.length >= COMPARABLE_NEIGHBORHOOD_MIN_COMPS) {
    used = nBeds;
    scope = 'neighborhood';
    scopeLabel = neighborhood;
  } else {
    const bBeds = byBeds(inBorough);
    const bPool = bBeds.length >= COMPARABLE_MIN_COMPS ? bBeds : inBorough;
    if (bPool.length >= COMPARABLE_MIN_COMPS) {
      used = bPool;
      const allInNeighborhood = !!neighborhood && bPool.every((c) => c.neighborhoodKey === subjNKey);
      if (allInNeighborhood) {
        scope = 'neighborhood';
        scopeLabel = neighborhood;
      } else {
        scope = 'borough';
        scopeLabel = borough;
      }
    }
  }

  const activeCompCount = used.filter((c) => c.kind === 'active').length;
  const historicalFilledCount = used.filter((c) => c.kind === 'filled').length;
  const compCount = used.length;

  if (!scope || !scopeLabel || compCount < COMPARABLE_MIN_COMPS) {
    const found = borough ? inBorough : inNeighborhood;
    return {
      status: 'insufficient_data',
      compCount: found.length,
      activeCompCount: found.filter((c) => c.kind === 'active').length,
      historicalFilledCount: found.filter((c) => c.kind === 'filled').length,
      scope: null,
      scopeLabel: null,
      roomType,
      roomTypeLabel: typeLabel,
      roomsCovered,
      streetEasyUrl,
      suggestedLow: null,
      suggestedMedian: null,
      suggestedHigh: null,
      marketPosition: null,
      percentVsMedian: null,
      explanation: COMPARABLE_INSUFFICIENT_MESSAGE,
      useRent: null,
    };
  }

  const prices = used.map((c) => c.perUnitRent).sort((a, b) => a - b);
  const scale = (v: number) => clamp(roundTo25(v * roomsCovered), RENT_MIN, RENT_MAX);
  let suggestedLow = scale(percentileOf(prices, 0.25));
  const suggestedMedian = scale(percentileOf(prices, 0.5));
  let suggestedHigh = scale(percentileOf(prices, 0.75));
  if (suggestedLow > suggestedMedian) suggestedLow = suggestedMedian;
  if (suggestedHigh < suggestedMedian) suggestedHigh = suggestedMedian;

  const plural = pluralRoomLabel(roomType, compCount);
  const filledNote = historicalFilledCount > 0 ? ` (including ${historicalFilledCount} recently filled)` : '';
  const basis = `Based on ${compCount} similar ${plural} in ${scopeLabel}${filledNote} (${usd(suggestedLow)}–${usd(suggestedHigh)}/mo)`;

  const entered = num(subject.enteredPrice);
  let marketPosition: MarketPosition | null = null;
  let percentVsMedian: number | null = null;
  let explanation: string;
  if (entered == null || entered <= 0) {
    explanation = `${basis}. The typical rent is ${usd(suggestedMedian)}/mo.`;
  } else if (entered < suggestedLow) {
    marketPosition = 'below_market';
    percentVsMedian = suggestedMedian > 0 ? Math.round(((suggestedMedian - entered) / suggestedMedian) * 100) : 0;
    explanation = `${basis}. Your price is ${percentVsMedian}% below similar ${pluralRoomLabel(roomType, 2)} in ${scopeLabel}, which can bring inquiries faster but may leave rent on the table.`;
  } else if (entered > suggestedHigh) {
    marketPosition = 'above_market';
    percentVsMedian = suggestedMedian > 0 ? Math.round(((entered - suggestedMedian) / suggestedMedian) * 100) : 0;
    explanation = `${basis}. Your price is ${percentVsMedian}% above similar ${pluralRoomLabel(roomType, 2)} in ${scopeLabel}, which can slow down inquiries.`;
  } else {
    marketPosition = 'competitive';
    percentVsMedian = 0;
    explanation = `${basis}. Your price of ${usd(entered)} is right in line with the market.`;
  }
  if (roomsCovered > 1) explanation += ` The range is for all ${roomsCovered} open rooms, matching your rent field.`;

  const safe = (s: string) => piSafeText(s);
  const explanationSafe = safe(explanation) ?? `Based on ${compCount} similar ${plural} on Rhome (${usd(suggestedLow)}–${usd(suggestedHigh)}/mo).`;

  return {
    status: 'ok',
    compCount,
    activeCompCount,
    historicalFilledCount,
    scope,
    scopeLabel: safe(scopeLabel) ?? (scope === 'borough' ? 'your borough' : 'your neighborhood'),
    roomType,
    roomTypeLabel: typeLabel,
    roomsCovered,
    streetEasyUrl,
    suggestedLow,
    suggestedMedian,
    suggestedHigh,
    marketPosition,
    percentVsMedian,
    explanation: explanationSafe,
    useRent: suggestedMedian,
  };
}

/** One-tap "Use $X/mo": returns the median to prefill, or null. Never saves or publishes. */
export function comparableRentToUse(result: ComparablePricingResult | null | undefined, opts: { rentEditable?: boolean } = {}): number | null {
  if (!result || result.status !== 'ok' || opts.rentEditable === false) return null;
  const n = Math.round(Number(result.useRent));
  if (!Number.isFinite(n) || n < RENT_MIN || n > RENT_MAX) return null;
  return n;
}

export const MARKET_POSITION_LABEL: Record<MarketPosition, string> = {
  below_market: 'Below market',
  competitive: 'Competitive',
  above_market: 'Above market',
};
