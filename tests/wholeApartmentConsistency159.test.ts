
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  isSoloWholeApartmentMode,
  shouldShowGroupFeatures,
  wholeApartmentIntentForHousehold,
  HOUSEHOLD_CHOICES,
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
    user = { ...user, profileData: { ...user.profileData, ...wholeApartmentIntentForHousehold(1) } };
    expect(shouldShowGroupFeatures(user)).toBe(false);
    expect(renterTabsFor(user.profileData.apartment_search_type, user.profileData.listing_type_preference)).not.toContain('Groups');
    user = { ...user, profileData: { ...user.profileData, ...wholeApartmentIntentForHousehold(3) } };
    expect(shouldShowGroupFeatures(user)).toBe(true);
    expect(renterTabsFor(user.profileData.apartment_search_type, user.profileData.listing_type_preference)).toContain('Groups');
    user = { ...user, profileData: { ...user.profileData, apartment_search_type: 'with_roommates', listing_type_preference: 'room' } };
    expect(shouldShowGroupFeatures(user)).toBe(true);
    expect(renterTabsFor(user.profileData.apartment_search_type, user.profileData.listing_type_preference)).toContain('Groups');
  });

  it('household question maps Just me to entire_apartment and 2+ to have_group with whole units', () => {
    expect(HOUSEHOLD_CHOICES.map((h) => h.value)).toEqual([1, 2, 3, 4]);
    expect(wholeApartmentIntentForHousehold(1)).toEqual({ apartment_search_type: 'entire_apartment', listing_type_preference: 'entire_apartment', household_size: 1 });
    expect(wholeApartmentIntentForHousehold(2)).toMatchObject({ apartment_search_type: 'have_group', listing_type_preference: 'entire_apartment', household_size: 2, desired_bedrooms: 2 });
    expect(wholeApartmentIntentForHousehold(4)).toMatchObject({ apartment_search_type: 'have_group', household_size: 4, desired_bedrooms: 4 });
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
      expect(src).toContain('intent-household-question');
      expect(src).toContain('wholeApartmentIntentForHousehold');
      expect(src).toContain('applyLocalProfileData');
    }
    const web = read('screens/web/WebWhatAreYouLookingForScreen.tsx');
    expect(web).toContain("id: 'solo'");
    expect(web).toContain("id: 'roommates'");
    expect(web).toContain("id: 'entire_apartment'");
  });

  it('web nav, Discover, Explore and Pi read the shared helper', () => {
    const side = read('components/web/SidebarPanel.tsx');
    expect(side.match(/shouldShowGroupFeatures\(user\)/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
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
    expect(pill).toContain("choice === 'entire_apartment' ? { household_size: 1 }");
    expect(pill).toContain("navigation.navigate('Discover')");
    expect(pill).toContain('applyLocalProfileData(updates)');
  });
});
