import { readBatch8, batch8Target } from './helpers/batch8Source';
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
  fetch: vi.fn(),
  challengeFor: new Map<string, string>(),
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
  h.fetch.mockReset();
  h.challengeFor.clear();
  vi.stubGlobal('fetch', (...a: any[]) => h.fetch(...a));
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY', 'anon-test-key');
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

/**
 * The web request no longer goes through auth.resetPasswordForEmail (Dec 30 rework): it creates the verifier itself
 * and POSTs /recover. The fake server records the s256 challenge of every request it receives.
 */
async function s256(verifier: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return Buffer.from(hash).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function storedVerifier(): string | null {
  const raw = local.getItem(VERIFIER_KEY);
  if (raw === null) return null;
  return (JSON.parse(raw) as string).split('/')[0];
}
type Outcome = 'ok' | 'network' | number;
function server(outcome: Outcome) {
  return async (url: string, init: any) => {
    const body = JSON.parse(init.body);
    h.challengeFor.set(outcome + ':' + h.challengeFor.size, body.code_challenge);
    (server as any).last = { url, init, body };
    if (outcome === 'network') throw new TypeError('Failed to fetch');
    if (outcome === 'ok') return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
    const msg = outcome === 429 ? 'For security purposes, you can only request this after 51 seconds.' : 'error';
    return new Response(JSON.stringify({ code: outcome === 429 ? 'over_email_send_rate_limit' : 'validation_failed', msg }), {
      status: outcome, headers: { 'content-type': 'application/json', 'x-supabase-api-version': '2024-01-01' },
    });
  };
}
async function storedMatchesLastChallenge(): Promise<boolean> {
  const v = storedVerifier();
  if (!v) return false;
  return (await s256(v)) === (server as any).last.body.code_challenge;
}

describe('bug 2: failed reset request keeps the verifier of the last email actually sent', () => {
  const FIRST = JSON.stringify('first-verifier/PASSWORD_RECOVERY');

  it('writes the verifier in the auth-js format before sending, with the matching s256 challenge, redirect and anon headers', async () => {
    const { requestWebPasswordReset } = await import('../utils/webPasswordReset');
    let storedAtSend: string | null = null;
    h.fetch.mockImplementation(async (url: string, init: any) => { storedAtSend = local.getItem(VERIFIER_KEY); return server('ok')(url, init); });
    const r = await requestWebPasswordReset({ resetPasswordForEmail: h.reset }, 'a@rhome.test', { redirectTo: 'https://rhomeapp.io/auth/new-password' });
    expect(r.error).toBeNull();
    expect(h.reset).not.toHaveBeenCalled();
    expect(storedAtSend).toMatch(/^"[0-9a-f]{112}\/PASSWORD_RECOVERY"$/);
    expect(await storedMatchesLastChallenge()).toBe(true);
    const last = (server as any).last;
    expect(last.url).toBe(SUPABASE_URL + '/auth/v1/recover?redirect_to=' + encodeURIComponent('https://rhomeapp.io/auth/new-password'));
    expect(last.body.code_challenge_method).toBe('s256');
    expect(last.init.headers.apikey).toBe('anon-test-key');
    expect(last.init.headers.Authorization).toBe('Bearer anon-test-key');
    expect(local.getItem(VERIFIER_KEY)).toBe(storedAtSend);
  });

  it('after a 429 keeps the verifier of that attempt (server stores its flow state first), and a later success replaces it', async () => {
    const { requestWebPasswordReset } = await import('../utils/webPasswordReset');
    local.setItem(VERIFIER_KEY, FIRST);
    h.fetch.mockImplementation(server(429));
    const r1 = await requestWebPasswordReset({ resetPasswordForEmail: h.reset }, 'a@rhome.test');
    expect(r1.error?.status).toBe(429);
    expect(r1.error?.code).toBe('over_email_send_rate_limit');
    expect(r1.error?.message).toMatch(/only request this after/);
    expect(local.getItem(VERIFIER_KEY)).not.toBe(FIRST);
    expect(await storedMatchesLastChallenge()).toBe(true);
    const afterRateLimit = local.getItem(VERIFIER_KEY);

    h.fetch.mockImplementation(server('ok'));
    const r2 = await requestWebPasswordReset({ resetPasswordForEmail: h.reset }, 'a@rhome.test');
    expect(r2.error).toBeNull();
    expect(local.getItem(VERIFIER_KEY)).not.toBe(afterRateLimit);
    expect(await storedMatchesLastChallenge()).toBe(true);
  });

  it('after a 5xx keeps the verifier of that attempt', async () => {
    const { requestWebPasswordReset } = await import('../utils/webPasswordReset');
    local.setItem(VERIFIER_KEY, FIRST);
    h.fetch.mockImplementation(server(500));
    const r = await requestWebPasswordReset({ resetPasswordForEmail: h.reset }, 'a@rhome.test');
    expect(r.error?.status).toBe(500);
    expect(local.getItem(VERIFIER_KEY)).not.toBe(FIRST);
    expect(await storedMatchesLastChallenge()).toBe(true);
  });

  it('restores the earlier verifier when the request fails on the network, and returns the retryable error like auth-js', async () => {
    const { requestWebPasswordReset } = await import('../utils/webPasswordReset');
    local.setItem(VERIFIER_KEY, FIRST);
    h.fetch.mockImplementation(server('network'));
    const r = await requestWebPasswordReset({ resetPasswordForEmail: h.reset }, 'a@rhome.test');
    expect(r.error?.name).toBe('AuthRetryableFetchError');
    expect(r.error?.status).toBe(0);
    expect(local.getItem(VERIFIER_KEY)).toBe(FIRST);
  });

  it('restores the earlier verifier after another 4xx (rejected before a flow state is stored)', async () => {
    const { requestWebPasswordReset } = await import('../utils/webPasswordReset');
    local.setItem(VERIFIER_KEY, FIRST);
    h.fetch.mockImplementation(server(400));
    const r = await requestWebPasswordReset({ resetPasswordForEmail: h.reset }, 'a@rhome.test');
    expect(r.error?.status).toBe(400);
    expect(r.error?.name).toBe('AuthApiError');
    expect(local.getItem(VERIFIER_KEY)).toBe(FIRST);
  });

  it('removes the attempted verifier on a network failure when there was no earlier one', async () => {
    const { requestWebPasswordReset } = await import('../utils/webPasswordReset');
    h.fetch.mockImplementation(server('network'));
    await requestWebPasswordReset({ resetPasswordForEmail: h.reset }, 'a@rhome.test');
    expect(local.getItem(VERIFIER_KEY)).toBeNull();
  });

  it('never patches localStorage: setItem stays the original method and no extra keys or properties appear', async () => {
    const { requestWebPasswordReset } = await import('../utils/webPasswordReset');
    const originalSet = local.setItem;
    const keysBefore = Object.keys(local);
    local.setItem(VERIFIER_KEY, FIRST);
    for (const o of [429, 'network', 400, 'ok'] as Outcome[]) {
      h.fetch.mockImplementation(server(o));
      await requestWebPasswordReset({ resetPasswordForEmail: h.reset }, 'a@rhome.test');
      expect(local.setItem).toBe(originalSet);
      expect(Object.prototype.hasOwnProperty.call(local, 'setItem')).toBe(true);
    }
    expect(Object.keys(local)).toEqual(keysBefore);
    expect([...local.m.keys()]).toEqual([VERIFIER_KEY]);
    const src = fs.readFileSync(path.join(__dirname, '..', 'utils', 'webPasswordReset.ts'), 'utf8');
    expect(src).not.toMatch(/\.setItem\s*=/);
    expect(src).not.toContain('watchVerifierWrites');
  });

  it('the Resend button on the reset-sent screen keeps the verifier of the 429 attempt and shows the rate-limit message', async () => {
    const guidance = await import('../utils/authRecoveryGuidance');
    guidance.setResetSentEmail('a@rhome.test');
    local.setItem(VERIFIER_KEY, FIRST);
    h.fetch.mockImplementation(server(429));
    const Sent = (await import('../screens/web/WebResetEmailSentScreen')).default;
    const tree = render(Sent);
    const btn = find(tree, (n) => n.type === 'Button' && /^Resend/.test(n.props.label))[0];
    await btn.props.onPress();
    await flush();
    expect(h.fetch).toHaveBeenCalledTimes(1);
    expect(local.getItem(VERIFIER_KEY)).not.toBe(FIRST);
    expect(await storedMatchesLastChallenge()).toBe(true);
    expect(h.notify).toHaveBeenCalledWith('Please wait a moment and try again.');
  });

  it('a rate-limited repeat request on Forgot password keeps the verifier of that attempt', async () => {
    local.setItem(VERIFIER_KEY, FIRST);
    h.fetch.mockImplementation(server(429));
    const Forgot = (await import('../screens/web/WebForgotPasswordScreen')).default;
    let tree = render(Forgot);
    find(tree, (n) => n.type === 'Input')[0].props.onChangeText('a@rhome.test');
    tree = render(Forgot);
    await find(tree, (n) => n.type === 'Button')[0].props.onPress();
    await flush();
    expect(h.fetch).toHaveBeenCalledTimes(1);
    expect(local.getItem(VERIFIER_KEY)).not.toBe(FIRST);
    expect(await storedMatchesLastChallenge()).toBe(true);
    tree = render(Forgot);
  });

  it('a network failure on Forgot password puts the earlier verifier back', async () => {
    local.setItem(VERIFIER_KEY, FIRST);
    h.fetch.mockImplementation(server('network'));
    const Forgot = (await import('../screens/web/WebForgotPasswordScreen')).default;
    let tree = render(Forgot);
    find(tree, (n) => n.type === 'Input')[0].props.onChangeText('a@rhome.test');
    tree = render(Forgot);
    await find(tree, (n) => n.type === 'Button')[0].props.onPress();
    await flush();
    expect(local.getItem(VERIFIER_KEY)).toBe(FIRST);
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
      const s = readBatch8(f);
      expect(s, f).not.toContain('supabase.auth.resetPasswordForEmail(');
      expect(s, f).toContain('requestWebPasswordReset(');
    }
  });
});
