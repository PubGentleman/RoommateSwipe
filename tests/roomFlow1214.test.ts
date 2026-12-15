import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  openRoomsFor, peopleLivingNow, roomFlowSummary, roomFlowError, othersLiveHereLabel, rentLabelFor, reviewRentNote, hasBedrooms,
} from '../utils/roomFlow';

const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

describe('openRoomsFor matches the generated listings.rooms_available column', () => {
  it('bedrooms - (host lives in ? 1 : 0) - existing roommates', () => {
    expect(openRoomsFor({ bedrooms: 2, hostLivesIn: true, existingRoommates: 0 })).toBe(1);
    expect(openRoomsFor({ bedrooms: 3, hostLivesIn: false, existingRoommates: 0 })).toBe(3);
    expect(openRoomsFor({ bedrooms: 3, hostLivesIn: false, existingRoommates: 1 })).toBe(2);
    expect(openRoomsFor({ bedrooms: 3, hostLivesIn: true, existingRoommates: 1 })).toBe(1);
    expect(openRoomsFor({ bedrooms: 2, hostLivesIn: true, existingRoommates: 1 })).toBe(0);
    expect(openRoomsFor({ bedrooms: 1, hostLivesIn: true, existingRoommates: 1 })).toBe(-1);
  });
  it('accepts the web form strings', () => {
    expect(openRoomsFor({ bedrooms: '2', hostLivesIn: true, existingRoommates: '' })).toBe(1);
    expect(openRoomsFor({ bedrooms: '3', hostLivesIn: false, existingRoommates: '1' })).toBe(2);
  });
  it('counts people living now including the host', () => {
    expect(peopleLivingNow({ bedrooms: 2, hostLivesIn: true, existingRoommates: 0 })).toBe(1);
    expect(peopleLivingNow({ bedrooms: 2, hostLivesIn: true, existingRoommates: 1 })).toBe(2);
    expect(peopleLivingNow({ bedrooms: 3, hostLivesIn: false, existingRoommates: 2 })).toBe(2);
  });
  it('knows when bedrooms is not filled in yet', () => {
    expect(hasBedrooms('')).toBe(false);
    expect(hasBedrooms(null)).toBe(false);
    expect(hasBedrooms('2')).toBe(true);
    expect(hasBedrooms(3)).toBe(true);
  });
});

describe('roomFlowSummary', () => {
  it('host lives in a 2-bed and rents 1 room (the "0 roommates" case)', () => {
    expect(roomFlowSummary({ bedrooms: 2, hostLivesIn: true, existingRoommates: 0 })).toBe('1 person lives here now: you. 1 room open.');
  });
  it('host lives there plus 1 roommate', () => {
    expect(roomFlowSummary({ bedrooms: 3, hostLivesIn: true, existingRoommates: 1 })).toBe('2 people will live here: you plus 1 roommate. 1 room open.');
    expect(roomFlowSummary({ bedrooms: 4, hostLivesIn: true, existingRoommates: 1 })).toBe('2 people will live here: you plus 1 roommate. 2 rooms open.');
    expect(roomFlowSummary({ bedrooms: 5, hostLivesIn: true, existingRoommates: 2 })).toBe('3 people will live here: you plus 2 roommates. 2 rooms open.');
  });
  it('nobody living there', () => {
    expect(roomFlowSummary({ bedrooms: 3, hostLivesIn: false, existingRoommates: 0 })).toBe('3-bedroom, nobody living here now. 3 rooms open.');
    expect(roomFlowSummary({ bedrooms: 2, hostLivesIn: false, existingRoommates: 0 })).toBe('2-bedroom, nobody living here now. 2 rooms open.');
    expect(roomFlowSummary({ bedrooms: 1, hostLivesIn: false, existingRoommates: 0 })).toBe('1-bedroom, nobody living here now. 1 room open.');
  });
  it('others live there but not the host', () => {
    expect(roomFlowSummary({ bedrooms: 3, hostLivesIn: false, existingRoommates: 1 })).toBe('1 person lives here now. 2 rooms open.');
    expect(roomFlowSummary({ bedrooms: 4, hostLivesIn: false, existingRoommates: 2 })).toBe('2 people live here now. 2 rooms open.');
  });
  it('says no rooms open when full, and waits for bedrooms', () => {
    expect(roomFlowSummary({ bedrooms: 2, hostLivesIn: true, existingRoommates: 1 })).toBe('2 people will live here: you plus 1 roommate. No rooms open.');
    expect(roomFlowSummary({ bedrooms: '', hostLivesIn: true, existingRoommates: 0 })).toBeNull();
  });
});

describe('roomFlowError', () => {
  it('errors when open rooms would be 0 or fewer', () => {
    expect(roomFlowError({ bedrooms: 2, hostLivesIn: true, existingRoommates: 1 })).toBe("With 2 bedrooms and 2 people living here, there's no room to rent.");
    expect(roomFlowError({ bedrooms: 2, hostLivesIn: false, existingRoommates: 2 })).toBe("With 2 bedrooms and 2 people living here, there's no room to rent.");
    expect(roomFlowError({ bedrooms: 1, hostLivesIn: true, existingRoommates: 0 })).toBe("With 1 bedroom and 1 person living here, there's no room to rent.");
    expect(roomFlowError({ bedrooms: 0, hostLivesIn: false, existingRoommates: 0 })).toBe("With 0 bedrooms, there's no room to rent.");
  });
  it('no error while at least one room is open or bedrooms are empty', () => {
    expect(roomFlowError({ bedrooms: 2, hostLivesIn: true, existingRoommates: 0 })).toBeNull();
    expect(roomFlowError({ bedrooms: 3, hostLivesIn: false, existingRoommates: 0 })).toBeNull();
    expect(roomFlowError({ bedrooms: '', hostLivesIn: true, existingRoommates: 5 })).toBeNull();
  });
});

describe('labels', () => {
  it('other-people label adapts to the host living there', () => {
    expect(othersLiveHereLabel(true)).toBe('How many other people live here now, besides you?');
    expect(othersLiveHereLabel(false)).toBe('How many other people live here now?');
    expect(othersLiveHereLabel(false, true)).toBe('How many people live here now?');
  });
  it('rent label: 1 open room', () => {
    expect(rentLabelFor({ bedrooms: 2, hostLivesIn: true, existingRoommates: 0 }, 1200)).toEqual({ label: 'Rent for this room', perRoomHint: null, openRooms: 1 });
  });
  it('rent label: more than 1 open room is the total, with per-room hint', () => {
    expect(rentLabelFor({ bedrooms: 3, hostLivesIn: false, existingRoommates: 0 }, 3600)).toEqual({ label: 'Total monthly rent for the 3 open rooms', perRoomHint: '≈ $1,200 per room', openRooms: 3 });
    expect(rentLabelFor({ bedrooms: 2, hostLivesIn: false, existingRoommates: 0 }, '2400').perRoomHint).toBe('≈ $1,200 per room');
    expect(rentLabelFor({ bedrooms: 2, hostLivesIn: false, existingRoommates: 0 }, '').perRoomHint).toBeNull();
  });
  it('rent label: entire unit and empty bedrooms keep "Monthly rent"', () => {
    expect(rentLabelFor({ bedrooms: 3, hostLivesIn: false, existingRoommates: 0 }, 3600, { entire: true }).label).toBe('Monthly rent');
    expect(rentLabelFor({ bedrooms: '', hostLivesIn: false, existingRoommates: 0 }, 3600).label).toBe('Monthly rent');
  });
  it('review rent note', () => {
    expect(reviewRentNote({ bedrooms: 2, hostLivesIn: true, existingRoommates: 0 }, 1200)).toBe('Rent for this room');
    expect(reviewRentNote({ bedrooms: 2, hostLivesIn: false, existingRoommates: 0 }, 2400)).toBe('Total for 2 open rooms · ≈ $1,200 per room');
    expect(reviewRentNote({ bedrooms: 2, hostLivesIn: false, existingRoommates: 0 }, 2400, { entire: true })).toBeNull();
  });
});

describe('wizards use the Who lives here now section', () => {
  it('web wizard', () => {
    const web = read('screens/web/WebCreateListingScreen.tsx');
    expect(web).toMatch(/Who lives here now\?/);
    expect(web).toMatch(/Do you live here\?/);
    expect(web).not.toMatch(/label="Existing roommates"/);
    expect(web).toMatch(/web-rooms-summary/);
    expect(web).toMatch(/web-review-rooms-summary/);
    expect(web).toMatch(/if \(roomsError\) missing\.push\('roomsOpen'\)/);
    // Entire units still save host_lives_in false and 0 existing roommates.
    expect(web).toMatch(/existing_roommates_count: form\.roomType === 'entire' \? 0/);
  });
  it('phone wizard', () => {
    const phone = read('screens/host/CreateEditListingScreen.tsx');
    expect(phone).toMatch(/key: 'living', title: 'Who lives here now\?'/);
    expect(phone).toMatch(/othersLiveHereLabel\(hostLivesIn\)/);
    expect(phone).not.toMatch(/'Existing Roommates',/);
    expect(phone).toMatch(/renderReviewSection\('Who lives here now\?', 'living'/);
  });
});
