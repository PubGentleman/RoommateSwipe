import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { needsLifestyleAfterSwitch } from '../utils/wholeApartment';

const read = (rel: string) => readFileSync(resolve(__dirname, '..', rel), 'utf8');

describe('CTO-130: Pass 16 QA fixes', () => {
  it('#1 group shortlist hydrates from getGroupVotes, toggles with real errors, and appears in suggestions', () => {
    const gfs = read('services/groupFeaturesService.ts');
    expect(gfs).toContain("source: 'match' | 'fit' | 'shortlist'");
    expect(gfs).toContain(".from('group_apartment_votes')");
    expect(gfs).toContain(".eq('vote', 'yes')");
    expect(gfs).toContain("upsert({ group_id: groupId, listing_id: listingId, user_id: userId, vote }, { onConflict: 'group_id,listing_id,user_id' })");
    expect(gfs).toContain("toSuggested(l, undefined, 'shortlist')");

    const explore = read('screens/web/WebExploreScreen.tsx');
    expect(explore).toContain('getGroupVotes(myGroupId, authUser.id)');
    // Pass 19: Discover aggregates the shortlist by group_id (any member's yes), not only the viewer's own vote.
    expect(explore).toContain('groupShortlistFromTallies(tallies)');
    expect(explore).toContain('toggleGroupShortlist');
    expect(explore).toContain('Removed from your group shortlist');
    expect(explore).toContain('Could not update group shortlist:');

    const sug = read('screens/web/WebGroupApartmentSuggestionsScreen.tsx');
    expect(sug).toContain('Shortlisted by your group');
    expect(sug).toContain('group-shortlist-section');
    expect(sug).toContain("i.source === 'shortlist' || (votes[i.id]?.yes ?? 0) > 0");
  });

  it('#2 switching to entire_apartment/have_group exits Roommates and strips ?tab=roommates', () => {
    const pill = read('components/SearchModeSwitcherPill.tsx');
    expect(pill).toContain("else if (choice === 'entire_apartment' && Platform.OS === 'web')");
    expect(pill).toContain("curName === 'WebRoommates'");
    expect(pill).toContain("navigation.navigate('WebExplore', { tab: undefined })");
    expect(pill).toContain("url.searchParams.delete('tab')");

    const disc = read('screens/web/WebDiscoverScreen.tsx');
    expect(disc).toContain("if (!roomsOnly) return;");
    expect(disc).toContain("if (rawTab === 'roommates')");
    expect(disc).toContain("url.searchParams.delete('tab')");
    expect(disc).toContain('window.history.replaceState');
  });

  it('#3 RootNavigator keeps pending group invite until onboarding gates finish and target route is mounted', () => {
    const rn = read('navigation/RootNavigator.tsx');
    // Must wait on needsProfileQuestionnaire even when a group invite redirect is pending.
    expect(rn).not.toContain("needsProfileQuestionnaire(user) && !isPendingGroupInviteRedirect");
    expect(rn).toContain('|| needsProfileQuestionnaire(user)');
    expect(rn).toContain("|| (gateStep === 'hostType' && user.role === 'host')");
    expect(rn).toContain("|| gateStep === 'plan'");
    expect(rn).toContain('routeNames.includes(target.screen)');
    expect(rn).toContain('consumePendingRedirect();');

    const wiz = read('screens/web/WebFirstProfileWizardScreen.tsx');
    expect(wiz).toContain('!isPendingGroupInviteRedirect(readPendingRedirect())');
  });

  it('#4 My Listings card gates active Boost button behind TOP_UPS_ENABLED', () => {
    const lc = read('screens/web/host/_listingCard.tsx');
    // Batch 6 listing cards show only Edit, View, and the overflow menu; any Boost entry must still be gated.
    const card = lc.slice(lc.indexOf('export function ListingCard('), lc.indexOf('function Chip('));
    expect(card.length).toBeGreaterThan(0);
    let idx = lc.indexOf("'WebListingBoost'");
    while (idx >= 0) {
      expect(lc.slice(Math.max(0, idx - 240), idx + 40)).toContain('TOP_UPS_ENABLED');
      idx = lc.indexOf("'WebListingBoost'", idx + 1);
    }
  });

  it('#5 needsLifestyleAfterSwitch handles camelCase nested preferences and completed onboarding', () => {
    // Still prompts when truly empty and onboarding is not complete.
    expect(needsLifestyleAfterSwitch('entire_apartment', 'with_roommates', {})).toBe(true);
    expect(needsLifestyleAfterSwitch('entire_apartment', 'with_roommates', { preferences: {} }, { onboardingStep: 'profile' })).toBe(true);

    // Recognizes camelCase AuthContext profileData.preferences fields.
    expect(needsLifestyleAfterSwitch('entire_apartment', 'with_roommates', { preferences: { sleepSchedule: 'early' } })).toBe(false);
    expect(needsLifestyleAfterSwitch('entire_apartment', 'with_roommates', { preferences: { cleanliness: 4 } })).toBe(false);
    expect(needsLifestyleAfterSwitch('entire_apartment', 'with_roommates', { preferences: { noiseTolerance: 2 } })).toBe(false);
    expect(needsLifestyleAfterSwitch('entire_apartment', 'with_roommates', { preferences: { smoking: 'no' } })).toBe(false);

    // Recognizes snake_case top-level fields.
    expect(needsLifestyleAfterSwitch('entire_apartment', 'with_roommates', { cleanliness: 3 })).toBe(false);
    expect(needsLifestyleAfterSwitch('entire_apartment', 'with_roommates', { sleep_schedule: 'night_owl' })).toBe(false);

    // Does not force completed renters back into 8-step roommate wizard on pill switch.
    expect(needsLifestyleAfterSwitch('entire_apartment', 'with_roommates', {}, { onboardingStep: 'complete' })).toBe(false);
    expect(needsLifestyleAfterSwitch('entire_apartment', 'with_roommates', { onboarding_completed: true })).toBe(false);
    expect(needsLifestyleAfterSwitch('with_roommates', 'with_roommates', {})).toBe(false);

    const pill = read('components/SearchModeSwitcherPill.tsx');
    expect(pill).toContain('onboardingStep: (user as any)?.onboardingStep ?? null');
  });

  it('#6 sidebar SearchModeSwitcherPill uses compact chevron instead of wide Switch tag', () => {
    const pill = read('components/SearchModeSwitcherPill.tsx');
    const sidebarBlock = pill.slice(pill.indexOf("variant === 'sidebar'"), pill.indexOf("variant === 'compact'"));
    expect(sidebarBlock).toContain('name="chevron-down"');
    expect(sidebarBlock).not.toContain('>Switch<');
    expect(pill).toContain("fontSize: 12.5");
  });

  it('#7 WebMyGroupScreen eliminates duplicate "Target move-in Move-in" wording', () => {
    const mg = read('screens/web/WebMyGroupScreen.tsx');
    expect(mg).toContain('Target move-in: ${fmtMoveInDate(group.move_in_date)}');
    expect(mg).not.toContain('Target move-in ${fmtMoveIn(');
  });
});
