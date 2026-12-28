/**
 * Host tour availability: pure slot generation + booking helpers (Dec 28 2026). No React, no network.
 * All wall-clock times are New York time (America/New_York), DST-safe via utils/wholeApartment nyLocalToIso.
 *
 * Locked rule: picking an open slot sends a tour REQUEST for that time. Only the host accepting it confirms the
 * tour, and only confirmed tours ('tour_scheduled') go on the host's in-app calendar or the renter's phone calendar.
 */
import { nyLocalToIso } from './wholeApartment';

export type AvailabilityTourType = 'in_person' | 'virtual' | 'either';

export interface AvailabilityWindow {
  id?: string;
  listingId?: string;
  /** 0 = Sunday ... 6 = Saturday (New York calendar). Null for a one-date window. */
  weekday: number | null;
  /** YYYY-MM-DD for a one-date window. Null for a weekly window. */
  specificDate: string | null;
  /** Minutes after midnight, New York time. */
  startMinute: number;
  endMinute: number;
  slotMinutes: number;
  tourType: AvailabilityTourType;
  isOpen: boolean;
}

export interface OpenSlot {
  startIso: string;
  endIso: string;
  tourType: AvailabilityTourType;
  availabilityId?: string;
  /** YYYY-MM-DD New York date. */
  date: string;
}

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function minuteLabel(min: number): string {
  const h = Math.floor(min / 60); const m = min % 60;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 || 12;
  return `${hh}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function minuteKey(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

/** Weekday (0=Sun) of a YYYY-MM-DD calendar date. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
}

/** Next n New York dates starting today. */
export function nyDatesFromToday(n: number, now: Date = new Date()): string[] {
  const out: string[] = [];
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
  const today = fmt.format(now);
  const [y, m, d] = today.split('-').map(Number);
  for (let i = 0; i < n; i++) {
    const dt = new Date(Date.UTC(y, m - 1, d + i, 12));
    out.push(dt.toISOString().slice(0, 10));
  }
  return out;
}

export function validateWindow(w: Partial<AvailabilityWindow>): string | null {
  const weekly = w.weekday != null; const dated = !!w.specificDate;
  if (weekly === dated) return 'Pick either a weekday or a specific date.';
  if (weekly && (w.weekday! < 0 || w.weekday! > 6)) return 'Pick a valid weekday.';
  if (dated && !/^\d{4}-\d{2}-\d{2}$/.test(w.specificDate!)) return 'Pick a valid date.';
  const s = Number(w.startMinute); const e = Number(w.endMinute);
  if (!(s >= 0 && s < 1440) || !(e > 0 && e <= 1440)) return 'Pick valid start and end times.';
  if (e <= s) return 'End time must be after start time.';
  const slot = Number(w.slotMinutes ?? 30);
  if (![15, 30, 45, 60].includes(slot)) return 'Tour length must be 15, 30, 45 or 60 minutes.';
  if (e - s < slot) return 'The window is shorter than one tour.';
  return null;
}

/**
 * Generate open slots from availability windows for the next `days` New York dates.
 * Excludes closed windows, times within the next hour, and times already confirmed for the listing.
 */
export function generateOpenSlots(
  windows: AvailabilityWindow[],
  opts: { days?: number; now?: Date; bookedIso?: string[] } = {},
): OpenSlot[] {
  const now = opts.now ?? new Date();
  const days = Math.min(Math.max(opts.days ?? 14, 1), 30);
  const booked = new Set((opts.bookedIso || []).map((t) => new Date(t).getTime()));
  const minStart = now.getTime() + 3600000;
  const byStart = new Map<number, OpenSlot>();
  for (const date of nyDatesFromToday(days + 1, now)) {
    const dow = weekdayOf(date);
    for (const w of windows) {
      if (!w.isOpen) continue;
      const matches = w.specificDate ? w.specificDate === date : w.weekday === dow;
      if (!matches) continue;
      const len = w.slotMinutes || 30;
      for (let s = w.startMinute; s + len <= w.endMinute; s += len) {
        const iso = nyLocalToIso(date, minuteKey(s));
        if (!iso) continue;
        const t = new Date(iso).getTime();
        if (t <= minStart || booked.has(t) || byStart.has(t)) continue;
        byStart.set(t, {
          startIso: iso,
          endIso: new Date(t + len * 60000).toISOString(),
          tourType: w.tourType || 'in_person',
          availabilityId: w.id,
          date,
        });
      }
    }
  }
  return [...byStart.values()].sort((a, b) => a.startIso.localeCompare(b.startIso));
}

export function groupSlotsByDate(slots: OpenSlot[]): { date: string; slots: OpenSlot[] }[] {
  const map = new Map<string, OpenSlot[]>();
  for (const s of slots) { if (!map.has(s.date)) map.set(s.date, []); map.get(s.date)!.push(s); }
  return [...map.entries()].map(([date, list]) => ({ date, slots: list }));
}

/** Which tour types a renter may choose for a slot. */
export function tourTypeChoices(t: AvailabilityTourType): ('in_person' | 'virtual')[] {
  return t === 'either' ? ['in_person', 'virtual'] : [t];
}

/** Only confirmed tours belong on a calendar (host in-app calendar or renter phone calendar). */
export function isCalendarEligible(status?: string | null): boolean {
  return status === 'tour_scheduled';
}

export function mapWindowRow(r: any): AvailabilityWindow {
  return {
    id: r.id,
    listingId: r.listing_id,
    weekday: r.weekday == null ? null : Number(r.weekday),
    specificDate: r.specific_date ?? null,
    startMinute: Number(r.start_minute),
    endMinute: Number(r.end_minute),
    slotMinutes: Number(r.slot_minutes ?? 30),
    tourType: (r.tour_type || 'in_person') as AvailabilityTourType,
    isOpen: r.is_open !== false,
  };
}
