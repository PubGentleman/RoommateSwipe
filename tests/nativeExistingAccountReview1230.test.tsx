import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';

vi.mock('../components/WebBrandLogo', () => ({ WebBrandLogo: 'WebBrandLogo' }));

const h = vi.hoisted(() => ({
  cursor: 0,
  slots: [] as any[],
  effects: [] as Array<() => void>,
  platform: 'ios',
  register: vi.fn(),
  login: vi.fn(),
  alert: vi.fn(),
  announce: vi.fn(),
  scrollTo: vi.fn(),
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
    StyleSheet: { create: (s: any) => s, flatten: (s: any) => s, hairlineWidth: 1, absoluteFill: {} },
    Dimensions: { get: () => ({ width: 390, height: 844 }) },
    Animated: { Value: value, View: 'AnimatedView', timing: anim, spring: anim, add: () => new value(), parallel: anim },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    Easing: { out: () => () => 0, in: () => () => 0, cubic: () => 0, ease: () => 0 },
    Keyboard: { dismiss() {} },
    Linking: { openURL() {} },
    AccessibilityInfo: { announceForAccessibility: (...a: any[]) => h.announce(...a) },
  };
});

vi.mock('../components/boost/InviteCodeField', () => ({ InviteCodeField: 'InviteCodeField' }));
vi.mock('../lib/authUser', () => ({ getAuthUser: async () => ({ data: { user: null } }) }));
vi.mock('../services/signupPhotoService', () => ({ saveSignupChoices: async () => null, saveSignupPhoto: async () => null }));
vi.mock('../components/PrivateImage', () => ({ PrivateRNImage: 'Image' }));
vi.mock('react-native-svg', () => ({ default: 'Svg', Path: 'Path' }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ register: h.register, login: h.login }) }));
vi.mock('../contexts/ConfirmContext', () => ({ useConfirm: () => ({ alert: h.alert }) }));
vi.mock('@expo/vector-icons', () => ({ Ionicons: () => null, Feather: () => null }));
vi.mock('../components/VectorIcons', () => ({ Feather: 'Feather' }));
vi.mock('../components/RhomeLogo', () => ({ RhomeLogo: 'Logo' }));
vi.mock('expo-image-picker', () => ({}));
vi.mock('../screens/auth/components/LocationStep', () => ({ LocationStep: 'LocationStep' }));
vi.mock('../screens/auth/components/PreferencesStep', () => ({ PreferencesStep: 'PreferencesStep' }));
vi.mock('../components/OnboardingHeader', () => ({ default: 'OnboardingHeader' }));
vi.mock('../utils/locationData', () => ({ getStateNameFromCode: () => '' }));
vi.mock('../services/affiliateService', () => ({ saveReferralCode: async () => {} }));
vi.mock('../components/auth/SocialIconRow', () => ({ SocialIconRow: 'SocialIconRow' }));
vi.mock('../hooks/useTheme', () => ({ useTheme: () => ({ theme: {} }) }));
vi.mock('../screens/web/WebSignUpScreen', () => ({ default: 'WebSignUpScreen' }));

import { SignUpFlow } from '../screens/auth/SignUpFlow';
import { ExistingAccountNotice } from '../components/auth/ExistingAccountNotice';
import { createExistingSignupError, EXISTING_SIGNUP_MESSAGE } from '../utils/authRecoveryGuidance';

function find(node: any, pred: (n: any) => boolean): any[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, pred));
  if (!node || typeof node !== 'object') return [];
  if (node.type === ExistingAccountNotice) {
    // Expand the notice without consuming the parent hook harness.
    return [...(pred(node) ? [node] : [])];
  }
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

const props = { onBackToLogin: vi.fn(), onExistingAccount: vi.fn() };
function render(): any {
  h.cursor = 0;
  const tree = SignUpFlow(props);
  const scroll = find(tree, (n) => n.props?.testID === 'signup-existing-account-scroll')[0];
  if (scroll) {
    const ref = scroll.props.ref ?? scroll.ref;
    ref.current = { scrollTo: h.scrollTo };
  }
  h.effects.splice(0).forEach((e) => e());
  return tree;
}
function mountFinal() {
  // First render creates initial state; then place the flow on the host's final step.
  render();
  h.slots[0] = 4;
  const si = h.slots.findIndex((v) => v && typeof v === 'object' && 'accountType' in v);
  h.slots[si] = {
    ...h.slots[si],
    accountType: 'individual',
    firstName: 'Taylor', lastName: 'Morgan',
    email: 'person@rhome.test', password: 'Password123',
    city: 'Bronx, NY',
  };
  return render();
}
const notice = (tree: any) => find(tree, (n) => n.type === ExistingAccountNotice)[0];
const hasText = (tree: any, text: string) => find(tree, (n) => n.type === 'Text' && textOf(n) === text).length > 0;
const hasCheck = (tree: any) => find(tree, (n) => n.type === 'Feather' && n.props.name === 'check').length > 0;
async function submit() {
  const tree = render();
  const btn = find(tree, (n) => n.type === 'Pressable' && find(n.props.children, (c) => c.type === 'Text' && textOf(c) === "Let's Go").length > 0)[0];
  if (!btn) throw new Error('Missing submit button');
  await btn.props.onPress();
  return render();
}

beforeEach(() => {
  vi.useFakeTimers();
  h.cursor = 0; h.slots = []; h.effects = []; h.platform = 'ios';
  h.register.mockReset(); h.login.mockReset(); h.alert.mockReset(); h.announce.mockReset(); h.scrollTo.mockReset();
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

for (const platform of ['ios', 'android']) {
  describe('native existing-account box on ' + platform, () => {
    beforeEach(() => {
      h.platform = platform;
      h.register.mockRejectedValue(createExistingSignupError());
      h.login.mockRejectedValue(new Error('Invalid email or password.'));
      mountFinal();
    });

    it('shows only the box and no pop-up for an existing account', async () => {
      const tree = await submit();
      expect(notice(tree)).toBeTruthy();
      expect(h.alert).not.toHaveBeenCalled();
    });

    it('still uses the pop-up for other sign-up errors', async () => {
      h.register.mockRejectedValue(new Error('Something went wrong.'));
      const tree = await submit();
      expect(notice(tree)).toBeUndefined();
      expect(h.alert).toHaveBeenCalledWith({ title: 'Error', message: 'Something went wrong.', variant: 'warning' });
    });

    it('scrolls the box into view and announces the existing-account message', async () => {
      const tree = await submit();
      const scroll = find(tree, (n) => n.props?.testID === 'signup-existing-account-scroll')[0];
      expect(scroll.type).toBe('ScrollView');
      expect(find(scroll, (n) => n.type === ExistingAccountNotice)).toHaveLength(1);
      scroll.props.onLayout({ nativeEvent: { layout: { y: 0, height: 400 } } });
      const box = notice(tree);
      const rendered = renderNotice(box);
      rendered.props.onLayout({ nativeEvent: { layout: { y: 500, height: 120 } } });
      h.scrollTo.mockClear();
      expect(h.announce).not.toHaveBeenCalled();
      vi.advanceTimersByTime(300);
      expect(h.scrollTo).toHaveBeenCalledWith({ y: 236, animated: true });
      expect(h.announce).toHaveBeenCalledTimes(1);
      expect(h.announce).toHaveBeenCalledWith(EXISTING_SIGNUP_MESSAGE);
    });

    it('hides the success heading, icon and success text, and restores them when the error clears', async () => {
      let tree = render();
      expect(hasText(tree, "You're all set!")).toBe(true);
      expect(hasCheck(tree)).toBe(true);

      tree = await submit();
      expect(hasText(tree, "You're all set!")).toBe(false);
      expect(hasCheck(tree)).toBe(false);
      expect(hasText(tree, "Let's set up your first listing")).toBe(false);

      h.register.mockRejectedValue(new Error('Another error'));
      tree = await submit();
      expect(notice(tree)).toBeUndefined();
      expect(hasText(tree, "You're all set!")).toBe(true);
      expect(hasCheck(tree)).toBe(true);
      expect(hasText(tree, "Let's set up your first listing")).toBe(true);

      h.register.mockRejectedValue(createExistingSignupError());
      tree = await submit();
      expect(hasText(tree, "You're all set!")).toBe(false);
      h.register.mockResolvedValue({ needsEmailConfirmation: true, email: 'person@rhome.test' });
      tree = await submit();
      expect(notice(tree)).toBeUndefined();
      expect(hasText(tree, "You're all set!")).toBe(true);
    });
  });
}

function renderNotice(box: any): any {
  const saved = h.cursor;
  const savedSlots = h.slots;
  h.cursor = 0;
  h.slots = [];
  try { return ExistingAccountNotice(box.props); }
  finally { h.cursor = saved; h.slots = savedSlots; }
}
