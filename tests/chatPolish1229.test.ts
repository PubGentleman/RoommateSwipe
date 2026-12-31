import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { isChatTabRoute, focusedChatLeaf, markChatFocused } from '../utils/chatLayout';
import { rhomeTokens } from '../theme/rhomeTokens';
import { getPiColors } from '../theme/piTokens';
import { mtaColors } from '../components/listingDetail/BatchPrimitives';
import { safeChatDismissKey } from '../hooks/useSafeChatBanner';

const read = (f: string) => fs.readFileSync(path.join(process.cwd(), f), 'utf8');

describe('CTO-221 full-screen chat', () => {
  it('recognizes focused nested chats and restores chrome on other screens', () => {
    const tab = (name: string) => ({ name: 'Messages', state: { index: 1, routes: [{ name: 'Inbox' }, { name }] } });
    for (const name of ['Chat', 'SupportChat', 'AdminChatView', 'WebChat']) expect(isChatTabRoute(tab(name))).toBe(true);
    expect(isChatTabRoute({ name: 'Messages', params: { screen: 'Chat' } })).toBe(true);
    expect(isChatTabRoute({ name: 'Messages', params: { screen: 'Chat' }, state: { index: 0, routes: [{ name: 'Inbox' }] } })).toBe(false);
    expect(isChatTabRoute({ name: 'Messages', state: { index: 0, routes: [{ name: 'Chat' }, { name: 'GroupInfo' }] } })).toBe(true);
    expect(isChatTabRoute(tab('GroupInfo'))).toBe(false);
    expect(isChatTabRoute(undefined)).toBe(false);
    expect(focusedChatLeaf({ name: 'Messages', state: { type: 'stack', routes: [{ name: 'Inbox' }, { name: 'Chat' }] } })).toBe('Chat');
    const a = markChatFocused(); const b = markChatFocused(); a(); b();
    const host = read('navigation/HostTabNavigator.tsx');
    expect(host).toMatch(/SCREENS_HIDE_TAB_BAR = \[[^\]]*'Chat', 'SupportChat', 'AdminChatView'/);
    expect(read('navigation/RenterTabNavigator.tsx')).toContain('if (inChat) return null;');
    expect(read('components/NativeRenterChrome.tsx')).toContain('hideTopBar || chatFocused || batch4Shell ? null : <NativeRenterTopBar />');
    expect(read('screens/web/WebMessagesScreen.tsx')).toContain('focusedChat={isNarrow && showChat}');
    expect(read('screens/web/WebChatScreen.tsx')).toContain('<WebPage focusedChat>');
  });

  it('keeps header titles to one line and the composer clear of keyboard and home indicator', () => {
    const c = read('screens/shared/ChatScreen.tsx');
    expect(c).toContain('numberOfLines={1} ellipsizeMode="tail">{groupName}');
    expect(c).toContain('paddingTop: insets.top + Spacing.sm');
    expect(c).toContain('keyboardVisible ? Spacing.sm : Math.max(insets.bottom, Spacing.sm)');
    expect(c).toContain('<SharedThreadKeyboard');
    expect(read('components/messages/SharedThread.tsx')).toContain('<KeyboardAvoidingView testID="shared-thread"');
    expect(c).not.toContain('paddingBottom: TAB_BAR_HEIGHT');
    expect(read('screens/web/_shell.tsx')).toContain('useWebChatKeyboard(narrow)');
    expect(read('screens/web/host/_shell.tsx')).toContain('useWebChatKeyboard');
  });

  it('starts the safety reminder as one line and keeps expansion and persistent dismissal', () => {
    const s = read('components/SafeChatReminder.tsx');
    expect(s).toContain('useState(false)');
    expect(s).toContain('numberOfLines={2}');
    expect(s).toContain('setExpanded((v) => !v)');
    expect(s).toContain('SAFE_CHAT_LINES.map');
    expect(s).toContain('onPress={onDismiss}');
    expect(safeChatDismissKey('a')).not.toBe(safeChatDismissKey('b'));
    expect(read('hooks/useSafeChatBanner.ts')).toContain("AsyncStorage.setItem(safeChatDismissKey(conversationId), '1')");
  });

  it('aligns listing cards with their sender at 85% width on native and web', () => {
    const b = read('components/groupShare/GroupListingMessageBlock.tsx');
    expect(b).toContain("width: fill ? '100%' : '85%'");
    expect(b).toContain("alignSelf: isMe ? 'flex-end' : 'flex-start'");
    const c = read('screens/shared/ChatScreen.tsx');
    expect(c).toMatch(/listingMessageContainer: \{\s*width: '85%'/);
    expect(read('screens/web/WebMessagesScreen.tsx')).toContain("maxWidth: 420, width: '85%'");
    expect(read('components/groupShare/GroupListingMessageCard.tsx')).toContain("card: { width: '100%'");
  });

  it('uses Share an apartment as the default action and limits Link a property', () => {
    const c = read('screens/shared/ChatScreen.tsx');
    expect(c).toContain('{isHostSide(resolveAppRole(user as any)) || isInquiryChat ? (');
    expect(read('screens/shared/GroupInfoScreen.tsx')).toMatch(/Link a property|linkedListing|linked_listing/i);
    for (const f of ['screens/web/WebMessagesScreen.tsx', 'screens/web/WebChatScreen.tsx']) {
      expect((read(f).match(/<GroupChatShareBar /g) || []).length).toBe(0);
      expect(read(f)).toContain('onShareListing=');
    }
  });
});

describe('CTO-221 coral Pi controls', () => {
  const pillFiles = [
    'components/AIFloatingButton.tsx',
    'components/pi/DraftWithPiButton.tsx',
    'components/pi/PiAskListingBreakdown.tsx',
    'components/pi/PiSmartPricingCard.tsx',
    'components/pi/HostMatchmakerPicks.tsx',
    'components/listingDetail/DetailActions.tsx',
    'components/groups/G1GroupCard.tsx',
    'navigation/RenterTabNavigator.tsx',
    'screens/web/WebExploreScreen.tsx',
    'screens/welcome/WelcomeHeroScreen.tsx',
  ];
  it('uses the same coral fill, border and text tokens in light and dark modes', () => {
    expect(rhomeTokens.piBadge.fill).toBe('#FFE9E6');
    expect(rhomeTokens.piBadge.glyphColor).toBe('#C62F28');
    for (const mode of ['light', 'dark'] as const) {
      const p = getPiColors(mode);
      expect([p.amber, p.badgeBorder, p.onAmber]).toEqual(['#FF5A4A', '#FF5A4A', '#111111']);
    }
  });
  it.each(pillFiles)('%s uses the coral Pi pill', (f) => {
    const s = read(f);
    if (s.includes("from './ui/SharedPiPill'") || s.includes("/SharedPiPill'")) {
      expect(s).toMatch(/SharedPi(Pill|Content|Mark)|sharedPiPillStyle/);
      const shared = read('components/ui/SharedPiPill.tsx');
      expect(shared).toContain("'#FF5A4A'");
      expect(shared).toContain("'#111111'");
      return;
    }
    expect(s).toContain('#FFE9E6');
    expect(s).toContain('#FF5A4A');
  });
  it('keeps official subway line colors', () => {
    expect(mtaColors('N')).toEqual(['#FFB000', '#111111']);
  });
});
