/**
 * Tour scheduling + native phone calendar sync (Dec 28 2026).
 *
 * Locked rule (Errol, Dec 28 2026): a tour is written to anyone's calendar ONLY after it is confirmed
 * (apartment inquiry status 'tour_scheduled', or a chat visit request the host confirmed). Pending requests and
 * counter-proposals are never written to a calendar.
 *
 *  - Native iOS / Android: expo-calendar. Asks for calendar permission on the first confirmed tour, finds the
 *    default writable calendar, creates "Rhome Tour: <Listing>" (30 min default, 24h + 1h alerts), and remembers the
 *    native event id per user + tour so re-syncing updates the same event and cancelling removes it (no duplicates).
 *  - Web (desktop + mobile): RFC 5545 .ics download (America/New_York VTIMEZONE) and an "Add to Google Calendar" link.
 *
 * expo-calendar is loaded lazily and only on native, so the web bundle never pulls the native module in.
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const TOUR_DEFAULT_MINUTES = 30;
export const TOUR_TIMEZONE = 'America/New_York';
export const LISTING_URL_BASE = 'https://rhomeapp.io/listing/';

export type TourType = 'in_person' | 'virtual';
export type SyncPlatform = 'ios' | 'android' | 'web';

export interface TourCalendarInput {
  /** Stable id for this tour (apartment inquiry id, or chat message id for visit requests). */
  tourId: string;
  /** Confirmation status. Only confirmed statuses are ever written. */
  status: string;
  listingTitle?: string | null;
  listingId?: string | null;
  startIso: string;
  durationMinutes?: number | null;
  location?: string | null;
  neighborhood?: string | null;
  tourType?: TourType | string | null;
  notes?: string | null;
}

export type CalendarSyncResult =
  | { ok: true; platform: 'ios' | 'android'; eventId: string; action: 'created' | 'updated' | 'unchanged' }
  | { ok: true; platform: 'web'; action: 'exported' }
  | { ok: false; reason: 'not_confirmed' | 'permission_denied' | 'no_calendar' | 'unavailable' | 'invalid_time' | 'error'; message: string };

const CONFIRMED = new Set(['tour_scheduled', 'confirmed', 'accepted']);
export function isConfirmedTourStatus(status?: string | null): boolean {
  return !!status && CONFIRMED.has(status);
}

export function tourTitle(listingTitle?: string | null): string {
  const t = (listingTitle || '').trim();
  return `Rhome Tour: ${t || 'Apartment'}`;
}

export function tourTypeLabel(t?: string | null): string {
  return t === 'virtual' ? 'Virtual tour (video call)' : 'In-person tour';
}

export function listingUrl(listingId?: string | null): string | null {
  return listingId ? LISTING_URL_BASE + encodeURIComponent(listingId) : null;
}

export function tourNotes(t: TourCalendarInput): string {
  const lines = [tourTypeLabel(t.tourType)];
  const url = listingUrl(t.listingId);
  if (url) lines.push(`Listing: ${url}`);
  if (t.neighborhood) lines.push(`Neighborhood: ${t.neighborhood}`);
  if (t.notes && t.notes.trim()) lines.push(t.notes.trim());
  lines.push('Scheduled with Rhome.');
  return lines.join('\n');
}

export function tourLocation(t: TourCalendarInput): string {
  if (t.tourType === 'virtual') return 'Virtual tour (video call)';
  return [t.location, t.neighborhood].filter((x) => !!x && String(x).trim()).join(', ');
}

function duration(t: TourCalendarInput): number {
  const d = Number(t.durationMinutes);
  return d > 0 && d <= 480 ? d : TOUR_DEFAULT_MINUTES;
}

export function tourEndIso(t: TourCalendarInput): string {
  return new Date(new Date(t.startIso).getTime() + duration(t) * 60000).toISOString();
}

function validStart(iso: string): boolean {
  return !!iso && !isNaN(new Date(iso).getTime());
}

// ------------------------------------------------------------------ local event-id memory -----------------
const memKey = (userId: string | null | undefined, tourId: string) => `@rhome/tour_calendar/${userId || 'me'}/${tourId}`;

export async function getStoredEventId(userId: string | null | undefined, tourId: string): Promise<string | null> {
  try { return await AsyncStorage.getItem(memKey(userId, tourId)); } catch { return null; }
}
async function storeEventId(userId: string | null | undefined, tourId: string, id: string | null) {
  try {
    if (id) await AsyncStorage.setItem(memKey(userId, tourId), id);
    else await AsyncStorage.removeItem(memKey(userId, tourId));
  } catch { /* local memory only */ }
}

// ------------------------------------------------------------------ native module -------------------------
export interface NativeCalendarModule {
  requestCalendarPermissionsAsync: () => Promise<{ status: string }>;
  getCalendarPermissionsAsync?: () => Promise<{ status: string }>;
  getCalendarsAsync: (entityType?: any) => Promise<any[]>;
  getDefaultCalendarAsync?: () => Promise<any>;
  createEventAsync: (calendarId: string, details: any) => Promise<string>;
  updateEventAsync: (id: string, details: any) => Promise<string>;
  deleteEventAsync: (id: string) => Promise<void>;
  getEventAsync?: (id: string) => Promise<any>;
  EntityTypes?: any;
}

let nativeOverride: NativeCalendarModule | null | undefined;
/** Tests inject a fake expo-calendar here. */
export function __setNativeCalendarForTests(mod: NativeCalendarModule | null | undefined) { nativeOverride = mod; }

async function loadNative(): Promise<NativeCalendarModule | null> {
  if (nativeOverride !== undefined) return nativeOverride;
  if (Platform.OS === 'web') return null;
  try { return (await import('expo-calendar')) as any; } catch { return null; }
}

export function currentPlatform(): SyncPlatform {
  return Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
}

async function findWritableCalendar(cal: NativeCalendarModule): Promise<string | null> {
  if (Platform.OS === 'ios' && cal.getDefaultCalendarAsync) {
    try {
      const d = await cal.getDefaultCalendarAsync();
      if (d?.id && d.allowsModifications !== false) return d.id;
    } catch { /* fall through to list */ }
  }
  const entity = cal.EntityTypes?.EVENT ?? 'event';
  const list = (await cal.getCalendarsAsync(entity)) || [];
  const writable = list.filter((c: any) => c && c.allowsModifications !== false && c.accessLevel !== 'read');
  const primary = writable.find((c: any) => c.isPrimary)
    || writable.find((c: any) => c.source?.isLocalAccount === false && /gmail|google|icloud|caldav/i.test(String(c.source?.type || c.source?.name || '')))
    || writable[0];
  return primary?.id ?? null;
}

function nativeDetails(t: TourCalendarInput) {
  return {
    title: tourTitle(t.listingTitle),
    startDate: new Date(t.startIso),
    endDate: new Date(tourEndIso(t)),
    location: tourLocation(t) || undefined,
    notes: tourNotes(t),
    timeZone: TOUR_TIMEZONE,
    alarms: [{ relativeOffset: -24 * 60 }, { relativeOffset: -60 }],
  };
}

/**
 * Create or update the phone calendar event for a CONFIRMED tour. Safe to call repeatedly: if this user already has
 * an event for this tour on this device, it is updated instead of duplicated.
 */
export async function syncTourToNativeCalendar(t: TourCalendarInput, userId?: string | null): Promise<CalendarSyncResult> {
  if (!isConfirmedTourStatus(t.status)) {
    return { ok: false, reason: 'not_confirmed', message: 'This tour is not confirmed yet, so nothing was added to your calendar.' };
  }
  if (!validStart(t.startIso)) return { ok: false, reason: 'invalid_time', message: 'This tour has no valid time.' };
  const cal = await loadNative();
  if (!cal) return { ok: false, reason: 'unavailable', message: 'Calendar access is not available on this device.' };
  try {
    const perm = await cal.requestCalendarPermissionsAsync();
    if (perm?.status !== 'granted') {
      return { ok: false, reason: 'permission_denied', message: 'Calendar permission was not granted. You can allow it in Settings, or use the calendar file instead.' };
    }
    const details = nativeDetails(t);
    const existing = await getStoredEventId(userId, t.tourId);
    if (existing) {
      let stillThere = true;
      if (cal.getEventAsync) {
        try { stillThere = !!(await cal.getEventAsync(existing)); } catch { stillThere = false; }
      }
      if (stillThere) {
        try {
          await cal.updateEventAsync(existing, details);
          return { ok: true, platform: currentPlatform() as any, eventId: existing, action: 'updated' };
        } catch { /* event vanished; recreate below */ }
      }
      await storeEventId(userId, t.tourId, null);
    }
    const calendarId = await findWritableCalendar(cal);
    if (!calendarId) return { ok: false, reason: 'no_calendar', message: 'No calendar on this phone can be written to.' };
    const eventId = await cal.createEventAsync(calendarId, details);
    await storeEventId(userId, t.tourId, eventId);
    return { ok: true, platform: currentPlatform() as any, eventId, action: 'created' };
  } catch (e: any) {
    return { ok: false, reason: 'error', message: e?.message || 'Could not add this tour to your calendar.' };
  }
}

/** Remove the phone calendar event for a tour that was cancelled or closed. */
export async function removeTourFromNativeCalendar(tourId: string, userId?: string | null): Promise<boolean> {
  const existing = await getStoredEventId(userId, tourId);
  if (!existing) return false;
  const cal = await loadNative();
  if (!cal) return false;
  try { await cal.deleteEventAsync(existing); } catch { /* already gone */ }
  await storeEventId(userId, tourId, null);
  return true;
}

// ------------------------------------------------------------------ ICS (RFC 5545) ------------------------
function pad(n: number, w = 2) { return String(n).padStart(w, '0'); }

/** UTC stamp YYYYMMDDTHHMMSSZ. */
export function icsUtc(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

/** New York wall-clock stamp YYYYMMDDTHHMMSS (used with TZID=America/New_York). */
export function icsNyLocal(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: TOUR_TIMEZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(d).reduce((a: any, x) => { a[x.type] = x.value; return a; }, {});
  return `${p.year}${p.month}${p.day}T${pad(Number(p.hour) % 24)}${p.minute}${p.second}`;
}

export function icsEscape(s: string): string {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** Fold content lines at 75 octets (RFC 5545 §3.1), continuation lines start with a space. */
export function icsFold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out: string[] = [];
  let cur = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > limit) { out.push(cur); cur = ' ' + ch; bytes = 1 + b; limit = 75; }
    else { cur += ch; bytes += b; }
  }
  out.push(cur);
  return out.join('\r\n');
}

const VTIMEZONE_NY = [
  'BEGIN:VTIMEZONE',
  'TZID:America/New_York',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:-0500',
  'TZOFFSETTO:-0400',
  'TZNAME:EDT',
  'DTSTART:19700308T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:-0400',
  'TZOFFSETTO:-0500',
  'TZNAME:EST',
  'DTSTART:19701101T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

/** RFC 5545 calendar file for a confirmed tour. Returns null when the tour is not confirmed. */
export function buildTourIcs(t: TourCalendarInput, now: Date = new Date()): string | null {
  if (!isConfirmedTourStatus(t.status) || !validStart(t.startIso)) return null;
  const loc = tourLocation(t);
  const url = listingUrl(t.listingId);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Rhome//Tour Scheduling//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...VTIMEZONE_NY,
    'BEGIN:VEVENT',
    `UID:rhome-tour-${t.tourId}@rhomeapp.io`,
    `DTSTAMP:${icsUtc(now)}`,
    `DTSTART;TZID=America/New_York:${icsNyLocal(t.startIso)}`,
    `DTEND;TZID=America/New_York:${icsNyLocal(tourEndIso(t))}`,
    `SUMMARY:${icsEscape(tourTitle(t.listingTitle))}`,
    ...(loc ? [`LOCATION:${icsEscape(loc)}`] : []),
    `DESCRIPTION:${icsEscape(tourNotes(t))}`,
    ...(url ? [`URL:${url}`] : []),
    'STATUS:CONFIRMED',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(tourTitle(t.listingTitle))}`, 'TRIGGER:-PT24H', 'END:VALARM',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(tourTitle(t.listingTitle))}`, 'TRIGGER:-PT1H', 'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

export function icsFileName(t: TourCalendarInput): string {
  const base = (t.listingTitle || 'tour').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'tour';
  return `rhome-tour-${base}.ics`;
}

/** Google Calendar "TEMPLATE" link for a confirmed tour, or null when not confirmed. */
export function googleCalendarUrl(t: TourCalendarInput): string | null {
  if (!isConfirmedTourStatus(t.status) || !validStart(t.startIso)) return null;
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: tourTitle(t.listingTitle),
    dates: `${icsUtc(t.startIso)}/${icsUtc(tourEndIso(t))}`,
    details: tourNotes(t),
    ctz: TOUR_TIMEZONE,
  });
  const loc = tourLocation(t);
  if (loc) q.set('location', loc);
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

/** Web: download the .ics file. Returns false when the tour is not confirmed or download is unavailable. */
export function downloadTourIcs(t: TourCalendarInput): boolean {
  const ics = buildTourIcs(t);
  if (!ics || typeof document === 'undefined') return false;
  try {
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = icsFileName(t);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 2000);
    return true;
  } catch { return false; }
}

/**
 * One entry point for "add this confirmed tour to my calendar".
 * Native: writes to the phone calendar. Web: downloads the .ics (Google link is offered separately in the UI).
 */
export async function addTourToCalendar(t: TourCalendarInput, userId?: string | null): Promise<CalendarSyncResult> {
  if (!isConfirmedTourStatus(t.status)) {
    return { ok: false, reason: 'not_confirmed', message: 'This tour is not confirmed yet, so nothing was added to your calendar.' };
  }
  if (Platform.OS === 'web') {
    return downloadTourIcs(t)
      ? { ok: true, platform: 'web', action: 'exported' }
      : { ok: false, reason: 'unavailable', message: 'Could not download the calendar file.' };
  }
  return syncTourToNativeCalendar(t, userId);
}
