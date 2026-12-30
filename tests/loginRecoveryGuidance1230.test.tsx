import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import {
  EXISTING_SIGNUP_MESSAGE, createExistingSignupError, isExistingSignupError,
  isInvalidLoginError, setAuthEmailPrefill, takeAuthEmailPrefill,
} from '../utils/authRecoveryGuidance';
import { parseNativeRecoveryLink } from '../utils/nativePasswordRecovery';

const h = vi.hoisted(() => ({
  cursor: 0,
  slots: [] as any[],
  effects: [] as Array<() => void>,
  cleanups: [] as Array<() => void>,
  platform: 'web',
  signIn: vi.fn(),
  reset: vi.fn(),
  notify: vi.fn(),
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
    useEffect: (fn: any) => {
      const i = h.cursor++;
      if (!(i in h.slots)) {
        h.slots[i] = true;
        h.effects.push(() => { const c = fn(); if (typeof c === 'function') h.cleanups.push(c); });
      }
    },
  };
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } };
});
vi.mock('react-native', () => ({
  Platform: { get OS() { return h.platform; }, select: (o: any) => o[h.platform] ?? o.default },
  View: 'View', Text: 'Text', Pressable: 'Pressable',
  StyleSheet: { create: (s: any) => s },
}));
vi.mock('../services/socialAuthService', () => ({
  signInWithProvider: (...a: any[]) => h.signIn(...a),
  takeOAuthError: () => null,
  subscribeWebGoogleError: () => () => {},
}));
vi.mock('../hooks/useSocialProviders', () => ({
  useSocialProviders: () => ({ any: true, google: true, apple: true, facebook: false }),
}));
vi.mock('../screens/web/_actions', () => ({ notify: (...a: any[]) => h.notify(...a) }));
vi.mock('../components/OAuthProviderIcons', () => ({ OAuthProviderIcon: () => null }));
vi.mock('../hooks/useTheme', () => ({ useTheme: () => ({ theme: {}, isDark: false }) }));
vi.mock('../contexts/ConfirmContext', () => ({ useConfirm: () => ({ alert: async () => {} }) }));
vi.mock('../screens/web/WebForgotPasswordScreen', () => ({ default: () => null }));
// Native reset requests now go through the device-bound PKCE helper.
vi.mock('../utils/nativePasswordRecovery', async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, requestNativePasswordReset: (...a: any[]) => h.reset(...a) };
});
vi.mock('../components/ScreenKeyboardAwareScrollView', () => ({ ScreenKeyboardAwareScrollView: 'ScrollView' }));
vi.mock('../components/auth/AuthD3', () => ({
  NativeAuthLayout: 'Layout', AuthTitle: 'Title', AuthSub: 'Sub', AuthLabel: 'Label',
  AuthInput: 'Input', AuthNotice: 'Notice', AuthButton: 'Button', AuthLink: 'Link',
  AuthIcon: 'Icon', AuthStrong: 'Strong', AuthHint: 'Hint',
}));

import { SocialAuthButtons } from '../screens/web/SocialAuthButtons';
import { SocialIconRow } from '../components/auth/SocialIconRow';
import { ForgotPasswordScreen } from '../screens/auth/ForgotPasswordScreen';
import { ResetEmailSentScreen } from '../screens/auth/ResetEmailSentScreen';
import { supabase } from '../lib/supabase';

function find(node: any, pred: (n: any) => boolean): any[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, pred));
  if (!node || typeof node !== 'object') return [];
  return [...(pred(node) ? [node] : []), ...find(node.props?.children, pred)];
}
function render(component: any, props: any) {
  h.cursor = 0;
  const tree = component(props);
  h.effects.splice(0).forEach((e) => e());
  return tree;
}
function button(tree: any, label: string) {
  const found = find(tree, (n) => n.props?.accessibilityLabel === label || n.props?.label === label)[0];
  if (!found) throw new Error('Missing button: ' + label);
  return found.props;
}
const flush = () => new Promise((r) => setTimeout(r, 0));

let win: any;
beforeEach(() => {
  h.cursor = 0; h.slots = []; h.effects = []; h.cleanups = []; h.platform = 'web';
  h.signIn.mockReset(); h.reset.mockReset(); h.notify.mockReset();
  win = new EventTarget();
  vi.stubGlobal('window', win);
  (supabase.auth as any).resetPasswordForEmail = h.reset;
});
afterEach(() => {
  h.cleanups.forEach((c) => c());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('existing-account guidance', () => {
  it('uses neutral wording and recognizes both new and older signup errors', () => {
    const e = createExistingSignupError();
    expect(e.message).toBe(EXISTING_SIGNUP_MESSAGE);
    expect(EXISTING_SIGNUP_MESSAGE).toBe('If you already have an account, log in or reset your password.');
    expect(isExistingSignupError(e)).toBe(true);
    expect(isExistingSignupError(new Error('User already registered'))).toBe(true);
    expect(isExistingSignupError(new Error('Network failed'))).toBe(false);
    expect(isInvalidLoginError(new Error('Invalid login credentials'))).toBe(true);
    expect(isInvalidLoginError(new Error('Load failed'))).toBe(false);
  });
  it('carries an email only to the next screen', () => {
    setAuthEmailPrefill(' person@rhome.test ');
    expect(takeAuthEmailPrefill()).toBe('person@rhome.test');
    expect(takeAuthEmailPrefill()).toBe('');
  });
});

describe('web social sign-in duplicate taps', () => {
  for (const mode of ['login', 'signup'] as const) {
    it(mode + ' starts only one provider redirect and unlocks when Safari restores the page', async () => {
      let resolve!: (v: any) => void;
      h.signIn.mockImplementation(() => new Promise((r) => { resolve = r; }));
      const tree = render(SocialAuthButtons, { mode });
      const verb = mode === 'signup' ? 'Sign up' : 'Continue';
      const apple = button(tree, verb + ' with Apple');
      const google = button(tree, verb + ' with Google');
      const first = apple.onPress();
      apple.onPress();
      google.onPress();
      expect(h.signIn).toHaveBeenCalledTimes(1);
      resolve({ success: true });
      await first;
      const pending = render(SocialAuthButtons, { mode });
      expect(button(pending, verb + ' with Apple').disabled).toBe(true);
      await apple.onPress();
      expect(h.signIn).toHaveBeenCalledTimes(1);

      const restored: any = new Event('pageshow');
      restored.persisted = true;
      win.dispatchEvent(restored);
      const ready = render(SocialAuthButtons, { mode });
      expect(button(ready, verb + ' with Apple').disabled).toBe(false);
      h.signIn.mockResolvedValue({ success: false });
      await button(ready, verb + ' with Apple').onPress();
      expect(h.signIn).toHaveBeenCalledTimes(2);
    });
  }

  it('unlocks after a failure and after navigation stalls', async () => {
    const props = { mode: 'login' };
    h.signIn.mockResolvedValueOnce({ success: false, error: 'Could not start' });
    await button(render(SocialAuthButtons, props), 'Continue with Apple').onPress();
    expect(h.notify).toHaveBeenCalledWith('Could not start');
    expect(button(render(SocialAuthButtons, props), 'Continue with Apple').disabled).toBe(false);

    vi.useFakeTimers();
    h.signIn.mockResolvedValueOnce({ success: true });
    await button(render(SocialAuthButtons, props), 'Continue with Apple').onPress();
    expect(button(render(SocialAuthButtons, props), 'Continue with Apple').disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(15000);
    expect(button(render(SocialAuthButtons, props), 'Continue with Apple').disabled).toBe(false);
  });
});

describe('native sign-in and password reset', () => {
  for (const platform of ['ios', 'android']) {
    it(platform + ' blocks simultaneous social taps and allows retry after cancellation', async () => {
      h.platform = platform;
      let resolve!: (v: any) => void;
      h.signIn.mockImplementationOnce(() => new Promise((r) => { resolve = r; }));
      const props = { failTitle: 'Sign In Failed' };
      const tree = render(SocialIconRow, props);
      const first = button(tree, 'Continue with Google').onPress();
      button(tree, 'Continue with Google').onPress();
      expect(h.signIn).toHaveBeenCalledTimes(1);
      resolve({ success: false });
      await first;
      h.signIn.mockResolvedValueOnce({ success: true });
      await button(render(SocialIconRow, props), 'Continue with Google').onPress();
      expect(h.signIn).toHaveBeenCalledTimes(2);
    });
  }

  it('does not claim a reset email was sent when Supabase returns an error', async () => {
    h.platform = 'ios';
    const onResetSent = vi.fn();
    const props = { onResetSent, onBackToLogin: () => {}, initialEmail: 'person@rhome.test' };
    h.reset.mockRejectedValueOnce(new Error('Email rate limit exceeded'));
    await button(render(ForgotPasswordScreen, props), 'Send Reset Link').onPress();
    expect(onResetSent).not.toHaveBeenCalled();
    let tree = render(ForgotPasswordScreen, props);
    expect(find(tree, (n) => n.type === 'Notice')[0].props.children).toBe('Email rate limit exceeded');

    h.reset.mockRejectedValueOnce(new Error('offline'));
    await button(tree, 'Send Reset Link').onPress();
    expect(onResetSent).not.toHaveBeenCalled();

    h.reset.mockResolvedValueOnce(undefined);
    tree = render(ForgotPasswordScreen, props);
    await button(tree, 'Send Reset Link').onPress();
    expect(onResetSent).toHaveBeenCalledWith('person@rhome.test');
    expect(h.reset).toHaveBeenLastCalledWith('person@rhome.test');
  });

  it('reports a returned error when resending the native reset email', async () => {
    h.platform = 'android';
    const props = { email: 'person@rhome.test', onBackToLogin: () => {} };
    h.reset.mockRejectedValueOnce(new Error('rate limit'));
    await button(render(ResetEmailSentScreen, props), 'Resend Reset Email').onPress();
    await flush();
    const tree = render(ResetEmailSentScreen, props);
    expect(find(tree, (n) => n.type === 'Notice')[0].props.children).toBe('Could not resend. Please try again.');
  });

  it('recognizes only native recovery links', () => {
    // Security fix: raw tokens in a reset link are rejected; only a PKCE code is accepted.
    expect(parseNativeRecoveryLink('rhome://auth/reset-password#access_token=a&refresh_token=b&type=recovery'))
      .toEqual({ kind: 'error' });
    expect(parseNativeRecoveryLink('rhome://auth/reset-password?code=abc')).toEqual({ kind: 'code', code: 'abc' });
    expect(parseNativeRecoveryLink('rhome://auth/reset-password#error=access_denied&error_code=otp_expired'))
      .toEqual({ kind: 'error' });
    expect(parseNativeRecoveryLink('rhome://auth/reset-password#access_token=a&refresh_token=b&type=signup'))
      .toEqual({ kind: 'error' });
    expect(parseNativeRecoveryLink('rhome://auth/reset-password-other#access_token=a&refresh_token=b&type=recovery')).toBeNull();
    expect(parseNativeRecoveryLink('https://rhomeapp.io/auth/new-password')).toBeNull();
    expect(parseNativeRecoveryLink(null)).toBeNull();
  });
});
