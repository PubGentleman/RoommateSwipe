import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Wave 1 D3 visual audit — Sprint 2 (P1) & Sprint 3 (P2) polish (Dec 27 2026).
// Source-level regression guard across mobile web, desktop web, native iOS and native Android.

const root = path.join(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

const WAVE1 = [
  'screens/web/WebLoginScreen.tsx', 'screens/web/WebSignUpScreen.tsx', 'screens/auth/LoginScreen.tsx', 'screens/auth/SignUpFlow.tsx',
  'screens/host/onboarding/HostTypeSelectScreen.tsx', 'screens/web/WebHostOnboardingScreen.tsx', 'screens/web/WebExploreScreen.tsx',
  'screens/renter/ExploreScreen.tsx', 'screens/web/WebRoommatesScreen.tsx', 'screens/renter/RoommatesScreen.tsx',
  'screens/web/WebListingDetailScreen.tsx', 'screens/host/HostListingDetailScreen.tsx', 'screens/web/WebGroupsScreen.tsx',
  'screens/web/WebMyGroupScreen.tsx', 'screens/renter/GroupsScreen.tsx', 'screens/renter/MyGroupScreen.tsx',
  'screens/web/WebMessagesScreen.tsx', 'screens/web/WebChatScreen.tsx', 'screens/shared/MessagesScreen.tsx', 'screens/shared/ChatScreen.tsx',
  'screens/web/WebProfileScreen.tsx', 'screens/web/WebSettingsScreen.tsx', 'screens/shared/ProfileScreen.tsx',
  'screens/web/WebCreateListingScreen.tsx', 'screens/host/CreateEditListingScreen.tsx', 'components/pi/PiDailyFeedView.tsx',
  'components/pi/SortedByFitBar.tsx', 'components/AdvancedFilterSheet.tsx',
];

describe('P1 legacy color purge', () => {
  const legacy = /#(6C63FF|1a1a2e|FF8787|3B82F6|2563EB|6366F1|EC4899|4ECDC4|667eea|4a9eff|5B7FFF)\b/i;
  it.each(WAVE1)('%s has no legacy violet/blue/pink/teal/navy colors', (f) => {
    expect(read(f)).not.toMatch(legacy);
  });
  it('Groups Pi CTA uses Rhome coral and My Group inbox is neutral', () => {
    const g = read('screens/renter/GroupsScreen.tsx');
    expect(g).toContain("backgroundColor: '#FFE9E6', borderColor: '#FF5A4A'");
    const mg = read('screens/renter/MyGroupScreen.tsx');
    expect(mg).toContain('<Feather name="inbox" size={16} color="#111111" />');
  });
  it('keeps official MTA subway line colors untouched', () => {
    expect(read('theme/rhomeTokens.ts')).toContain("A: { bg: '#0039A6'");
  });
});

describe('P1 Pi amber guardrail', () => {
  it.each(['screens/web/WebLoginScreen.tsx', 'screens/web/WebSignUpScreen.tsx'])('%s non-Pi NYC pill is a neutral chip', (f) => {
    const s = read(f);
    expect(s).toContain('NYC only · 18+');
    expect(s).not.toContain("backgroundColor: '#FFB000', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6");
    expect(s).toContain("backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4E6EB', borderRadius: 999");
  });
});

describe('P1 desktop maxWidth shells and card-wrapped auth forms', () => {
  it('listing detail and profile are centered on desktop', () => {
    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain("pageShell: { width: '100%' as any, maxWidth: 1120, alignSelf: 'center' }");
    expect(read('screens/web/WebProfileScreen.tsx')).toContain("maxWidth: 1040, alignSelf: 'center'");
  });
  it('login and signup forms sit in white 16px D3 cards', () => {
    for (const f of ['screens/web/WebLoginScreen.tsx', 'screens/web/WebSignUpScreen.tsx']) {
      expect(read(f)).toMatch(/form: \{ width: '100%' as any, maxWidth: \d+, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 32/);
    }
  });
  it('host role selection (Option 2) keeps its centered column', () => {
    expect(read('components/host/HostRolePicker.tsx')).toContain('maxWidth: 560');
  });
});

describe('P1 typography and web input floor', () => {
  it.each(WAVE1)('%s has no fontSize below 14', (f) => {
    const hits = [...read(f).matchAll(/fontSize: (\d+(?:\.\d+)?)(?![\d.])/g)].filter((m) => Number(m[1]) < 14);
    expect(hits.map((h) => h[0])).toEqual([]);
  });
  it.each(WAVE1)('%s does not use the 12px Typography.small preset', (f) => {
    expect(read(f)).not.toContain('Typography.small');
  });
  it('web text inputs are at least 16px (no iOS Safari auto-zoom)', () => {
    for (const f of ['screens/web/WebLoginScreen.tsx', 'screens/web/WebSignUpScreen.tsx', 'screens/web/WebHostOnboardingScreen.tsx', 'screens/web/WebChatScreen.tsx', 'screens/web/WebCreateListingScreen.tsx']) {
      const m = read(f).match(/\binput: \{[^}]*fontSize: (\d+)/);
      expect(m, f).not.toBeNull();
      expect(Number(m![1]), f).toBeGreaterThanOrEqual(16);
    }
    expect(read('screens/web/WebSignUpScreen.tsx')).toContain("fontSize: 16, color: C.ink, background: '#fff'");
  });
});

describe('P1 native safe area, keyboard avoidance, Android elevation', () => {
  it('PiDailyFeedView applies native safe-area insets', () => {
    const s = read('components/pi/PiDailyFeedView.tsx');
    expect(s).toContain("import { useSafeAreaInsets } from 'react-native-safe-area-context'");
    expect(s).toContain('paddingTop: insets.top + 8');
    expect(s).toContain('paddingBottom: Math.max(insets.bottom, 12)');
  });
  it.each(['screens/renter/GroupsScreen.tsx', 'screens/renter/MyGroupScreen.tsx', 'screens/shared/MessagesScreen.tsx', 'screens/shared/ProfileScreen.tsx', 'components/pi/SortedByFitBar.tsx'])('%s wraps inputs in KeyboardAvoidingView', (f) => {
    const s = read(f);
    expect(s).toContain('KeyboardAvoidingView');
    expect(s).toContain('</KeyboardAvoidingView>');
  });
  it('MessagesScreen match ring has Android elevation alongside iOS shadow', () => {
    const s = read('screens/shared/MessagesScreen.tsx');
    const i = s.indexOf('matchAvatarNewRing: {');
    expect(s.slice(i, i + 220)).toContain('elevation: 2');
  });
});

describe('P2 Android shadow / overflow split', () => {
  it.each([
    ['screens/renter/RoommatesScreen.tsx', 'cardClip'],
    ['screens/renter/GroupsScreen.tsx', 'cardClip'],
  ])('%s moves overflow hidden to inner %s', (f, clip) => {
    const s = read(f);
    const i = s.indexOf('  ' + clip + ': {');
    expect(i).toBeGreaterThan(-1);
    expect(s.slice(i, s.indexOf('},', i))).toContain("overflow: 'hidden'");
    expect(s).toContain(f.includes('GroupsScreen') ? '<RenterGroupDeckCard' : '<SharedRoommateCard');
    expect(read('components/deck/SharedDeckCard.tsx')).toMatch(/card: \{ backgroundColor: HOST_D3.card, borderRadius: 16,.*overflow: 'hidden'/);
  });
  it('roommate swipe deck keeps its gesture detector and swipe card ref', () => {
    const s = read('screens/renter/RoommatesScreen.tsx');
    expect(s).toContain('<GestureDetector gesture={composedGesture}>');
    expect(s).toContain("ref={roommatesTour.setRef('swipeCard')}");
  });
  it.each(['screens/shared/ProfileScreen.tsx', 'screens/host/CreateEditListingScreen.tsx', 'screens/shared/ChatScreen.tsx'])('%s keeps Android elevation unclipped', (f) => {
    expect(read(f)).toContain("Platform.OS === 'android' ? { elevation:");
  });
});

describe('P2 44x44 touch targets', () => {
  it('web explore save and map controls are 44px', () => {
    const s = read('screens/web/WebExploreScreen.tsx');
    expect(s).toContain('top: 8, right: 8, width: 44, height: 44');
    expect(s).toContain('width: 44, height: 44, backgroundColor: C.bg');
  });
  it('listing detail top icon button is 44px', () => {
    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain('width: 44, height: 44, borderRadius: 999');
  });
  it('messages mobile back button is at least 44px', () => {
    expect(read('screens/web/WebMessagesScreen.tsx')).toContain('testID="chat-back"');
    expect(read('components/messages/MessagesD3.tsx')).toContain("iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }");
  });
  it('Pi split inputs/rows and transit badges are 44px', () => {
    const pi = read('components/pi/PiDailyFeedView.tsx');
    expect(pi).toContain('splitInput: { width: 90, height: 44');
    expect(pi).toContain('minHeight: 44, paddingHorizontal: 10, paddingVertical: 4, borderBottomWidth: 1');
    expect(read('components/AdvancedFilterSheet.tsx')).toContain('transitBadge: { width: 44, height: 44, borderRadius: 22');
  });
  it('create listing amenity chips are at least 44px tall', () => {
    const s = read('screens/host/CreateEditListingScreen.tsx');
    const i = s.indexOf('  amenityChip: {');
    expect(s.slice(i, s.indexOf('},', i))).toContain('minHeight: 44');
  });
  it('settings toggle has an expanded hit area and mobile padding is responsive', () => {
    const s = read('screens/web/WebSettingsScreen.tsx');
    expect(s).toContain('hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}');
    expect(s).toContain('padding: isNarrow ? 16 : 32');
  });
});

describe('P2 16px card radii and compact mobile signup roles', () => {
  it('profile stat and boost cards use 16px radius', () => {
    const s = read('screens/web/WebProfileScreen.tsx');
    expect(s).not.toContain('borderRadius: 14');
  });
  it('host onboarding cards use 16px radius on the D3 canvas', () => {
    const s = read('screens/web/WebHostOnboardingScreen.tsx');
    expect(s).toContain('padding: 18, borderRadius: 16');
    expect(s).toContain('<ScrollView style={{ flex: 1, backgroundColor: B6.canvas,');
    expect(s).toContain('paddingTop: insets.top');
    expect(s).toContain('card: { backgroundColor: B6.card, borderRadius: 16');
    expect(require('fs').readFileSync(require('path').join(__dirname, '..', 'components/host/batch6Tokens.ts'), 'utf8')).toContain("canvas: '#F2F3F5'");
  });
  it('create listing sections use 16px radius', () => {
    const s = read('screens/web/WebCreateListingScreen.tsx');
    for (const id of ['web-who-lives-here"', 'web-rooms-for-rent"', 'web-review-rooms"']) {
      const i = s.indexOf('testID="' + id);
      expect(s.slice(i, i + 300), id).toContain('borderRadius: 16');
    }
  });
  it('mobile signup role cards stay side-by-side with compact padding', () => {
    const s = read('screens/web/WebSignUpScreen.tsx');
    expect(s).not.toContain("narrow && { width: '100%' as any }");
    expect(s).toContain('narrow && { padding: 12 }');
    expect(s).toContain("width: 'calc(50% - 6px)'");
  });
});
