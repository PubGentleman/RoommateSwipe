import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { openNativeHelpFaq, openNativePi } from '../utils/nativePiNavigation';

vi.mock('../navigation/navigationRef', () => ({ navigationRef: { isReady: () => false, dispatch: () => undefined } }));
const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

function chatWrapper(os = 'android') {
  const src = read('screens/shared/ChatScreen.tsx');
  const start = src.indexOf('export const ChatScreen = (props: ChatScreenProps)');
  const end = src.indexOf('const ChatUnavailable =', start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  const js = ts.transpileModule(src.slice(start, end), {
    compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const React = { createElement: (type: string, props: any) => ({ type, props }) };
  const exports: any = {};
  new Function('exports', 'React', 'Platform', 'WebChatScreen', 'ChatUnavailable', 'ChatScreenContent', js)(
    exports, React, { OS: os }, 'web', 'unavailable', 'content',
  );
  return exports.ChatScreen as (props: any) => any;
}

describe('Native Help / FAQ and missing chat parameters', () => {
  it('opens the registered native Help / FAQ screen from the drawer', () => {
    const dispatch = vi.fn();
    expect(openNativeHelpFaq({ isReady: () => true, dispatch })).toBe(true);
    expect(dispatch.mock.calls[0][0]).toMatchObject({ type: 'NAVIGATE', payload: { name: 'HelpFaq' } });
    expect(openNativeHelpFaq({ isReady: () => false, dispatch })).toBe(false);
    expect(dispatch).toHaveBeenCalledTimes(1);
    const chrome = read('components/NativeRenterChrome.tsx');
    expect(chrome).toContain("key: 'help', label: 'Help / FAQ', icon: 'help-circle', onPress: () => { openNativeHelpFaq(); }");
    expect(chrome).not.toContain("openNativeRenterTab('Profile', 'SupportChat')");
    expect(read('navigation/RootNavigator.tsx')).toContain('<Stack.Screen name="HelpFaq" component={HelpFaqScreen}');
    expect(read('screens/shared/HelpFaqScreen.tsx')).toContain('FAQ_SECTIONS');
  });

  it.each([undefined, null, {}, { conversationId: undefined }, { conversationId: '' }, { conversationId: null, matchId: null }])(
    'shows a fallback instead of crashing for params %j', (params) => {
      expect(chatWrapper()({ route: { params }, navigation: {} }).type).toBe('unavailable');
    },
  );

  it('handles a missing route and still opens valid conversations', () => {
    const chat = chatWrapper('ios');
    expect(chat({ navigation: {} }).type).toBe('unavailable');
    expect(chat({ route: { params: { conversationId: 'group-g1' } }, navigation: {} }).type).toBe('content');
    expect(chat({ route: { params: { matchId: 'm1' } }, navigation: {} }).type).toBe('content');
    expect(chatWrapper('web')({ navigation: {} }).type).toBe('web');
    const src = read('screens/shared/ChatScreen.tsx');
    expect(src).toContain('This conversation is unavailable');
    expect(src).toContain('testID="chat-unavailable-back"');
  });

  it('drawer Pi still opens the Pi tab through Main', () => {
    const dispatch = vi.fn();
    expect(openNativePi({ dispatch })).toBe(true);
    expect(dispatch.mock.calls[0][0]).toMatchObject({ payload: { name: 'Main', params: { screen: 'Pi' } } });
    expect(read('components/NativeRenterChrome.tsx')).toContain("key: 'pi', label: 'Pi assistant', icon: 'cpu', onPress: () => { openNativePi(); }");
  });
});

describe('Native narrow-screen text and chat message area', () => {
  it('gives the profile card and group titles room before wrapping adjacent controls', () => {
    const explore = read('screens/renter/ExploreScreen.tsx');
    const card = explore.slice(explore.indexOf('testID="complete-profile-nudge"'), explore.indexOf('accessibilityLabel="Dismiss profile completion nudge"'));
    expect(explore.slice(explore.indexOf('testID="complete-profile-nudge"') - 400, explore.indexOf('testID="complete-profile-nudge"'))).toContain("flexWrap: 'wrap'");
    expect(card).toContain('flexBasis: 150');
    expect(card.match(/textBreakStrategy="simple" numberOfLines=/g)?.length).toBe(2);
    for (const file of ['components/groups/G1GroupDetail.tsx', 'components/groups/G1GroupCard.tsx']) {
      const src = read(file);
      expect(src).toContain('flexBasis: 230');
      expect(src).toContain('textBreakStrategy="simple" numberOfLines={3} ellipsizeMode="tail"');
    }
  });

  it('keeps the scrollable message list in normal flow before the composer', () => {
    const src = read('screens/shared/ChatScreen.tsx');
    const list = src.indexOf('ref={flatListRef}');
    const composer = src.indexOf('<SharedThreadComposer');
    expect(list).toBeGreaterThan(-1);
    expect(composer).toBeGreaterThan(list);
    expect(read('components/messages/SharedThread.tsx')).toContain("testID={children !== undefined ? 'chat-composer' : 'shared-thread-composer'}");
    expect(read('components/messages/SharedThread.tsx')).toContain('flexShrink: 0');
    const input = src.slice(src.indexOf('  inputContainer: {'), src.indexOf('  input: {', src.indexOf('  inputContainer: {')));
    expect(input).not.toContain('absolute');
    expect(input).toContain('flexShrink: 0');
    expect(src).not.toContain('paddingBottom: TAB_BAR_HEIGHT');
    expect(src.slice(list, composer)).toContain('scrollToEnd');
  });
});

describe('Maestro verification flows', () => {
  it('matches the saved apartments picker text when iOS combines or wraps accessibility text', () => {
    const flow = read('.maestro/flows/14-native-1229-group-sharing.yaml');
    const lines = flow.split('---').slice(1).join('---').split('\n').filter((l) => l.startsWith('- '));
    const steps = lines.map((l) => JSON.parse(l.slice(2)));
    const wait = steps.find((s) => JSON.stringify(s).includes('saved') && s.extendedWaitUntil);
    const pattern: string = wait.extendedWaitUntil.visible.text;
    // Maestro text selectors match the entire element text.
    // Maestro uses Java regex syntax; translate its inline flags for JavaScript.
    expect(pattern.startsWith('(?is)')).toBe(true);
    const re = new RegExp('^(?:' + pattern.slice(5) + ')$', 'is');
    for (const text of ['My saved apartments', 'My saved apartments\n', 'My saved\napartments', 'MY SAVED APARTMENTS', 'My saved apartments, Search all']) {
      expect(re.test(text), text).toBe(true);
    }
    expect(re.test('Filter your saved apartments')).toBe(false);
    expect(re.test('No saved apartments yet')).toBe(false);
    expect(flow).not.toContain('"My saved apartments"');
    expect(read('.maestro/flows/13-native-1229-verify.yaml')).toContain('"help-faq-back"');
  });
});
