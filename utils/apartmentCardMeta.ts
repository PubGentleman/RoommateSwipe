/**
 * Shared pure helpers for Rhome's v2 apartment/property cards across mobile web, desktop web,
 * native iOS, and native Android. Every tag/badge derives truthfully from real listing fields —
 * never fabricated or guessed.
 */
import { Platform, Share } from 'react-native';

export interface ApartmentCardMetaInput {
  // Pricing & split
  monthlyRent?: number | null;
  rent?: number | null;
  price?: number | null;
  bedrooms?: number | null;
  bedroomsNum?: number | null;
  roomType?: string | null;
  roomTypeRaw?: string | null;
  listingType?: string | null;
  perRoomPrice?: boolean | null;

  // Upfront cost
  noFee?: boolean | null;
  no_fee?: boolean | null;
  brokerFee?: number | null;
  broker_fee?: number | null;
  depositMode?: 'none' | 'required' | 'amount' | string | null;
  deposit_mode?: string | null;
  securityDeposit?: number | null;
  security_deposit?: number | null;

  // Freshness
  createdAt?: string | Date | null;
  created_at?: string | Date | null;

  // Dealbreakers
  amenities?: unknown[] | null;
  amenityIds?: unknown[] | null;
  privateBath?: boolean | null;
  private_bath?: boolean | null;
  privateBathroom?: boolean | null;
  petsAllowed?: boolean | null;
  pets_allowed?: boolean | null;
  petPolicy?: string | null;
  pet_policy?: string | null;
  rooms?: Array<{ private_bath?: boolean | null; privateBath?: boolean | null }> | null;
}

export type DealbreakerKey =
  | 'in_unit_laundry'
  | 'building_laundry'
  | 'pets'
  | 'private_bath'
  | 'doorman'
  | 'elevator';

export interface DealbreakerSpec {
  key: DealbreakerKey;
  label: string;
  /** Feather icon name (valid across web, iOS, Android). */
  icon: string;
  /** Lowercase fact-chip labels that represent the same concept, for deduplication. */
  factAliases: string[];
}

export interface UpfrontCostParts {
  noFee: boolean;
  depositLabel: string | null;
  label: string | null;
}

export interface PerPersonSplit {
  perPerson: number;
  bedrooms: number;
  label: string;
}

const normToken = (v: unknown): string =>
  String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

function positiveNumber(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) return null;
  return v;
}

function collectAmenityTokens(input: ApartmentCardMetaInput): Set<string> {
  const set = new Set<string>();
  for (const a of [...(input.amenityIds || []), ...(input.amenities || [])]) {
    const t = normToken(a);
    if (t) set.add(t);
  }
  return set;
}

/**
 * Truthfully format the upfront cost tag from real listing fields.
 * Returns null if no upfront cost signal is present (never guesses).
 */
export function getUpfrontCostParts(input: ApartmentCardMetaInput): UpfrontCostParts {
  const tokens = collectAmenityTokens(input);
  const brokerFee = input.brokerFee ?? input.broker_fee;
  const noFee =
    input.noFee === true ||
    input.no_fee === true ||
    (typeof brokerFee === 'number' && Number.isFinite(brokerFee) && brokerFee === 0) ||
    tokens.has('no_fee') ||
    tokens.has('no_broker_fee');

  const depositMode = String(input.depositMode ?? input.deposit_mode ?? '').trim().toLowerCase();
  const depositAmt = positiveNumber(input.securityDeposit ?? input.security_deposit);
  const rentAmt = positiveNumber(input.monthlyRent ?? input.rent ?? input.price);

  let depositLabel: string | null = null;
  if (depositMode === 'none') {
    depositLabel = 'No deposit';
  } else if (depositAmt != null) {
    if (rentAmt != null && Math.abs(depositAmt - rentAmt) <= 1) {
      depositLabel = '1st + 1 mo deposit';
    } else {
      depositLabel = `1st + $${Math.round(depositAmt).toLocaleString('en-US')} dep.`;
    }
  } else if (depositMode === 'required') {
    depositLabel = '1st + Deposit';
  }

  let label: string | null = null;
  if (noFee && depositLabel) {
    label = `No Fee · ${depositLabel}`;
  } else if (noFee) {
    label = 'No Fee';
  } else if (depositLabel) {
    label = depositLabel;
  }

  return { noFee, depositLabel, label };
}

export function formatUpfrontCostTag(input: ApartmentCardMetaInput): string | null {
  return getUpfrontCostParts(input).label;
}

/**
 * Format listing freshness from created_at (e.g. "New today", "Listed 1d ago", "Listed 2w ago").
 * Returns null when created_at is missing or invalid.
 */
export function formatFreshnessBadge(
  createdAt: string | Date | null | undefined,
  now: Date = new Date()
): string | null {
  if (!createdAt) return null;
  const d = createdAt instanceof Date ? createdAt : new Date(createdAt);
  if (Number.isNaN(d.getTime())) return null;

  const diffMs = now.getTime() - d.getTime();
  if (diffMs < 0) {
    // Minor clock skew within 24h -> treat as New today; otherwise invalid future date
    return Math.abs(diffMs) <= 24 * 60 * 60 * 1000 ? 'New today' : null;
  }
  const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  if (days === 0) return 'New today';
  if (days < 7) return `Listed ${days}d ago`;
  if (days < 30) return `Listed ${Math.floor(days / 7)}w ago`;
  if (days < 365) return `Listed ${Math.floor(days / 30)}mo ago`;
  return `Listed ${Math.floor(days / 365)}y ago`;
}

const PETS_OK_POLICIES = new Set([
  'allowed',
  'cats_only',
  'dogs_only',
  'small_pets',
  'pet_friendly',
  'pets_allowed',
  'yes',
]);

/**
 * Extract up to `max` high-signal dealbreaker specs from real listing fields/amenities.
 */
export function extractDealbreakers(input: ApartmentCardMetaInput, max = 3): DealbreakerSpec[] {
  if (max <= 0) return [];
  const tokens = collectAmenityTokens(input);
  const out: DealbreakerSpec[] = [];
  const push = (spec: DealbreakerSpec) => {
    if (out.length < max && !out.some((x) => x.key === spec.key)) out.push(spec);
  };

  // 1. Laundry (prefer in-unit over in-building)
  if (
    tokens.has('in_unit_laundry') ||
    tokens.has('in_unit_washer_dryer') ||
    tokens.has('washer_dryer') ||
    tokens.has('washer_in_unit')
  ) {
    push({
      key: 'in_unit_laundry',
      label: 'In-unit laundry',
      icon: 'wind',
      factAliases: ['laundry', 'in-unit laundry', 'in unit laundry', 'in_unit_laundry'],
    });
  } else if (
    tokens.has('in_building_laundry') ||
    tokens.has('building_laundry') ||
    tokens.has('laundry_in_building') ||
    tokens.has('laundry_in_bldg') ||
    tokens.has('shared_laundry') ||
    tokens.has('laundry')
  ) {
    push({
      key: 'building_laundry',
      label: 'Laundry in bldg',
      icon: 'wind',
      factAliases: ['laundry', 'laundry in bldg', 'in-building laundry', 'in_building_laundry'],
    });
  }

  // 2. Pets allowed
  const policy = normToken(input.petPolicy ?? input.pet_policy);
  const petsOk =
    input.petsAllowed === true ||
    input.pets_allowed === true ||
    tokens.has('pet_friendly') ||
    tokens.has('pets_allowed') ||
    tokens.has('pets_ok') ||
    tokens.has('cats_allowed') ||
    tokens.has('dogs_allowed') ||
    PETS_OK_POLICIES.has(policy);
  if (petsOk) {
    push({
      key: 'pets',
      label: 'Pets OK',
      icon: 'heart',
      factAliases: ['pet friendly', 'pets ok', 'pets allowed', 'pet_friendly'],
    });
  }

  // 3. Private bath
  const hasRoomPrivateBath = Array.isArray(input.rooms)
    ? input.rooms.some((r) => r?.private_bath === true || r?.privateBath === true)
    : false;
  const privateBath =
    input.privateBath === true ||
    input.private_bath === true ||
    input.privateBathroom === true ||
    hasRoomPrivateBath ||
    tokens.has('private_bath') ||
    tokens.has('private_bathroom') ||
    tokens.has('ensuite') ||
    tokens.has('en_suite') ||
    tokens.has('en_suite_bath');
  if (privateBath) {
    push({
      key: 'private_bath',
      label: 'Private bath',
      icon: 'droplet',
      factAliases: ['private bath', 'private bathroom', 'private_bath'],
    });
  }

  // 4. Doorman / Elevator
  if (tokens.has('doorman')) {
    push({
      key: 'doorman',
      label: 'Doorman',
      icon: 'shield',
      factAliases: ['doorman'],
    });
  }
  if (tokens.has('elevator')) {
    push({
      key: 'elevator',
      label: 'Elevator',
      icon: 'arrow-up',
      factAliases: ['elevator'],
    });
  }

  return out;
}

/**
 * Remove any fact chips already surfaced by dealbreakers or the upfront cost tag
 * so no card repeats the same spec twice.
 */
export function dedupeFactChips(
  facts: string[],
  dealbreakers: DealbreakerSpec[],
  upfrontCostTag?: string | null
): string[] {
  const skip = new Set<string>();
  for (const d of dealbreakers) {
    skip.add(d.label.toLowerCase());
    for (const alias of d.factAliases) skip.add(alias.toLowerCase());
  }
  if (upfrontCostTag && /no fee/i.test(upfrontCostTag)) {
    skip.add('no fee');
  }
  return facts.filter((f) => {
    const k = String(f ?? '').trim().toLowerCase();
    return k.length > 0 && !skip.has(k);
  });
}

const WHOLE_TOKENS = new Set([
  'entire',
  'entire_unit',
  'entire_apartment',
  'entire_place',
  'whole_apartment',
  'whole_unit',
]);

const ROOM_TOKENS = new Set([
  'room',
  'private_room',
  'shared_room',
  'shared',
]);

/**
 * Compute per-person rent split for multi-bedroom whole apartments (bedrooms >= 2).
 * Returns null for studios, 1BR, private rooms, shared rooms, or per-room priced listings.
 */
export function formatPerPersonSplit(input: ApartmentCardMetaInput): PerPersonSplit | null {
  if (input.perRoomPrice === true) return null;

  const typeTokens = [input.listingType, input.roomTypeRaw, input.roomType]
    .map(normToken)
    .filter(Boolean);

  if (typeTokens.some((t) => ROOM_TOKENS.has(t))) return null;
  if (!typeTokens.some((t) => WHOLE_TOKENS.has(t))) return null;

  const rawBeds = input.bedroomsNum ?? input.bedrooms;
  if (typeof rawBeds !== 'number' || !Number.isFinite(rawBeds) || rawBeds < 2) return null;
  const bedrooms = Math.floor(rawBeds);

  const rent = positiveNumber(input.monthlyRent ?? input.rent ?? input.price);
  if (rent == null) return null;

  const perPerson = Math.round(rent / bedrooms);
  if (perPerson <= 0) return null;

  return {
    perPerson,
    bedrooms,
    label: `~$${perPerson.toLocaleString('en-US')}/person`,
  };
}

/**
 * Format the live interest counter for a listing.
 * Returns null when count <= 0 or invalid (hidden on new listings so they never look empty).
 */
export function formatInterestCount(
  count: number | null | undefined,
  compact = false
): string | null {
  if (typeof count !== 'number' || !Number.isFinite(count)) return null;
  const n = Math.floor(count);
  if (n <= 0) return null;
  if (compact) return `${n.toLocaleString('en-US')} interested`;
  return n === 1 ? '1 person interested' : `${n.toLocaleString('en-US')} people interested`;
}

/**
 * Optimistically increment displayed interest count when the signed-in renter expresses interest
 * on a listing they have not already expressed interest in.
 */
export function optimisticInterestCount(
  currentCount: number | null | undefined,
  alreadyInterested: boolean
): number {
  const base = typeof currentCount === 'number' && Number.isFinite(currentCount) && currentCount > 0
    ? Math.floor(currentCount)
    : 0;
  return alreadyInterested ? base : base + 1;
}

export function buildListingShareUrl(id: string): string {
  const origin =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    typeof window.location?.origin === 'string' &&
    /^https?:\/\//.test(window.location.origin)
      ? window.location.origin
      : 'https://rhomeapp.io';
  return `${origin}/listing/${encodeURIComponent(id)}`;
}

export function buildListingSharePayload(input: {
  id: string;
  title?: string | null;
  neighborhood?: string | null;
  priceLabel?: string | null;
}): { title: string; message: string; url: string } {
  const url = buildListingShareUrl(input.id);
  const name = (input.title || '').trim() || (input.neighborhood || '').trim() || 'this apartment';
  const pricePart = input.priceLabel ? ` (${input.priceLabel})` : '';
  const title = `${name} on Rhome`;
  const message = `Check out ${name}${pricePart} on Rhome: ${url}`;
  return { title, message, url };
}

export type ShareListingOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

/**
 * Share a listing natively via React Native Share.share on iOS/Android, or via Web Share API
 * with clipboard link copy fallback on web.
 */
export async function shareListing(input: {
  id: string;
  title?: string | null;
  neighborhood?: string | null;
  priceLabel?: string | null;
}): Promise<ShareListingOutcome> {
  const payload = buildListingSharePayload(input);
  if (Platform.OS !== 'web') {
    try {
      const res = await Share.share({
        title: payload.title,
        message: payload.message,
        url: payload.url,
      });
      if (res?.action === Share.dismissedAction) return 'cancelled';
      return 'shared';
    } catch {
      return 'failed';
    }
  }

  // Web: prefer navigator.share when available, otherwise copy URL to clipboard.
  try {
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    if (nav && typeof nav.share === 'function') {
      await nav.share({ title: payload.title, text: payload.message, url: payload.url });
      return 'shared';
    }
    if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
      await nav.clipboard.writeText(payload.url);
      return 'copied';
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') return 'cancelled';
    // Fallback to clipboard if navigator.share threw
    try {
      const nav: any = typeof navigator !== 'undefined' ? navigator : null;
      if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
        await nav.clipboard.writeText(payload.url);
        return 'copied';
      }
    } catch {
      return 'failed';
    }
  }
  return 'failed';
}
