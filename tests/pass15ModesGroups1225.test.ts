import d3Fs from 'fs';
import d3Path from 'path';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';
import {
  isGroupInvitePath,
  parseUnconsumedAuthCallback,
} from '../utils/authCallbackUrl';
import {
  normalizeGroupInvitePath,
  isPendingGroupInviteRedirect,
  extractGroupInviteCode,
  resolveRedirectTarget,
  sanitizeRelativeRedirect,
} from '../utils/pendingRedirect';
import { intentUpdatesForWebPath } from '../utils/renterIntent';
import {
  isWholeRenterProfile,
  isGroupSeekerProfile,
  isWholeOrGroupRenterProfile,
  WHOLE_RENTER_WEB_NAV,
  WHOLE_RENTER_HIDDEN_WEB,
  searchTypeUpdate,
  currentSearchChoice,
  shortSearchModeLabel,
  needsLifestyleAfterSwitch,
} from '../utils/wholeApartment';
import { boostRouteFor } from '../utils/firstProfileWizard';
import { renterTabsFor } from '../utils/roleAccess';
import {
  stripPii,
  formatHumanDate,
  formatHumanRoomType,
  formatRentText,
  listingLogisticsTable,
  normalizeBreakdown,
  deterministicBreakdown,
} from '../supabase/functions/_shared/piLiveCore';
import { scoreRenterForListing } from '../supabase/functions/_shared/matching/listingFit';
import { boostsRow } from '../utils/hostPlanUsage';

const root = path.resolve(__dirname, '..');
const read = (rel: string) => readFileSync(path.join(root, rel), 'utf8');

describe('CTO-129 Part A: Pass 15 bugs', () => {
  it('piLiveCore STREET_RE preserves square footage phrases', () => {
    const out = stripPii('This is an 800 square foot entire apartment near Astoria.');
    expect(out).toContain('800 square foot');
    expect(out).not.toContain('[removed]');
    const out2 = stripPii('Sunny 1200 sq ft loft at 123 Main St Apt 4B');
    expect(out2).toContain('1200 sq ft');
    expect(out2).toContain('[removed]');
    expect(out2).not.toContain('123 Main St');
  });

  it('piLiveCore formats rent currency, human room type, and human ISO dates', () => {
    expect(formatRentText('2000')).toBe('$2,000/mo');
    expect(formatRentText('RENT 2000')).toBe('$2,000/mo');
    expect(formatHumanRoomType('entire_apartment', 'sublet')).toBe('Entire apartment');
    expect(formatHumanRoomType('private_room')).toBe('Private room');
    expect(formatHumanDate('2026-12-31')).toBe('Dec 31, 2026');
    expect(formatHumanDate('2026-12-31T00:00:00Z')).toBe('Dec 31, 2026');

    const table = listingLogisticsTable({
      rent: 2000,
      room_type: 'entire_apartment',
      listing_type: 'sublet',
      available_date: '2026-12-31',
    });
    expect(table.find((r) => r.label === 'Rent')?.value).toBe('$2,000/mo');
    expect(table.find((r) => r.label === 'Room type')?.value).toBe('Entire apartment');
    expect(table.find((r) => r.label === 'Available')?.value).toBe('Dec 31, 2026');

    const base = deterministicBreakdown({ rent: 2000, room_type: 'entire_apartment', available_date: '2026-12-31' });
    const norm = normalizeBreakdown({
      rent: '2000',
      roomType: 'entire apartment sublet',
      moveInAndLease: 'Available 2026-12-31',
    }, base);
    expect(norm.rent).toBe('$2,000/mo');
    expect(norm.roomType).toBe('Entire apartment');
    expect(norm.moveInAndLease).toBe('Available Dec 31, 2026');
  });

  it('listingFit caps severe double mismatch (wrong room type + move-in way off) at <= 20%', () => {
    const res = scoreRenterForListing(
      {
        moveInDate: '2025-01-01',
        budget: { kind: 'max', max: 3000 },
        lease: '12',
        leaseFlexible: true,
        pets: { has: false, kinds: [] },
        preferredAreas: [],
        wants: 'whole',
      },
      {
        rent: 1500,
        availableDate: '2027-02-01',
        isWhole: false,
        hostLivesIn: true,
        neighborhood: 'Astoria',
        petsAllowed: true,
      },
      { today: '2026-12-25' },
    );
    expect(res.status).toBe('ok');
    if (res.status === 'ok') {
      expect(res.score).toBeLessThanOrEqual(20);
    }
  });

  it('hostPlanUsage shows beta-off boost copy when paid boosts are disabled', () => {
    const betaOff = boostsRow({ remaining: 0, perMonth: 0 }, { paidBoostsEnabled: false });
    expect(betaOff.value).toBe('Off during beta');
    expect(betaOff.detail).not.toMatch(/buy a boost/i);
    expect(betaOff.tappable).toBe(false);
  });

  it('Explore Rooms unifies FitReasonLine score with FitWithHostRow and exposes Price/Newest sort', () => {
    const src = read('screens/web/WebExploreScreen.tsx');
    expect(src).toContain('unifiedScore');
    // DES-66: one Sort dropdown (Fit / Newest / Price low-high / Price high-low) replaces the sort chips.
    const layout = read('components/web/DiscoverPlacesLayout.tsx');
    expect(layout).toContain("key: 'price_asc'");
    expect(layout).toContain("key: 'price_desc'");
    expect(src).toContain("setSortMode(k === 'newest' ? 'default' : k)");
  });

  it("Host Roommates uses one host-safe match score for the card and sorting", () => {
    const file = (f: string) => d3Fs.readFileSync(d3Path.join(__dirname, '..', f), 'utf8');
    expect(file('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    const src = file('components/host/HostRoommatesDeckD3.tsx');
    const score = src.slice(src.indexOf('function computeHostSafeMatchScore'), src.indexOf('export function HostRoommatesDeckD3'));
    expect(score).toContain('listing.rent');
    expect(score).not.toMatch(/age|gender|occupation|zodiac|birthday/i);
    expect(src).toContain('const score = computeHostSafeMatchScore(base, activeListing);');
    expect(src).toContain('matchScore: computeHostSafeMatchScore(c, selectedListing)');
    expect(src).toContain('{currentCard.matchScore}% match');
  });

  it('WebCreateListing places Location before Details / Smart Pricing', () => {
    const src = read('screens/web/WebCreateListingScreen.tsx');
    expect(src).toContain("const STEPS = ['Basics', 'Location', 'Details', 'Amenities', 'Photos', 'Availability', 'Review'];");
  });

  it('ApartmentInquirySheet offers Draft with Pi prefill button', () => {
    const src = read('components/wholeApartment/ApartmentInquirySheet.tsx');
    expect(src).toContain('DraftWithPiButton');
  });

  it('WebMessages empty state avoids roommate copy for hosts, whole-apt, and group renters', () => {
    const src = read('screens/web/WebMessagesScreen.tsx');
    expect(src).toContain('MC.MSG_EMPTY_TITLE');
    expect(src).toContain('MC.MSG_EMPTY_SUB');
  });
});

describe('CTO-129 Part B: Whole-apartment renter & One-Tap Switcher Pill', () => {
  it('isWholeRenterProfile handles both profileData rows and full user objects', () => {
    expect(isWholeRenterProfile({ apartment_search_type: 'entire_apartment' })).toBe(true);
    expect(isWholeRenterProfile({ profileData: { apartment_search_type: 'entire_apartment' } })).toBe(true);
    expect(isWholeRenterProfile({ profileData: { apartment_search_type: 'solo', listing_type_preference: 'entire_apartment' } })).toBe(true);
    expect(isWholeRenterProfile({ profileData: { apartment_search_type: 'with_roommates' } })).toBe(false);
    expect(isGroupSeekerProfile({ profileData: { apartment_search_type: 'have_group' } })).toBe(true);
    expect(isWholeOrGroupRenterProfile({ profileData: { apartment_search_type: 'have_group' } })).toBe(true);
  });

  it('WHOLE_RENTER_WEB_NAV includes Pi and _shell enforces WHOLE_RENTER_HIDDEN_WEB', () => {
    // CTO-168: Pi moved to the top-bar Pi button; whole-apartment nav leads with Rooms and hides Roommates.
    expect(WHOLE_RENTER_WEB_NAV[0]).toEqual({ key: 'WebExplore', label: 'Places' });
    expect(WHOLE_RENTER_WEB_NAV.some((i: { key: string }) => i.key === 'WebRoommates')).toBe(false);
    expect(read('components/web/SidebarPanel.tsx')).toContain('testID="top-bar-pi-button"');
    expect(WHOLE_RENTER_HIDDEN_WEB).toContain('WebRoommates');
    expect(WHOLE_RENTER_HIDDEN_WEB).toContain('WebGroups');
    expect(read('screens/web/_shell.tsx')).toContain('WHOLE_RENTER_HIDDEN_WEB');
  });

  it('SearchModeSwitcherPill labels and lifestyle transition logic work cleanly', () => {
    expect(shortSearchModeLabel('entire_apartment', 'entire_apartment')).toBe('Whole Apartment');
    expect(shortSearchModeLabel('with_roommates', 'room')).toBe('Roommates');
    expect(shortSearchModeLabel('have_group', 'entire_apartment')).toBe('With My Group');
    expect(searchTypeUpdate('have_group')).toEqual({ apartment_search_type: 'have_group', listing_type_preference: 'entire_apartment' });
    expect(currentSearchChoice('entire_apartment', 'entire_apartment')).toBe('entire_apartment');
    expect(needsLifestyleAfterSwitch('entire_apartment', 'with_roommates', {})).toBe(true);
    expect(needsLifestyleAfterSwitch('entire_apartment', 'with_roommates', { cleanliness: 3 })).toBe(false);
    expect(needsLifestyleAfterSwitch('with_roommates', 'with_roommates', {})).toBe(false);
  });

  it('iOS ProfileScreen includes entire_apartment subtitle & ExploreScreen mounts compact switcher pill', () => {
    expect(read('screens/shared/ProfileScreen.tsx')).toContain("if (st === 'entire_apartment') return 'Looking for a whole apartment';");
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('<SearchModeSwitcherPill variant="compact" />');
    expect(read('components/web/SidebarPanel.tsx')).toContain('<SearchModeSwitcherPill variant="sidebar" />');
  });
});

describe('CTO-129 Part C: Place-with-my-group (have_group) & invite persistence', () => {
  it('authCallbackUrl ignores ?code= on /groups/accept, /join/:code, and /group-invite/:code', () => {
    expect(isGroupInvitePath('/groups/accept')).toBe(true);
    expect(isGroupInvitePath('/join/ABC123')).toBe(true);
    expect(isGroupInvitePath('/group-invite/ABC123')).toBe(true);
    expect(isGroupInvitePath('/')).toBe(false);
    expect(parseUnconsumedAuthCallback({ pathname: '/groups/accept', search: '?code=TEST1234' })).toEqual({ kind: 'none' });
    expect(parseUnconsumedAuthCallback({ pathname: '/join/TEST1234', search: '?code=TEST1234' })).toEqual({ kind: 'none' });
    expect(parseUnconsumedAuthCallback({ pathname: '/', search: '?code=REALAUTHCODE' }).kind).toBe('confirmed_cross_device');
  });

  it('pendingRedirect normalizes and resolves group invite links', () => {
    expect(normalizeGroupInvitePath('/join/abc123')).toBe('/groups/accept?code=ABC123');
    expect(normalizeGroupInvitePath('/group-invite/abc123')).toBe('/groups/accept?code=ABC123');
    expect(normalizeGroupInvitePath('/groups/accept?code=xyz999')).toBe('/groups/accept?code=XYZ999');
    expect(normalizeGroupInvitePath('/group-invite/11111111-2222-3333-4444-555555555555')).toBeNull();
    expect(isPendingGroupInviteRedirect('/groups/accept?code=TEST1234')).toBe(true);
    expect(extractGroupInviteCode('/join/test1234')).toBe('TEST1234');
    expect(sanitizeRelativeRedirect('/join/test1234')).toBe('/groups/accept?code=TEST1234');
    expect(resolveRedirectTarget('/groups/accept?code=TEST1234')).toEqual({
      screen: 'WebAcceptGroupInvite',
      params: { code: 'TEST1234' },
    });
  });

  it('have_group saves entire_apartment, routes to WebMyGroup, hides Roommates tab, and cleans Fair Housing vibe', () => {
    expect(intentUpdatesForWebPath('have_group')).toEqual({
      apartment_search_type: 'have_group',
      listing_type_preference: 'entire_apartment',
    });
    expect(boostRouteFor('have_group')).toBe('WebMyGroup');
    expect(renterTabsFor('have_group')).not.toContain('Roommates');
    expect(renterTabsFor('have_group')).toContain('Groups');
    expect(renterTabsFor('entire_apartment')).not.toContain('Groups');
    expect(read('screens/web/WebGroupSetupScreen.tsx')).not.toContain('LGBTQ+');
    expect(read('screens/web/WebMyGroupScreen.tsx')).toContain('WebGroupApartmentSuggestions');
    expect(read('screens/renter/WhatAreYouLookingForScreen.tsx')).toContain('wholeApartmentIntent(');
    expect(read('screens/renter/InviteFriendsScreen.tsx')).toContain('https://rhomeapp.io/groups/accept?code=');
    expect(read('screens/renter/MyGroupScreen.tsx')).toContain('https://rhomeapp.io/groups/accept?code=');
  });
});

describe('CTO-129 Marketer & Closer Pass 15 QA fixes', () => {
  it('WebCreateListing hydrates attestation from snake_case or camelCase and preserves original timestamp on re-save', () => {
    const src = read('screens/web/WebCreateListingScreen.tsx');
    expect(src).toContain('loadedAttestedAtRef');
    expect(src).toContain('attested: !!(l.live_in_attested || l.not_publicly_assisted_attested_at || l.notPubliclyAssistedAttested)');
    expect(src).toContain('loadedAttestedAtRef.current || new Date().toISOString()');
  });

  it('WebCreateListing preserves existing neighborhood on address suggestion, exposes aria-checked, and shows title on Review', () => {
    const src = read('screens/web/WebCreateListingScreen.tsx');
    expect(src).toContain("neighborhood: d.neighborhood || prev.neighborhood || '',");
    expect(src).toContain('LiveInHostSharedHomePrefControl');
    expect(src).toContain('testID="web-review-title"');
  });

  it('smartPricing uses "an entire place" grammar', () => {
    const src = read('utils/smartPricing.ts');
    expect(src).toContain("const article = /^[aeiou]/i.test(typeLabel) ? 'an' : 'a';");
  });

  it('Host listing cards gate "Boost to get noticed" behind TOP_UPS_ENABLED', () => {
    expect(read('screens/web/host/_listingCard.tsx')).toContain('TOP_UPS_ENABLED');
    expect(read('screens/host/MyListingsScreen.tsx')).toContain('TOP_UPS_ENABLED');
  });

  it('Removes internal "un-gated" jargon from user-facing copy', () => {
    expect(read('screens/web/WebExploreScreen.tsx')).not.toContain('un-gated');
    expect(read('theme/rhomeTokens.ts')).not.toContain('un-gated');
    expect(read('screens/web/marketing/WebHowItWorksScreen.tsx')).not.toContain('UN-GATED');
  });
});
