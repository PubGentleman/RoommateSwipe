/**
 * CTO-187 (Dec 27 2026): listing-context Pi chat. "Ask Pi about this apartment/room" on ListingDetail opens the Pi
 * screen with the listing id, and the listing-context Pi chat shows nearby-places starter chips.
 * Shared by mobile web, desktop web, native iOS and native Android (one PiDailyFeedView + one WebListingDetailScreen).
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PiListingContextParams = { initialPrompt: string; listingId?: string };

/** Navigation params for ListingDetail's "Ask Pi" shortcut: prefilled composer (never auto-sent) + the listing id. */
export function piAskListingParams(prompt: string, listingId: string | null | undefined): PiListingContextParams {
  const id = typeof listingId === 'string' ? listingId.trim() : '';
  return UUID_RE.test(id) ? { initialPrompt: prompt, listingId: id } : { initialPrompt: prompt };
}

/** Reads the listing id passed from ListingDetail (route params, or the browser query string on web). */
export function readPiListingId(params: Record<string, unknown> | null | undefined, search?: string | null): string | null {
  const direct = params?.listingId;
  if (typeof direct === 'string' && UUID_RE.test(direct.trim())) return direct.trim();
  if (typeof search === 'string' && search) {
    try {
      const sp = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
      const v = sp.get('listingId');
      if (v && UUID_RE.test(v.trim())) return v.trim();
    } catch { /* ignore */ }
  }
  return null;
}

export type PiNearbyChip = { key: string; label: string; question: string };

/** D3-styled nearby starter chips shown only in the listing-context Pi chat. */
export const PI_NEARBY_CHIPS: ReadonlyArray<PiNearbyChip> = [
  { key: 'nearby_grocery', label: 'Nearest grocery store?', question: 'How close is the nearest grocery store?' },
  { key: 'nearby_park', label: 'Closest park nearby?', question: 'What is the closest park nearby?' },
  { key: 'nearby_food', label: 'Bars & restaurants nearby?', question: 'What bars and restaurants are nearby?' },
  { key: 'nearby_transit', label: 'Closest subway?', question: 'How close is the closest subway or bus stop?' },
];
