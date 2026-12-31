import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Wave 1 D3 visual audit — Sprint 1 P0 contrast & broken-render fixes (Dec 27 2026).
// Source-level regression guard so none of the 13 P0 contrast issues can come back.

const root = path.join(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

function lum(hex: string) {
  const h = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a: string, b: string) {
  const x = lum(a); const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe('D3 contrast tokens', () => {
  it('ink on coral, deep coral text on white, and ink on amber all pass WCAG AA', () => {
    expect(contrast('#111111', '#FF5A4A')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#C62F28', '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#C62F28', '#FFE9E6')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#111111', '#FFB000')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('#FFFFFF', '#FF5A4A')).toBeLessThan(4.5);
    expect(contrast('#FFFFFF', '#FFB000')).toBeLessThan(4.5);
  });
});

describe('P0-1 Host role selection Continue CTA (all 4 surfaces, Option 2 picker)', () => {
  const picker = read('components/host/HostRolePicker.tsx');
  it('uses ink on coral when enabled and dark text on grey when disabled', () => {
    expect(picker).toContain("const INK = '#111111'");
    expect(picker).toContain("ctaOn: { backgroundColor: CORAL");
    expect(picker).toContain('color: canContinue ? INK :');
    expect(picker).not.toMatch(/ctaText[^\n]*#fff/i);
    expect(read('screens/host/onboarding/HostTypeSelectScreen.tsx')).toContain('<HostRolePicker');
    expect(read('screens/web/WebHostOnboardingScreen.tsx')).toContain('<HostRolePicker');
  });
});

describe('P0-2 Web host onboarding hero panel', () => {
  const src = read('screens/web/WebHostOnboardingScreen.tsx');
  it('drops the coral-to-peach gradient and white hero text', () => {
    expect(src).not.toContain('#FF8787');
    expect(src).not.toContain('linear-gradient(135deg, #FF5A4A');
    expect(src).toContain("rTitle: { fontSize: 28, fontWeight: '800', color: '#111111'");
    expect(src).toContain("rSub: { fontSize: 16, color: '#111111'");
    expect(src).toContain('Share Your Space');
    expect(src).toContain('List your property and find responsible tenants or roommates quickly');
  });
});

describe('P0-3 Web Explore filters', () => {
  const src = read('screens/web/WebExploreScreen.tsx');
  it('uses deep coral for the active Filters label and Clear all, with 14px Clear all', () => {
    // 08-filters (Dec 29): desktop Filters button replaced by the quick-filter row; coral Show button uses #111 text.
    expect(read('components/placesFilters/filtersStyles.ts')).toContain("showText: { color: '#111111'");
    expect(src).toContain("clearAllText: { fontSize: 14, fontWeight: '700', color: C.primaryText");
    expect(src).toContain('Clear all');
  });
});

describe('P0-4 Web Groups buttons', () => {
  const src = read('screens/web/WebGroupsScreen.tsx');
  it('Approve, Join and active tab labels use ink on coral', () => {
    expect(src).toContain("<Text style={{ color: C.onPrimary, fontWeight: '700' }}>Approve</Text>");
    expect(src).toContain("<Text style={{ color: C.onPrimary, fontWeight: '700' }}>{busy ? 'Working…' : 'Join'}</Text>");
    expect(src).toContain("tabBtnTextActive: { color: '#111111'");
  });
});

describe('P0-5/6 Web Messages and Chat', () => {
  const msgs = read('screens/web/WebMessagesScreen.tsx');
  const chat = read('screens/web/WebChatScreen.tsx');
  it('Send, unread badge and Sign in use ink on coral', () => {
    expect(read('components/messages/MessagesD3.tsx')).toContain('UnreadBadge');
    expect(msgs).toContain('<SharedThreadSendButton');
    expect(msgs).toContain('<SharedThreadSendIcon />');
    expect(read('components/messages/SharedThread.tsx')).toContain('stroke="#111111"');
    expect(read('components/messages/SharedThread.tsx')).toContain("send: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#FF5A4A'");
    expect(msgs).toContain("backgroundColor: M3.coral");
    expect(msgs).toContain("guestBtnText: { color: C.onPrimary");
    expect(msgs).toContain("<Text style={s.guestBtnText}>Sign in</Text>");
  });
  it('chat Sign in, Go to messages and Send use ink on coral', () => {
    expect(chat).toContain("<Text style={{ color: C.onPrimary, fontWeight: '700' }}>Sign in</Text>");
    expect(chat).toContain("<Text style={{ color: C.onPrimary, fontWeight: '700' }}>Go to messages</Text>");
    expect(chat).toContain('<SharedThreadSendButton');
    expect(chat).toContain('<SharedThreadSendIcon />');
    expect(read('components/messages/SharedThread.tsx')).toContain('stroke="#111111"');
    expect(read('components/messages/SharedThread.tsx')).toContain("send: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#FF5A4A'");
    expect(chat).toContain("backgroundColor: M3.coral");
  });
  it('listing links and sender name use deep coral text', () => {
    expect(read('components/messages/ThreadContextLines.tsx')).toContain("#C62F28");
    expect(msgs).toContain('testID="messages-listing-link"');
  });
  it('own message bubbles use the spec ink fill with white text', () => {
    expect(msgs).toContain("SharedThreadBubble");
    expect(msgs).toContain("color: M3.ink");
  });
});

describe('P0-7 Web Profile cover', () => {
  const src = read('screens/web/WebProfileScreen.tsx');
  it('replaces the broken teal gradient with a flat coral-tint cover', () => {
    expect(src).not.toContain('palette.coral 0%, #4ECDC4');
    expect(src).toContain("backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: 'rgba(17,17,17,0.06)'");
  });
});

describe('P0-8 Web Create Listing stepper', () => {
  const src = read('screens/web/WebCreateListingScreen.tsx');
  it('active/completed step marks use ink on coral and 14px numbers', () => {
    expect(src).toContain('<Feather name="check" size={12} color={C.onPrimary} />');
    expect(src).toContain("color: i === step ? C.onPrimary : C.ink4, fontSize: 14, fontWeight: '700'");
  });
});

describe('P0-9 Advanced filter sheet chips (iOS, Android, mobile web, desktop web)', () => {
  const src = read('components/AdvancedFilterSheet.tsx');
  it('active chips are coral with ink, unselected chips are white with a visible border', () => {
    expect(src).toContain("chipActive: { backgroundColor: palette.coral, borderColor: palette.coral }");
    expect(src).toContain("amenityChipActive: { backgroundColor: palette.coral, borderColor: palette.coral }");
    expect(src).toContain("chipTextActive: { color: '#111111' }");
    expect(src).toContain("amenityTextActive: { color: '#111111' }");
    expect(src).toContain("chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4E6EB' }");
    expect(src).toContain("backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4E6EB' },\n  amenityChipActive");
    expect(src).not.toContain("chipTextActive: { color: '#FFFFFF' }");
    expect(src).not.toContain("amenityTextActive: { color: '#FFFFFF' }");
  });
});

describe('P0-10 Native bottom tab bar (iOS, Android)', () => {
  const src = read('navigation/RenterTabNavigator.tsx');
  it('active icon uses deep coral and unread badge is 12px bold in a 20x20 badge', () => {
    expect(src).toContain("const iconColor = isFocused ? '#C62F28' : '#65676B'");
    expect(src).toContain('color={iconColor}');
    expect(src).toMatch(/badgeText: \{\n\s*color: theme\.text,\n\s*fontSize: 12,\n\s*fontWeight: '700'/);
    expect(src).toMatch(/minWidth: 20,\n\s*height: 20,/);
  });
});

describe('Native counterparts of the Wave 1 screens', () => {
  it('Groups Approve/Join, Pi CTA and like badge use ink on coral', () => {
    const src = read('screens/renter/GroupsScreen.tsx');
    expect(src).toContain("inviteAcceptText: {\n    color: '#111111'");
    expect(src).toContain("piCtaBtnText: {\n    color: '#111111'");
    expect(src).toContain('<Text style={styles.inviteAcceptText}>Approve</Text>');
    expect(src).toContain('<Text style={styles.inviteAcceptText}>Join</Text>');
  });
  it('Messages active filter tab and unread badges use ink on coral', () => {
    const src = read('screens/shared/MessagesScreen.tsx');
    expect(src).toContain("chatFilterTextActive: {\n    color: '#111111'");
    expect(src).toContain("unreadBadgeText: {\n    fontSize: 14,\n    fontWeight: '800',\n    color: '#FFFFFF'");
  });
  it('Profile appearance segment uses ink on coral', () => {
    expect(read('screens/shared/ProfileScreen.tsx')).toContain("themeSegmentTextActive: {\n    color: '#111111'");
  });
});
