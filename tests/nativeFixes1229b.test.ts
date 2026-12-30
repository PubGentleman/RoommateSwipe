import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { openNativePi, openNativeRenterTab, NATIVE_PI_TARGET } from '../utils/nativePiNavigation';
import { mapGroupConversationForNativeInbox, mergeGroupConversations, isNativeGroupConversation } from '../utils/nativeGroupInbox';
import { getConversationCategory } from '../utils/inquiryChatSync';

vi.mock('../navigation/navigationRef', () => ({ navigationRef: { isReady: () => false, dispatch: () => undefined } }));

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('Native Pi button navigation (Dec 29 2026)', () => {
  it('Pi is a tab of the renter tab navigator, which the root stack mounts as "Main"', () => {
    const tabs = read('navigation/RenterTabNavigator.tsx');
    expect(tabs).toContain('<Tab.Screen name="Pi" component={PiTab} />');
    const root = read('navigation/RootNavigator.tsx');
    expect(root).toContain('<Stack.Screen name="Main" component={MainScreen} />');
    expect(root).toMatch(/function MainScreen\([\s\S]*?<RenterTabNavigator \/>/);
    // The root stack itself has no "Pi" route, so a root-level navigate('Pi') cannot work.
    expect(root).not.toContain('<Stack.Screen name="Pi"');
  });

  it('the shell top bar and drawer are rendered outside the tab navigator', () => {
    const tabs = read('navigation/RenterTabNavigator.tsx');
    const provider = tabs.indexOf('<NativeRenterShellProvider');
    const navigator = tabs.indexOf('<Tab.Navigator');
    expect(provider).toBeGreaterThan(-1);
    expect(navigator).toBeGreaterThan(provider);
    const chrome = read('components/NativeRenterChrome.tsx');
    expect(chrome).toContain('<NativeRenterTopBar />');
    expect(chrome.indexOf('<NativeRenterTopBar />')).toBeLessThan(chrome.indexOf('<View style={{ flex: 1 }}>{children}</View>'));
  });

  it('the Pi button and drawer Pi row navigate through Main instead of the root stack', () => {
    const chrome = read('components/NativeRenterChrome.tsx');
    expect(chrome).toContain('onPress={() => { openNativePi(); }}');
    expect(chrome).not.toContain("navigation.navigate('Pi'");
    expect(NATIVE_PI_TARGET).toEqual({ name: 'Main', params: { screen: 'Pi' } });
  });

  it('openNativePi dispatches NAVIGATE to Main with screen Pi', () => {
    const dispatch = vi.fn();
    const ok = openNativePi({ isReady: () => true, dispatch, getRootState: () => ({ routeNames: ['Main', 'CityAreas'] }) });
    expect(ok).toBe(true);
    expect(dispatch).toHaveBeenCalledTimes(1);
    expect(dispatch.mock.calls[0][0]).toMatchObject({ type: 'NAVIGATE', payload: { name: 'Main', params: { screen: 'Pi' } } });
  });

  it('openNativePi does nothing when the container is not ready or Main is not registered', () => {
    const dispatch = vi.fn();
    expect(openNativePi({ isReady: () => false, dispatch })).toBe(false);
    expect(openNativePi({ isReady: () => true, dispatch, getRootState: () => ({ routeNames: ['Login'] }) })).toBe(false);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('drawer tab links also go through Main, including nested Profile screens', () => {
    const dispatch = vi.fn();
    const ref = { isReady: () => true, dispatch, getRootState: () => ({ routeNames: ['Main'] }) };
    expect(openNativeRenterTab('Profile', 'ProfileMain', ref)).toBe(true);
    expect(dispatch.mock.calls[0][0]).toMatchObject({ payload: { name: 'Main', params: { screen: 'Profile', params: { screen: 'ProfileMain' } } } });
    expect(openNativeRenterTab('Saved', undefined, ref)).toBe(true);
    expect(dispatch.mock.calls[1][0]).toMatchObject({ payload: { name: 'Main', params: { screen: 'Saved' } } });
    const tabs = read('navigation/RenterTabNavigator.tsx');
    expect(tabs).toContain('<Tab.Screen name="Saved" component={SavedTab} />');
    expect(tabs).toContain('name="Profile"');
  });
});

describe('Native group chat header on narrow screens', () => {
  it('group name area can shrink and the name stays on one line', () => {
    const src = read('screens/shared/ChatScreen.tsx');
    expect(src).toContain("style={{ flex: 1, minWidth: 0, marginLeft: compactGroupHeader ? 6 : Spacing.md, overflow: 'hidden' }}");
    expect(src).toContain('<ThemedText style={[Typography.h3, narrowGroupHeader && { fontSize: 16 }]} numberOfLines={1} ellipsizeMode="tail">{groupName}</ThemedText>');
    expect(src).toContain('headerActionFixed: {');
    expect(src).toContain('flexShrink: 0,');
    expect(src).toContain('styles.headerCenterShrink');
  });
});

describe('Native Messages inbox includes group chats', () => {
  const safeDate = (v: any) => (v ? new Date(v) : new Date('2026-01-01T00:00:00Z'));

  it('maps a web-shaped group conversation to the native inbox row', () => {
    const row = mapGroupConversationForNativeInbox({
      matchId: 'group-g1', groupId: 'g1', isGroup: true,
      participant: { display_name: '[TEST] Xplat2 iOS group' },
      lastMessage: 'Shared an apartment', lastMessageAt: '2026-12-28T10:00:00Z', unreadCount: 2, memberCount: 2,
    }, safeDate);
    expect(row.id).toBe('group-g1');
    expect(row.groupId).toBe('g1');
    expect(row.participant.name).toBe('[TEST] Xplat2 iOS group');
    expect(row.unread).toBe(2);
    expect(row.lastMessage).toBe('Shared an apartment');
    expect(isNativeGroupConversation(row)).toBe(true);
    expect(getConversationCategory(row as any)).toBe('groups');
  });

  it('merges group rows without duplicating existing ones', () => {
    const merged = mergeGroupConversations([{ id: 'conv_1' }, { id: 'group-g1' }], [{ id: 'group-g1' }, { id: 'group-g2' }]);
    expect(merged.map((c) => c.id)).toEqual(['conv_1', 'group-g1', 'group-g2']);
  });

  it('native MessagesScreen loads group conversations from the same service as web and opens them as group chats', () => {
    const native = read('screens/shared/MessagesScreen.tsx');
    const web = read('screens/web/WebMessagesScreen.tsx');
    expect(web).toContain('getGroupConversations(user.id)');
    expect(native).toContain('getGroupConversations(user.id)');
    expect(native).toContain('mergeGroupConversations(');
    expect(native).toContain('conversationId: conv.id');
  });
});

describe('Narrow native group chat header preserves room for the group name', () => {
  it('compacts fixed controls below 380 while retaining member and Pi actions', () => {
    const src = read('screens/shared/ChatScreen.tsx');
    expect(src).toContain("const narrowGroupHeader = chatWindowWidth < 380");
    expect(src).toContain('compactGroupHeader && { paddingHorizontal: 8 }');
    expect(src).toContain('compactGroupHeader && { width: 32 }');
    expect(src).toContain("<PiPill onPress={() => setShowAISheet(true)} />");
    expect(src.match(/compactGroupHeader && \{ width: 34, alignItems: 'center' \}/g)?.length).toBe(2);
    expect(src).toContain('accessibilityLabel="View group members"');
    expect(read('components/AIFloatingButton.tsx')).toContain('{iconOnly ? null : <Text style={styles.label}>Pi</Text>}');
  });
  it('also gives standard-width phones more room and exposes the group name to accessibility', () => {
    const src = read('screens/shared/ChatScreen.tsx');
    expect(src).toContain("const compactGroupHeader = chatWindowWidth < 440");
    expect(src).toContain("accessibilityLabel={'View group info: ' + groupName}");
  });
});
