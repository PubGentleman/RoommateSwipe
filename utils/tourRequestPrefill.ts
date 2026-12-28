/**
 * Pi / Grok tour-request prefill (Dec 28 2026).
 *
 * Pi can prepare a tour request for a named listing and a proposed time, but it NEVER sends it. The prefill only
 * opens "Request a tour" with the listing and time filled in; the renter reviews it and taps Send themselves.
 *
 * Usage from Pi: setTourRequestPrefill({ listingId, listingTitle, proposedTimes: [iso], note }) and navigate to the
 * listing. ApartmentInquirySheet picks it up (takeTourRequestPrefill) when it opens for that listing.
 */
export interface TourRequestPrefill {
  listingId: string;
  listingTitle?: string | null;
  /** Proposed tour times as ISO strings (New York time shown to the user). Up to 3 are used. */
  proposedTimes: string[];
  note?: string | null;
  source: 'pi' | 'grok';
  createdAt: number;
}

let pending: TourRequestPrefill | null = null;
const listeners = new Set<() => void>();
const MAX_AGE_MS = 15 * 60 * 1000;

/** Parse a loose time from Pi ("2026-12-30T18:00" New York wall clock, or a full ISO string) into ISO UTC. */
export function normalizeProposedTime(input: string, nyLocalToIso: (d: string, t: string) => string | null): string | null {
  if (!input) return null;
  const s = input.trim();
  const wall = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2})?$/);
  if (wall) return nyLocalToIso(wall[1], wall[2]);
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

/** Store a prefill. Does not send anything. */
export function setTourRequestPrefill(p: Omit<TourRequestPrefill, 'source' | 'createdAt'> & { source?: 'pi' | 'grok' }): TourRequestPrefill | null {
  if (!p?.listingId) return null;
  const times = (p.proposedTimes || []).filter((t) => t && !isNaN(new Date(t).getTime())).map((t) => new Date(t).toISOString());
  pending = {
    listingId: p.listingId,
    listingTitle: p.listingTitle ?? null,
    proposedTimes: [...new Set(times)].sort().slice(0, 3),
    note: p.note ? String(p.note).slice(0, 500) : null,
    source: p.source || 'pi',
    createdAt: Date.now(),
  };
  listeners.forEach((l) => { try { l(); } catch { /* ignore */ } });
  return pending;
}

export function peekTourRequestPrefill(listingId?: string): TourRequestPrefill | null {
  if (!pending) return null;
  if (Date.now() - pending.createdAt > MAX_AGE_MS) { pending = null; return null; }
  if (listingId && pending.listingId !== listingId) return null;
  return pending;
}

/** Read and clear the prefill for this listing (the sheet still requires the renter to tap Send). */
export function takeTourRequestPrefill(listingId: string): TourRequestPrefill | null {
  const p = peekTourRequestPrefill(listingId);
  if (p) pending = null;
  return p;
}

export function clearTourRequestPrefill() { pending = null; }

export function subscribeTourRequestPrefill(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** The prefill never auto-sends. Kept explicit so callers and tests can assert it. */
export const PREFILL_REQUIRES_USER_CONFIRM = true;
