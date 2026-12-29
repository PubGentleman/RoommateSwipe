/**
 * Per-user Pi profile client event tracking (all 4 surfaces: desktop web, mobile web, iOS, Android)
 * plus notice banner show/hide timing logic.
 *
 * Fires ONLY when:
 *   1. Date.now() >= Date.parse(PI_PROFILE_EFFECTIVE_DATE) (2027-01-13 00:00 America/New_York)
 *   2. piLearningEnabled === true
 *   3. User is signed in
 */
import { supabase } from '../lib/supabase';
import {
  isPiProfileCollectionActive,
  PI_PROFILE_EFFECTIVE_DATE,
  PI_PROFILE_NOTICE_DISMISS_DAYS,
} from '../constants/piProfileStrings';

export type PiClientEventType =
  | 'search'
  | 'filter'
  | 'area_browse'
  | 'map_browse'
  | 'map_place'
  | 'matchmaker_answer';

export interface PiClientEvent {
  type: PiClientEventType;
  payload: Record<string, unknown>;
  dedupe_key?: string;
}

const ALLOWED_PLACE_CATS = new Set([
  'groceries', 'parks', 'transit', 'subway', 'gyms', 'cafes', 'dining', 'laundry', 'shopping', 'nightlife',
]);

let learningEnabled = false;
let queue: PiClientEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let mapDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let customSender: ((events: PiClientEvent[]) => Promise<void>) | null = null;

export function setPiProfileTrackingEnabled(enabled: boolean): void {
  learningEnabled = enabled === true;
  if (!learningEnabled) {
    queue = [];
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    if (mapDebounceTimer) { clearTimeout(mapDebounceTimer); mapDebounceTimer = null; }
  }
}

export function _setPiProfileSenderForTests(fn: ((events: PiClientEvent[]) => Promise<void>) | null): void {
  customSender = fn;
}

export function _getPiProfileQueueLengthForTests(): number {
  return queue.length;
}

export async function flushPiProfileEvents(now: number = Date.now()): Promise<number> {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  if (!learningEnabled || !isPiProfileCollectionActive(now) || !queue.length) {
    queue = [];
    return 0;
  }
  const batch = queue.splice(0, 20);
  try {
    if (customSender) {
      await customSender(batch);
    } else {
      await supabase.functions.invoke('pi-profile-ingest', { body: { events: batch } });
    }
    return batch.length;
  } catch {
    return 0;
  }
}

function enqueueClientEvent(ev: PiClientEvent, now: number = Date.now()): boolean {
  if (!learningEnabled || !isPiProfileCollectionActive(now)) return false;
  if (ev.dedupe_key && queue.some((q) => q.dedupe_key === ev.dedupe_key)) return false;
  queue.push(ev);
  if (queue.length >= 10) {
    void flushPiProfileEvents(now);
  } else if (!flushTimer) {
    flushTimer = setTimeout(() => { void flushPiProfileEvents(); }, 4000);
  }
  return true;
}

const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);

export function trackPiSearch(input: { query?: string; city?: string; neighborhood?: string; borough?: string }, now = Date.now()): boolean {
  const payload: Record<string, unknown> = {};
  if (input.query?.trim()) payload.query = input.query.trim().slice(0, 120);
  if (input.city?.trim()) payload.city = input.city.trim().slice(0, 60);
  if (input.neighborhood?.trim()) payload.neighborhood = input.neighborhood.trim().slice(0, 60);
  if (input.borough?.trim()) payload.borough = input.borough.trim().slice(0, 40);
  if (!Object.keys(payload).length) return false;
  const dedupe = 'search:' + String(payload.neighborhood ?? payload.query ?? payload.city ?? '').toLowerCase() + ':' + utcDay(now);
  return enqueueClientEvent({ type: 'search', payload, dedupe_key: dedupe }, now);
}

export function trackPiFilter(input: {
  priceMin?: number; priceMax?: number; bedrooms?: number; bathrooms?: number;
  city?: string; neighborhood?: string; roomType?: string; moveIn?: string;
  amenities?: string[]; trains?: string[]; petsAllowed?: boolean; noFee?: boolean;
}, now = Date.now()): boolean {
  const payload: Record<string, unknown> = {};
  if (typeof input.priceMin === 'number') payload.price_min = Math.round(input.priceMin);
  if (typeof input.priceMax === 'number') payload.price_max = Math.round(input.priceMax);
  if (typeof input.bedrooms === 'number') payload.bedrooms = Math.round(input.bedrooms);
  if (typeof input.bathrooms === 'number') payload.bathrooms = Math.round(input.bathrooms);
  if (input.city?.trim()) payload.city = input.city.trim().slice(0, 60);
  if (input.neighborhood?.trim()) payload.neighborhood = input.neighborhood.trim().slice(0, 60);
  if (input.roomType?.trim()) payload.room_type = input.roomType.trim().slice(0, 40);
  if (input.moveIn?.trim()) payload.move_in = input.moveIn.trim().slice(0, 32);
  if (input.amenities?.length) payload.amenities = input.amenities.slice(0, 12);
  if (input.trains?.length) payload.trains = input.trains.slice(0, 10);
  if (typeof input.petsAllowed === 'boolean') payload.pets_allowed = input.petsAllowed;
  if (typeof input.noFee === 'boolean') payload.no_fee = input.noFee;
  if (!Object.keys(payload).length) return false;
  return enqueueClientEvent({ type: 'filter', payload }, now);
}

export function trackPiAreaBrowse(input: { city?: string; borough?: string; neighborhood?: string; neighborhoods?: string[] }, now = Date.now()): boolean {
  const payload: Record<string, unknown> = {};
  if (input.city?.trim()) payload.city = input.city.trim().slice(0, 60);
  if (input.borough?.trim()) payload.borough = input.borough.trim().slice(0, 40);
  if (input.neighborhood?.trim()) payload.neighborhood = input.neighborhood.trim().slice(0, 60);
  if (input.neighborhoods?.length) payload.neighborhoods = input.neighborhoods.slice(0, 8);
  if (!Object.keys(payload).length) return false;
  const dedupe = 'area:' + String(payload.neighborhood ?? payload.borough ?? payload.city ?? '').toLowerCase() + ':' + utcDay(now);
  return enqueueClientEvent({ type: 'area_browse', payload, dedupe_key: dedupe }, now);
}

/** Debounced settled Places map region -> canonical borough/neighborhood (never sends raw GPS coordinates). */
export function trackPiMapBrowse(input: { borough?: string; neighborhood?: string; neighborhoods?: string[] }, now = Date.now(), debounceMs = 1500): boolean {
  if (!learningEnabled || !isPiProfileCollectionActive(now)) return false;
  const payload: Record<string, unknown> = {};
  if (input.borough?.trim()) payload.borough = input.borough.trim().slice(0, 40);
  if (input.neighborhood?.trim()) payload.neighborhood = input.neighborhood.trim().slice(0, 60);
  if (input.neighborhoods?.length) payload.neighborhoods = input.neighborhoods.slice(0, 8);
  if (!Object.keys(payload).length) return false;
  const dedupe = 'map:' + String(payload.neighborhood ?? payload.borough ?? '').toLowerCase() + ':' + utcDay(now);
  if (debounceMs <= 0) {
    return enqueueClientEvent({ type: 'map_browse', payload, dedupe_key: dedupe }, now);
  }
  if (mapDebounceTimer) clearTimeout(mapDebounceTimer);
  mapDebounceTimer = setTimeout(() => {
    mapDebounceTimer = null;
    enqueueClientEvent({ type: 'map_browse', payload, dedupe_key: dedupe });
  }, debounceMs);
  return true;
}

export function trackPiMapPlace(input: { category: string; neighborhood?: string; borough?: string }, now = Date.now()): boolean {
  const cat = (input.category || '').trim().toLowerCase();
  if (!ALLOWED_PLACE_CATS.has(cat)) return false;
  const payload: Record<string, unknown> = { category: cat };
  if (input.neighborhood?.trim()) payload.neighborhood = input.neighborhood.trim().slice(0, 60);
  if (input.borough?.trim()) payload.borough = input.borough.trim().slice(0, 40);
  const dedupe = 'place:' + cat + ':' + String(payload.neighborhood ?? payload.borough ?? '').toLowerCase() + ':' + utcDay(now);
  return enqueueClientEvent({ type: 'map_place', payload, dedupe_key: dedupe }, now);
}

/** Maps an approximate NYC map center to a canonical borough (never stores exact coordinates). */
export function approximateNycBorough(lat: number, lng: number): string | undefined {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
  if (lat < 40.48 || lat > 40.92 || lng < -74.26 || lng > -73.68) return undefined;
  if (lat < 40.65 && lng < -74.05) return 'Staten Island';
  if (lat >= 40.79 && lng >= -73.93) return 'Bronx';
  if (lng >= -73.96 && lat >= 40.67 && lat < 40.80 && lng > -73.88) return 'Queens';
  if (lat < 40.735 && lng >= -74.04 && lng <= -73.85) return 'Brooklyn';
  if (lat >= 40.70 && lat <= 40.88 && lng >= -74.02 && lng <= -73.91) return 'Manhattan';
  return 'New York City';
}

export interface NoticeBannerCheckInput {
  signedIn: boolean;
  userCreatedAt?: string | null;
  dismissedAt?: string | null;
  dismissedAppVersion?: string | null;
  currentAppVersion: string;
  now?: number;
}

/**
 * Notice banner show/hide rules (Designer spec §3):
 * - Shows to signed-in existing users before 2027-01-13 (stops on/after 2027-01-13).
 * - Hides for 7 days OR until the next app version after dismissal, whichever comes first.
 */
export function shouldShowPiNoticeBanner(input: NoticeBannerCheckInput): boolean {
  const now = input.now ?? Date.now();
  if (!input.signedIn) return false;
  if (now >= Date.parse(PI_PROFILE_EFFECTIVE_DATE)) return false;
  if (input.dismissedAt) {
    const disTs = Date.parse(input.dismissedAt);
    const sevenDaysMs = PI_PROFILE_NOTICE_DISMISS_DAYS * 24 * 60 * 60 * 1000;
    const sameVersion = input.dismissedAppVersion === input.currentAppVersion;
    if (sameVersion && Number.isFinite(disTs) && now - disTs < sevenDaysMs) {
      return false;
    }
  }
  return true;
}
