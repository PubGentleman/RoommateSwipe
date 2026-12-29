/** Rooms for rent (draft 195, Dec 15 2026). Pure helpers, editor validation, apartment fit best-room, flags + back-compat. */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import {
  normalizeRoom, openRooms, effectiveOpenRooms, roomsFromRent, roomsNextAvailable, bestRoomFor, cheapestRoomsForGroup,
  roomsBudgetBand, anyRoomInBudget, roomsPromptLines, roomsForRentEnabledFromEnv, type ListingRoom,
} from '../supabase/functions/_shared/roomsForRent';
import {
  blankRoomDraft, validateRoomDrafts, listingRentFromDrafts, cheapestDraftRent, roomsCardPrice, roomsOpenText,
  wantedRoomsText, formatRoomDateInput, roomDateToIso, resizeRoomDrafts, draftToRow, type RoomDraft,
} from '../utils/roomsForRent';
import { scoreApartmentFit, type FitNeeds, type FitListing } from '../utils/apartmentFit';

const room = (n: number, rent: number, extra: Partial<ListingRoom> = {}): ListingRoom => ({
  id: 'r' + n, listing_id: 'L1', position: n, label: null, rent, size_sqft: null, notes: null, private_bath: false,
  available_date: null, photo_urls: [], status: 'open', ...extra,
});
const rooms = [room(1, 1400, { available_date: '2027-02-01' }), room(2, 1100, { available_date: '2027-01-01' }), room(3, 1600, { status: 'rented' })];

const draft = (rent: number | null, label = '', extra: Partial<RoomDraft> = {}): RoomDraft => ({ ...blankRoomDraft(), rent, label, ...extra });

describe('shared room helpers', () => {
  it('normalizes rows and drops bad ones', () => {
    expect(normalizeRoom({ id: 'a', listing_id: 'L', position: 1, rent: '1200', status: 'open' })?.rent).toBe(1200);
    expect(normalizeRoom({ id: 'a', listing_id: 'L', rent: 0 })).toBeNull();
    expect(normalizeRoom(null)).toBeNull();
  });
  it('open rooms, from-rent, next date', () => {
    expect(openRooms(rooms).map((r) => r.id).sort()).toEqual(['r1', 'r2']);
    expect(roomsFromRent(rooms)).toBe(1100);
    expect(roomsNextAvailable(rooms)).toBe('2027-01-01');
    expect(roomsBudgetBand(rooms)).toEqual({ min: 1100, max: 1400 });
  });
  it('effective open rooms: rows win, capped by rooms_available; no rows = rooms_available (back-compat)', () => {
    expect(effectiveOpenRooms({ rooms_available: 3 }, rooms)).toBe(2);
    expect(effectiveOpenRooms({ rooms_available: 3 }, [])).toBe(3);
    expect(effectiveOpenRooms({ rooms_available: 3, open_rooms_count: 1 }, null)).toBe(1);
  });
  it('best room uses per-room price, not the average', () => {
    expect(bestRoomFor(rooms, { budgetMax: 1150 })?.room.id).toBe('r2');
    // average of open rooms is 1250 (over budget), but one room fits
    expect(anyRoomInBudget(rooms, null, 1150)).toBe(true);
    expect(anyRoomInBudget(rooms, null, 1000)).toBe(false);
    expect(anyRoomInBudget(rooms, 1500, null)).toBe(false); // the 1600 room is rented
  });
  it('group takes the cheapest N open rooms; latest date is move-in', () => {
    const g = cheapestRoomsForGroup(rooms, 2, null)!;
    expect(g.totalRent).toBe(2500);
    expect(g.maxShare).toBe(1400);
    expect(g.availableDate).toBe('2027-02-01');
    expect(cheapestRoomsForGroup(rooms, 3, null)).toBeNull();
  });
  it('prompt lines only list open rooms and strip newlines from labels', () => {
    const lines = roomsPromptLines([room(1, 1000, { label: 'Front\nroom' }), room(2, 900, { status: 'rented' })]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('Front room');
  });
  it('Edge flag is off unless env says true', () => {
    expect(roomsForRentEnabledFromEnv()).toBe(false);
  });
});

describe('host room editor validation', () => {
  it('needs every open room priced in range', () => {
    expect(validateRoomDrafts([draft(1000)], { openRooms: 2 }).ok).toBe(false);
    expect(validateRoomDrafts([draft(1000), draft(150)], { openRooms: 2 }).message).toMatch(/between \$200 and \$50,000/);
    expect(validateRoomDrafts([draft(1000), draft(1200)], { openRooms: 2 }).ok).toBe(true);
    expect(validateRoomDrafts([draft(1000)], { openRooms: 1 }).ok).toBe(false);
  });
  it('NY deposit cap: deposit may not exceed any room rent', () => {
    const v = validateRoomDrafts([draft(900), draft(1500)], { openRooms: 2, depositAmount: 1000 });
    expect(v.ok).toBe(false);
    expect(v.message).toMatch(/more than one month's rent/);
    expect(validateRoomDrafts([draft(1000), draft(1500)], { openRooms: 2, depositAmount: 1000 }).ok).toBe(true);
  });
  it('rejects duplicate names, bad dates and removed photos', () => {
    expect(validateRoomDrafts([draft(1000, 'A'), draft(1100, 'a')], { openRooms: 2 }).ok).toBe(false);
    expect(validateRoomDrafts([draft(1000, '', { availableDate: '13-40-2027' }), draft(1100)], { openRooms: 2 }).ok).toBe(false);
    expect(validateRoomDrafts([draft(1000, '', { photoUrls: ['x'] }), draft(1100)], { openRooms: 2, listingPhotos: ['y'] }).ok).toBe(false);
  });
  it('listing rent = total, deposit check uses cheapest room', () => {
    expect(listingRentFromDrafts([draft(1000), draft(1200)])).toBe(2200);
    expect(cheapestDraftRent([draft(1000), draft(1200)])).toBe(1000);
  });
  it('resize keeps existing rooms and date helpers round-trip', () => {
    const d = resizeRoomDrafts([draft(1000, 'A')], 3);
    expect(d).toHaveLength(3);
    expect(d[0].label).toBe('A');
    expect(formatRoomDateInput('01152027')).toBe('01-15-2027');
    expect(roomDateToIso('01-15-2027')).toBe('2027-01-15');
    expect(roomDateToIso('')).toBe('');
    const row = draftToRow(draft(1000, ' Back ', { availableDate: '01-15-2027' }), 'L1', 2);
    expect(row).toMatchObject({ listing_id: 'L1', position: 2, rent: 1000, available_date: '2027-01-15' });
  });
});

describe('renter display', () => {
  it('card price', () => {
    expect(roomsCardPrice({ rooms })).toBe('Rooms from $1,100');
    expect(roomsCardPrice({ rooms: [room(1, 900), room(2, 900)] })).toBe('$900/room');
    expect(roomsCardPrice({ roomsFromRent: 1000, openRoomsCount: 2 })).toBe('Rooms from $1,000');
    expect(roomsCardPrice({})).toBeNull(); // existing listings: caller keeps $rent/mo
    expect(roomsCardPrice({ rooms: [room(1, 900, { status: 'rented' })] })).toBeNull();
  });
  it('open text and host wants line', () => {
    expect(roomsOpenText(rooms)).toBe('2 of 3 rooms open');
    expect(wantedRoomsText(['r2'], rooms)).toBe('Wants: Room 2 ($1,100)');
    expect(wantedRoomsText([], rooms)).toBeNull();
  });
});

describe('apartment fit uses the best room', () => {
  const needs: FitNeeds = {
    kind: 'room', budgetMax: 1150, moveInDate: '2027-01-01', preferredAreas: [], roomType: null, bedroomsNeeded: null,
    groupSize: null, hasDogs: false, hasCats: false, leaseMonths: null,
  };
  const listing: FitListing = { rent: 2500, roomType: 'private', listingType: 'room', availableDate: '2027-03-01', neighborhood: 'Astoria' };
  it('no rooms = unchanged behaviour (whole rent scored)', () => {
    const r = scoreApartmentFit(needs, listing);
    expect(r.status).toBe('ok');
    if (r.status === 'ok') expect(r.bestRoomId).toBeUndefined();
  });
  it('with rooms the fitting room is picked and scores higher', () => {
    const before = scoreApartmentFit(needs, listing);
    const after = scoreApartmentFit(needs, { ...listing, rooms });
    expect(after.status).toBe('ok');
    if (after.status === 'ok' && before.status === 'ok') {
      expect(after.bestRoomId).toBe('r2');
      expect(after.score).toBeGreaterThan(before.score);
    }
  });
});

describe('flags and wiring', () => {
  const read = (p: string) => fs.readFileSync(p, 'utf8');
  it('client flag defaults to false and is re-exported', () => {
    expect(read('constants/roomsForRentFlag.ts')).toMatch(/EXPO_PUBLIC_ROOMS_FOR_RENT_ENABLED,\s*false\)/);
    expect(read('constants/featureFlags.ts')).toContain('ROOMS_FOR_RENT_ENABLED');
  });
  it('service is a no-op when off and tolerates the missing table', () => {
    const s = read('services/listingRoomsService.ts');
    expect(s).toContain('ROOMS_FOR_RENT_ENABLED');
    expect(s).toContain('isMissingRoomsTable');
  });
  it('edge functions are gated on ROOMS_FOR_RENT_ENABLED', () => {
    for (const f of ['supabase/functions/match-groups-to-listings/index.ts', 'supabase/functions/pi-host-matchmaker/index.ts']) {
      expect(read(f)).toContain('roomsForRentEnabledFromEnv');
    }
  });
  it('SQL draft is not a migration and has a rollback', () => {
    expect(fs.existsSync('supabase/drafts/195_rooms_for_rent_APPLIED_IN_PROD.sql')).toBe(true);
    expect(fs.existsSync('supabase/drafts/195_rooms_for_rent.rollback.sql')).toBe(true);
    expect(fs.readdirSync('supabase/migrations').some((f) => /rooms_for_rent/i.test(f))).toBe(false);
  });
});

describe('Under $2k quick filter uses per-room prices (flag-rooms-1222)', () => {
  const read = (f: string) => fs.readFileSync(f, 'utf8');
  it('web Explore: a listing priced room by room matches when any open room is under $2k', () => {
    const w = read('screens/web/WebExploreScreen.tsx');
    expect(w).toMatch(/let effectiveMax = effectiveExploreMaxPrice\(advanced\.maxPrice, activeQuick\);\s*(effectiveMax = phraseFilters[^\n]*\n\s*)?(if \(phraseFilters[^\n]*\n\s*)?if \(advanced\.minPrice != null \|\| effectiveMax != null\) \{\s*list = list\.filter\(\(l\) => \(l\.rooms && l\.rooms\.length\s*\? anyRoomInBudget\(l\.rooms, advanced\.minPrice, effectiveMax\)/);
  });
  it('native Explore: same rule, keeping the <= $2,000 comparison', () => {
    const s = read('screens/renter/ExploreScreen.tsx');
    expect(s).toMatch(/activeQuickFilters\.has\('under2k'\)( && phraseFilters\.maxPrice == null)?\) \{\s*filtered = filtered\.filter\(p => \{\s*(\/\/[^\n]*\n\s*)?if \(ROOMS_FOR_RENT_ENABLED && p\.rooms\?\.length\) return anyRoomInBudget\(p\.rooms, null, 2000\);/);
  });
  it('anyRoomInBudget ignores rented rooms', () => {
    const rs = [room(1, 1000), room(2, 2500), room(3, 900, { status: 'rented' })];
    expect(anyRoomInBudget(rs, null, 1999)).toBe(true);
    expect(anyRoomInBudget([room(1, 2100), room(2, 2500), room(3, 900, { status: 'rented' })], null, 1999)).toBe(false);
  });
});
