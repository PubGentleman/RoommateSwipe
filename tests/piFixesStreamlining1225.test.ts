import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { buildExploreGreeting, buildExploreFilterLine, formatPiBudget, isNoLimitBudget, expandBudgetSuggestion } from '../utils/piCopy';
import { getCompletionPercentage } from '../utils/profileReminderUtils';
import { profileMenuFor } from '../utils/roleAccess';
import { firstListingPhoto, isUsablePhotoUrl } from '../utils/listingPhoto';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('Pi budget sentinel ($10,001 -> "No limit")', () => {
  it('treats 10001, >= 10000 and the no_limit flag as No limit', () => {
    expect(isNoLimitBudget(10001)).toBe(true);
    expect(isNoLimitBudget(10000)).toBe(true);
    expect(isNoLimitBudget(2500, true)).toBe(true);
    expect(isNoLimitBudget(2500)).toBe(false);
    expect(formatPiBudget(10001)).toBe('No limit');
    expect(formatPiBudget(2000)).toBe('$2,000');
  });

  it('never prints $10,001 in Pi Explore copy', () => {
    for (const [total, filtered] of [[1, 0], [1, 1], [2, 0], [20, 2], [20, 18], [0, 0]] as const) {
      const g = buildExploreGreeting({ city: 'New York', budget: 10001, totalListings: total, filteredCount: filtered });
      const l = buildExploreFilterLine({ city: 'New York', budget: 10001, totalListings: total, filteredCount: filtered });
      expect(g).not.toMatch(/10,?001/);
      expect(l).not.toMatch(/10,?001/);
      expect(g).not.toMatch(/\$No limit/);
    }
    expect(read('components/RhomeAISheet.tsx')).not.toContain('budget.toLocaleString()');
  });

  it('does not suggest expanding a No limit budget', () => {
    expect(expandBudgetSuggestion(10001)).toBeNull();
    expect(expandBudgetSuggestion(1500)).toBe('Expand budget to $2,000/mo');
  });
});

describe('Pi low-inventory / range copy', () => {
  it('does not say "100% of listings are out of range" or "only 0 of 1 listings"', () => {
    const g = buildExploreGreeting({ city: 'New York', budget: 10001, totalListings: 1, filteredCount: 0 });
    expect(g).not.toContain('100% of listings are out of range');
    expect(g).toContain('None of the 1 listing here matches');
    const l = buildExploreFilterLine({ city: 'New York', budget: 10001, totalListings: 1, filteredCount: 0 });
    expect(l).not.toContain('only 0 of 1');
    expect(l).toBe('None of the 1 listing in New York matches your current filters. Try relaxing some filters.');
  });

  it('uses natural copy for tiny inventory that matches and for no listings', () => {
    expect(buildExploreGreeting({ city: 'New York', budget: 1500, totalListings: 2, filteredCount: 2 })).toContain('all of them match');
    expect(buildExploreFilterLine({ budget: 1500, totalListings: 2, filteredCount: 1 })).toBe('1 of the 2 listings matches your filters.');
    expect(buildExploreGreeting({ city: 'New York', budget: 1500, totalListings: 0, filteredCount: 0 })).toContain('no listings here yet');
  });

  it('keeps percentage copy for real inventory with a real budget, and avoids budget blame for No limit', () => {
    expect(buildExploreGreeting({ city: 'New York', budget: 1500, totalListings: 20, filteredCount: 2 }))
      .toContain('Based on your $1,500 budget, 90% of listings are out of range');
    const nl = buildExploreGreeting({ city: 'New York', budget: 10001, totalListings: 20, filteredCount: 2 });
    expect(nl).toContain('no budget limit');
    expect(nl).not.toContain('out of range');
  });
});

describe('Profile completion has one source of truth', () => {
  it('Pi sheet and Pi assistant use getCompletionPercentage like the Profile screen', () => {
    const sheet = read('components/RhomeAISheet.tsx');
    expect(sheet).toContain('const score = getCompletionPercentage(user);');
    expect(sheet).not.toContain('PROFILE_FIELDS');
    // CTO-61: the Pi assistant screen is now the Pi Daily Feed, which shows no completion %; the sheet keeps the shared source.
    const pi = read('screens/renter/AIAssistantScreen.tsx');
    expect(pi).toContain('PiDailyFeedView');
    expect(pi).not.toContain('function calculateProfileCompletion');
    expect(read('screens/shared/ProfileScreen.tsx')).toContain('return getCompletionPercentage(user);');
  });

  it('returns a stable percentage for a sample renter', () => {
    const u: any = { photos: ['x'], birthday: '2000-01-01', profileData: { bio: 'A bio that is definitely longer than twenty chars', budget: 1500 } };
    const a = getCompletionPercentage(u);
    expect(a).toBe(getCompletionPercentage({ ...u }));
    expect(a).toBeGreaterThan(0);
  });
});

describe('No fabricated Pi stats', () => {
  it('removes Match Rate, id-derived Response Rate and x-more-matches claims from the Pi sheet', () => {
    const sheet = read('components/RhomeAISheet.tsx');
    expect(sheet).not.toContain("'Match Rate'");
    expect(sheet).not.toContain('charCodeAt');
    expect(sheet).not.toContain('MATCH_MULTIPLIERS');
    expect(sheet).not.toMatch(/x more matches/);
    expect(sheet).not.toContain('getMatchMultiplier');
  });
});

describe('Pi brand accent is Rhome coral', () => {
  it('Pi button, sheet and assistant use coral, not violet or amber', () => {
    const btn = read('components/AIFloatingButton.tsx');
    expect(btn).toContain('#FFE9E6');
    expect(btn).toContain('#FF5A4A');
    expect(btn).not.toContain('#7C3AED');
    const sheet = read('components/RhomeAISheet.tsx');
    expect(sheet).toContain("const ACCENT = PI_ACCENT;");
    expect(sheet).toContain("PI_ACCENT = '#FF5A4A'");
    expect(sheet).not.toContain("'#ff8c7a']");
    const pi = read('screens/renter/AIAssistantScreen.tsx');
    expect(pi).not.toContain("['#ff6b5b', '#ff8c7a']");
    expect(read('screens/web/WebAIAssistantScreen.tsx')).toContain('PiDailyFeedView');
    expect(read('components/pi/PiDailyFeedView.tsx')).toContain('<PiBadge');
    expect(read('components/pi/PiDailyFeedView.tsx')).toContain('getPiColors');
    expect(read('theme/piTokens.ts')).toContain('getRhomeColors');
  });
});

describe('P1 streamlining batch', () => {
  it('hides Super Interests stat, Boost Profile and tier level on Profile during beta', () => {
    const p = read('screens/shared/ProfileScreen.tsx');
    expect(p).not.toContain('>Super Likes<');
    expect(p).toContain('{!BETA_MODE ? (');
    expect(p).toContain('BETA_MODE && !monetization.profileBoostLive ? null');
    expect(p).toContain('{!isHost && !BETA_MODE ? (');
  });

  it('renames remaining Super Likes copy to Super Interests', () => {
    for (const f of ['screens/shared/ProfileScreen.tsx', 'screens/shared/NotificationPreferencesScreen.tsx', 'screens/shared/WhoLikedMeScreen.tsx',
      'screens/web/WebNotificationPreferencesScreen.tsx', 'screens/web/WebInterestedUsersScreen.tsx', 'constants/tourSteps.ts']) {
      expect(read(f), f).not.toMatch(/Super Likes?/);
    }
  });

  it('Profile gear opens the Settings hub and Become a Host left Privacy & Security', () => {
    const p = read('screens/shared/ProfileScreen.tsx');
    expect(p).not.toContain('icon="settings"\n                onPress={() => navigateToSub(\'PrivacySecurity\')}');
    expect(p).toContain('onPress={openSettingsHub}');
    expect(p).toContain('Settings & Support</Text>');
    expect(read('screens/shared/PrivacySecurityScreen.tsx')).not.toContain('Become a Host</ThemedText>');
    expect(p).toContain('Become a Host</Text>');
  });

  it('hides the Messages search coach-mark when the inbox is empty', () => {
    const m = read('screens/shared/MessagesScreen.tsx');
    expect(m).toContain('visible={messagesTour.showTour && conversations.length > 0}');
    expect(m).toContain('conversations.length > 0 && messagesTour.shouldShowTour');
  });

  it('web copy, FAQ TBDs, /waitlist redirect and /about icons', () => {
    const how = read('screens/web/marketing/WebHowItWorksScreen.tsx');
    expect(how).toContain('No per-message or per-match fees.');
    expect(how).not.toMatch(/always free/i);
    expect(read('screens/web/marketing/WebPricingScreen.tsx')).toContain('Free to start for hosts and renters.');
    expect(read('screens/web/marketing/WebFAQScreen.tsx')).not.toContain('TBD');
    expect(read('App.tsx')).toContain("'/waitlist': '/download'");
    expect(read('public/_redirects')).toContain('/waitlist /download 301');
    expect(read('screens/web/marketing/WebAboutScreen.tsx')).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
  });

  it('web Profile menu matches the iOS Profile sections', () => {
    for (const role of ['renter', 'host'] as const) {
      expect(profileMenuFor(role).map((s) => s.title)).toEqual(['Your Profile', 'Settings & Support']);
    }
    const renter = profileMenuFor('renter').flatMap((s) => s.links.map((l) => l.key));
    for (const gone of ['WebEvents', 'WebActivityFeed', 'WebOpenGroups', 'WebGroupSwipe', 'WebSavedSearches', 'WebProfileViews']) {
      expect(renter).not.toContain(gone);
    }
    expect(renter).toContain('WebSettings');
  });
});

describe('Simulator run 2 fixes', () => {
  it('listing detail "I\'m Interested" does not pass the press event as a listing', () => {
    const e = read('screens/renter/ExploreScreen.tsx');
    expect(e).not.toContain('onPress={handleInterestPress}');
    expect(e).toContain("typeof (property as any).id === 'string'");
    expect(e).toContain('if (explicit) setSelectedProperty(explicit);');
  });

  it('roommate card: flag moved off the name, insight wraps, listing title is light on dark', () => {
    const r = read('screens/renter/RoommatesScreen.tsx');
    const flag = r.slice(r.indexOf('  flagBtn: {'), r.indexOf('  flagBtn: {') + 260);
    expect(flag).toContain('right: 14');
    expect(flag).not.toContain('left: 26');
    expect(r).toContain('<InsightChip insight={topInsight} compact lines={2} />');
    expect(r).toContain("styles.pairListingTitle, { color: '#FFFFFF' }");
  });

  it('Super Interest limit modal uses the approved monthly allowance copy', () => {
    const r = read('screens/renter/RoommatesScreen.tsx');
    expect(r).not.toContain('You get a new one next week');
    expect(r).toContain('Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month.');
  });

  it('listing photos fall back cleanly and never use via.placeholder.com', () => {
    expect(isUsablePhotoUrl('https://example.com/a.jpg')).toBe(true);
    expect(isUsablePhotoUrl('https://via.placeholder.com/400x260')).toBe(false);
    expect(isUsablePhotoUrl('')).toBe(false);
    expect(firstListingPhoto(['', 'https://cdn.test/p.jpg'])).toBe('https://cdn.test/p.jpg');
    expect(firstListingPhoto('{https://cdn.test/p.jpg}')).toBe('https://cdn.test/p.jpg');
    expect(firstListingPhoto('["https://cdn.test/q.jpg"]')).toBe('https://cdn.test/q.jpg');
    expect(firstListingPhoto([])).toBeNull();
    expect(read('screens/renter/ExploreScreen.tsx')).not.toContain('via.placeholder.com');
    expect(read('components/ListingPhoto.tsx')).toContain('onError={() => setFailed(true)}');
  });

  it('tab bar: modals are dismissed before unmount, and the setup nudge is not a native Modal', () => {
    const explore = read('screens/renter/ExploreScreen.tsx');
    const roommates = read('screens/renter/RoommatesScreen.tsx');
    // Conditionally mounted sheets stay mounted until their Modal has received visible=false.
    expect(explore).toContain('{aptSheetMounted && aptSheetShown ? (');
    expect(explore).toContain('{ROOMS_FOR_RENT_ENABLED && roomSheetMounted && roomSheetShown && selectedProperty && user ? (');
    expect(explore).toContain('{hostReviewsMounted && hostReviewsShown ? (');
    expect(explore).toContain('{gateModalMounted && gateModalShown ? (');
    expect(explore).not.toContain('{aptSheetFor ? (');
    expect(explore).not.toContain('{hostReviewsTarget ? (');
    expect(roommates).toContain('{gateModalMounted && gateModalShown ? (');
    expect(roommates).not.toContain('{gateModal ? (');
    // Interest confirmation waits for the interest sheet to finish dismissing.
    expect(explore).toContain('setTimeout(() => setShowInterestConfirmation(true), 400);');
    // Coach marks no longer unmount their Modal on close.
    const coach = read('components/CoachMark.tsx');
    expect(coach).not.toContain('if (!visible || steps.length === 0) return null;');
    expect(coach).toContain('visible={visible && steps.length > 0}');
    // The 2-minute setup nudge is an in-tree overlay, so it cannot collide with another presented Modal.
    const tabs = read('navigation/RenterTabNavigator.tsx');
    expect(tabs).not.toMatch(/<Modal\b/);
    expect(tabs).toContain('<TypeOnboardingNudge />');
  });
});
