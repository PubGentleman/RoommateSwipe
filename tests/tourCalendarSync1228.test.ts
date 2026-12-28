import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Platform } from 'react-native';
import {
  syncTourToNativeCalendar, removeTourFromNativeCalendar, buildTourIcs, googleCalendarUrl, icsNyLocal, icsFold,
  isConfirmedTourStatus, __setNativeCalendarForTests, getStoredEventId, type TourCalendarInput,
} from '../services/calendarSyncService';
import {
  generateOpenSlots, validateWindow, groupSlotsByDate, tourTypeChoices, isCalendarEligible, weekdayOf,
} from '../utils/tourAvailability';
import {
  setTourRequestPrefill, takeTourRequestPrefill, peekTourRequestPrefill, clearTourRequestPrefill, normalizeProposedTime,
  PREFILL_REQUIRES_USER_CONFIRM,
} from '../utils/tourRequestPrefill';
import { nyLocalToIso } from '../utils/wholeApartment';

const confirmed: TourCalendarInput = {
  tourId: 'inq-1', status: 'tour_scheduled', listingTitle: 'Sunny 1BR, Bushwick', listingId: 'lst-1',
  startIso: '2026-12-30T23:00:00.000Z', neighborhood: 'Bushwick', tourType: 'in_person',
};

function fakeCal(over: Partial<any> = {}) {
  const events = new Map<string, any>();
  let n = 0;
  return {
    events,
    requestCalendarPermissionsAsync: vi.fn(async () => ({ status: 'granted' })),
    getCalendarsAsync: vi.fn(async () => [{ id: 'ro', allowsModifications: false }, { id: 'primary', allowsModifications: true, isPrimary: true }]),
    getDefaultCalendarAsync: vi.fn(async () => ({ id: 'ios-default', allowsModifications: true })),
    createEventAsync: vi.fn(async (_cal: string, d: any) => { const id = 'evt-' + (++n); events.set(id, d); return id; }),
    updateEventAsync: vi.fn(async (id: string, d: any) => { events.set(id, d); return id; }),
    deleteEventAsync: vi.fn(async (id: string) => { events.delete(id); }),
    getEventAsync: vi.fn(async (id: string) => events.get(id) ?? null),
    EntityTypes: { EVENT: 'event' },
    ...over,
  };
}

describe('calendarSyncService: confirmation gate', () => {
  beforeEach(() => { __setNativeCalendarForTests(undefined); (Platform as any).OS = 'ios'; });

  it('treats only confirmed statuses as confirmed', () => {
    expect(isConfirmedTourStatus('tour_scheduled')).toBe(true);
    for (const s of ['sent', 'viewed', 'replied', 'tour_proposed', 'declined', 'closed', 'pending', null]) {
      expect(isConfirmedTourStatus(s as any)).toBe(false);
    }
  });

  it('never writes a pending or counter-proposed tour to the phone calendar', async () => {
    const cal = fakeCal();
    __setNativeCalendarForTests(cal as any);
    for (const status of ['sent', 'tour_proposed', 'pending']) {
      const r = await syncTourToNativeCalendar({ ...confirmed, tourId: 'p-' + status, status }, 'u1');
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.reason).toBe('not_confirmed');
    }
    expect(cal.requestCalendarPermissionsAsync).not.toHaveBeenCalled();
    expect(cal.createEventAsync).not.toHaveBeenCalled();
    expect(buildTourIcs({ ...confirmed, status: 'tour_proposed' })).toBeNull();
    expect(googleCalendarUrl({ ...confirmed, status: 'sent' })).toBeNull();
  });
});

describe('calendarSyncService: native expo-calendar', () => {
  beforeEach(() => { (Platform as any).OS = 'android'; });

  it('creates one event on the writable calendar with title, 30 min default, and 24h + 1h alerts', async () => {
    const cal = fakeCal();
    __setNativeCalendarForTests(cal as any);
    const r = await syncTourToNativeCalendar({ ...confirmed, tourId: 'nat-1' }, 'u-nat');
    expect(r).toMatchObject({ ok: true, action: 'created', eventId: 'evt-1' });
    expect(cal.createEventAsync).toHaveBeenCalledTimes(1);
    const [calId, details] = cal.createEventAsync.mock.calls[0];
    expect(calId).toBe('primary');
    expect(details.title).toBe('Rhome Tour: Sunny 1BR, Bushwick');
    expect(details.endDate.getTime() - details.startDate.getTime()).toBe(30 * 60000);
    expect(details.alarms.map((a: any) => a.relativeOffset)).toEqual([-1440, -60]);
    expect(details.location).toContain('Bushwick');
    expect(details.notes).toContain('https://rhomeapp.io/listing/lst-1');
    expect(details.notes).toContain('In-person tour');
    expect(await getStoredEventId('u-nat', 'nat-1')).toBe('evt-1');
  });

  it('updates the stored event instead of duplicating on re-confirm', async () => {
    const cal = fakeCal();
    __setNativeCalendarForTests(cal as any);
    await syncTourToNativeCalendar({ ...confirmed, tourId: 'nat-2' }, 'u-nat');
    const again = await syncTourToNativeCalendar({ ...confirmed, tourId: 'nat-2', startIso: '2026-12-31T20:00:00.000Z' }, 'u-nat');
    expect(again).toMatchObject({ ok: true, action: 'updated', eventId: 'evt-1' });
    expect(cal.createEventAsync).toHaveBeenCalledTimes(1);
    expect(cal.updateEventAsync).toHaveBeenCalledTimes(1);
  });

  it('recreates when the stored event was deleted by the user', async () => {
    const cal = fakeCal();
    __setNativeCalendarForTests(cal as any);
    await syncTourToNativeCalendar({ ...confirmed, tourId: 'nat-3' }, 'u-nat');
    cal.events.clear();
    const r = await syncTourToNativeCalendar({ ...confirmed, tourId: 'nat-3' }, 'u-nat');
    expect(r).toMatchObject({ ok: true, action: 'created' });
    expect(cal.createEventAsync).toHaveBeenCalledTimes(2);
  });

  it('removes the event on cancel and forgets the id', async () => {
    const cal = fakeCal();
    __setNativeCalendarForTests(cal as any);
    await syncTourToNativeCalendar({ ...confirmed, tourId: 'nat-4' }, 'u-nat');
    expect(await removeTourFromNativeCalendar('nat-4', 'u-nat')).toBe(true);
    expect(cal.deleteEventAsync).toHaveBeenCalledWith('evt-1');
    expect(await getStoredEventId('u-nat', 'nat-4')).toBeNull();
  });

  it('falls back cleanly when calendar permission is denied', async () => {
    const cal = fakeCal({ requestCalendarPermissionsAsync: vi.fn(async () => ({ status: 'denied' })) });
    __setNativeCalendarForTests(cal as any);
    const r = await syncTourToNativeCalendar({ ...confirmed, tourId: 'nat-5' }, 'u-nat');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('permission_denied');
    expect(cal.createEventAsync).not.toHaveBeenCalled();
  });

  it('reports when no writable calendar exists', async () => {
    const cal = fakeCal({ getCalendarsAsync: vi.fn(async () => [{ id: 'ro', allowsModifications: false }]) });
    __setNativeCalendarForTests(cal as any);
    const r = await syncTourToNativeCalendar({ ...confirmed, tourId: 'nat-6' }, 'u-nat');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('no_calendar');
  });
});

describe('calendarSyncService: web .ics and Google Calendar', () => {
  it('builds an RFC 5545 file with America/New_York VTIMEZONE, CRLF, and alarms', () => {
    const ics = buildTourIcs(confirmed, new Date('2026-12-28T17:00:00Z'))!;
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('VERSION:2.0');
    expect(ics).toContain('BEGIN:VTIMEZONE\r\nTZID:America/New_York');
    // 23:00 UTC on Dec 30 is 6:00 PM EST.
    expect(ics).toContain('DTSTART;TZID=America/New_York:20261230T180000');
    expect(ics).toContain('DTEND;TZID=America/New_York:20261230T183000');
    expect(ics).toContain('SUMMARY:Rhome Tour: Sunny 1BR\\, Bushwick');
    expect(ics).toContain('UID:rhome-tour-inq-1@rhomeapp.io');
    expect((ics.match(/BEGIN:VALARM/g) || []).length).toBe(2);
    expect(ics).toContain('TRIGGER:-PT24H');
    expect(ics).toContain('TRIGGER:-PT1H');
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');
  });

  it('handles daylight saving time in New York', () => {
    expect(icsNyLocal('2026-07-01T22:00:00Z')).toBe('20260701T180000');
    expect(icsNyLocal('2026-12-30T23:00:00Z')).toBe('20261230T180000');
  });

  it('folds long lines at 75 octets', () => {
    const folded = icsFold('DESCRIPTION:' + 'a'.repeat(200));
    for (const l of folded.split('\r\n')) expect(l.length).toBeLessThanOrEqual(75);
    expect(folded.split('\r\n').slice(1).every((l) => l.startsWith(' '))).toBe(true);
  });

  it('builds a Google Calendar template link in UTC with New York ctz', () => {
    const url = googleCalendarUrl(confirmed)!;
    expect(url.startsWith('https://calendar.google.com/calendar/render?')).toBe(true);
    const q = new URL(url).searchParams;
    expect(q.get('action')).toBe('TEMPLATE');
    expect(q.get('dates')).toBe('20261230T230000Z/20261230T233000Z');
    expect(q.get('text')).toBe('Rhome Tour: Sunny 1BR, Bushwick');
    expect(q.get('ctz')).toBe('America/New_York');
  });
});

describe('host availability slot generation and booking rules', () => {
  const now = new Date('2026-12-28T15:00:00Z'); // Monday Dec 28 2026, 10 AM ET
  const weekly = { weekday: 2, specificDate: null, startMinute: 17 * 60, endMinute: 19 * 60, slotMinutes: 30, tourType: 'in_person' as const, isOpen: true };

  it('knows weekdays of NY dates', () => {
    expect(weekdayOf('2026-12-29')).toBe(2); // Tuesday
  });

  it('splits weekly windows into tour-length slots in New York time', () => {
    const slots = generateOpenSlots([weekly], { now, days: 7 });
    expect(slots.map((s) => s.startIso)).toEqual([
      '2026-12-29T22:00:00.000Z', '2026-12-29T22:30:00.000Z', '2026-12-29T23:00:00.000Z', '2026-12-29T23:30:00.000Z',
    ]);
    expect(slots[0].date).toBe('2026-12-29');
  });

  it('includes one-date windows, skips paused windows, booked times, and times within the hour', () => {
    const dated = { ...weekly, weekday: null, specificDate: '2026-12-30', startMinute: 10 * 60, endMinute: 11 * 60, tourType: 'either' as const };
    const paused = { ...weekly, weekday: 3, isOpen: false };
    const slots = generateOpenSlots([weekly, dated, paused], { now, days: 7, bookedIso: ['2026-12-29T22:30:00Z'] });
    expect(slots.map((s) => s.startIso)).toEqual([
      '2026-12-29T22:00:00.000Z', '2026-12-29T23:00:00.000Z', '2026-12-29T23:30:00.000Z',
      '2026-12-30T15:00:00.000Z', '2026-12-30T15:30:00.000Z',
    ]);
    const soon = generateOpenSlots([{ ...weekly, weekday: 1, startMinute: 10 * 60, endMinute: 13 * 60 }], { now, days: 1 });
    // Monday 10 AM ET is now; slots starting within the next hour (10:00, 10:30, 11:00) are dropped.
    expect(soon.map((s) => s.startIso)).toEqual(['2026-12-28T16:30:00.000Z', '2026-12-28T17:00:00.000Z', '2026-12-28T17:30:00.000Z']);
  });

  it('groups slots by day and offers tour type choices', () => {
    const slots = generateOpenSlots([weekly], { now, days: 8 });
    const groups = groupSlotsByDate(slots);
    expect(groups.length).toBe(2);
    expect(tourTypeChoices('either')).toEqual(['in_person', 'virtual']);
    expect(tourTypeChoices('virtual')).toEqual(['virtual']);
  });

  it('validates windows', () => {
    expect(validateWindow(weekly)).toBeNull();
    expect(validateWindow({ ...weekly, endMinute: 16 * 60 })).toMatch(/after/);
    expect(validateWindow({ ...weekly, weekday: null })).toMatch(/either/);
    expect(validateWindow({ ...weekly, slotMinutes: 20 })).toMatch(/15, 30/);
  });

  it('only confirmed tours are calendar eligible (host acceptance required)', () => {
    expect(isCalendarEligible('tour_scheduled')).toBe(true);
    expect(isCalendarEligible('tour_proposed')).toBe(false);
    expect(isCalendarEligible('sent')).toBe(false);
  });
});

describe('Pi / Grok tour request prefill', () => {
  beforeEach(() => clearTourRequestPrefill());

  it('stores a prefill for the listing and hands it over once, without sending', () => {
    const iso = nyLocalToIso('2026-12-31', '18:00')!;
    setTourRequestPrefill({ listingId: 'L1', listingTitle: 'Loft', proposedTimes: [iso] });
    expect(peekTourRequestPrefill('L2')).toBeNull();
    const got = takeTourRequestPrefill('L1');
    expect(got?.proposedTimes).toEqual([iso]);
    expect(takeTourRequestPrefill('L1')).toBeNull();
    expect(PREFILL_REQUIRES_USER_CONFIRM).toBe(true);
  });

  it('normalizes New York wall-clock times from Pi', () => {
    expect(normalizeProposedTime('2026-12-31T18:00', nyLocalToIso)).toBe('2026-12-31T23:00:00.000Z');
    expect(normalizeProposedTime('nonsense', nyLocalToIso)).toBeNull();
  });
});

describe('wiring: host actions and confirmed-only calendar UI', () => {
  it('host sees Accept and Counter-propose, and calendar actions render only for confirmed tours', async () => {
    const fs = await import('node:fs');
    const host = fs.readFileSync('components/wholeApartment/HostApartmentInquiries.tsx', 'utf8');
    expect(host).toContain('Accept \${fmtTourTime(t)}');
    expect(host).toContain('Counter-propose \${fmtTourTime(sgIso)}');
    expect(host).toContain('<HostTourCalendar');
    expect(host).toContain('<HostTourAvailabilityEditor');
    const actions = fs.readFileSync('components/tours/TourCalendarActions.tsx', 'utf8');
    expect(actions).toContain('if (!confirmed) return null;');
    expect(actions).toContain("role !== 'renter'");
    const sheet = fs.readFileSync('components/wholeApartment/ApartmentInquirySheet.tsx', 'utf8');
    expect(sheet).toContain('takeTourRequestPrefill(listingId)');
    expect(sheet).toContain('bookListingTourSlot');
  });
});
