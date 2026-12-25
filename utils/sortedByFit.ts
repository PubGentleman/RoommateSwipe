/**
 * Explore "Sorted by Fit" ranker (CTO-61, Dec 25 2026), following docs proposal ai-apartment-fit-proposal.md.
 *
 * Deterministic, on-device, $0 AI. Uses ONLY 5 renter-controlled neutral inputs:
 *   1. budget   2. commute   3. size / room type   4. move-in date   5. amenities
 * Never reads protected traits, neighborhood demographics, behavior, or host identity.
 * NEVER hides a listing: the output always has exactly the same listings as the input, only reordered,
 * each with a short plain-English fit reason built from the five inputs.
 */
import { mentionsProtectedCharacteristic } from '../supabase/functions/_shared/matching/fairHousing';
import { isNoLimitBudget } from './piCopy';

export type FitInputKey = 'budget' | 'commute' | 'size' | 'moveIn' | 'amenities';
export const FIT_INPUT_KEYS: readonly FitInputKey[] = ['budget', 'commute', 'size', 'moveIn', 'amenities'];
export const FIT_INPUT_LABELS: Record<FitInputKey, string> = {
  budget: 'Budget', commute: 'Commute', size: 'Size / room type', moveIn: 'Move-in date', amenities: 'Amenities',
};
export const DEFAULT_FIT_WEIGHTS: Record<FitInputKey, number> = { budget: 30, commute: 20, size: 15, moveIn: 20, amenities: 15 };

export interface SortedByFitInputs {
  /** Max monthly rent. null = not set. */
  budgetMax: number | null;
  budgetNoLimit?: boolean;
  /** The renter's own max commute minutes (only meaningful with a commute destination). */
  maxCommuteMin?: number | null;
  /** 'private' | 'shared' | 'entire' wanted, or null. */
  roomType?: 'private' | 'shared' | 'entire' | null;
  bedroomsNeeded?: number | null;
  /** YYYY-MM-DD */
  moveInDate?: string | null;
  amenities?: string[];
  /** Editable importance per input (0..100). Missing keys use defaults; 0 turns an input off. */
  weights?: Partial<Record<FitInputKey, number>>;
}

export interface SortedByFitListing {
  id: string;
  rent: number | null;
  roomType?: string | null;
  listingType?: string | null;
  bedrooms?: number | null;
  availableDate?: string | null;
  amenities?: string[] | null;
  /** Minutes to the renter's stated commute destination, computed by the caller from listing location. */
  commuteMin?: number | null;
}

export interface SortedByFitResult<T> {
  item: T;
  /** 0..100, or null when no input could be scored. */
  score: number | null;
  reason: string;
  parts: Partial<Record<FitInputKey, number>>;
}

const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const toNum = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const isoDay = (v: unknown): string | null => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const shortDate = (iso: string) => {
  const d = new Date(iso + 'T12:00:00Z');
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
};
const normAmenity = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function normalizeRoomKind(roomType?: string | null, listingType?: string | null): 'private' | 'shared' | 'entire' | null {
  const s = `${roomType ?? ''} ${listingType ?? ''}`.toLowerCase();
  if (!s.trim()) return null;
  if (/entire|whole|apartment|lease/.test(s) && !/room/.test(String(roomType ?? '').toLowerCase())) return 'entire';
  if (/shared/.test(s)) return 'shared';
  if (/private|room/.test(s)) return 'private';
  return null;
}

/** Allow-listed inputs from the renter's OWN profile (+ private commute prefs). Nothing else is copied. */
export function sortedByFitInputsFromProfile(profile: any, commute?: { maxCommuteMin?: number | null } | null, weights?: Partial<Record<FitInputKey, number>>): SortedByFitInputs {
  const p = profile ?? {};
  const noLimit = p.budget_no_limit === true || isNoLimitBudget(toNum(p.budget_max));
  const rt = String(p.room_type ?? '').toLowerCase();
  const roomType = rt.includes('shared') ? 'shared' : rt.includes('private') ? 'private' : rt.includes('entire') ? 'entire' : null;
  const amenities = Array.isArray(p.amenity_must_haves) ? p.amenity_must_haves.filter((a: any) => typeof a === 'string') : [];
  return {
    budgetMax: noLimit ? null : toNum(p.budget_max),
    budgetNoLimit: noLimit,
    maxCommuteMin: toNum(commute?.maxCommuteMin),
    roomType,
    bedroomsNeeded: toNum(p.desired_bedrooms) ?? toNum(p.desired_bedroom_count),
    moveInDate: isoDay(p.move_in_date),
    amenities,
    weights,
  };
}

export function sortedByFitListingOf(l: any, commuteMin?: number | null): SortedByFitListing {
  return {
    id: String(l?.id ?? ''),
    rent: toNum(l?.rent ?? l?.price),
    roomType: l?.roomTypeRaw ?? l?.room_type ?? (typeof l?.roomType === 'string' ? l.roomType : null),
    listingType: l?.listing_type ?? l?.listingType ?? null,
    bedrooms: toNum(l?.bedroomsNum ?? l?.bedrooms),
    availableDate: isoDay(l?.availableDate ?? l?.available_date),
    amenities: Array.isArray(l?.amenityIds) ? l.amenityIds : Array.isArray(l?.amenities) ? l.amenities : null,
    commuteMin: toNum(commuteMin),
  };
}

function weightOf(inputs: SortedByFitInputs, k: FitInputKey): number {
  const w = inputs.weights?.[k];
  const n = typeof w === 'number' && Number.isFinite(w) ? Math.max(0, Math.min(100, w)) : DEFAULT_FIT_WEIGHTS[k];
  return n;
}

export function scoreSortedByFit(inputs: SortedByFitInputs, l: SortedByFitListing, today?: string): { score: number | null; reason: string; parts: Partial<Record<FitInputKey, number>> } {
  const parts: Partial<Record<FitInputKey, number>> = {};
  const reasons: Partial<Record<FitInputKey, string>> = {};
  const order: FitInputKey[] = [];

  // 1. Budget
  if (weightOf(inputs, 'budget') > 0 && l.rent && l.rent > 0) {
    if (inputs.budgetNoLimit) { parts.budget = 1; reasons.budget = `${money(l.rent)}/mo, your budget is No limit`; order.push('budget'); }
    else if (inputs.budgetMax && inputs.budgetMax > 0) {
      const over = (l.rent - inputs.budgetMax) / inputs.budgetMax;
      parts.budget = over <= 0 ? 1 : over <= 0.05 ? 0.7 : over <= 0.1 ? 0.45 : over <= 0.2 ? 0.2 : 0;
      reasons.budget = over <= 0 ? `${money(l.rent)}/mo, within your ${money(inputs.budgetMax)} budget` : `${money(l.rent - inputs.budgetMax)} over your ${money(inputs.budgetMax)} budget`;
      order.push('budget');
    }
  }

  // 2. Commute
  if (weightOf(inputs, 'commute') > 0 && l.commuteMin != null && inputs.maxCommuteMin && inputs.maxCommuteMin > 0) {
    const m = l.commuteMin;
    parts.commute = m <= inputs.maxCommuteMin ? 1 : m <= inputs.maxCommuteMin * 1.25 ? 0.6 : m <= inputs.maxCommuteMin * 1.5 ? 0.3 : 0.1;
    reasons.commute = `${Math.round(m)} min commute${m <= inputs.maxCommuteMin ? ` (under your ${inputs.maxCommuteMin} min)` : ` (over your ${inputs.maxCommuteMin} min)`}`;
    order.push('commute');
  }

  // 3. Size / room type
  if (weightOf(inputs, 'size') > 0) {
    const kind = normalizeRoomKind(l.roomType, l.listingType);
    const bits: string[] = [];
    const scores: number[] = [];
    if (inputs.roomType && kind) {
      scores.push(kind === inputs.roomType ? 1 : 0.2);
      bits.push(kind === inputs.roomType ? `${kind === 'entire' ? 'whole apartment' : kind + ' room'} as you asked` : `${kind === 'entire' ? 'whole apartment' : kind + ' room'}, not the ${inputs.roomType === 'entire' ? 'whole apartment' : inputs.roomType + ' room'} you picked`);
    }
    if (inputs.bedroomsNeeded && l.bedrooms != null) {
      scores.push(l.bedrooms >= inputs.bedroomsNeeded ? 1 : Math.max(0, 1 - (inputs.bedroomsNeeded - l.bedrooms) * 0.5));
      bits.push(`${l.bedrooms} bedroom${l.bedrooms === 1 ? '' : 's'}${l.bedrooms >= inputs.bedroomsNeeded ? '' : ` (${inputs.bedroomsNeeded} wanted)`}`);
    }
    if (scores.length) {
      parts.size = scores.reduce((a, b) => a + b, 0) / scores.length;
      reasons.size = bits.join(', ');
      order.push('size');
    }
  }

  // 4. Move-in date
  const want = isoDay(inputs.moveInDate);
  if (weightOf(inputs, 'moveIn') > 0 && want) {
    const now = today ?? new Date().toISOString().slice(0, 10);
    let avail = isoDay(l.availableDate);
    if (!avail || avail < now) avail = now;
    const late = Math.round((Date.parse(avail) - Date.parse(want)) / 86400000);
    if (Math.abs(late) <= 14 || (late < 0 && -late <= 30)) { parts.moveIn = 1; reasons.moveIn = 'available by your move-in date'; }
    else if (late > 0) { parts.moveIn = late <= 30 ? 0.6 : late <= 60 ? 0.3 : 0.1; reasons.moveIn = `available ${shortDate(avail)}, after your move-in`; }
    else { parts.moveIn = -late <= 60 ? 0.75 : -late <= 90 ? 0.5 : 0.3; reasons.moveIn = `available ${shortDate(avail)}, well before your move-in`; }
    order.push('moveIn');
  }

  // 5. Amenities
  const wanted = (inputs.amenities ?? []).filter((a) => typeof a === 'string' && a.trim());
  if (weightOf(inputs, 'amenities') > 0 && wanted.length && Array.isArray(l.amenities)) {
    const have = new Set(l.amenities.map(normAmenity));
    const hit = wanted.filter((a) => have.has(normAmenity(a)));
    parts.amenities = hit.length / wanted.length;
    reasons.amenities = hit.length ? `has ${hit.slice(0, 2).join(' and ')}` : 'none of your must-have amenities listed';
    order.push('amenities');
  }

  let wsum = 0;
  let acc = 0;
  for (const k of order) { const w = weightOf(inputs, k); wsum += w; acc += w * (parts[k] ?? 0); }
  const score = wsum > 0 ? Math.round((acc / wsum) * 100) : null;
  const lines = order
    .sort((a, b) => weightOf(inputs, b) - weightOf(inputs, a))
    .map((k) => reasons[k]!)
    .filter((t) => t && !mentionsProtectedCharacteristic(t));
  const reason = lines.length ? lines.slice(0, 3).join(' · ') : 'Add your budget, move-in date or amenities to see fit';
  return { score, reason: reason.charAt(0).toUpperCase() + reason.slice(1), parts };
}

/**
 * Sort ALL listings by fit. Output length === input length (zero hidden listings). Stable for ties; unscored last.
 */
export function sortListingsByFit<T>(
  items: readonly T[],
  inputs: SortedByFitInputs,
  toListing: (item: T) => SortedByFitListing = (item) => sortedByFitListingOf(item),
  today?: string,
): Array<SortedByFitResult<T>> {
  const scored = items.map((item, index) => ({ index, item, ...scoreSortedByFit(inputs, toListing(item), today) }));
  scored.sort((a, b) => {
    const sa = a.score ?? -1;
    const sb = b.score ?? -1;
    return sb - sa || a.index - b.index;
  });
  return scored.map(({ item, score, reason, parts }) => ({ item, score, reason, parts }));
}
