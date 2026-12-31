/**
 * Roommate Detail D3 tap-through redesign (Dec 27 2026), matching the locked R1 Clean Profile card.
 * Covers mobile web + desktop web (screens/web/WebRoommateDetailScreen.tsx) and native iOS + Android
 * (screens/renter/RoommatesScreen.tsx profile-detail modal + MatchInsights).
 * Verifies D3 tokens, WCAG AA contrast, R1 photo pills, the docked mobile action bar, the Android
 * elevation/overflow split, and 100% element + Fair Housing parity with live main 68836e08.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const web = read('screens/web/WebRoommateDetailScreen.tsx');
const native = read('screens/renter/RoommatesScreen.tsx');
const group = read('screens/web/_groupInvite.tsx');

function lum(hex: string): number {
  const h = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

function nativeDetail(): string {
  const start = native.indexOf('visible={showProfileDetail}');
  const end = native.indexOf('visible={showPhotoGrid}', start);
  return native.slice(start, end);
}

describe('Roommate Detail D3 tokens', () => {
  it('web uses the #F2F3F5 canvas, 1120px centered content and 16px white cards with #E4E6EB borders', () => {
    expect(web).toContain("canvas: '#F2F3F5'");
    expect(web).toContain('<WebPage bg={D3.canvas}>');
    expect(web).toContain('maxWidth: 1120');
    expect(web).toMatch(/card: \{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: D3\.border/);
    expect(web).toContain("border: '#E4E6EB'");
    expect(web).toContain('const isTwoCol = width >= 880;');
  });

  it('desktop keeps the two-column layout with a sticky right rail', () => {
    expect(web).toContain('s.layoutTwo');
    expect(web).toMatch(/rightCol: \{[^}]*position: \('sticky' as any\), top: 88/);
  });

  it('native detail uses the D3 light canvas and cards (dark mode keeps dark surfaces)', () => {
    expect(native).toContain("canvas: '#F2F3F5'");
    expect(native).toContain('<View style={{ flex: 1, backgroundColor: D3D.canvas }}>');
    expect(native).toContain('const roommateDetailD3 = (isDark: boolean, theme: any)');
  });
});

describe('WCAG AA contrast', () => {
  it('#111111 ink on #FF5A4A coral is >= 4.5:1 and white on coral is not', () => {
    expect(contrast('#111111', '#FF5A4A')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#FFFFFF', '#FF5A4A')).toBeLessThan(4.5);
  });

  it('links, match badge, concern and Pi mark pairs pass AA', () => {
    expect(contrast('#C62F28', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#0F6B3F', '#E7F6EE')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#7A4100', '#FFF4DC')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#7A4100', '#FFF8EB')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#111111', '#FFB000')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#4A4F55', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
  });

  it("I'm Interested uses #111111 ink on coral on web and native (no white-on-coral, no broken gradient)", () => {
    expect(web).toMatch(/btnInterestedText: \{ fontSize: 16, fontWeight: '800', color: D3\.ink \}/);
    expect(web).not.toContain('linear-gradient(135deg, palette.coral, #ff5252)');
    expect(native).toMatch(/dockInterestedText: \{ fontSize: 16, fontWeight: '800', color: '#111111'/);
    expect(nativeDetail()).toContain('buttonSize={DECK_PROFILE_BUTTON_SIZE}');
    expect(nativeDetail()).toContain('<SharedDeckActionRow');
  });

  it('purges legacy blue Super message and violet/teal fallback gradients', () => {
    for (const legacy of ['#3B82F6', '#667eea', '#764ba2', '#4ECDC4', '#44A08D']) {
      expect(web).not.toContain(legacy);
    }
    expect(web).toContain('s.photoFallback');
    expect(nativeDetail()).not.toContain('LinearGradient');
  });

  it('keeps a 14px text floor on the redesigned web detail styles', () => {
    const styles = web.slice(web.indexOf('const s = StyleSheet.create({'));
    const sizes = [...styles.matchAll(/fontSize: (\d+)/g)].map((m) => Number(m[1]));
    expect(sizes.length).toBeGreaterThan(10);
    expect(sizes.filter((n) => n < 14)).toEqual([]);
  });
});

describe('R1 photo language', () => {
  it('web hero has the black ROOMMATE pill, frosted neighborhood pill, 44px arrows, dots, 1/N counter and top crop', () => {
    expect(web).toContain('<Text style={s.rmPillText}>ROOMMATE</Text>');
    expect(web).toMatch(/rmPill: \{[^}]*backgroundColor: '#111111'/);
    expect(web).toMatch(/hoodPill: \{[^}]*backgroundColor: 'rgba\(255,255,255,0\.93\)'/);
    expect(web).toMatch(/arrow: \{[^}]*width: 44, height: 44/);
    expect(web).toContain("objectPosition: 'center 18%'");
    expect(web).toContain('roommate-detail-counter');
    expect(web).toContain('<View style={s.dots} pointerEvents="none">');
  });

  it('native hero has the same R1 pills, arrows, counter and top-weighted crop, plus the photos grid button', () => {
    const d = nativeDetail();
    expect(d).toContain('<Text style={nd.rmPillText}>ROOMMATE</Text>');
    expect(d).toContain('nd.hoodPill');
    expect(d).toContain('accessibilityLabel="Previous photo"');
    expect(d).toContain('accessibilityLabel="Next photo"');
    expect(d).toContain('{safePhotoIndex + 1}/{photosArray.length}');
    expect(d).toContain('photosArray.length} photos');
    expect(d).toContain('height: Math.round(heroH * 1.25)');
    expect(native).toMatch(/arrow: \{[^}]*width: 44, height: 44/);
  });

  it('moves identity and the match badge off the dark photo gradient into a white card', () => {
    expect(web).not.toContain('s.photoGradient');
    expect(web).toContain('testID="roommate-detail-identity"');
    expect(nativeDetail()).not.toContain('styles.pdPhotoGradient');
    expect(nativeDetail()).toContain('testID="native-roommate-detail-identity"');
  });
});

describe('Docked mobile action bar', () => {
  it("mobile web docks Pass / I'm Interested / Message and pads the scroll so content clears it", () => {
    expect(web).toContain('testID="roommate-detail-dock"');
    expect(web).toMatch(/dock: {[^}]*position: 'absolute'/);
    expect(web).toContain('env(safe-area-inset-bottom)');
    // CTO-233: on mobile web the dock replaces the glass tab bar; padding becomes measured dock height + 16, with 120 kept as the fallback.
    expect(web).toContain('paddingBottom: dockReplacesTabBar && dockHeight ? dockHeight + 16 : 120');
    expect(web).toContain('testID="roommate-detail-topbar"');
    expect(web).toContain('Roommate profile');
  });

  it('native docks the same bar above the safe-area inset', () => {
    const d = nativeDetail();
    expect(d).toContain('testID="native-roommate-detail-dock"');
    expect(d).toContain('paddingBottom: Math.max(14, insets.bottom + 6)');
    expect(d).toContain('paddingTop: insets.top');
    expect(d).toContain("handleSwipeAction('nope')");
    expect(d).toContain("handleSwipeAction('like')");
  });
});

describe('Android elevation split', () => {
  it('native hero and Pi card put elevation on an outer wrapper and overflow hidden on the inner clip', () => {
    expect(native).toMatch(/heroShadow: \{[\s\S]*?android: \{ elevation: 2 \}/);
    expect(native).toMatch(/heroClip: \{[^}]*overflow: 'hidden'/);
    expect(native).toMatch(/piShadow: \{[\s\S]*?android: \{ elevation: 2 \}/);
    expect(native).toMatch(/piClip: \{[^}]*overflow: 'hidden'/);
    const heroShadow = native.slice(native.indexOf('heroShadow: {'), native.indexOf('heroClip: {'));
    expect(heroShadow).not.toContain("overflow: 'hidden'");
  });
});

describe('100% element and Fair Housing parity', () => {
  const webElements = [
    'Back to Roommates',
    "nameWithAge(displayNameOf(user, '') || firstName, renterAgeForViewer(me as any, user ? { ...user, id: user.id ?? userId } : null))",
    'What I do: {whatIDoLine(user)}',
    'testID="detail-gender"',
    'genderDisplayLabel(user?.gender)',
    '{score}% {matchLabel(score)}',
    'accessibilityLabel="Pass"',
    "'Matched' : sentAction === 'like' || sentAction === 'super_interest' ? 'Interest sent' : \"I'm Interested\"",
    'accessibilityLabel="Message"',
    "'Super sent' : 'Super'",
    '<WebGroupAddActions',
    'testID="roommate-report-block"',
    'Report or block',
    'Write a testimonial',
    'lbl="Budget"', 'lbl="Location"', 'lbl="Move-in"', 'lbl="Rooms"',
    'Match Insights',
    'insights.strengths.slice(0, 3)',
    'insights.concerns.slice(0, 2)',
    'mismatch',
    'visibleBars.map',
    'Upgrade to see all {breakdown.categories.length} factors →',
    "requestRenterPaywall('compatibility_breakdown')",
    'user?.bio || profile?.about_me || profile?.bio',
    "(firstName || 'This roommate') + \" hasn't added a bio yet.\"",
    'In their own words',
    'Written by {firstName}',
    'π Looking for…',
    'Lifestyle',
    'lifestyleRows.map',
    'Interests',
    'myInterests.includes(t)',
    'testID="roommate-why-match"',
    'Why this match?',
    'testID="roommate-ask-ai"',
    'Ask AI about {firstName}',
    'testID="roommate-why-panel"',
    'Close match breakdown',
    'Overall compatibility:',
    'Profile not found',
    'Go back',
    '<ReportBlockSheet',
    'SuperMessageComposerModal',
    'smokingAnswered(profile.smoking, profile.dealbreakers)',
    "c.key !== 'smoking' || smokingComparable",
    'formatBudgetDisplay(',
    'formatFriendlyMoveInDate',
    'notifySidebarRefresh',
    'navigation.canGoBack()',
  ];
  it('web keeps every live element, action, testID and guard', () => {
    for (const s of webElements) expect(web, s).toContain(s);
  });

  const nativeElements = [
    'nameWithAge(currentProfile.name, renterAgeForViewer(user as any, currentProfile as any))',
    'What I do: {(currentProfile as any).whatIDo}',
    "{verifyLevel >= 3 ? 'Fully Verified' : verifyLevel >= 2 ? 'Verified' : 'Partial'}",
    '{currentProfile.zodiacSign}',
    '(currentProfile as any).genderLabel',
    '{matchScore}% Match',
    "label: 'Budget'", "label: 'Location'", "label: 'Move-in'", "label: 'Rooms'",
    'detailedScore && matchScore >= 50',
    '<MatchInsights score={detailedScore!} />',
    'Match Insights',
    '{currentProfile.bio}',
    'IN THEIR OWN WORDS',
    "Written by {currentProfile.name?.split(' ')[0]}",
    "{'\\u03C0'} Looking for...",
    'currentProfile.ideal_roommate_text',
    'getCleanlinessLabel(currentProfile.lifestyle?.cleanliness)',
    'getSocialLevelLabel(currentProfile.lifestyle?.socialLevel)',
    'getWorkScheduleLabel(currentProfile.lifestyle?.workSchedule)',
    "'Needs Private Bath'",
    'Object.entries(INTEREST_TAGS)',
    'Zodiac Compatibility',
    'getZodiacCompatibilityLevel(user.zodiacSign, currentProfile.zodiacSign)',
    'Why this match?',
    "Ask Pi about {currentProfile.name?.split(' ')[0] || 'them'}",
    'setShowWhyModal(true)',
    'setAskAboutVisible(true)',
    'testIDPrefix="native-roommate-detail"',
    'canSendColdMessage()',
    'handleSendDirectMessage(true)',
    "{currentProfile?.name?.split(' ')[0]}'s Photos",
    'No photos available',
    'setShowPhotoGrid(true)',
  ];
  it('native keeps every live detail element, including the Verified text and Ask Pi label', () => {
    const d = nativeDetail() + native.slice(native.indexOf('visible={showPhotoGrid}'));
    for (const s of nativeElements) expect(d, s).toContain(s);
    expect(nativeDetail()).toContain('<ReportBlockModal');
    expect(nativeDetail()).toContain('setDetailReportOpen(true)');
  });

  it('native MatchInsights keeps strengths (<=3), top concern and top 4 category bars', () => {
    expect(native).toContain('const strengths = reasons.strengths.slice(0, 3);');
    expect(native).toContain('const topConcern = reasons.concerns[0];');
    expect(native).toContain('.slice(0, 4);');
  });

  it('group actions keep their labels and only opt into D3 styling on the detail screen', () => {
    expect(group).toContain('Add \${name} to my group');
    expect(group).toContain('Create a new group with \${name}');
    expect(group).toContain("appearance?: 'd3'");
    expect(web).toContain('appearance="d3"');
  });

  it('adds no Fair Housing disclaimer boxes to the detail screens', () => {
    expect(web).not.toMatch(/Fair Housing/);
    expect(nativeDetail()).not.toMatch(/Fair Housing/);
  });
});
