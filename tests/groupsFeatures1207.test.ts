import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { filterGroups, buildDeck, areaOptions, activeFilterCount, openSpots, parseMoney, parseDateInput, DEFAULT_GROUP_FILTERS, type OpenGroupRow } from '../utils/groupBrowse';
import { nyLocalToIso, fmtShowingTime, isMissingRpc } from '../services/groupFeaturesService';
import { routeRoles, profileMenuFor } from '../utils/roleAccess';

const code = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const G = (o: Partial<OpenGroupRow>): OpenGroupRow => ({ id: Math.random().toString(36), name: 'G', city: 'Brooklyn', max_members: 4, member_count: 2, ...o });

describe('group search and filters', () => {
  const rows = [
    G({ id: 'a', name: 'Park Slope crew', city: 'Brooklyn', budget_min: 1200, budget_max: 1600, move_in_date: '2027-01-15', max_members: 3, member_count: 1 }),
    G({ id: 'b', name: 'Astoria', city: 'Queens', budget_min: 900, budget_max: 1100, move_in_date: '2027-03-01', max_members: 4, member_count: 3 }),
    G({ id: 'c', name: 'Full one', city: 'Brooklyn', max_members: 2, member_count: 2 }),
    G({ id: 'd', name: 'Mine', city: 'Brooklyn', is_member: true }),
    G({ id: 'e', name: 'No dates', city: 'Manhattan', budget_min: null, budget_max: null, move_in_date: null, max_members: 4, member_count: 1 }),
  ];
  const ids = (r: OpenGroupRow[]) => r.map((x) => x.id).sort().join(',');
  it('defaults hide full groups and my own groups', () => expect(ids(filterGroups(rows, DEFAULT_GROUP_FILTERS))).toBe('a,b,e'));
  it('name / area text', () => expect(ids(filterGroups(rows, { ...DEFAULT_GROUP_FILTERS, q: 'slope' }))).toBe('a'));
  it('borough', () => expect(ids(filterGroups(rows, { ...DEFAULT_GROUP_FILTERS, area: 'queens' }))).toBe('b'));
  it('budget overlap', () => {
    expect(ids(filterGroups(rows, { ...DEFAULT_GROUP_FILTERS, maxBudget: 1000 }))).toBe('b,e');
    expect(ids(filterGroups(rows, { ...DEFAULT_GROUP_FILTERS, minBudget: 1500 }))).toBe('a,e');
  });
  it('move-in by (flexible passes)', () => expect(ids(filterGroups(rows, { ...DEFAULT_GROUP_FILTERS, moveInBy: '2027-02-01' }))).toBe('a,e'));
  it('size and open spots', () => {
    expect(ids(filterGroups(rows, { ...DEFAULT_GROUP_FILTERS, size: 3 }))).toBe('a');
    expect(ids(filterGroups(rows, { ...DEFAULT_GROUP_FILTERS, minOpenSpots: 3 }))).toBe('e');
  });
  it('helpers', () => {
    expect(areaOptions(rows).slice(0, 5)).toEqual(['Manhattan', 'Brooklyn', 'Queens', 'Bronx', 'Staten Island']);
    expect(activeFilterCount({ ...DEFAULT_GROUP_FILTERS, q: 'x', size: 3, minOpenSpots: 2 })).toBe(3);
    expect(openSpots(rows[0])).toBe(2);
    expect(parseMoney('$1,500')).toBe(1500); expect(parseMoney('')).toBeNull();
    expect(parseDateInput('2027-01-01')).toBe('2027-01-01'); expect(parseDateInput('01/01/2027')).toBeNull();
  });
  it('deck drops liked and skipped groups and full ones', () => {
    expect(ids(buildDeck(rows, new Set(['a']), new Set(['e'])))).toBe('b');
  });
  it('open groups screen has every filter', () => {
    const s = code('screens/web/WebOpenGroupsScreen.tsx');
    for (const l of ['Filter area', 'Filter min budget', 'Filter max budget', 'Filter move in by', 'Filter group size', 'Filter open spots', 'Search open groups']) expect(s).toContain(l);
    expect(s).toContain('getOpenGroupsPublic()');
  });
});

describe('web group swipe deck', () => {
  const s = code('screens/web/WebGroupSwipeScreen.tsx');
  it('like / skip / undo like native; no fake join request', () => {
    expect(s).toContain('likeGroupServer'); expect(s).toContain('unlikeGroupServer'); expect(s).toContain('hasActiveUndoPass');
    expect(s).not.toContain('requestToJoinGroup'); expect(s).not.toContain('Request Sent');
    expect(s).toContain('getOpenGroupsPublic()');
  });
  it('routes and menus', () => {
    expect(code('App.tsx')).toContain("WebGroupSwipe: 'groups/swipe'");
    expect(routeRoles('WebGroupSwipe')).toEqual(['renter']);
    expect(routeRoles('WebHostShowings')).toEqual(['host', 'agent', 'company']);
    expect(routeRoles('WebHostInviteGroups')).toEqual(['host', 'agent', 'company']);
    // Dec 25 2026 streamlining: the Profile menu is trimmed to the iOS Profile sections; group swipe stays reachable from Groups.
    expect(JSON.stringify(profileMenuFor('renter'))).not.toContain('WebGroupSwipe');
    expect(JSON.stringify(profileMenuFor('host'))).not.toContain('WebHostShowings');
  });
});

describe('apartment suggestions are real', () => {
  const s = code('screens/web/WebGroupApartmentSuggestionsScreen.tsx');
  it('no hard-coded listings or names', () => {
    for (const fake of ['Park Slope', 'Prospect Heights', 'Crown Heights', 'Jordan', 'Sam\\u2019s', 'PINNED', 'SUGGESTIONS']) expect(s).not.toContain(fake);
    expect(s).toContain('getGroupApartmentSuggestions'); expect(s).toContain('setGroupVote'); expect(s).toContain('requestGroupShowing');
  });
  it('service reads group_listing_matches, listings and votes', () => {
    const svc = code('services/groupFeaturesService.ts');
    for (const t of ["from('group_listing_matches')", "from('listings')", "from('group_apartment_votes')", "'match-groups-to-listings'"]) expect(svc).toContain(t);
  });
});

describe('showings + group invites client', () => {
  it('New York time conversion handles DST', () => {
    expect(nyLocalToIso('2027-01-15', '18:30')).toBe('2027-01-15T23:30:00.000Z');
    expect(nyLocalToIso('2027-07-15', '18:30')).toBe('2027-07-15T22:30:00.000Z');
    expect(nyLocalToIso('bad', '18:30')).toBeNull();
    expect(fmtShowingTime('2027-01-15T23:30:00.000Z')).toContain('6:30');
  });
  it('missing RPC detection', () => {
    expect(isMissingRpc({ code: 'PGRST202' })).toBe(true);
    expect(isMissingRpc({ code: '42501', message: 'denied' })).toBe(false);
  });
  it('drafts are numbered from 92 up and live beside their tests', () => {
    const d = '/home/box/shared/roommateswipe/fixes/groups-features-1207';
    if (!fs.existsSync(d)) return; // shared folder only on the build box
    for (const n of ['94_group_like_notifications', '95_host_group_invites', '96_group_showings']) {
      for (const suf of ['.sql', '.rollback.sql', '.test_always_aborts.sql']) expect(fs.existsSync(`${d}/${n}${suf}`)).toBe(true);
    }
  });
});
