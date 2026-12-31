import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { readFileSync } from 'node:fs';

const h = vi.hoisted(() => ({
  cursor: 0,
  slots: [] as any[],
  reset: vi.fn(),
  resend: vi.fn(),
  notify: vi.fn(),
  navigate: vi.fn(),
}));
vi.mock('react', async (importOriginal) => {
  const actual: any = await importOriginal();
  const hooks = {
    useState: (init: any) => {
      const i = h.cursor++;
      if (!(i in h.slots)) h.slots[i] = typeof init === 'function' ? init() : init;
      return [h.slots[i], (v: any) => { h.slots[i] = typeof v === 'function' ? v(h.slots[i]) : v; }];
    },
    useCallback: (fn: any) => fn,
    useEffect: () => {},
  };
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } };
});
vi.mock('react-native', () => ({
  Platform: { OS: 'web', select: (o: any) => o.web ?? o.default },
  View: 'View', Text: 'Text', Pressable: 'Pressable',
  StyleSheet: { create: (s: any) => s },
}));
vi.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: h.navigate }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: () => {},
}));
vi.mock('../lib/supabase', () => ({
  supabase: { auth: {
    resetPasswordForEmail: (...a: any[]) => h.reset(...a),
    resend: (...a: any[]) => h.resend(...a),
  } },
  isSupabaseConfigured: true,
}));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../screens/web/_actions', () => ({ notify: (...a: any[]) => h.notify(...a), openUrl: () => {} }));
vi.mock('../components/WebToastHost', () => ({ WebToastHost: 'Toast' }));
vi.mock('../theme/authD3', () => ({ AUTH_FONT_BODY: {} }));
vi.mock('../components/auth/AuthD3', () => ({
  AUTH: {}, WebAuthLayout: 'Layout', AuthTitle: 'Title', AuthSub: 'Sub', AuthLabel: 'Label',
  AuthInput: 'Input', AuthError: 'Error', AuthButton: 'Button', AuthLink: 'Link',
  AuthIcon: 'Icon', AuthStrong: 'Strong', AuthNotice: 'Notice', AuthHint: 'Hint',
}));

function storage() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
  };
}
function find(node: any, pred: (n: any) => boolean): any[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, pred));
  if (!node || typeof node !== 'object') return [];
  return [...(pred(node) ? [node] : []), ...find(node.props?.children, pred)];
}
function render(c: any): any { h.cursor = 0; return c(); }

let session: ReturnType<typeof storage>;
let local: ReturnType<typeof storage>;
let win: any;

beforeEach(() => {
  vi.resetModules();
  h.cursor = 0; h.slots = [];
  h.reset.mockReset().mockResolvedValue({ error: null });
  h.resend.mockReset().mockResolvedValue({ error: null });
  h.notify.mockReset(); h.navigate.mockReset();
  session = storage(); local = storage();
  win = Object.assign(new EventTarget(), {
    sessionStorage: session,
    localStorage: local,
    location: { origin: 'https://rhomeapp.io', href: 'https://rhomeapp.io/auth/reset-sent', pathname: '/auth/reset-sent', search: '', hash: '' },
  });
  vi.stubGlobal('window', win);
});
afterEach(() => vi.unstubAllGlobals());

async function reload() {
  // A page reload discards JavaScript module state but keeps the tab's sessionStorage.
  vi.resetModules();
  h.cursor = 0; h.slots = [];
  return {
    guidance: await import('../utils/authRecoveryGuidance'),
    ResetSent: (await import('../screens/web/WebResetEmailSentScreen')).default,
    Verification: (await import('../screens/web/WebVerificationPendingScreen')).default,
  };
}
const shownEmail = (tree: any) => find(tree, (n) => n.type === 'Strong')[0]?.props.children;
const resendButton = (tree: any) => find(tree, (n) => n.type === 'Button' && n.props.label === 'Resend email')[0];

describe('web check-your-email screens across a reload', () => {
  it('restores the password-reset address after reload and resends to it', async () => {
    const Forgot = (await import('../screens/web/WebForgotPasswordScreen')).default;
    let tree = render(Forgot);
    find(tree, (n) => n.type === 'Input')[0].props.onChangeText('reset-person@rhome.test');
    tree = render(Forgot);
    await find(tree, (n) => n.type === 'Button')[0].props.onPress();
    expect(h.navigate).toHaveBeenCalledWith('WebResetEmailSent');

    const { ResetSent, guidance } = await reload();
    const sent = render(ResetSent);
    expect(shownEmail(sent)).toBe('reset-person@rhome.test');
    await resendButton(sent).props.onPress();
    expect(h.reset).toHaveBeenCalledTimes(2);
    expect(h.reset.mock.calls[1][0]).toBe('reset-person@rhome.test');
    expect(h.reset.mock.calls[1][1]).toEqual({ redirectTo: 'https://rhomeapp.io/auth/new-password' });

    expect(local.m.size).toBe(0);
    expect(JSON.stringify(h.navigate.mock.calls)).not.toContain('reset-person');
    expect(win.location.href).not.toContain('reset-person');

    find(sent, (n) => n.type === 'Link' && n.props.label === 'Try a different email')[0].props.onPress();
    expect(guidance.getResetSentEmail()).toBe('');
    expect(session.m.size).toBe(0);
  });

  it('restores the sign-up address after reload and resends the verification email to it', async () => {
    const before = await import('../utils/authRecoveryGuidance');
    before.setVerificationPendingEmail('signup-person@rhome.test');
    before.setResetSentEmail('other-reset@rhome.test');

    const { Verification, guidance } = await reload();
    const tree = render(Verification);
    expect(shownEmail(tree)).toBe('signup-person@rhome.test');
    await resendButton(tree).props.onPress();
    expect(h.resend).toHaveBeenCalledWith({
      type: 'signup',
      email: 'signup-person@rhome.test',
      options: { emailRedirectTo: 'https://rhomeapp.io/' },
    });
    expect(local.m.size).toBe(0);

    find(tree, (n) => n.type === 'Link' && n.props.label === 'Change it')[0].props.onPress();
    expect(h.navigate).toHaveBeenCalledWith('WebSignUp');
    expect(guidance.getVerificationPendingEmail()).toBe('');
    expect(guidance.getResetSentEmail()).toBe('other-reset@rhome.test');

    guidance.clearPendingAuthEmails();
    expect(session.m.size).toBe(0);
    const again = await reload();
    expect(shownEmail(render(again.Verification))).toBe('your email');
    h.slots = [];
    expect(shownEmail(render(again.ResetSent))).toBe('your email');
  });

  it('ignores an email in the URL', async () => {
    win.location.search = '?email=url-person@rhome.test';
    win.location.href = 'https://rhomeapp.io/auth/reset-sent?email=url-person@rhome.test';
    const { ResetSent, Verification } = await reload();
    expect(shownEmail(render(ResetSent))).toBe('your email');
    h.slots = [];
    expect(shownEmail(render(Verification))).toBe('your email');
  });

  it('falls back to memory when session storage is blocked', async () => {
    Object.defineProperty(win, 'sessionStorage', { get() { throw new Error('blocked'); } });
    const g = await import('../utils/authRecoveryGuidance');
    g.setResetSentEmail('person@rhome.test');
    g.setVerificationPendingEmail('person@rhome.test');
    expect(g.getResetSentEmail()).toBe('person@rhome.test');
    expect(g.getVerificationPendingEmail()).toBe('person@rhome.test');
    g.clearPendingAuthEmails();
    expect(g.getResetSentEmail()).toBe('');
    expect(g.getVerificationPendingEmail()).toBe('');
  });

  it('clears stored addresses in AuthContext on sign-in, recovery and initial signed-in load', () => {
    const src = readFileSync(resolve(__dirname, '../contexts/AuthContext.tsx'), 'utf8');
    expect(src).toMatch(/Platform\.OS === 'web' && session && \(event === 'SIGNED_IN' \|\| event === 'PASSWORD_RECOVERY'\)\) \{\s*clearPendingAuthEmails\(\);/);
    expect(src).toMatch(/if \(Platform\.OS === 'web' && session\) clearPendingAuthEmails\(\);/);
    for (const f of ['../screens/web/WebResetEmailSentScreen.tsx', '../screens/web/WebVerificationPendingScreen.tsx']) {
      const screen = readFileSync(resolve(__dirname, f), 'utf8');
      expect(screen).not.toMatch(/route\??\.params|useRoute|location\.search|searchParams/);
    }
  });
});
