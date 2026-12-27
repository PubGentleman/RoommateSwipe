import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ageFromBirthday,
  normalizeStoredAge,
  displayAgeOf,
  nameWithAge,
  viewerIsHostSide,
  canShowRenterAgeToViewer,
  renterAgeForViewer,
  canShowOwnAge,
  ownAgeOf,
  canShowLiveInHostAge,
  liveInHostAgeForListing,
  canShowLiveInHostAgeOnProfile,
  liveInHostAgeOnProfile,
  ownAgeSyncValue,
} from '../utils/ageDisplay';
import { birthdayProblem } from '../utils/signupValidation';
import { HOST_HIDDEN_RENTER_COLUMNS } from '../lib/publicColumns';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const NOW = new Date(2026, 11, 26); // Dec 26 2026, local time

describe('age formatting', () => {
  it('works out age from a birthday, respecting the birthday not yet reached this year', () => {
    expect(ageFromBirthday('1999-06-15', NOW)).toBe(27);
    expect(ageFromBirthday('1999-12-27', NOW)).toBe(26);
    expect(ageFromBirthday('1999-12-26', NOW)).toBe(27);
    expect(ageFromBirthday('1999-06-15T00:00:00Z', NOW)).toBe(27);
  });

  it('omits missing, invalid and under-18 values', () => {
    for (const v of [null, undefined, '', 'not a date', '2010-01-01', '1800-01-01']) expect(ageFromBirthday(v as any, NOW)).toBeNull();
    for (const v of [null, undefined, 0, '', 'abc', 17, 121, NaN]) expect(normalizeStoredAge(v as any)).toBeNull();
    expect(normalizeStoredAge(27)).toBe(27);
    expect(normalizeStoredAge('31')).toBe(31);
  });

  it('prefers the birthday (own row) and falls back to stored users.age', () => {
    expect(displayAgeOf({ age: null, birthday: '1990-01-01' }, NOW)).toBe(36);
    expect(displayAgeOf({ age: 27 }, NOW)).toBe(27);
    expect(displayAgeOf({ age: null }, NOW)).toBeNull();
    expect(displayAgeOf(null, NOW)).toBeNull();
  });

  it('formats "Name, 27" and leaves the name alone when age is missing', () => {
    expect(nameWithAge('Ann B.', 27)).toBe('Ann B., 27');
    expect(nameWithAge('Ann B.', null)).toBe('Ann B.');
    expect(nameWithAge('Ann B.', 0)).toBe('Ann B.');
    expect(nameWithAge('Ann B.', 16)).toBe('Ann B.');
  });
});

describe('renter age: roommate-side viewers only', () => {
  const renter = { id: 'r1', role: 'renter' };
  const subject = { id: 'r2', role: 'renter', age: 27 };

  it('renters see another renter age', () => {
    expect(canShowRenterAgeToViewer(renter, subject)).toBe(true);
    expect(renterAgeForViewer(renter, subject, NOW)).toBe(27);
  });

  it('an individual host browsing roommates in renter mode is a roommate-side viewer', () => {
    expect(viewerIsHostSide({ id: 'h1', role: 'host', hostType: 'individual', activeMode: 'renter' })).toBe(false);
    expect(renterAgeForViewer({ id: 'h1', role: 'host', hostType: 'individual', activeMode: 'renter' }, subject, NOW)).toBe(27);
  });

  it('host-side viewers never see a renter age (non-resident hosts, live-in hosts in host mode, agents, brokers, companies)', () => {
    const hostSide = [
      { id: 'h1', role: 'host', hostType: 'individual', activeMode: 'host' },
      { id: 'h2', role: 'host', hostType: 'individual' },
      { id: 'a1', role: 'host', hostType: 'agent', activeMode: 'renter' },
      { id: 'b1', role: 'host', hostType: 'broker' },
      { id: 'c1', role: 'host', hostType: 'company', activeMode: 'renter' },
    ];
    for (const v of hostSide) {
      expect(viewerIsHostSide(v), JSON.stringify(v)).toBe(true);
      expect(renterAgeForViewer(v, subject, NOW), JSON.stringify(v)).toBeNull();
    }
  });

  it('signed-out / unknown viewers never see a renter age', () => {
    expect(renterAgeForViewer(null, subject, NOW)).toBeNull();
    expect(renterAgeForViewer(undefined, subject, NOW)).toBeNull();
  });

  it('missing age is omitted gracefully', () => {
    expect(renterAgeForViewer(renter, { id: 'r3', role: 'renter', age: null }, NOW)).toBeNull();
  });

  it('host-facing renter payloads still hide age, birthday, occupation and zodiac', () => {
    for (const k of ['age', 'occupation', 'what_i_do', 'zodiac_sign']) expect(HOST_HIDDEN_RENTER_COLUMNS as readonly string[]).toContain(k);
    for (const f of ['screens/web/WebRenterProfileDetailScreen.tsx', 'screens/host/RenterProfileDetailScreen.tsx']) {
      expect(read(f)).not.toMatch(/ageDisplay/);
    }
  });
});

describe('own profile age', () => {
  it('renters and individual hosts see their own age from their own birthday', () => {
    expect(ownAgeOf({ id: 'r1', role: 'renter', birthday: '1999-06-15' } as any, NOW)).toBe(27);
    expect(ownAgeOf({ id: 'h1', role: 'host', hostType: 'individual', birthday: '1985-01-01' } as any, NOW)).toBe(41);
  });

  it('agents, brokers and companies do not get an own-age line', () => {
    for (const ht of ['agent', 'broker', 'company']) {
      expect(canShowOwnAge({ role: 'host', hostType: ht })).toBe(false);
      expect(ownAgeOf({ role: 'host', hostType: ht, birthday: '1985-01-01' } as any, NOW)).toBeNull();
    }
  });

  it('own age sync writes only a changed, valid 18+ age for renters and individual hosts', () => {
    expect(ownAgeSyncValue({ role: 'renter', birthday: '1999-06-15', age: null }, NOW)).toBe(27);
    expect(ownAgeSyncValue({ role: 'host', host_type: 'individual', birthday: '1999-06-15', age: 26 }, NOW)).toBe(27);
    expect(ownAgeSyncValue({ role: 'renter', birthday: '1999-06-15', age: 27 }, NOW)).toBeNull();
    expect(ownAgeSyncValue({ role: 'renter', birthday: null, age: null }, NOW)).toBeNull();
    expect(ownAgeSyncValue({ role: 'renter', birthday: '2012-06-15', age: null }, NOW)).toBeNull();
    expect(ownAgeSyncValue({ role: 'host', host_type: 'agent', birthday: '1999-06-15', age: null }, NOW)).toBeNull();
    expect(ownAgeSyncValue({ role: 'host', host_type: 'company', birthday: '1999-06-15', age: null }, NOW)).toBeNull();
  });
});

describe('live-in host age: eligible shared-housing listings only', () => {
  const host = { role: 'host', host_type: 'individual', age: 41 };
  const liveInRoom = { host_lives_in: true, room_type: 'room', hostType: 'individual' };

  it('allowed for host_lives_in + room / shared room + individual host', () => {
    expect(canShowLiveInHostAge(liveInRoom, host)).toBe(true);
    expect(liveInHostAgeForListing(liveInRoom, host, NOW)).toBe(41);
    expect(canShowLiveInHostAge({ hostLivesIn: true, roomType: 'shared_room', hostType: 'individual' }, host)).toBe(true);
    expect(canShowLiveInHostAge({ host_lives_in: true, roomTypeRaw: 'shared_room' }, host)).toBe(true);
    expect(canShowLiveInHostAge({ hostLivesIn: true, type: 'Private Room', listingType: 'room' }, host)).toBe(true);
  });

  it('hidden for non-resident hosts', () => {
    expect(canShowLiveInHostAge({ ...liveInRoom, host_lives_in: false }, host)).toBe(false);
    expect(canShowLiveInHostAge({ ...liveInRoom, host_lives_in: null }, host)).toBe(false);
    expect(canShowLiveInHostAge({ room_type: 'room', hostType: 'individual' }, host)).toBe(false);
    expect(liveInHostAgeForListing({ ...liveInRoom, host_lives_in: false }, host, NOW)).toBeNull();
  });

  it('hidden for whole-unit / entire-place listings even when the host lives there', () => {
    expect(canShowLiveInHostAge({ host_lives_in: true, room_type: 'entire', hostType: 'individual' }, host)).toBe(false);
    expect(canShowLiveInHostAge({ host_lives_in: true, room_type: 'room', listing_type: 'entire_apartment', hostType: 'individual' }, host)).toBe(false);
    expect(canShowLiveInHostAge({ hostLivesIn: true, type: 'Entire Unit' }, host)).toBe(false);
  });

  it('hidden for agents, brokers and companies, and when an agent is assigned', () => {
    for (const ht of ['agent', 'broker', 'company']) {
      expect(canShowLiveInHostAge({ ...liveInRoom, hostType: ht }, host), ht).toBe(false);
      expect(canShowLiveInHostAge({ host_lives_in: true, room_type: 'room' }, { host_type: ht, age: 41 } as any), ht).toBe(false);
    }
    expect(canShowLiveInHostAge({ ...liveInRoom, assigned_agent_id: 'a1' }, host)).toBe(false);
  });

  it('hidden when the host type is unknown or the room kind is unknown', () => {
    expect(canShowLiveInHostAge({ host_lives_in: true, room_type: 'room' }, null)).toBe(false);
    expect(canShowLiveInHostAge({ host_lives_in: true, hostType: 'individual' }, host)).toBe(false);
    expect(canShowLiveInHostAge(null, host)).toBe(false);
  });

  it('missing host age is omitted', () => {
    expect(liveInHostAgeForListing(liveInRoom, { ...host, age: null }, NOW)).toBeNull();
  });

  it('never uses another person\'s birthday even if present', () => {
    expect(liveInHostAgeForListing(liveInRoom, { ...host, age: null, birthday: '1985-01-01' } as any, NOW)).toBeNull();
  });

  it('host public profile shows age only for an individual host with an eligible live-in room listing', () => {
    expect(liveInHostAgeOnProfile(host as any, [{ hostLivesIn: false, roomType: 'room' }, { hostLivesIn: true, roomType: 'shared_room' }], 'individual')).toBe(41);
    expect(liveInHostAgeOnProfile(host as any, [{ hostLivesIn: true, roomType: 'entire' }], 'individual')).toBeNull();
    expect(liveInHostAgeOnProfile(host as any, [{ hostLivesIn: false, roomType: 'room' }], 'individual')).toBeNull();
    expect(liveInHostAgeOnProfile(host as any, [], 'individual')).toBeNull();
    expect(canShowLiveInHostAgeOnProfile(host, [{ hostLivesIn: true, roomType: 'room' }], 'agent')).toBe(false);
    expect(canShowLiveInHostAgeOnProfile(host, [{ hostLivesIn: true, roomType: 'room' }], 'company')).toBe(false);
    expect(canShowLiveInHostAgeOnProfile({ age: 41 } as any, [{ hostLivesIn: true, roomType: 'room' }], null)).toBe(false);
    expect(canShowLiveInHostAgeOnProfile(host as any, [{ hostLivesIn: true, roomType: 'room' }], null)).toBe(true);
  });
});

describe('18+ validation stays enforced', () => {
  it('birthday check rejects under 18 and accepts adults', () => {
    expect(birthdayProblem('2012-01-01', new Date(Date.UTC(2026, 11, 26)))).toBeTruthy();
    expect(birthdayProblem('1999-06-15', new Date(Date.UTC(2026, 11, 26)))).toBeNull();
  });

  it('birthday stays set-once on the server with the 18+ rule', () => {
    const sql = read('supabase/drafts/fixes/15_birthday_required_and_age_check.sql');
    expect(sql).toContain("interval '18 years'");
  });
});

describe('wiring', () => {
  it('renter cards, roommate detail and own profiles use the shared helpers', () => {
    for (const f of [
      'screens/renter/RoommatesScreen.tsx',
      'screens/web/WebRoommatesScreen.tsx',
      'screens/web/WebRoommateDetailScreen.tsx',
    ]) expect(read(f), f).toContain('renterAgeForViewer(');
    for (const f of ['screens/shared/ProfileScreen.tsx', 'screens/web/WebProfileScreen.tsx', 'screens/web/_hostAccount.tsx']) {
      expect(read(f), f).toContain('ownAgeOf(');
    }
  });

  it('host cards, listing detail and host profiles use the live-in gate', () => {
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('liveInHostAgeForListing(');
    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain('liveInHostAgeForListing(');
    expect(read('screens/renter/HostPublicProfileScreen.tsx')).toContain('liveInHostAgeOnProfile(');
    expect(read('screens/web/WebHostPublicProfileScreen.tsx')).toContain('liveInHostAgeOnProfile(');
  });

  it('Pi / AI code does not import the age display helper', () => {
    for (const f of ['supabase/functions/_shared/matching/pi.ts', 'supabase/functions/_shared/pi-utils.ts']) {
      expect(read(f)).not.toContain('ageDisplay');
    }
  });
});
