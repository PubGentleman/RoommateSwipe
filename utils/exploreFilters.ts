/**
 * Pure Explore & Listing Create helpers shared between iOS/web screens and Vitest unit tests.
 */
import { isLiveInHostListing } from '../supabase/functions/_shared/liveInHost';

export const MAX_BEDROOMS = 20;

/** NYC-only beta: lead Popular Cities with New York and the five boroughs. */
export const NYC_POPULAR_LOCATIONS: ReadonlyArray<{ label: string; city: string; subArea: string | null }> = [
  { label: 'New York', city: 'New York', subArea: null },
  { label: 'Manhattan', city: 'New York', subArea: 'Manhattan' },
  { label: 'Brooklyn', city: 'New York', subArea: 'Brooklyn' },
  { label: 'Queens', city: 'New York', subArea: 'Queens' },
  { label: 'Bronx', city: 'New York', subArea: 'Bronx' },
  { label: 'Staten Island', city: 'New York', subArea: 'Staten Island' },
];

/**
 * Only restrict Explore to entire-apartment listings when the renter explicitly chose
 * entire_apartment (listing_type_preference or apartment_search_type). Renters marked
 * solo / with_partner / have_group may still consider rooms and studios when unfiltered.
 */
export function isStrictEntireApartmentSeeker(
  intentPref?: string | null,
  searchType?: string | null
): boolean {
  if (intentPref === 'entire_apartment') return true;
  if (intentPref === 'room') return false;
  return searchType === 'entire_apartment';
}

/**
 * Roommate compatibility badges, percentages, and "Compatibility Insights" copy may only
 * appear on shared / room listings where a live-in host shares the unit — never on
 * entire-unit listings with no live-in roommate.
 */
export function shouldShowListingCompatibility(
  property: {
    hostLivesIn?: boolean | null;
    host_lives_in?: boolean | null;
    roomType?: string | null;
    roomTypeRaw?: string | null;
    room_type?: string | null;
    listing_type?: string | null;
    type?: string | null;
  } | null | undefined
): boolean {
  if (!property) return false;
  const rawRoomType = (
    property.roomTypeRaw ??
    property.room_type ??
    property.roomType ??
    property.listing_type ??
    property.type ??
    ''
  ).toLowerCase();
  if (rawRoomType === 'entire' || rawRoomType === 'entire_unit' || rawRoomType === 'entire_apartment') {
    return false;
  }
  return isLiveInHostListing({
    host_lives_in: property.hostLivesIn ?? property.host_lives_in ?? null,
    room_type: rawRoomType || null,
  });
}

/**
 * Sanitize a bedrooms numeric input string for listing creation/editing:
 * digits only, clamped to 0..MAX_BEDROOMS (20) so values like 2100 cannot be entered.
 */
export function sanitizeBedroomsInput(raw: string): string {
  const digits = String(raw ?? '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  const n = parseInt(digits, 10);
  if (!Number.isFinite(n)) return '';
  if (n > MAX_BEDROOMS) return String(MAX_BEDROOMS);
  return String(n);
}

export function isValidBedroomsCount(raw: string | number | null | undefined): boolean {
  if (raw === null || raw === undefined || String(raw).trim() === '') return false;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= MAX_BEDROOMS;
}
