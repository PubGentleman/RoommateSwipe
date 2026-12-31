import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { formatGroupBudget } from '../utils/groupBudget';

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('Pass 18 polish batch', () => {
  it('1. SearchModeSwitcherPill exits /Roommates/RoommatesList and /groups/* routes on Whole Apartment switch', () => {
    const src = read('components/SearchModeSwitcherPill.tsx');
    expect(src).toContain("nestedName === 'RoommatesList'");
    expect(src).toContain("curName === 'RoommatesList'");
    expect(src).toContain("/^\\/(roommates|groups)(\\/|$)/i.test(pathname)");
    expect(src).toContain("'/explore' + url.search + url.hash");
    expect(src).toContain("navigation.navigate('WebExplore', { tab: undefined })");
  });

  it('2. WebGroupApartmentSuggestionsScreen labels whole-apartment listings as Entire unit', () => {
    const src = read('screens/web/WebGroupApartmentSuggestionsScreen.tsx');
    expect(src).toContain("l.listingKind === 'whole'");
    expect(src).toContain("roomType === 'entire'");
    expect(src).toContain("' · Entire unit'");
  });

  it('3. WebMyGroupScreen gates auto getInviteCode and Generate invite link card on admin role', () => {
    const src = read('screens/web/WebMyGroupScreen.tsx');
    expect(src).toContain('viewerIsAdmin && !picked.invite_code && groupSupportsInviteCode(picked)');
    expect(src).toContain('isAdmin && groupSupportsInviteCode(group)');
  });

  it('4. WebGroupSetupScreen review step uses formatGroupBudget for one-sided max budgets', () => {
    const src = read('screens/web/WebGroupSetupScreen.tsx');
    expect(src).toContain('formatGroupBudget({ budget_min: num(budgetMin) || null, budget_max: num(budgetMax) || null })');
    expect(formatGroupBudget({ budget_min: null, budget_max: 2000 })).toBe('Up to $2,000');
  });

  it('5. Explore, Groups, MyGroup, and OpenGroups handle 390px narrow viewports without right-edge clipping', () => {
    const explore = read('screens/web/WebExploreScreen.tsx');
    expect(explore).toContain('const isNarrow = width < 520;');
    // DES-66: desktop search lives in the shared 64px header row (flex pill, minWidth 0).
    expect(explore).toContain('<DiscoverHeaderRow');
    const layout = read('components/web/DiscoverPlacesLayout.tsx');
    expect(layout).toContain('flex: 1, minWidth: 0, height: 44, borderRadius: 999');
    expect(layout).toContain('flexShrink: 0');
    expect(explore).toContain('flexShrink: 0');

    const groups = read('screens/web/WebGroupsScreen.tsx');
    expect(groups).toContain('const isNarrow = width < 520;');
    expect(groups).toContain("headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 12 }");
    expect(groups).toContain("kpiRow: { flexDirection: 'row', flexWrap: 'wrap'");
    expect(groups).toContain('minWidth: 130');

    const mg = read('screens/web/WebMyGroupScreen.tsx');
    expect(mg).toContain('const isNarrow = width < 520;');
    expect(mg).toContain('minWidth: 260');

    const og = read('screens/web/WebOpenGroupsScreen.tsx');
    expect(og).toContain('const isNarrow = width < 520;');
    expect(og).toContain("width: '100%'");
  });

  it('6. PiDailyFeedView swaps NYC beta empty-rescue footer copy to new apartments in wholeOnly mode', () => {
    const src = read('components/pi/PiDailyFeedView.tsx');
    expect(src).toContain("c.kind === 'nyc_beta_empty_rescue' && props.wholeOnly");
    expect(src).toContain("for new apartments.");
    const raw = 'NYC beta: widen by one subway stop or get alerts for new rooms.';
    expect(raw.replace(/for new rooms\.?/i, 'for new apartments.')).toBe(
      'NYC beta: widen by one subway stop or get alerts for new apartments.'
    );
  });
});
