
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  isSoloWholeApartmentMode,
  shouldShowGroupFeatures,
  wholeApartmentIntent,
  BEDROOM_CHOICES,
  WHOLE_APARTMENT_GROUP_CHOICES,
} from '../utils/wholeApartment';
import { renterTabsFor } from '../utils/roleAccess';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');
const u = (apartment_search_type: string | null, listing_type_preference: string | null = null) => ({
  role: 'renter',
  profileData: { apartment_search_type, listing_type_preference },
});

describe('CTO-159 whole-apartment consistency', () => {
  it('solo whole apartment hides group features; roommate, room and group modes keep them', () => {
    expect(isSoloWholeApartmentMode(u('entire_apartment', 'entire_apartment'))).toBe(true);
    expect(shouldShowGroupFeatures(u('entire_apartment', 'entire_apartment'))).toBe(false);
    expect(shouldShowGroupFeatures(u('solo', 'entire_apartment'))).toBe(false);
    expect(shouldShowGroupFeatures(u('have_group', 'entire_apartment'))).toBe(true);
    expect(shouldShowGroupFeatures(u('with_roommates', 'room'))).toBe(true);
    expect(shouldShowGroupFeatures(u('solo', 'room'))).toBe(true);
    expect(shouldShowGroupFeatures(u(null))).toBe(true);
    expect(shouldShowGroupFeatures(null)).toBe(true);
  });

  it('switching modes mid-session flips the answer from the live user object', () => {
    let user = u('with_roommates', 'room');
    expect(shouldShowGroupFeatures(user)).toBe(true);
    user = { ...user, profileData: { ...user.profileData, ...wholeApartmentIntent(2, 'on_my_own') } };
    expect(shouldShowGroupFeatures(user)).toBe(false);
    expect(renterTabsFor(user.profileData.apartment_search_type, user.profileData.listing_type_preference)).not.toContain('Groups');
    user = { ...user, profileData: { ...user.profileData, ...wholeApartmentIntent(3, 'with_group') } };
    expect(shouldShowGroupFeatures(user)).toBe(true);
    expect(renterTabsFor(user.profileData.apartment_search_type, user.profileData.listing_type_preference)).toContain('Groups');
    user = { ...user, profileData: { ...user.profileData, apartment_search_type: 'with_roommates', listing_type_preference: 'room' } };
    expect(shouldShowGroupFeatures(user)).toBe(true);
    expect(renterTabsFor(user.profileData.apartment_search_type, user.profileData.listing_type_preference)).toContain('Groups');
  });

  it('bedrooms needed never implies a group; the group choice alone decides entire_apartment vs have_group', () => {
    expect(BEDROOM_CHOICES.map((h) => h.label)).toEqual(['Studio / 1BR', '2BR', '3BR', '4+ BR']);
    expect(WHOLE_APARTMENT_GROUP_CHOICES.map((g) => g.label)).toEqual(['Searching on my own', 'Team up with a group']);
    expect(wholeApartmentIntent(1)).toEqual({ apartment_search_type: 'entire_apartment', listing_type_preference: 'entire_apartment', desired_bedrooms: 1 });
    // A couple or family needing 3BR and searching on their own stays solo whole apartment.
    expect(wholeApartmentIntent(3, 'on_my_own')).toEqual({ apartment_search_type: 'entire_apartment', listing_type_preference: 'entire_apartment', desired_bedrooms: 3 });
    expect(wholeApartmentIntent(2, 'with_group')).toEqual({ apartment_search_type: 'have_group', listing_type_preference: 'entire_apartment', desired_bedrooms: 2 });
    expect(wholeApartmentIntent(4, 'with_group')).toMatchObject({ apartment_search_type: 'have_group', desired_bedrooms: 4 });
    expect(shouldShowGroupFeatures({ profileData: wholeApartmentIntent(3, 'on_my_own') })).toBe(false);
    expect(shouldShowGroupFeatures({ profileData: wholeApartmentIntent(2, 'with_group') })).toBe(true);
  });

  it('native tabs hide Groups for solo whole apartment, including solo/partner set to whole units', () => {
    expect(renterTabsFor('entire_apartment')).not.toContain('Groups');
    expect(renterTabsFor('solo', 'entire_apartment')).not.toContain('Groups');
    expect(renterTabsFor('have_group', 'entire_apartment')).toContain('Groups');
    expect(renterTabsFor('with_roommates', 'room')).toContain('Groups');
  });

  it('looking-for screens offer 3 choices plus the household follow-up, and persist the mapped intent', () => {
    for (const f of ['screens/web/WebWhatAreYouLookingForScreen.tsx', 'screens/renter/WhatAreYouLookingForScreen.tsx']) {
      const src = read(f);
      expect(src).not.toContain("id: 'have_group'");
      expect(src).toContain('intent-whole-followup');
      expect(src).toContain('Bedrooms needed');
      expect(src).toContain('Applying with a group on Rhome?');
      expect(src).not.toContain('How many people are moving in?');
      expect(src).toContain('wholeApartmentIntent(');
      expect(src).toContain('applyLocalProfileData');
    }
    const web = read('screens/web/WebWhatAreYouLookingForScreen.tsx');
    expect(web).toContain("id: 'roommate_for_my_place'");
    expect(web).toContain("id: 'roommates'");
    expect(web).toContain("id: 'entire_apartment'");
  });

  it('web nav, Discover, Explore and Pi read the shared helper', () => {
    const side = read('components/web/SidebarPanel.tsx');
    expect(side.match(/shouldShowGroupFeatures\(user\)/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(side).toContain("tab.key !== 'WebGroups' || canSeeGroups");
    expect(read('screens/web/WebDiscoverScreen.tsx')).toContain('shouldShowGroupFeatures(user as any)');
    expect(read('screens/web/WebExploreScreen.tsx')).toContain('shouldShowGroupFeatures(authUser)');
    const pi = read('components/pi/PiDailyFeedView.tsx');
    expect(pi).toContain('isSoloWholeApartmentMode(user)');
    expect(pi).toContain("soloWhole && p.kind === 'group'");
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('const showPlaceWithGroup = shouldShowGroupFeatures(user)');
  });

  it('the mode switcher records household size and sends native renters back to Discover', () => {
    const pill = read('components/SearchModeSwitcherPill.tsx');
    expect(pill).toContain("navigation.navigate('Discover')");
    expect(pill).toContain('applyLocalProfileData(updates)');
  });
});
