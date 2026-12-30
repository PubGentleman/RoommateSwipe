/**
 * Dec 30 2026 web password-reset fixes.
 * Bug 1: after a successful reset the page stayed on /auth/new-password and showed "Reset link invalid or expired".
 * Bug 2: a rate-limited (429) reset request deleted the PKCE verifier of the link already emailed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';

const h = vi.hoisted(() => ({
  cursor: 0,
  slots: [] as any[],
  effects: [] as Array<() => any>,
  reset: vi.fn(),
  notify: vi.fn(),
  navigate: vi.fn(),
  updateUser: vi.fn(),
  getSession: vi.fn(),
  clearPasswordRecovery: vi.fn(),
  logout: vi.fn(),
  recoveryMode: true,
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
    useMemo: (fn: any) => fn(),
    useEffect: (fn: any) => { h.effects.push(fn); },
  };
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } };
});
vi.mock('react-native', () => ({
  Platform: { OS: 'web', select: (o: any) => o.web ?? o.default },
  View: 'View', Text: 'Text', Pressable: 'Pressable', ActivityIndicator: 'ActivityIndicator',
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
    updateUser: (...a: any[]) => h.updateUser(...a),
    getSession: (...a: any[]) => h.getSession(...a),
    signOut: async () => ({ error: null }),
  } },
  isSupabaseConfigured: true,
}));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: null, passwordRecoveryMode: h.recoveryMode, clearPasswordRecovery: h.clearPasswordRecovery, logout: h.logout }),
}));
vi.mock('../screens/web/_actions', () => ({ notify: (...a: any[]) => h.notify(...a), openUrl: () => {} }));
vi.mock('../components/WebToastHost', () => ({ WebToastHost: 'Toast' }));
vi.mock('../theme/authD3', () => ({ AUTH_FONT_BODY: {} }));
vi.mock('../components/auth/AuthD3', () => ({
  AUTH: {}, WebAuthLayout: 'Layout', AuthTitle: 'Title', AuthSub: 'Sub', AuthLabel: 'Label',
  AuthInput: 'Input', AuthError: 'Error', AuthButton: 'Button', AuthLink: 'Link',
  AuthIcon: 'Icon', AuthStrong: 'Strong', AuthNotice: 'Notice', AuthHint: 'Hint', AuthRule: 'Rule', EyeToggle: 'Eye',
}));
vi.mock('../utils/authSignOut', async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, forceLocalSignOut: async () => {} };
});

const SUPABASE_URL = 'https://lnjupgvvsbdooomvdjho.supabase.co';
const VERIFIER_KEY = 'sb-lnjupgvvsbdooomvdjho-auth-token-code-verifier';

function storage() {
  const m = new Map<string, string>();
  return {
    m,
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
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
function render(c: any, props: any = {}): any { h.cursor = 0; h.effects = []; return c(props); }
async function flush() { for (let i = 0; i < 10; i++) await Promise.resolve(); }

let session: ReturnType<typeof storage>;
let local: ReturnType<typeof storage>;
let win: any;
const replaced: string[] = [];

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', SUPABASE_URL);
  h.cursor = 0; h.slots = []; h.effects = []; h.recoveryMode = true;
  for (const f of [h.reset, h.notify, h.navigate, h.updateUser, h.getSession, h.clearPasswordRecovery, h.logout]) f.mockReset();
  h.reset.mockResolvedValue({ data: {}, error: null });
  h.getSession.mockResolvedValue({ data: { session: null }, error: null });
  session = storage(); local = storage(); replaced.length = 0;
  const history = {
    state: null,
    replaceState: (_s: any, _t: string, url: string) => { replaced.push(url); win.location.pathname = url.split('?')[0]; win.location.href = 'https://rhomeapp.io' + url; },
  };
  win = Object.assign(new EventTarget(), {
    sessionStorage: session,
    localStorage: local,
    history,
    location: {
      origin: 'https://rhomeapp.io', href: 'https://rhomeapp.io/auth/new-password', pathname: '/auth/new-password', search: '', hash: '',
      replace: (u: string) => { replaced.push('location:' + u); },
    },
  });
  vi.stubGlobal('window', win);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

/** Mimics @supabase/auth-js 2.99.0 resetPasswordForEmail in PKCE mode. */
function authJsLikeReset(outcome: 'ok' | 429) {
  return async () => {
    local.setItem(VERIFIER_KEY, `verifier-${Math.random().toString(36).slice(2)}/PASSWORD_RECOVERY`);
    if (outcome === 429) {
      local.removeItem(VERIFIER_KEY);
      return { data: null, error: Object.assign(new Error('For security purposes, you can only request this after 51 seconds.'), { status: 429, code: 'over_email_send_rate_limit' }) };
    }
    return { data: {}, error: null };
  };
}

describe('bug 2: failed reset request keeps the verifier of the last email actually sent', () => {
  it('after a 429 keeps the verifier of that attempt (server stores its flow state first), and a later success replaces it', async () => {
    const { requestWebPasswordReset } = await import('../utils/webPasswordReset');
    local.setItem(VERIFIER_KEY, JSON.stringify('first-verifier/PASSWORD_RECOVERY'));
    let attempted: string | null = null;
    h.reset.mockImplementation(async () => {
      attempted = `attempt-${Math.random().toString(36).slice(2)}/PASSWORD_RECOVERY`;
      local.setItem(VERIFIER_KEY, JSON.stringify(attempted));
      local.removeItem(VERIFIER_KEY);
      return { data: null, error: Object.assign(new Error('For security purposes, you can only request this after 51 seconds.'), { status: 429, code: 'over_email_send_rate_limit' }) };
    });
    const r1 = await requestWebPasswordReset({ resetPasswordForEmail: h.reset }, 'a@rhome.test');
    expect(r1.error?.status).toBe(429);
    expect(local.getItem(VERIFIER_KEY)).toBe(JSON.stringify(attempted));

    h.reset.mockImplementation(authJsLikeReset('ok'));
    const r2 = await requestWebPasswordReset({ resetPasswordForEmail: h.reset }, 'a@rhome.test');
    expect(r2.error).toBeNull();
    expect(local.getItem(VERIFIER_KEY)).not.toBe('first-verifier/PASSWORD_RECOVERY');
    expect(local.getItem(VERIFIER_KEY)).toMatch(/\/PASSWORD_RECOVERY$/);
  });

  it('restores the earlier verifier when the request throws (network failure)', async () => {
    const { requestWebPasswordReset } = await import('../utils/webPasswordReset');
    local.setItem(VERIFIER_KEY, JSON.stringify('first-verifier/PASSWORD_RECOVERY'));
    h.reset.mockImplementation(async () => { local.setItem(VERIFIER_KEY, JSON.stringify('attempt/PASSWORD_RECOVERY')); local.removeItem(VERIFIER_KEY); throw new TypeError('Failed to fetch'); });
    await expect(requestWebPasswordReset({ resetPasswordForEmail: h.reset }, 'a@rhome.test')).rejects.toThrow('Failed to fetch');
    expect(local.getItem(VERIFIER_KEY)).toBe(JSON.stringify('first-verifier/PASSWORD_RECOVERY'));
  });

  it('the Resend button on the reset-sent screen keeps the earlier verifier on 429 and shows the rate-limit message', async () => {
    const guidance = await import('../utils/authRecoveryGuidance');
    guidance.setResetSentEmail('a@rhome.test');
    local.setItem(VERIFIER_KEY, JSON.stringify('first-verifier/PASSWORD_RECOVERY'));
    let attempted: string | null = null;
    h.reset.mockImplementation(async () => {
      attempted = 'resend-attempt/PASSWORD_RECOVERY';
      local.setItem(VERIFIER_KEY, JSON.stringify(attempted));
      local.removeItem(VERIFIER_KEY);
      return { data: null, error: Object.assign(new Error('For security purposes, you can only request this after 51 seconds.'), { status: 429, code: 'over_email_send_rate_limit' }) };
    });
    const Sent = (await import('../screens/web/WebResetEmailSentScreen')).default;
    const tree = render(Sent);
    const btn = find(tree, (n) => n.type === 'Button' && /^Resend/.test(n.props.label))[0];
    await btn.props.onPress();
    expect(h.reset).toHaveBeenCalledTimes(1);
    expect(local.getItem(VERIFIER_KEY)).toBe(JSON.stringify('resend-attempt/PASSWORD_RECOVERY'));
    expect(h.notify).toHaveBeenCalledWith('Please wait a moment and try again.');
  });

  it('a rate-limited repeat request on Forgot password keeps the earlier verifier', async () => {
    local.setItem(VERIFIER_KEY, JSON.stringify('first-verifier/PASSWORD_RECOVERY'));
    h.reset.mockImplementation(async () => {
      local.setItem(VERIFIER_KEY, JSON.stringify('forgot-attempt/PASSWORD_RECOVERY'));
      local.removeItem(VERIFIER_KEY);
      return { data: null, error: Object.assign(new Error('For security purposes, you can only request this after 51 seconds.'), { status: 429, code: 'over_email_send_rate_limit' }) };
    });
    const Forgot = (await import('../screens/web/WebForgotPasswordScreen')).default;
    let tree = render(Forgot);
    find(tree, (n) => n.type === 'Input')[0].props.onChangeText('a@rhome.test');
    tree = render(Forgot);
    await find(tree, (n) => n.type === 'Button')[0].props.onPress();
    expect(h.reset).toHaveBeenCalledTimes(1);
    expect(local.getItem(VERIFIER_KEY)).toBe(JSON.stringify('forgot-attempt/PASSWORD_RECOVERY'));
    tree = render(Forgot);
  });
});

describe('bug 1: successful reset lands on login instead of a false invalid-link error', () => {
  async function submitNewPassword() {
    const NewPw = (await import('../screens/web/WebNewPasswordScreen')).default;
    let tree = render(NewPw, { onComplete: async () => { h.clearPasswordRecovery(); await h.logout(); } });
    const inputs = find(tree, (n) => n.type === 'Input');
    inputs[0].props.onChangeText('Abcdef1!');
    inputs[1].props.onChangeText('Abcdef1!');
    tree = render(NewPw, { onComplete: async () => { h.clearPasswordRecovery(); await h.logout(); } });
    const pathWhenRecoveryEnded: string[] = [];
    h.clearPasswordRecovery.mockImplementation(() => { pathWhenRecoveryEnded.push(win.location.pathname); });
    h.logout.mockImplementation(async () => { pathWhenRecoveryEnded.push(win.location.pathname); });
    await find(tree, (n) => n.type === 'Button' && /Update password/.test(n.props.label))[0].props.onPress();
    await flush();
    return pathWhenRecoveryEnded;
  }

  it('moves the URL to /login before recovery mode ends and signs out, and prefills the email in memory', async () => {
    h.updateUser.mockResolvedValue({ data: { user: { email: 'reset-person@rhome.test' } }, error: null });
    const seen = await submitNewPassword();
    expect(h.updateUser).toHaveBeenCalledWith({ password: 'Abcdef1!' });
    expect(seen.length).toBeGreaterThan(0);
    for (const p of seen) expect(p).toBe('/login');
    expect(win.location.pathname).toBe('/login');
    expect(h.logout).toHaveBeenCalled();
    const cb = await import('../utils/authCallbackUrl');
    expect(cb.consumeAuthLoginNotice()).toEqual({ message: 'Password updated. You can now log in.', tone: 'success' });
    const guidance = await import('../utils/authRecoveryGuidance');
    expect(guidance.takeAuthEmailPrefill()).toBe('reset-person@rhome.test');
    expect(replaced.join(' ')).not.toContain('reset-person');
  });

  it('reload or Back onto /auth/new-password right after success goes to login, not the invalid-link error', async () => {
    h.updateUser.mockResolvedValue({ data: { user: { email: 'reset-person@rhome.test' } }, error: null });
    await submitNewPassword();
    // Reload discards module state; sessionStorage survives. Signed out, URL back on the reset page.
    vi.resetModules();
    h.recoveryMode = false;
    win.location.pathname = '/auth/new-password'; win.location.href = 'https://rhomeapp.io/auth/new-password';
    replaced.length = 0;
    const NewPw = (await import('../screens/web/WebNewPasswordScreen')).default;
    render(NewPw);
    for (const e of h.effects) e();
    await flush();
    expect(replaced.some((u) => u.includes('/login'))).toBe(true);
  });

  it('a genuinely bad or expired link still shows the error', async () => {
    h.updateUser.mockResolvedValue({ data: { user: { email: 'reset-person@rhome.test' } }, error: null });
    await submitNewPassword();
    vi.resetModules();
    h.recoveryMode = false;
    win.location.pathname = '/auth/new-password';
    win.location.search = '?error=access_denied&error_code=otp_expired';
    win.location.href = 'https://rhomeapp.io/auth/new-password' + win.location.search;
    replaced.length = 0;
    const NewPw = (await import('../screens/web/WebNewPasswordScreen')).default;
    render(NewPw);
    for (const e of h.effects) e();
    await flush();
    expect(replaced.some((u) => u.includes('/login'))).toBe(false);
    const tree = render(NewPw);
    expect(find(tree, (n) => n.props?.testID === 'invalid-reset-link').length).toBe(1);
  });

  it('without an earlier success, opening /auth/new-password signed out still shows the error', async () => {
    h.recoveryMode = false;
    const NewPw = (await import('../screens/web/WebNewPasswordScreen')).default;
    render(NewPw);
    for (const e of h.effects) e();
    await flush();
    expect(replaced.some((u) => u.includes('/login'))).toBe(false);
    const tree = render(NewPw);
    expect(find(tree, (n) => n.props?.testID === 'invalid-reset-link').length).toBe(1);
  });
});

const root = path.resolve(__dirname, '..');
describe('source guards', () => {
  it('every web reset request goes through the verifier-preserving wrapper', () => {
    for (const f of ['screens/web/WebForgotPasswordScreen.tsx', 'screens/web/WebResetEmailSentScreen.tsx', 'screens/web/WebSettingsScreen.tsx', 'screens/web/WebPrivacySecurityScreen.tsx']) {
      const s = fs.readFileSync(path.join(root, f), 'utf8');
      expect(s, f).not.toContain('supabase.auth.resetPasswordForEmail(');
      expect(s, f).toContain('requestWebPasswordReset(');
    }
  });
});
