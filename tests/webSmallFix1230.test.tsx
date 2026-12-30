import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import fs from 'node:fs';
import ts from 'typescript';
import { HOME_REDESIGN_CSS, HOME_REDESIGN_HTML } from '../components/web/homeRedesignMarkup';

const h = vi.hoisted(() => ({ platform: 'web', cursor: 0, slots: [] as any[] }));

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
  Platform: { get OS() { return h.platform; }, select: (o: any) => o[h.platform] ?? o.default },
  View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', TextInput: 'TextInput',
  StyleSheet: { create: (s: any) => s },
  useWindowDimensions: () => ({ width: 390 }),
}));
vi.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: vi.fn() }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: () => {},
}));
vi.mock('@expo/vector-icons', () => ({ Feather: 'Feather' }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ login: vi.fn() }) }));
vi.mock('../screens/web/host/_shell', () => ({ Btn: 'Btn' }));
vi.mock('../screens/web/_actions', () => ({ notify: vi.fn() }));
vi.mock('../screens/web/SocialAuthButtons', () => ({ SocialAuthButtons: 'SocialAuthButtons' }));
vi.mock('../components/WebBrandLogo', () => ({ WebBrandLogo: 'WebBrandLogo' }));
vi.mock('../utils/postDeleteNotice', () => ({ consumeAccountDeletedNotice: () => null }));
vi.mock('../utils/authRecoveryGuidance', () => ({
  INVALID_LOGIN_MESSAGE: 'Invalid login', isInvalidLoginError: () => false,
  takeAuthEmailPrefill: () => null, setAuthEmailPrefill: () => {},
}));
vi.mock('../constants/a11yColors', () => ({ AA: { primaryText: '#C62F28' } }));
vi.mock('expo-apple-authentication', () => ({}));
vi.mock('expo-crypto', () => ({}));
vi.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: () => {} }));
vi.mock('expo-auth-session', () => ({ makeRedirectUri: () => '' }));

const MSG = 'This link has expired or was already used. Try logging in, or request a new one.';
const EXPIRED = 'error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired';

function storage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
  };
}

let win: any;
let writes: string[];
function setUrl(path: string) {
  const u = new URL(path, 'https://rhomeapp.io');
  win.location = Object.assign({ origin: u.origin, href: u.href, pathname: u.pathname, search: u.search, hash: u.hash });
}
function find(node: any, pred: (n: any) => boolean): any[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, pred));
  if (!node || typeof node !== 'object') return [];
  return [...(pred(node) ? [node] : []), ...find(node.props?.children, pred)];
}

beforeEach(() => {
  vi.resetModules();
  h.platform = 'web';
  h.cursor = 0;
  h.slots = [];
  writes = [];
  win = {
    sessionStorage: storage(),
    localStorage: storage(),
    history: {
      state: null,
      replaceState: (_s: any, _t: string, url: string) => { writes.push(url); setUrl(url); },
    },
  };
  setUrl('/login');
  vi.stubGlobal('window', win);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function mountLogin() {
  const Login = (await import('../screens/web/WebLoginScreen')).default;
  h.cursor = 0;
  h.slots = [];
  const tree = Login();
  return find(tree, (n) => n.props?.accessibilityRole === 'alert').map((n) => ({
    id: n.props.testID,
    text: find(n, (x) => x.type === 'Text').map((x) => x.props.children).join(''),
    style: n.props.style,
  }));
}

const cases: Array<[string, string]> = [];
for (const [name, path] of [['email confirmation', '/'], ['password reset', '/auth/new-password'], ['magic link', '/'], ['login', '/login']]) {
  for (const sep of ['?', '#']) {
    const url = name === 'magic link' ? path + sep + 'type=magiclink&' + EXPIRED : path + sep + EXPIRED + '&sb=';
    cases.push([name + ' ' + sep, url]);
  }
}

describe('expired web authentication links', () => {
  it.each(cases)('%s shows the one-time login notice', async (_name, url) => {
    setUrl(url);
    const social = await import('../services/socialAuthService');
    expect(social.peekOAuthError()).toBe(MSG);
    expect(social.takeOAuthError()).toBeNull();
    expect(win.location.search + win.location.hash).toBe('');

    const alerts = await mountLogin();
    expect(alerts).toHaveLength(1);
    expect(alerts[0].id).toBe('login-auth-notice');
    expect(alerts[0].text).toBe(MSG);
    expect(alerts[0].style.backgroundColor).toBe('#FEF2F2');

    const cb = await import('../utils/authCallbackUrl');
    expect(win.sessionStorage.getItem(cb.AUTH_LOGIN_NOTICE_KEY)).toBeNull();
    expect(await mountLogin()).toEqual([]);

    // A full reload creates fresh modules but keeps this tab's storage.
    vi.resetModules();
    setUrl('/login');
    expect(await mountLogin()).toEqual([]);
  });

  it('captures an expired link when the login screen reads the URL itself and removes callback secrets', async () => {
    setUrl('/login#error_code=otp_expired&access_token=fake-token&refresh_token=fake-refresh');
    const alerts = await mountLogin();
    expect(alerts.map((a) => a.text)).toEqual([MSG]);
    expect(writes).toEqual(['/login']);
  });

  it('preserves unrelated query parameters', async () => {
    setUrl('/?ref=RHOME123&' + EXPIRED);
    await import('../services/socialAuthService');
    expect(win.location.pathname + win.location.search).toBe('/?ref=RHOME123');
  });

  it('shows nothing on a normal login page', async () => {
    const social = await import('../services/socialAuthService');
    expect(social.peekOAuthError()).toBeNull();
    expect(await mountLogin()).toEqual([]);
  });

  it.each([
    ['/login#error=access_denied&error_description=User+denied', 'Sign-in was cancelled.'],
    ['/?error=access_denied&error_code=user_banned&error_description=Banned', 'This account cannot sign in.'],
    ['/#error=server_error&error_code=bad_oauth_callback', 'The sign-in link was invalid or expired. Please try again.'],
  ])('keeps the existing social sign-in message for %s', async (url, expected) => {
    setUrl(url);
    const social = await import('../services/socialAuthService');
    expect(await mountLogin()).toEqual([]);
    expect(social.takeOAuthError()).toBe(expected);
  });

  it('keeps existing confirmation, password-updated and reset messages', async () => {
    const cb = await import('../utils/authCallbackUrl');
    expect(cb.parseUnconsumedAuthCallback({ pathname: '/', search: '?code=abc' })).toEqual({
      kind: 'confirmed_cross_device', message: 'Email confirmed! Please sign in.', tone: 'success',
    });
    expect(cb.parseUnconsumedAuthCallback({ pathname: '/auth/new-password', search: '?code=abc' }).kind).toBe('recovery_invalid');
    cb.storeAuthLoginNotice({ message: 'Password updated. You can now log in.', tone: 'success' });
    expect((await mountLogin()).map((a) => a.text)).toEqual(['Password updated. You can now log in.']);
  });

  it('does not capture web expiry notices on native', async () => {
    h.platform = 'ios';
    setUrl('/#' + EXPIRED);
    const cb = await import('../utils/authCallbackUrl');
    expect(cb.captureExpiredAuthLinkNotice()).toBe(false);
    expect(cb.consumeAuthLoginNotice()).toBeNull();
  });
});

describe('expired links and the initial authenticated state', () => {
  async function openNavigator(path: string, initial?: { message: string; tone: 'success' | 'error' | 'info' }) {
    const cb = await import('../utils/authCallbackUrl');
    if (initial) cb.storeAuthLoginNotice(initial);
    setUrl(path);
    const social = await import('../services/socialAuthService');

    // Run the actual RootNavigator effects for expired links and login redirection.
    const src = fs.readFileSync('navigation/RootNavigator.tsx', 'utf8');
    const start = src.indexOf('  // Discard an expired email-link notice');
    const end = src.indexOf('  useEffect(() => {\n    if (!user?.id || user.role !== \'renter\')');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const js = ts.transpileModule(src.slice(start, end), {
      compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
    }).outputText;

    const navigate = vi.fn();
    const refs: any[] = [];
    const effects: Array<{ deps: unknown[]; cleanup?: () => void }> = [];
    let refIndex = 0;
    let effectIndex = 0;
    let pending: Array<() => void> = [];
    const useRef = (value: unknown) => {
      const i = refIndex++;
      if (!refs[i]) refs[i] = { current: value };
      return refs[i];
    };
    const useEffect = (fn: () => void | (() => void), deps: unknown[]) => {
      const i = effectIndex++;
      const prev = effects[i];
      if (prev && prev.deps.length === deps.length && prev.deps.every((d, j) => Object.is(d, deps[j]))) return;
      pending.push(() => {
        prev?.cleanup?.();
        const cleanup = fn();
        effects[i] = { deps, cleanup: cleanup || undefined };
      });
    };
    const env = {
      useRef, useEffect,
      Platform: { get OS() { return h.platform; } },
      clearExpiredAuthLinkForSignedInUser: cb.clearExpiredAuthLinkForSignedInUser,
      clearPendingExpiredLinkNavigation: cb.clearPendingExpiredLinkNavigation,
      peekOAuthError: social.peekOAuthError,
      navigationRef: { isReady: () => true, navigate },
    };
    const render = new Function('env', 'user', 'isLoading',
      'const { ' + Object.keys(env).join(', ') + ' } = env;\n' + js + '\n');
    function update(user: { id: string } | null, isLoading: boolean, flushTimers = true) {
      refIndex = 0;
      effectIndex = 0;
      pending = [];
      render({ ...env, Platform: { OS: h.platform } }, user, isLoading);
      for (const run of pending) run();
      if (flushTimers) vi.advanceTimersByTime(2500);
    }
    return { cb, social, navigate, update };
  }

  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

  it.each(['/#' + EXPIRED, '/auth/new-password?' + EXPIRED, '/login#' + EXPIRED])(
    'signed in, opens expired link %s, then logs out without a stale notice or forced login',
    async (path) => {
      const n = await openNavigator(path);
      const user = { id: 'signed-in-user' };
      n.update(null, true, false);
      expect(n.cb.hasPendingExpiredLinkNavigation()).toBe(true);
      expect(JSON.parse(win.sessionStorage.getItem(n.cb.AUTH_LOGIN_NOTICE_KEY)!).message).toBe(MSG);

      // Even if a cached user is present, wait until auth loading finishes.
      n.update(user, true, false);
      expect(n.cb.hasPendingExpiredLinkNavigation()).toBe(true);
      expect(win.sessionStorage.getItem(n.cb.AUTH_LOGIN_NOTICE_KEY)).not.toBeNull();

      n.update(user, false);
      expect(n.cb.hasPendingExpiredLinkNavigation()).toBe(false);
      expect(win.sessionStorage.getItem(n.cb.AUTH_LOGIN_NOTICE_KEY)).toBeNull();
      expect(n.navigate).not.toHaveBeenCalled();

      n.update(null, false);
      expect(n.navigate).not.toHaveBeenCalled();
      expect(n.social.peekOAuthError()).toBeNull();
      expect(n.cb.consumeAuthLoginNotice()).toBeNull();
      expect(await mountLogin()).toEqual([]);
    },
  );

  it('keeps the notice and navigation for a signed-out user until the login screen shows it', async () => {
    const n = await openNavigator('/#' + EXPIRED);
    n.update(null, true, false);
    expect(n.cb.hasPendingExpiredLinkNavigation()).toBe(true);
    expect(win.sessionStorage.getItem(n.cb.AUTH_LOGIN_NOTICE_KEY)).not.toBeNull();

    n.update(null, false, false);
    expect(n.cb.hasPendingExpiredLinkNavigation()).toBe(true);
    expect(JSON.parse(win.sessionStorage.getItem(n.cb.AUTH_LOGIN_NOTICE_KEY)!).message).toBe(MSG);
    vi.advanceTimersByTime(2500);
    expect(n.navigate).toHaveBeenCalledTimes(1);
    expect(n.navigate).toHaveBeenCalledWith('Login');
    expect((await mountLogin()).map((a) => a.text)).toEqual([MSG]);
    expect(await mountLogin()).toEqual([]);
  });

  it.each([
    { message: 'Password updated. You can now log in.', tone: 'success' as const },
    { message: 'Email confirmed! Please sign in.', tone: 'success' as const },
    { message: 'Another sign-in message.', tone: 'info' as const },
  ])('preserves a different notice for a signed-in user: $message', async (notice) => {
    const n = await openNavigator('/#' + EXPIRED, notice);
    const stored = win.sessionStorage.getItem(n.cb.AUTH_LOGIN_NOTICE_KEY);
    n.update(null, true, false);
    n.update({ id: 'signed-in-user' }, false);
    expect(n.cb.hasPendingExpiredLinkNavigation()).toBe(false);
    expect(win.sessionStorage.getItem(n.cb.AUTH_LOGIN_NOTICE_KEY)).toBe(stored);
    n.update(null, false);
    expect(n.navigate).not.toHaveBeenCalled();
    expect((await mountLogin()).map((a) => a.text)).toEqual([notice.message]);
  });

  it('clears an expired-link notice from memory when session storage is unavailable', async () => {
    Object.defineProperty(win, 'sessionStorage', { get() { throw new Error('blocked'); } });
    const n = await openNavigator('/#' + EXPIRED);
    n.update(null, true, false);
    n.update({ id: 'signed-in-user' }, false);
    expect(n.cb.hasPendingExpiredLinkNavigation()).toBe(false);
    expect(n.cb.consumeAuthLoginNotice()).toBeNull();
  });
});

describe('homepage Pi card', () => {
  const start = HOME_REDESIGN_HTML.indexOf('<div class="preview pi-prev">');
  const card = HOME_REDESIGN_HTML.slice(start, HOME_REDESIGN_HTML.indexOf('</article>', start));

  it('uses the new intro wording', () => {
    expect(start).toBeGreaterThanOrEqual(0);
    expect(card).toContain('<span>Write an intro</span>');
    expect(HOME_REDESIGN_HTML).not.toContain('Draft an intro note');
  });

  it('uses coral strokes for all four icons in the card', () => {
    const strokes = Array.from(card.matchAll(/<svg[^>]*stroke="([^"]+)"/g), (m) => m[1]);
    expect(strokes).toEqual(['#C62F28', '#C62F28', '#C62F28', '#C62F28']);
  });

  it('leaves brown colors elsewhere on the homepage unchanged', () => {
    const rest = HOME_REDESIGN_HTML.slice(0, start) + HOME_REDESIGN_HTML.slice(start + card.length);
    expect(rest.toUpperCase().split('#7A4B00').length - 1).toBe(2);
    expect(HOME_REDESIGN_CSS).toContain('--amber-text:#7A4B00');
  });
});
