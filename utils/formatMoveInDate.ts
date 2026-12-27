/**
 * Move-in date display that never shifts a day early in US time zones (Dec 27 2026).
 *
 * `new Date("2026-01-15")` is parsed as UTC midnight, which is Jan 14 in America/New_York (UTC-5), so cards showed
 * "Available Jan 14". parseCalendarDateLocal reads the YYYY-MM-DD part (also the prefix of an ISO timestamp) as a LOCAL
 * calendar date, so "2026-01-15" always renders "Jan 15" on web, iOS and Android.
 */
import { parseLocalDate } from './dateUtils';

export function parseCalendarDateLocal(raw: string | Date | null | undefined): Date | null {
  return parseLocalDate(raw as any);
}

/** "Jan 15" for a stored move-in / available date, or null when missing or unparseable. */
export function formatMoveInDateShort(raw: string | Date | null | undefined): string | null {
  if (raw == null) return null;
  if (typeof raw === 'string') {
    const s = raw.trim();
    if (!s) return null;
    if (/^flexible$/i.test(s)) return 'Flexible';
    if (/^(asap|now)$/i.test(s)) return 'ASAP';
  }
  const d = parseCalendarDateLocal(raw);
  if (!d) return null;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** "Available Jan 15" (listing cards). */
export function formatAvailableMoveIn(raw: string | Date | null | undefined): string | null {
  const s = formatMoveInDateShort(raw);
  return s ? 'Available ' + s : null;
}

/** "Move-in Jan 15" (roommate cards). */
export function formatRoommateMoveIn(raw: string | Date | null | undefined): string | null {
  const s = formatMoveInDateShort(raw);
  return s ? 'Move-in ' + s : null;
}
