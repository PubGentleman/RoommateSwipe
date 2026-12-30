import { getLegalLinkingScreens } from '../utils/legalRoutes';
/**
 * qa17 fixes (Dec 24 2026):
 *  A slow logout + closing the tab soon after clicking Sign out left the session stored
 *  B stale invalid session stayed stored when the load-time logout failed; direct signOut calls elsewhere
 *  C cross-tab sign-out on a 500 logout; signed-out /OnboardingProfile showed 404
 *  D /login?redirect=/settings was not honored
 *  minor: @rhome/users left behind after sign-out
 *  optional: Sign out on the "What are you looking for" gate
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { forceLocalSignOut } from '../utils/authSignOut';
import { resolveRedirectTarget, sanitizeRelativeRedirect } from '../utils/pendingRedirect';
import { matchWebRoutePath, WEB_ROUTE_PATHS } from '../utils/webRoutePaths';
import { StorageService } from '../utils/storage';
import AsyncStorage from '@react-native-async-storage/async-storage';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');
const URL_ = 'https://example.supabase.co';
const KEY = 'sb-example-auth-token';

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwtFor = (sub: string) => [b64({ alg: 'HS256', typ: 'JWT' }), b64({ sub, exp: Math.floor(Date.now() / 1000) + 3600 }), 'sig'].join('.');
const sessionFor = (sub: string) => JSON.stringify({ access_token: jwtFor(sub), refresh_token: 'r-' + sub, user: { id: sub } });

function makeStore(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    get length() { return m.size; },
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    clear: () => m.clear(),
  };
}

const g = globalThis as any;
let saved: Record<string, any> = {};
let ls: ReturnType<typeof makeStore>;

beforeEach(async () => {
  saved = { window: g.window, localStorage: g.localStorage, sessionStorage: g.sessionStorage, fetch: g.fetch, url: process.env.EXPO_PUBLIC_SUPABASE_URL };
  ls = makeStore();
  g.localStorage = ls;
  g.sessionStorage = makeStore();
  g.window = { localStorage: ls, sessionStorage: g.sessionStorage };
  process.env.EXPO_PUBLIC_SUPABASE_URL = URL_;
  for (const k of [KEY, KEY + '-code-verifier', '@rhome/current_user', '@rhome/users']) await AsyncStorage.removeItem(k);
});

afterEach(() => {
  for (const k of ['window', 'localStorage', 'sessionStorage', 'fetch']) {
    if (saved[k] === undefined) delete g[k]; else g[k] = saved[k];
  }
  if (saved.url === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL; else process.env.EXPO_PUBLIC_SUPABASE_URL = saved.url;
  vi.restoreAllMocks();
});

async function seedSession(sub = 'u1') {
  ls.setItem(KEY, sessionFor(sub));
  ls.setItem(KEY + '-code-verifier', 'v');
  ls.setItem('@rhome/current_user', JSON.stringify({ id: sub }));
  ls.setItem('@rhome/users', JSON.stringify([{ id: sub, email: 'x@example.com' }]));
  await AsyncStorage.setItem(KEY, sessionFor(sub));
  await AsyncStorage.setItem('@rhome/current_user', JSON.stringify({ id: sub }));
  await AsyncStorage.setItem('@rhome/users', JSON.stringify([{ id: sub }]));
}

describe('Bug A: storage is cleared synchronously when sign-out starts', () => {
  it('removes sb-* keys, code verifier, @rhome/current_user and @rhome/users before any network call settles', async () => {
    await seedSession();
    const fetchCalls: Array<{ url: string; headers: any }> = [];
    g.fetch = vi.fn((url: string, init: any) => { fetchCalls.push({ url: String(url), headers: init?.headers }); return new Promise(() => { /* hangs */ }); });
    const auth = { signOut: vi.fn(() => new Promise(() => { /* hangs */ })) };
    const p = forceLocalSignOut(auth as any, { remoteTimeoutMs: 30, supabaseUrl: URL_ });
    // Synchronously, before the first await returns: everything is already gone (tab could close now).
    expect(ls.m.has(KEY)).toBe(false);
    expect(ls.m.has(KEY + '-code-verifier')).toBe(false);
    expect(ls.m.has('@rhome/current_user')).toBe(false);
    expect(ls.m.has('@rhome/users')).toBe(false);
    const res = await p;
    expect(res.remote).toBe('timeout');
    // Remote revoke used the token captured before clearing.
    expect(fetchCalls.length).toBe(1);
    expect(fetchCalls[0].url).toBe(URL_ + '/auth/v1/logout?scope=global');
    expect(String(fetchCalls[0].headers.Authorization)).toMatch(/^Bearer ey/);
    expect(ls.m.has(KEY)).toBe(false);
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
    expect(await AsyncStorage.getItem('@rhome/users')).toBeNull();
  });

  it('a token refresh that lands during sign-out cannot write the session back', async () => {
    await seedSession('u1');
    let release: (v: any) => void = () => {};
    g.fetch = vi.fn(() => new Promise((r) => { release = r; }));
    const auth = { signOut: vi.fn(async () => ({ error: null })) };
    const p = forceLocalSignOut(auth as any, { remoteTimeoutMs: 500, supabaseUrl: URL_ });
    // Simulate supabase-js finishing an in-flight refresh and re-persisting the (same user's) session.
    ls.setItem(KEY, sessionFor('u1'));
    await AsyncStorage.setItem(KEY, sessionFor('u1'));
    expect(ls.m.has(KEY)).toBe(false);
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
    release({ ok: true, status: 204 });
    await p;
    // Guard lifted afterwards: a new sign-in can persist again.
    ls.setItem(KEY, sessionFor('u1'));
    expect(ls.m.has(KEY)).toBe(true);
  });

  it('a different user signing in during the sign-out window is not blocked', async () => {
    await seedSession('u1');
    let release: (v: any) => void = () => {};
    g.fetch = vi.fn(() => new Promise((r) => { release = r; }));
    const auth = { signOut: vi.fn(async () => ({ error: null })) };
    const p = forceLocalSignOut(auth as any, { remoteTimeoutMs: 500, supabaseUrl: URL_ });
    ls.setItem(KEY, sessionFor('u2'));
    expect(ls.m.has(KEY)).toBe(true);
    release({ ok: true, status: 204 });
    await p;
  });

  it('logout, delete-account, abandon-signup paths still go through forceLocalSignOut', () => {
    const auth = read('contexts/AuthContext.tsx');
    expect((auth.match(/forceLocalSignOut\(supabase\.auth/g) || []).length).toBeGreaterThanOrEqual(5);
  });
});

describe('Bug B: stale session cleanup and remaining direct signOut calls', () => {
  it('clears an invalid stored token without any server revoke when remoteScope is null', async () => {
    ls.setItem(KEY, 'not-json-invalid');
    ls.setItem(KEY + '-code-verifier', 'v');
    g.fetch = vi.fn(async () => ({ ok: false, status: 500 }));
    const auth = { signOut: vi.fn(async () => ({ error: { status: 500 } })) };
    await forceLocalSignOut(auth as any, { remoteScope: null, supabaseUrl: URL_ });
    expect(g.fetch).not.toHaveBeenCalled();
    expect(auth.signOut).not.toHaveBeenCalledWith({ scope: 'global' });
    expect(ls.m.has(KEY)).toBe(false);
    expect(ls.m.has(KEY + '-code-verifier')).toBe(false);
  });

  it('clearStaleSession uses forceLocalSignOut with no remote revoke', () => {
    const auth = read('contexts/AuthContext.tsx');
    const i = auth.indexOf('const clearStaleSession = async () => {');
    const body = auth.slice(i, auth.indexOf('const loadUser', i));
    expect(body).toContain('forceLocalSignOut(supabase.auth, { remoteScope: null, preserveCodeVerifier: true })');
    expect(body).not.toContain('supabase.auth.signOut(');
  });

  it('no direct supabase.auth.signOut calls remain outside utils/authSignOut.ts (except scope "others", which keeps this session)', () => {
    const root = path.resolve(__dirname, '..');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (['node_modules', 'dist', '.git', '.expo', 'tests', 'supabase', 'ios', 'android'].includes(e.name)) continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(e.name)) {
          const rel = path.relative(root, full);
          if (rel === path.join('utils', 'authSignOut.ts')) continue;
          const src = fs.readFileSync(full, 'utf8');
          for (const m of src.matchAll(/auth\.signOut\(([^)]*)\)/g)) {
            if (!/scope:\s*'others'/.test(m[1])) offenders.push(rel + ': ' + m[0]);
          }
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });

  it('"Log out of all devices" revokes globally (bounded) and always wipes locally', () => {
    const s = read('screens/web/WebSettingsScreen.tsx');
    expect(s).toContain("forceLocalSignOut(supabase.auth, { remoteScope: 'global' })");
    const np = read('screens/auth/NewPasswordScreen.tsx');
    expect(np).toContain('await forceLocalSignOut(supabase.auth);');
  });
});

describe('Bug C: cross-tab sign-out and signed-out /OnboardingProfile', () => {
  it('AuthContext listens for the sb auth-token being removed in another tab', () => {
    const auth = read('contexts/AuthContext.tsx');
    expect(auth).toContain("window.addEventListener('storage', onStorage)");
    expect(auth).toContain("window.removeEventListener('storage', onStorage)");
    const i = auth.indexOf('onStorage = (e: StorageEvent) => {');
    const body = auth.slice(i, auth.indexOf("window.addEventListener('storage', onStorage)", i));
    expect(body).toContain('e.key === null');
    expect(body).toContain('authEpochRef.current += 1');
    expect(body).toContain('setUser(null)');
    // cross-tab URL reset moved into utils/crossTabSignOutUrl (tests/crossTabSignOutUrl1224.test.ts)
    expect(body).toContain('resetUrlAfterCrossTabSignOut(');
    expect(read('utils/crossTabSignOutUrl.ts')).toContain("win.history.replaceState(win.history.state ?? null, '', '/')");
    expect(body).not.toContain('setItem');
  });

  it('signed-out /OnboardingProfile is routed to the signed-out gate, not NotFound', () => {
    expect(read('App.tsx')).toContain("OnboardingProfile: 'OnboardingProfile'");
    expect(read('navigation/RootNavigator.tsx')).toContain('<Stack.Screen name="OnboardingProfile" component={WebSignedOutGateScreen} />');
  });
});

describe('Bug D: /login?redirect=<in-app path>', () => {
  it('resolves /settings and other web routes', () => {
    expect(resolveRedirectTarget('/settings')).toEqual({ screen: 'WebSettings' });
    expect(resolveRedirectTarget('/settings/')).toEqual({ screen: 'WebSettings' });
    expect(resolveRedirectTarget('/messages')).toEqual({ screen: 'WebMessages' });
    expect(resolveRedirectTarget('/settings/privacy-security')).toEqual({ screen: 'WebPrivacySecurity' });
    expect(resolveRedirectTarget('/host/boosts/packs')).toEqual({ screen: 'WebBoostPacks' });
    expect(resolveRedirectTarget('/WebMyListings')).toEqual({ screen: 'WebMyListings' });
    expect(resolveRedirectTarget('/host/listings/abc/boost')).toEqual({ screen: 'WebListingBoost', params: { listingId: 'abc' } });
    expect(resolveRedirectTarget('/roommate/u9?tab=about')).toEqual({ screen: 'WebRoommateDetail', params: { tab: 'about', userId: 'u9' } });
    expect(resolveRedirectTarget('/events/new')).toEqual({ screen: 'WebCreateEvent' });
  });

  it('keeps invite and team-join mapping, and rejects unsafe or auth paths', () => {
    expect(resolveRedirectTarget('/invite/RHOME-TEST12')).toEqual({ screen: 'WebReferralInvite', params: { code: 'RHOME-TEST12' } });
    expect(resolveRedirectTarget('/team/join/abc')).toEqual({ screen: 'WebJoinTeam', params: { inviteId: 'abc' } });
    expect(resolveRedirectTarget('/join-team/abc')).toEqual({ screen: 'WebJoinTeam', params: { inviteId: 'abc' } });
    for (const bad of ['//evil.example/settings', 'https://evil.example/settings', '/\\evil', '/login', '/login?redirect=/settings', '/signup', '/auth/new-password', '/does-not-exist', '/']) {
      expect(resolveRedirectTarget(bad)).toBeNull();
    }
    expect(sanitizeRelativeRedirect('//evil.example')).toBeNull();
  });

  it('every mapped path exists in the App.tsx linking config', () => {
    const app = read('App.tsx');
    for (const [screen, p] of Object.entries(WEB_ROUTE_PATHS)) {
      const needle = screen + ": '" + p + "'";
      // Legal web screens are mapped via utils/legalRoutes getLegalLinkingScreens, spread into App.tsx.
      const viaLegalHelper = app.includes('...getLegalLinkingScreens(Platform.OS)') && getLegalLinkingScreens('web')[screen] === p;
      expect(app.includes(needle) || viaLegalHelper || read("navigation/unlinkedWebScreenPaths.ts").includes(needle) || read("navigation/unlinkedWebScreenPaths.ts").includes(screen + ": { path: '" + p + "'"), screen + ' -> ' + p).toBe(true);
    }
    expect(matchWebRoutePath('/settings')).toEqual({ screen: 'WebSettings' });
  });
});

describe('minor: @rhome/users is removed on sign-out', () => {
  it('logoutAndReset removes @rhome/users and @rhome/current_user', async () => {
    await AsyncStorage.setItem('@rhome/users', '[{"id":"u1","email":"x@example.com"}]');
    await AsyncStorage.setItem('@rhome/current_user', '{"id":"u1"}');
    await StorageService.logoutAndReset();
    expect(await AsyncStorage.getItem('@rhome/users')).toBeNull();
    expect(await AsyncStorage.getItem('@rhome/current_user')).toBeNull();
  });
});

describe('optional: Sign out on the "What are you looking for" gate', () => {
  it('web intent gate has a Sign out control that calls logout and resets the path; hidden in Settings', () => {
    const s = read('screens/web/WebWhatAreYouLookingForScreen.tsx');
    expect(s).toContain('testID="intent-sign-out"');
    expect(s).toContain('await logout();');
    expect(s).toContain('disabled={signingOut}');
    expect(s).toContain('{!isSettings ? (');
    expect(read('screens/renter/WhatAreYouLookingForScreen.tsx')).toContain('isSettings={isSettings}');
  });
});
