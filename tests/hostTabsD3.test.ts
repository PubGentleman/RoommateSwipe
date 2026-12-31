import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { HOST_TABS, HOST_TAB_LABELS, HOST_WEB_NAV, ROLE_HOME_WEB, canAccessRoute } from '../utils/roleAccess';
import {
  HOST_D3,
  HOST_FORBIDDEN_FIELDS,
  buildHostSafeRenterCard,
  computeHostSetupChecklist,
  classifyHostMessageThread,
  filterHostMessages,
  formatHostSafeName,
  isRenterMutualLike,
} from '../utils/hostTabsD3';
import {
  GROUP_ROOM_FIT_MODE,
  groupRoomsNeeded,
  groupFitsListing,
  formatGroupFitLine,
  resolveGroupLikeTarget,
  filterAndOrderGroupsForDeck,
  hostGroupLikeKey,
  isHostGroupMutualLike,
  type HostActiveListing,
  type HostSwipeGroup,
} from '../utils/hostGroupSwipeD3';

const readFile = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('D3 Host Tabs Chrome & Navigation (Dec 29, 2026)', () => {
  it('defines exact 4-tab order: Dashboard · Roommates · Groups · Messages', () => {
    expect([...HOST_TABS]).toEqual(['Dashboard', 'Roommates', 'Groups', 'Messages']);
    expect(HOST_TABS.map((t) => HOST_TAB_LABELS[t])).toEqual(['Dashboard', 'Roommates', 'Groups', 'Messages']);
    expect(HOST_WEB_NAV.map((i) => i.label)).toEqual(['Dashboard', 'Roommates', 'Groups', 'Messages']);
    expect(ROLE_HOME_WEB.host).toBe('WebHostDashboard');
    for (const item of HOST_WEB_NAV) {
      expect(canAccessRoute('host', item.key)).toBe(true);
    }
  });

  it('uses coral #FF5A4A with #111111 ink for Pi and bans amber/yellow across host D3 files', () => {
    expect(HOST_D3.coral).toBe('#FF5A4A');
    expect(HOST_D3.inkOnCoral).toBe('#111111');
    const files = [
      'components/host/HostChrome.tsx',
      'components/host/HostDashboardD3.tsx',
      'components/host/HostRoommatesDeckD3.tsx',
      'components/host/HostGroupsDeckD3.tsx',
    ];
    for (const f of files) {
      const src = readFile(f);
      expect(src, f).not.toMatch(/#FFB000|#F59E0B|#FFF1D6/i);
    }
  });

  it('never queries or renders forbidden Fair Housing fields in host Roommates & Groups decks', () => {
    const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const deckSrc = stripComments(readFile('components/host/HostRoommatesDeckD3.tsx'));
    const grpSrc = stripComments(readFile('components/host/HostGroupsDeckD3.tsx'));
    for (const field of ['zodiac_sign', 'occupation', 'birthday']) {
      expect(deckSrc).not.toContain(field);
      expect(grpSrc).not.toContain(field);
    }
    const groupGender = grpSrc.match(/<HostGroupGenderList\b[^>]*\/>/g) ?? [];
    expect(groupGender.length).toBeGreaterThan(0);
    for (const tag of groupGender) expect(tag).toContain('liveInGate');
    expect(grpSrc).not.toMatch(/\b(?:m|member|g|group)\.gender\b|\.genderLabel|users\.gender/);
    expect(deckSrc).not.toMatch(/users\.gender|u\.gender|genderDisplayLabel/);
  });
});

describe('Host-safe Renter Card & Setup Checklist', () => {
  it('formats names as First L. and strips all forbidden fields', () => {
    expect(formatHostSafeName({ first_name: 'Iris', lastName: 'Xavier' }).displayName).toBe('Iris X.');
    expect(formatHostSafeName({ display_name: 'Alex Doe' }).displayName).toBe('Alex D.');
    const card = buildHostSafeRenterCard(
      {
        id: 'u1',
        first_name: 'Iris',
        lastName: 'Xavier',
        age: 28,
        birthday: '1998-04-12',
        occupation: 'Engineer',
        zodiac_sign: 'Aries',
        gender: 'female',
        neighborhood: 'Bushwick',
        profile_data: { budget_min: 1400, budget_max: 1750, move_in_date: '2026-02-01', cleanliness: 'very_clean', pets: 'no_pets' },
      },
      92
    );
    expect(card.displayName).toBe('Iris X.');
    expect(card.matchScore).toBe(92);
    expect(card.budgetLabel).toBe('$1,400 – $1,750/mo');
    for (const forbidden of HOST_FORBIDDEN_FIELDS) {
      expect((card as any)[forbidden]).toBeUndefined();
    }
  });

  it('computes real-data 6-step Setup checklist', () => {
    const res = computeHostSetupChecklist(
      { identity_verified: false },
      [{ photos: ['https://example.com/1.jpg'], rent: 1800, description: 'Quiet sunlit room with great natural light.' }]
    );
    expect(res.totalSteps).toBe(6);
    expect(res.completedCount).toBe(3);
    expect(res.nextStep?.id).toBe('id_check');
    expect(res.nextStep?.nextCta).toBe('Add an ID check');
  });

  it('detects mutual likes only when renter liked host or already matched', () => {
    const incoming = new Set(['r1']);
    const matched = new Set(['r2']);
    expect(isRenterMutualLike('r1', incoming, matched)).toBe(true);
    expect(isRenterMutualLike('r2', incoming, matched)).toBe(true);
    expect(isRenterMutualLike('r3', incoming, matched)).toBe(false);
  });
});

describe('Host Messages category filtering', () => {
  const sample = [
    { id: '1', matchType: 'inquiry', isInquiryThread: true },
    { id: '2', matchType: 'mutual', isInquiryThread: false },
    { id: '3', isGroup: true, groupId: 'g1' },
  ];

  it('classifies and filters All · Inquiries · Matches · Groups', () => {
    expect(classifyHostMessageThread(sample[0])).toBe('inquiries');
    expect(classifyHostMessageThread(sample[1])).toBe('matches');
    expect(classifyHostMessageThread(sample[2])).toBe('groups');
    expect(filterHostMessages(sample, 'all')).toHaveLength(3);
    expect(filterHostMessages(sample, 'inquiries').map((x) => x.id)).toEqual(['1']);
    expect(filterHostMessages(sample, 'matches').map((x) => x.id)).toEqual(['2']);
    expect(filterHostMessages(sample, 'groups').map((x) => x.id)).toEqual(['3']);
  });
});

describe('Host Groups Swipe Deck: room-fit, multi-listing chooser, and exact-listing mutual match', () => {
  const bushwick2BR: HostActiveListing = {
    id: 'l1', title: '2BR in Bushwick', shortName: 'Bushwick 2BR', neighborhood: 'Bushwick', rent: 3600, openRooms: 2, photo: null, isActive: true,
  };
  const astoria3BR: HostActiveListing = {
    id: 'l2', title: '3BR in Astoria', shortName: 'Astoria 3BR', neighborhood: 'Astoria', rent: 5250, openRooms: 3, photo: null, isActive: true,
  };
  const wburg1BR: HostActiveListing = {
    id: 'l3', title: 'Williamsburg Room', shortName: 'Williamsburg Room', neighborhood: 'Williamsburg', rent: 1800, openRooms: 1, photo: null, isActive: true,
  };

  const pairGroup: HostSwipeGroup = {
    id: 'g1', name: 'Bushwick Pair', groupType: 'Renter group', members: [], memberCount: 2, targetSize: 3, openSpots: 1,
    combinedBudgetLabel: '$3,400/mo', perPersonBudgetLabel: '~$1,700/person', moveInLabel: 'Feb 1, 2027',
    searchedAreas: 'Bushwick', description: '', piMatchScore: 91, lifestyleChips: [],
  };
  const quadGroup: HostSwipeGroup = {
    id: 'g2', name: 'Quad Squad', groupType: 'Pre-formed group', members: [], memberCount: 4, targetSize: 4, openSpots: 0,
    combinedBudgetLabel: '$6,400/mo', perPersonBudgetLabel: '~$1,600/person', moveInLabel: 'Mar 1, 2027',
    searchedAreas: 'Astoria', description: '', piMatchScore: 95, lifestyleChips: [],
  };

  it('uses current member count for room-fit (single rule constant)', () => {
    expect(GROUP_ROOM_FIT_MODE).toBe('current_members');
    expect(groupRoomsNeeded(pairGroup)).toBe(2);
    expect(groupFitsListing(pairGroup, bushwick2BR)).toBe(true);
    expect(groupFitsListing(pairGroup, astoria3BR)).toBe(true);
    expect(groupFitsListing(pairGroup, wburg1BR)).toBe(false);
    expect(groupFitsListing(quadGroup, astoria3BR)).toBe(false);
  });

  it('formats exact fit lines across 1-fit, multi-fit, and mismatch states', () => {
    expect(formatGroupFitLine(pairGroup, [bushwick2BR, astoria3BR], 'all').label).toBe('Fits 2 listings');
    expect(formatGroupFitLine(pairGroup, [bushwick2BR, wburg1BR], 'all').label).toBe('Fits: Bushwick 2BR · 2 rooms');
    expect(formatGroupFitLine(pairGroup, [wburg1BR], wburg1BR.id).label).toBe('Needs 2 rooms');
    expect(formatGroupFitLine(quadGroup, [bushwick2BR, astoria3BR], 'all').label).toBe('Needs 4 rooms · no listing fits');
  });

  it('resolves Like target directly vs opening the multi-listing chooser', () => {
    // Specific listing selected -> direct
    expect(resolveGroupLikeTarget(pairGroup, [bushwick2BR, astoria3BR], bushwick2BR.id)).toEqual({ kind: 'direct', listing: bushwick2BR });
    // All my listings + fits 1 -> direct
    expect(resolveGroupLikeTarget(pairGroup, [bushwick2BR, wburg1BR], 'all')).toEqual({ kind: 'direct', listing: bushwick2BR });
    // All my listings + fits 2 -> chooser with both fitting listings
    const multi = resolveGroupLikeTarget(pairGroup, [bushwick2BR, astoria3BR], 'all');
    expect(multi.kind).toBe('choose');
    if (multi.kind === 'choose') {
      expect(multi.listings.map((l) => l.id)).toEqual(['l1', 'l2']);
      expect(multi.mismatchNote).toBeNull();
    }
    // All my listings + fits 0 -> chooser with neutral mismatch note (Like not blocked)
    const mis = resolveGroupLikeTarget(quadGroup, [bushwick2BR, astoria3BR], 'all');
    expect(mis.kind).toBe('choose');
    if (mis.kind === 'choose') expect(mis.mismatchNote).toContain('Needs 4 rooms'.toLowerCase().replace('n', 'n').slice(0, 0) || '4 rooms');
  });

  it('filters deck to fitting groups by default and keeps fitting first when Show all groups is on', () => {
    const defaultDeck = filterAndOrderGroupsForDeck([quadGroup, pairGroup], [bushwick2BR, astoria3BR], 'all', false, new Set(), new Set());
    expect(defaultDeck.map((g) => g.id)).toEqual(['g1']);

    const showAllDeck = filterAndOrderGroupsForDeck([quadGroup, pairGroup], [bushwick2BR, astoria3BR], 'all', true, new Set(), new Set());
    expect(showAllDeck.map((g) => g.id)).toEqual(['g1', 'g2']);
  });

  it('requires exact same (group, listing) for mutual match', () => {
    const groupLiked = new Set([hostGroupLikeKey('g1', 'l1')]);
    expect(isHostGroupMutualLike('g1', 'l1', groupLiked)).toBe(true);
    expect(isHostGroupMutualLike('g1', 'l2', groupLiked)).toBe(false);
  });
});
