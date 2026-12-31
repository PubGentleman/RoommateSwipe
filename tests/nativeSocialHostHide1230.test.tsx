import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';

// Designer, Dec 30 2026 (native only):
// 1. the "or" divider text is 14px (keeps theme.textFaint), on sign-up and login;
// 2. native sign-up credentials step hides "or" + social buttons for hosts ("Listing a Place"),
//    leaving 24px of space; renters keep them; switching back to renter brings them back;
//    the login screen keeps them.

const h = vi.hoisted(() => ({
  cursor: 0,
  slots: [] as any[],
  effects: [] as Array<() => void>,
  platform: 'ios',
}));

vi.mock('react', async (importOriginal) => {
  const actual: any = await importOriginal();
  const slot = (init: () => any) => {
    const i = h.cursor++;
    if (!(i in h.slots)) h.slots[i] = init();
    return i;
  };
  const hooks = {
    useState: (init: any) => {
      const i = slot(() => typeof init === 'function' ? init() : init);
      return [h.slots[i], (v: any) => { h.slots[i] = typeof v === 'function' ? v(h.slots[i]) : v; }];
    },
    useRef: (init: any) => h.slots[slot(() => ({ current: init }))],
    useCallback: (fn: any) => fn,
    useMemo: (fn: any) => fn(),
    useEffect: (fn: any, deps: any[]) => {
      const i = h.cursor++;
      const prev = h.slots[i];
      if (!prev || !deps || deps.some((d, j) => !Object.is(d, prev.deps?.[j]))) {
        const next: any = { deps, cleanup: undefined };
        h.slots[i] = next;
        h.effects.push(() => {
          prev?.cleanup?.();
          const c = fn();
          if (typeof c === 'function') next.cleanup = c;
        });
      }
    },
  };
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } };
});

vi.mock('react-native', () => {
  const value = class { setValue() {} interpolate() { return this; } };
  const anim = () => ({ start: (cb?: any) => cb?.({ finished: true }), stop() {} });
  return {
    Platform: { get OS() { return h.platform; }, select: (o: any) => o[h.platform] ?? o.default },
    View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', ScrollView: 'ScrollView',
    ActivityIndicator: 'ActivityIndicator', KeyboardAvoidingView: 'KeyboardAvoidingView', Image: 'Image',
    StyleSheet: { create: (s: any) => s, flatten: (s: any) => Array.isArray(s) ? Object.assign({}, ...s.filter(Boolean)) : s, hairlineWidth: 1, absoluteFill: {} },
    Dimensions: { get: () => ({ width: 390, height: 844 }) },
    Animated: { Value: value, View: 'AnimatedView', timing: anim, spring: anim, add: () => new value(), parallel: anim },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Easing: { out: () => () => 0, in: () => () => 0, cubic: () => 0, ease: () => 0 },
    Keyboard: { dismiss() {} },
    Linking: { openURL() {} },
    AccessibilityInfo: { announceForAccessibility() {} },
  };
});

vi.mock('../components/boost/InviteCodeField', () => ({ InviteCodeField: 'InviteCodeField' }));
vi.mock('../lib/authUser', () => ({ getAuthUser: async () => ({ data: { user: null } }) }));
vi.mock('../services/signupPhotoService', () => ({ saveSignupChoices: async () => null, saveSignupPhoto: async () => null }));
vi.mock('../components/PrivateImage', () => ({ PrivateRNImage: 'Image' }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Path: 'Path', Circle: 'Circle' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ register: vi.fn(), login: vi.fn(), setAuthView: vi.fn() }) }));
vi.mock('../contexts/ConfirmContext', () => ({ useConfirm: () => ({ alert: vi.fn() }) }));
vi.mock('@expo/vector-icons', () => ({ Ionicons: () => null, Feather: () => null }));
vi.mock('../components/VectorIcons', () => ({ Feather: 'Feather' }));
vi.mock('../components/RhomeLogo', () => ({ RhomeLogo: 'Logo' }));
vi.mock('expo-image-picker', () => ({}));
vi.mock('expo-image', () => ({ Image: 'Image' }));
vi.mock('../components/ScreenKeyboardAwareScrollView', () => ({ ScreenKeyboardAwareScrollView: 'ScrollView' }));
vi.mock('../components/WebBrandLogo', () => ({ WebBrandLogo: 'WebBrandLogo' }));
vi.mock('../screens/web/WebForgotPasswordScreen', () => ({ default: 'X' }));
vi.mock('expo-constants', () => ({ default: { expoConfig: {} } }));
vi.mock('expo-apple-authentication', () => ({}));
vi.mock('expo-crypto', () => ({}));
vi.mock('expo-web-browser', () => ({ maybeCompleteAuthSession() {} }));
vi.mock('expo-auth-session', () => ({ makeRedirectUri: () => 'rhome://' }));
vi.mock('../lib/supabase', () => ({ supabase: { auth: {} } }));
vi.mock('../screens/auth/components/LocationStep', () => ({ LocationStep: 'LocationStep' }));
vi.mock('../screens/auth/components/PreferencesStep', () => ({ PreferencesStep: 'PreferencesStep' }));
vi.mock('../components/OnboardingHeader', () => ({ default: 'OnboardingHeader' }));
vi.mock('../utils/locationData', () => ({ getStateNameFromCode: () => '' }));
vi.mock('../services/affiliateService', () => ({ saveReferralCode: async () => {} }));
vi.mock('../hooks/useTheme', () => ({ useTheme: () => ({ theme: { textFaint: '#5F6368' }, isDark: false }) }));
vi.mock('../screens/web/WebSignUpScreen', () => ({ default: 'WebSignUpScreen' }));
vi.mock('../screens/web/WebLoginScreen', () => ({ default: 'WebLoginScreen' }));
vi.mock('@react-navigation/native', () => ({ createNavigationContainerRef: () => ({ current: null, isReady: () => false }), useNavigation: () => ({ navigate: vi.fn() }), useRoute: () => ({ params: {} }) }));
vi.mock('../components/OAuthProviderIcons', () => ({ OAuthProviderIcon: 'OAuthProviderIcon' }));
vi.mock('../services/socialAuthService', () => ({
  signInWithProvider: vi.fn(),
  fetchSocialAvailability: async () => ({ google: true, apple: true, facebook: false }),
}));

import { SignUpFlow } from '../screens/auth/SignUpFlow';
import { LoginScreen } from '../screens/auth/LoginScreen';

import { SocialIconRow } from '../components/auth/SocialIconRow';

function find(node: any, pred: (n: any) => boolean): any[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, pred));
  if (!node || typeof node !== 'object') return [];
  const children = typeof node.props?.children === 'function'
    ? node.props.children({ hovered: false, pressed: false })
    : node.props?.children;
  return [...(pred(node) ? [node] : []), ...find(children, pred)];
}
const textOf = (node: any): string => {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node !== 'object') return '';
  return typeof node.props?.children === 'function' ? '' : textOf(node.props?.children);
};

const props = { onBackToLogin: vi.fn() };
function renderSignup(): any {
  h.cursor = 0;
  const tree = SignUpFlow(props);
  h.effects.splice(0).forEach((e) => e());
  return tree;
}
function renderLogin(): any {
  h.cursor = 0;
  const tree = (LoginScreen as any)();
  h.effects.splice(0).forEach((e) => e());
  return tree;
}
/** Render SocialIconRow with its own hook slots, with providers already loaded. */
async function renderSocialRow(failTitle: string): Promise<any> {
  h.cursor = 0; h.slots = []; h.effects = [];
  SocialIconRow({ failTitle });
  h.effects.splice(0).forEach((e) => e());
  await flush();
  h.cursor = 0;
  return SocialIconRow({ failTitle });
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); await vi.advanceTimersByTimeAsync(700); };

const pressCard = (tree: any, label: string) => {
  const card = find(tree, (n) => n.type === 'Pressable' && find(n.props.children, (c) => c.type === 'Text' && textOf(c) === label).length > 0)[0];
  if (!card) throw new Error('Missing card ' + label);
  card.props.onPress();
};
const goBack = (tree: any) => {
  const header = find(tree, (n) => n.type === 'OnboardingHeader')[0];
  if (!header) throw new Error('Missing header');
  header.props.onBack();
};
const onCredentials = (tree: any) => find(tree, (n) => n.type === 'TextInput' && n.props.placeholder === 'Create a password').length > 0;
const socialRows = (tree: any) => find(tree, (n) => n.type === SocialIconRow);
const spacers = (tree: any) => find(tree, (n) => n.props?.testID === 'signup-social-spacer');

beforeEach(() => {
  vi.useFakeTimers();
  h.cursor = 0; h.slots = []; h.effects = []; h.platform = 'ios';
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

describe('"or" divider text', () => {
  for (const failTitle of ['Sign Up Failed', 'Sign In Failed']) {
    it(`is 14px in theme.textFaint (${failTitle})`, async () => {
      const row = await renderSocialRow(failTitle);
      const or = find(row, (n) => n.type === 'Text' && textOf(n) === (failTitle === 'Sign Up Failed' ? 'or sign up with email' : 'or log in with email'))[0];
      expect(or).toBeTruthy();
      const style = Array.isArray(or.props.style) ? Object.assign({}, ...or.props.style) : or.props.style;
      expect(style.fontSize).toBe(14);
      expect(style.color).toBe('#4A4F55');
    });
  }
});

for (const platform of ['ios', 'android']) {
  describe('native sign-up credentials social buttons on ' + platform, () => {
    beforeEach(() => { h.platform = platform; });

    it('renter ("Looking for a Place") still sees the social buttons', async () => {
      let tree = renderSignup();
      pressCard(tree, 'Looking for a Place');
      await flush();
      tree = renderSignup();
      pressCard(tree, 'Find roommates');
      await flush();
      tree = renderSignup();
      expect(onCredentials(tree)).toBe(true);
      expect(socialRows(tree)).toHaveLength(1);
      expect(socialRows(tree)[0].props.failTitle).toBe('Sign Up Failed');
      expect(spacers(tree)).toHaveLength(0);
    });

    it('host ("Listing a Place") sees no social buttons and a 24px spacer instead', async () => {
      let tree = renderSignup();
      pressCard(tree, 'Listing a Place');
      await flush();
      tree = renderSignup();
      expect(onCredentials(tree)).toBe(true);
      expect(socialRows(tree)).toHaveLength(0);
      expect(spacers(tree)).toHaveLength(1);
      expect(spacers(tree)[0].props.style).toEqual({ height: 24 });
      expect(find(tree, (n) => n.type === 'Text' && textOf(n) === 'or')).toHaveLength(0);
    });

    it('going back from host and switching to renter brings the buttons back', async () => {
      let tree = renderSignup();
      pressCard(tree, 'Listing a Place');
      await flush();
      tree = renderSignup();
      expect(socialRows(tree)).toHaveLength(0);

      goBack(tree);
      await flush();
      tree = renderSignup();
      pressCard(tree, 'Looking for a Place');
      await flush();
      tree = renderSignup();
      pressCard(tree, 'Find roommates');
      await flush();
      tree = renderSignup();
      expect(onCredentials(tree)).toBe(true);
      expect(socialRows(tree)).toHaveLength(1);
      expect(spacers(tree)).toHaveLength(0);

      // And back again to host hides them again.
      goBack(tree);
      await flush();
      tree = renderSignup();
      goBack(tree);
      await flush();
      tree = renderSignup();
      pressCard(tree, 'Listing a Place');
      await flush();
      tree = renderSignup();
      expect(onCredentials(tree)).toBe(true);
      expect(socialRows(tree)).toHaveLength(0);
      expect(spacers(tree)).toHaveLength(1);
    });

    it('login screen still shows the social buttons', () => {
      const tree = renderLogin();
      const rows = socialRows(tree);
      expect(rows).toHaveLength(1);
      expect(rows[0].props.failTitle).toBe('Sign In Failed');
    });
  });
}
