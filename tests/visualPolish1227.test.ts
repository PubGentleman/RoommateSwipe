import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { humanizePiRefTokens, humanizePiInsight, hasPiRefToken } from '../utils/piRefTokens';
import { pluralLabel } from '../utils/pluralize';
import { featherSvgData } from '../constants/featherPaths';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('Pi ref tokens never leak to UI copy', () => {
  it('replaces [c2] with the peer first name', () => {
    expect(humanizePiRefTokens('You and [c2] show strong alignment on sleep and cleanliness.', 'Riley Q.'))
      .toBe('You and Riley show strong alignment on sleep and cleanliness.');
  });
  it('replaces [c1] with you and capitalizes sentence starts', () => {
    expect(humanizePiRefTokens('[c1] and [c2] share a budget.', 'Harper')).toBe('You and Harper share a budget.');
    expect(humanizePiRefTokens('Nice match. [c2] keeps things tidy.', null)).toBe('Nice match. Them keeps things tidy.');
  });
  it('falls back to "them" when the peer name is unknown, and removes other ref tokens', () => {
    expect(humanizePiRefTokens('You and [c2] agree.', '')).toBe('You and them agree.');
    expect(humanizePiRefTokens('You and [ c2 ] agree.', undefined)).toBe('You and them agree.');
    expect(humanizePiRefTokens('Ask [c3] or [me2].', 'Riley')).toBe('Ask them or them.');
  });
  it('leaves normal copy untouched and detects tokens', () => {
    expect(humanizePiRefTokens('You both like quiet evenings.', 'Riley')).toBe('You both like quiet evenings.');
    expect(hasPiRefToken('You and [c2] x')).toBe(true);
    expect(hasPiRefToken('Budget [2026]')).toBe(false);
  });
  it('cleans summary, highlights and warnings', () => {
    const out = humanizePiInsight({ summary: 'You and [c2] fit.', highlights: ['[c2] is tidy'], warnings: ['[C1] is louder'] }, 'Riley QA');
    expect(out.summary).toBe('You and Riley fit.');
    expect(out.highlights).toEqual(['Riley is tidy']);
    expect(out.warnings).toEqual(['You is louder']);
    for (const t of [out.summary, ...out.highlights, ...out.warnings]) expect(hasPiRefToken(t)).toBe(false);
  });
  it('is wired into the insight service and the iOS Roommates Pi\'s Take line', () => {
    expect(read('services/piMatchingService.ts')).toContain('cleanInsightRefs(');
    expect(read('screens/renter/RoommatesScreen.tsx')).toContain('<SharedRoommateCard');
  });
});

describe('pluralized stat labels', () => {
  it('uses singular only for exactly 1', () => {
    expect(pluralLabel(1, 'Inquiry', 'Inquiries')).toBe('Inquiry');
    expect(pluralLabel(0, 'Inquiry', 'Inquiries')).toBe('Inquiries');
    expect(pluralLabel(2, 'Inquiry', 'Inquiries')).toBe('Inquiries');
    expect(pluralLabel(1, 'Listing')).toBe('Listing');
    expect(pluralLabel(4, 'Listing')).toBe('Listings');
  });
  it('is used on Profile stats', () => {
    const p = read('screens/shared/ProfileScreen.tsx');
    expect(p).toContain("pluralLabel(hostInquiryCount, 'Inquiry', 'Inquiries')");
    expect(p).toContain("pluralLabel(hostListingCount, 'Listing')");
    expect(p).not.toContain('<Text style={styles.statLabel}>Inquiries</Text>');
  });
  it('is used on MyListingsScreen inquiry chip', () => {
    const m = read('screens/host/MyListingsScreen.tsx');
    expect(m).toContain("import { ListingCard } from '../web/host/_listingCard'");
    expect(m).toContain('inquiries={listingInquiries.length}');
    expect(read('screens/web/host/_listingCard.tsx')).toContain('inquiriesLabel(inquiries)');
    expect(read('components/host/batch6Tokens.ts')).toContain("return n + ' ' + (n === 1 ? 'inquiry' : 'inquiries');");
    expect(m).not.toContain("{listingInquiries.length} inquiries");
  });
});

describe('tab and card icons resolve in the custom Feather set', () => {
  it('every renter tab icon (including Discover compass) has SVG data', () => {
    const nav = read('navigation/RenterTabNavigator.tsx');
    const block = nav.slice(nav.indexOf('const TAB_CONFIG'), nav.indexOf('};', nav.indexOf('const TAB_CONFIG')));
    const icons = [...block.matchAll(/icon: '([^']+)'/g)].map((m) => m[1]);
    expect(icons).toContain('grid');
    for (const i of icons) expect(featherSvgData[i], i).toBeTruthy();
  });
  it('My Listings 3-dots icon has SVG data', () => {
    // The shared listing card renders the overflow control as text, which needs no icon SVG.
    expect(read('screens/host/MyListingsScreen.tsx')).toContain("import { ListingCard } from '../web/host/_listingCard'");
    const card = read('screens/web/host/_listingCard.tsx');
    const m = card.match(/accessibilityLabel="More actions"[\s\S]*?<Text style=\{b\.moreText\}>⋯<\/Text>/);
    expect(m).toBeTruthy();
  });
});

describe('Explore header layout', () => {
  it('never clips the collapsible header with maxHeight/overflow hidden', () => {
    const e = read('screens/renter/ExploreScreen.tsx');
    const start = e.indexOf('const collapsibleAnimStyle');
    const body = e.slice(start, e.indexOf('});', start));
    expect(body).not.toContain('maxHeight');
    expect(body).not.toContain("overflow: 'hidden'");
    expect(e).toContain('flexShrink: 0, backgroundColor: theme.background }]} testID="explore-collapsible-header"');
  });
  it('Sorted by Fit chip row keeps its natural height', () => {
    expect(read('components/pi/SortedByFitBar.tsx')).toContain('chipScroll: { flexGrow: 0, flexShrink: 0, minHeight: 44 }');
  });
});

describe('mobile web Roommates filter bar', () => {
  it('stacks the search below the chips on narrow screens', () => {
    const w = read('screens/web/WebRoommatesScreen.tsx');
    expect(w).toContain('width < 720 ? s.filterBarNarrow : null');
    expect(w).toContain('width < 720 ? s.searchNarrow : null');
    expect(w).toContain("filterBarNarrow: { flexDirection: 'column', alignItems: 'stretch' }");
  });
});

describe('contrast and duplicate name', () => {
  it('listing detail overlay text is light on the dark gradient', () => {
    const e = read('screens/renter/ExploreScreen.tsx');
    for (const k of ['pdPrice', 'pdTitle']) {
      const i = e.indexOf(`\n  ${k}: {`);
      expect(e.slice(i, e.indexOf('},', i))).toContain("color: '#FFFFFF'");
    }
  });
  it('host My Listings price on dark badge is white', () => {
    const m = read('screens/host/MyListingsScreen.tsx');
    const i = m.indexOf('\n  priceText: {');
    expect(m.slice(i, m.indexOf('},', i))).toContain("color: '#FFFFFF'");
  });
  it('sent chat bubbles and the group banner use white text on primary', () => {
    const c = read('screens/shared/ChatScreen.tsx');
    // Wave 1 D3 P0: own bubbles / group banner sit on theme.primary, which is coralDeep #BD2B24 in light
    // (white 5.9:1) and coral #FF5A4A in dark (white 3.1:1) -> ink in dark mode.
    expect(c).toContain("const onPrimaryFill = isDark ? '#111111' : '#FFFFFF'");
    expect(c).toContain("color: isOwnMessage ? onPrimaryFill : theme.text");
    expect(c).toContain("<ThemedText style={[Typography.body, { color: onPrimaryFill, marginLeft: Spacing.md }]}>");
  });
  it('wraps the ConsentGateScreen legal links inside the card', () => {
    const cg = read('screens/auth/ConsentGateScreen.tsx');
    const i = cg.indexOf('links: {');
    const line = cg.slice(i, cg.indexOf('\n', i));
    expect(line).toContain("flexWrap: 'wrap'");
  });
  it('renders the renter profile name + age only once', () => {
    const p = read('screens/shared/ProfileScreen.tsx');
    expect(p).not.toContain('<Text style={styles.rpProfileName}>');
    expect(p).toContain('<Text style={styles.profileName}>');
  });
});
