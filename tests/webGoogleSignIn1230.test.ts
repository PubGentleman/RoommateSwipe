import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

// Website Google Sign-In on rhomeapp.io. Made-up tokens only.

const h = vi.hoisted(() => ({
  platform: { OS: 'web' },
  idTokenCalls: [] as any[],
  oauthCalls: [] as any[],
  authResult: null as string | null,
  idTokenError: null as any,
  auth: null as any,
}));

vi.mock('react-native', () => ({ Platform: h.platform }));
vi.mock('expo-apple-authentication', () => ({ isAvailableAsync: async () => true, signInAsync: async () => ({}) }));
vi.mock('expo-auth-session', () => ({ makeRedirectUri: () => 'rhome://' }));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  getRandomBytesAsync: async (len: number) => new Uint8Array(len),
  digestStringAsync: async () => '',
}));
vi.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: () => {},
  openAuthSessionAsync: async () => (h.authResult ? { type: 'success', url: h.authResult } : { type: 'cancel' }),
}));
vi.mock('../lib/supabase', () => ({
  supabase: {
    get auth() { return h.auth; },
  },
  takeWebIdTokenTimeout: () => false,
  WEB_GOOGLE_TIMEOUT_MESSAGE: 'Google sign-in took too long. Please try again.',
}));

import * as callback from '../functions/auth/google/callback.js';
import { fakeSession, jsonResponse, realAuth } from './helpers/webGoogleAuth';
import {
  isRhomeWebOrigin, isGoogleWebState, isGoogleWebAttemptFresh, readIdTokenNonce, idTokenNonceMatches,
  buildGoogleAuthUrl, sanitizeReturnPath, GOOGLE_WEB_PENDING_TTL_MS,
} from '../lib/socialAuthConfig';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const CB = 'https://rhomeapp.io/auth/google/callback';
const K = {
  state: 'rhome_google_oauth_state', nonce: 'rhome_google_oauth_nonce', ret: 'rhome_google_oauth_return',
  started: 'rhome_google_oauth_started', pending: 'rhome_google_oauth_pending',
};

async function sha256(s: string) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}
const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
async function fakeIdToken(rawNonce: string | null, extra: Record<string, unknown> = {}) {
  const payload: Record<string, unknown> = { iss: 'https://accounts.google.com', aud: 'test', sub: '1', ...extra };
  if (rawNonce !== null) payload.nonce = await sha256(rawNonce);
  return b64u({ alg: 'RS256', typ: 'JWT' }) + '.' + b64u(payload) + '.c2ln';
}

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    _m: m,
  };
}
type SS = ReturnType<typeof memoryStorage>;

function setupWindow(origin: string, pathname = '/login') {
  const ss = memoryStorage();
  const assigned: string[] = [];
  const listeners: Record<string, Function[]> = {};
  (globalThis as any).window = {
    location: { origin, pathname, search: '', href: origin + pathname, assign: (u: string) => assigned.push(u) },
    sessionStorage: ss,
    history: { replaceState: () => {} },
    addEventListener: (t: string, f: Function) => { (listeners[t] ||= []).push(f); },
  };
  return { ss, assigned, listeners };
}

function post(fields: Record<string, string>) {
  const body = new URLSearchParams(fields).toString();
  return callback.onRequestPost({ request: new Request(CB, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body }) });
}

function runPage(html: string, ss: SS) {
  const m = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  expect(m.length).toBe(1);
  let replaced: string | null = null;
  const ctx = { window: { sessionStorage: ss, location: { replace: (p: string) => { replaced = p; } } }, JSON, Date, Number, isFinite };
  vm.runInNewContext(m[0][1], ctx);
  return replaced;
}

/** Full browser round trip: start -> Google POST -> callback page -> SPA completion. */
async function startAttempt(pathname = '/login') {
  const w = setupWindow('https://rhomeapp.io', pathname);
  const svc = await import('../services/socialAuthService');
  await svc.signInWithGoogle();
  const url = new URL(w.assigned[0]);
  return { ...w, svc, state: url.searchParams.get('state')!, sentNonce: url.searchParams.get('nonce')! };
}

beforeEach(async () => {
  vi.resetModules();
  h.auth = realAuth(async (input: any, init?: any) => {
    const url = String(input);
    if (url.includes('grant_type=id_token')) {
      const body = JSON.parse(init.body);
      h.idTokenCalls.push({ provider: body.provider, token: body.id_token, nonce: body.nonce });
      if (h.idTokenError) return jsonResponse({ error_code: 'validation_failed', msg: h.idTokenError.message }, 400);
      return jsonResponse(fakeSession());
    }
    return jsonResponse({});
  });
  h.auth.signInWithOAuth = async (args: any) => {
    h.oauthCalls.push(args);
    return { data: { url: 'https://supabase.example/authorize' }, error: null };
  };
  await h.auth.initialize();
  h.platform.OS = 'web';
  h.idTokenCalls.length = 0;
  h.oauthCalls.length = 0;
  h.authResult = null;
  h.idTokenError = null;
});
afterEach(() => { vi.useRealTimers(); });

describe('helpers', () => {
  it('only the https apex origin uses the branded flow', () => {
    expect(isRhomeWebOrigin('https://rhomeapp.io')).toBe(true);
    for (const o of ['https://www.rhomeapp.io', 'http://rhomeapp.io', 'http://localhost:8081', 'https://rhomeapp.pages.dev', '', null]) {
      expect(isRhomeWebOrigin(o as any)).toBe(false);
    }
  });
  it('accepts only website states', () => {
    expect(isGoogleWebState('w.' + 'a'.repeat(64))).toBe(true);
    expect(isGoogleWebState('n.' + 'a'.repeat(64))).toBe(false);
    expect(isGoogleWebState('w.short')).toBe(false);
  });
  it('attempt freshness: 10 minutes', () => {
    const now = 1_000_000_000_000;
    expect(isGoogleWebAttemptFresh(String(now - GOOGLE_WEB_PENDING_TTL_MS), now)).toBe(true);
    expect(isGoogleWebAttemptFresh(String(now - GOOGLE_WEB_PENDING_TTL_MS - 1), now)).toBe(false);
    expect(isGoogleWebAttemptFresh(null, now)).toBe(false);
    expect(isGoogleWebAttemptFresh('abc', now)).toBe(false);
  });
  it('builds the Google URL with form_post id_token to the rhomeapp.io callback', () => {
    const u = new URL(buildGoogleAuthUrl({ clientId: 'cid', state: 'w.' + 'a'.repeat(20), hashedNonce: 'hh' }));
    expect(u.searchParams.get('redirect_uri')).toBe('https://rhomeapp.io/auth/google/callback');
    expect(u.searchParams.get('response_type')).toBe('id_token');
    expect(u.searchParams.get('response_mode')).toBe('form_post');
    expect(u.searchParams.get('nonce')).toBe('hh');
  });
  it('return path stays same-origin', () => {
    expect(sanitizeReturnPath('/discover?x=1')).toBe('/discover?x=1');
    for (const p of ['//evil.com', '/\\evil', 'https://evil.com', '/auth/google/callback']) expect(sanitizeReturnPath(p)).toBe('/');
  });
  it('reads and checks the nonce claim', async () => {
    const tok = await fakeIdToken('raw-1');
    expect(readIdTokenNonce(tok)).toBe(await sha256('raw-1'));
    expect(await idTokenNonceMatches(tok, 'raw-1')).toBe(true);
    expect(await idTokenNonceMatches(tok, 'raw-2')).toBe(false);
    expect(await idTokenNonceMatches(await fakeIdToken(null), 'raw-1')).toBe(false);
    expect(await idTokenNonceMatches('not-a-jwt', 'raw-1')).toBe(false);
  });
});

describe('callback Pages Function', () => {
  it('GET/HEAD go back to sign in without caching', async () => {
    for (const fn of [callback.onRequestGet, callback.onRequestHead]) {
      const res = await fn();
      expect(res.status).toBe(303);
      expect(res.headers.get('location')).toBe('/login');
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
  });
  it('a website POST returns the hand-off page with security headers and no token in any URL', async () => {
    const state = 'w.' + 'a1'.repeat(16);
    const res = await post({ state, id_token: 'made-up-token' });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('referrer-policy')).toBe('no-referrer');
    const html = await res.text();
    expect(html).toContain('made-up-token');
    expect(html).toContain('location.replace');
    expect(html).not.toMatch(/rhome:\/\//);
  });
  it('a native "n." state is never forwarded to rhome:// and never carries the token', async () => {
    const res = await post({ state: 'n.' + 'b2'.repeat(16), id_token: 'made-up-token' });
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/login');
    expect(await res.text()).toBe('');
  });
  it('escapes values placed in the inline script', async () => {
    const state = 'w.' + 'a1'.repeat(16);
    const html = await (await post({ state, error: '</script><script>alert(1)</script>' })).text();
    expect(html).not.toContain('</script><script>alert(1)');
    expect([...html.matchAll(/<script>/g)].length).toBe(1);
  });
  it('never logs request contents', () => {
    expect(read('functions/auth/google/callback.js')).not.toMatch(/console\./);
  });

  it('page: good state stashes the token and returns to the saved path', async () => {
    const state = 'w.' + 'a1'.repeat(16);
    const html = await (await post({ state, id_token: 'tok' })).text();
    const ss = memoryStorage();
    ss.setItem(K.state, state); ss.setItem(K.nonce, 'raw'); ss.setItem(K.started, String(Date.now())); ss.setItem(K.ret, '/discover');
    expect(runPage(html, ss)).toBe('/discover');
    expect(JSON.parse(ss.getItem(K.pending)!)).toEqual({ state, id_token: 'tok' });
  });
  it('page: wrong state clears the attempt and reports expiry without a query string', async () => {
    const html = await (await post({ state: 'w.' + 'ff'.repeat(16), id_token: 'tok' })).text();
    const ss = memoryStorage();
    ss.setItem(K.state, 'w.' + 'a1'.repeat(16)); ss.setItem(K.nonce, 'raw'); ss.setItem(K.started, String(Date.now()));
    expect(runPage(html, ss)).toBe('/login');
    expect(JSON.parse(ss.getItem(K.pending)!)).toEqual({ error: 'google_session_expired' });
    expect(ss.getItem(K.state)).toBeNull();
    expect(ss.getItem(K.nonce)).toBeNull();
  });
  it('page: an attempt older than 10 minutes is refused', async () => {
    const state = 'w.' + 'a1'.repeat(16);
    const html = await (await post({ state, id_token: 'tok' })).text();
    const ss = memoryStorage();
    ss.setItem(K.state, state); ss.setItem(K.nonce, 'raw'); ss.setItem(K.started, String(Date.now() - 11 * 60 * 1000));
    expect(runPage(html, ss)).toBe('/login');
    expect(JSON.parse(ss.getItem(K.pending)!)).toEqual({ error: 'google_session_expired' });
  });
  it('page: a replayed POST after the attempt was used is refused', async () => {
    const state = 'w.' + 'a1'.repeat(16);
    const html = await (await post({ state, id_token: 'tok' })).text();
    const ss = memoryStorage(); // attempt keys already consumed
    expect(runPage(html, ss)).toBe('/login');
    expect(JSON.parse(ss.getItem(K.pending)!)).toEqual({ error: 'google_session_expired' });
  });
  it('page: cancel at Google clears state and nonce and keeps the cancel error', async () => {
    const state = 'w.' + 'a1'.repeat(16);
    const html = await (await post({ state, error: 'access_denied' })).text();
    const ss = memoryStorage();
    ss.setItem(K.state, state); ss.setItem(K.nonce, 'raw'); ss.setItem(K.started, String(Date.now()));
    expect(runPage(html, ss)).toBe('/login');
    expect(JSON.parse(ss.getItem(K.pending)!).error).toBe('access_denied');
    expect(ss.getItem(K.state)).toBeNull();
    expect(ss.getItem(K.nonce)).toBeNull();
    expect(ss.getItem(K.started)).toBeNull();
  });
});

describe('website service flow', () => {
  it('good path: start, callback, complete signs in once with the raw nonce', async () => {
    const a = await startAttempt('/discover');
    expect(a.state).toMatch(/^w\.[0-9a-f]{64}$/);
    expect(a.sentNonce).toBe(await sha256(a.ss.getItem(K.nonce)!));
    expect(a.ss.getItem(K.ret)).toBe('/discover');
    expect(Number(a.ss.getItem(K.started))).toBeGreaterThan(0);
    expect(h.oauthCalls.length).toBe(0);
    const tok = await fakeIdToken(a.ss.getItem(K.nonce)!);
    const html = await (await post({ state: a.state, id_token: tok })).text();
    expect(runPage(html, a.ss)).toBe('/discover');
    await a.svc.completePendingWebGoogleSignIn();
    expect(h.idTokenCalls).toEqual([{ provider: 'google', token: tok, nonce: expect.any(String) }]);
    expect(await sha256(h.idTokenCalls[0].nonce)).toBe(a.sentNonce);
    expect(a.ss._m.size).toBe(0);
    expect(a.svc.peekOAuthError()).toBeNull();
  });

  it('wrong state is refused', async () => {
    const a = await startAttempt();
    const tok = await fakeIdToken(a.ss.getItem(K.nonce)!);
    a.ss.setItem(K.pending, JSON.stringify({ state: 'w.' + 'b'.repeat(64), id_token: tok }));
    await a.svc.completePendingWebGoogleSignIn();
    expect(h.idTokenCalls.length).toBe(0);
    expect(a.svc.peekOAuthError()).toMatch(/expired/);
    expect(a.ss._m.size).toBe(0);
  });

  it('wrong nonce is refused before Supabase is called', async () => {
    const a = await startAttempt();
    const tok = await fakeIdToken('some-other-nonce');
    a.ss.setItem(K.pending, JSON.stringify({ state: a.state, id_token: tok }));
    await a.svc.completePendingWebGoogleSignIn();
    expect(h.idTokenCalls.length).toBe(0);
    expect(a.svc.peekOAuthError()).toMatch(/expired/);
  });

  it('missing nonce is refused before Supabase is called', async () => {
    const a = await startAttempt();
    const tok = await fakeIdToken(null);
    a.ss.setItem(K.pending, JSON.stringify({ state: a.state, id_token: tok }));
    await a.svc.completePendingWebGoogleSignIn();
    expect(h.idTokenCalls.length).toBe(0);
    expect(a.svc.peekOAuthError()).toMatch(/expired/);
  });

  it('expired attempt (over 10 minutes) is refused', async () => {
    const a = await startAttempt();
    const tok = await fakeIdToken(a.ss.getItem(K.nonce)!);
    a.ss.setItem(K.pending, JSON.stringify({ state: a.state, id_token: tok }));
    a.ss.setItem(K.started, String(Date.now() - 10 * 60 * 1000 - 5));
    await a.svc.completePendingWebGoogleSignIn();
    expect(h.idTokenCalls.length).toBe(0);
    expect(a.svc.peekOAuthError()).toMatch(/expired/);
  });

  it('reuse: a second completion, or the same pending response put back, cannot sign in again', async () => {
    const a = await startAttempt();
    const tok = await fakeIdToken(a.ss.getItem(K.nonce)!);
    const pending = JSON.stringify({ state: a.state, id_token: tok });
    a.ss.setItem(K.pending, pending);
    await a.svc.completePendingWebGoogleSignIn();
    await a.svc.completePendingWebGoogleSignIn();
    expect(h.idTokenCalls.length).toBe(1);
    // Replay across a reload: put the response back, but the attempt keys are gone.
    vi.resetModules();
    (globalThis as any).window.sessionStorage = a.ss;
    a.ss.setItem(K.pending, pending);
    const svc2 = await import('../services/socialAuthService');
    await svc2.completePendingWebGoogleSignIn();
    expect(h.idTokenCalls.length).toBe(1);
    expect(svc2.peekOAuthError()).toMatch(/expired/);
  });

  it('cancel at Google shows "Sign-in was cancelled." and clears everything', async () => {
    const a = await startAttempt();
    const html = await (await post({ state: a.state, error: 'access_denied' })).text();
    runPage(html, a.ss);
    await a.svc.completePendingWebGoogleSignIn();
    expect(h.idTokenCalls.length).toBe(0);
    expect(a.svc.peekOAuthError()).toBe('Sign-in was cancelled.');
    expect(a.ss._m.size).toBe(0);
  });

  it('Back from Google (bfcache restore) clears the abandoned attempt', async () => {
    const a = await startAttempt();
    expect(a.listeners.pageshow?.length).toBe(1);
    a.listeners.pageshow[0]({ persisted: true });
    expect(a.ss._m.size).toBe(0);
    // A late response for the abandoned attempt cannot complete.
    const tok = await fakeIdToken('x');
    const html = await (await post({ state: a.state, id_token: tok })).text();
    runPage(html, a.ss);
    await a.svc.completePendingWebGoogleSignIn();
    expect(h.idTokenCalls.length).toBe(0);
  });

  it('retry after cancel starts a fresh attempt with a new state and nonce', async () => {
    const a = await startAttempt();
    const firstNonce = a.ss.getItem(K.nonce);
    a.svc.clearAbandonedWebGoogleAttempt();
    (globalThis as any).window.location.assign = (u: string) => a.assigned.push(u);
    await a.svc.signInWithGoogle();
    const second = new URL(a.assigned[1]).searchParams.get('state');
    expect(second).not.toBe(a.state);
    expect(a.ss.getItem(K.nonce)).not.toBe(firstNonce);
    const tok = await fakeIdToken(a.ss.getItem(K.nonce)!);
    a.ss.setItem(K.pending, JSON.stringify({ state: second, id_token: tok }));
    await a.svc.completePendingWebGoogleSignIn();
    expect(h.idTokenCalls.length).toBe(1);
  });

  it('an old attempt that never returned is dropped on the next load', async () => {
    const a = await startAttempt();
    a.ss.setItem(K.started, String(Date.now() - 20 * 60 * 1000));
    await a.svc.completePendingWebGoogleSignIn();
    expect(a.ss._m.size).toBe(0);
  });

  it('surfaces a Supabase exchange error', async () => {
    h.idTokenError = { message: 'Nonces mismatch' };
    const a = await startAttempt();
    const tok = await fakeIdToken(a.ss.getItem(K.nonce)!);
    a.ss.setItem(K.pending, JSON.stringify({ state: a.state, id_token: tok }));
    await a.svc.completePendingWebGoogleSignIn();
    expect(a.svc.peekOAuthError()).toBe('Nonces mismatch');
  });

  it('localhost and previews keep Supabase browser OAuth', async () => {
    const { assigned } = setupWindow('http://localhost:8081');
    const svc = await import('../services/socialAuthService');
    await svc.signInWithGoogle();
    expect(assigned.length).toBe(0);
    expect(h.oauthCalls[0]?.provider).toBe('google');
  });
});

describe('native stays on the current Supabase sign-in', () => {
  for (const os of ['ios', 'android']) {
    it(os + ': Google uses Supabase browser OAuth and never the rhomeapp.io flow', async () => {
      h.platform.OS = os;
      const ss = memoryStorage();
      (globalThis as any).window = undefined;
      const svc = await import('../services/socialAuthService');
      const r = await svc.signInWithGoogle();
      expect(r).toEqual({ success: false }); // mocked browser cancels
      expect(h.oauthCalls[0]?.provider).toBe('google');
      expect(ss._m.size).toBe(0);
      await svc.completePendingWebGoogleSignIn();
      expect(h.idTokenCalls.length).toBe(0);
    });
  }
  it('source: no native Google code, no AsyncStorage, no rhome:// Google return', () => {
    const svc = read('services/socialAuthService.ts');
    expect(svc).not.toMatch(/signInWithGoogleNative|NATIVE_PENDING|GOOGLE_NATIVE_RETURN_URL|AsyncStorage/);
    expect(read('functions/auth/google/callback.js')).not.toMatch(/rhome:\/\//);
    expect(svc).toMatch(/export const signInWithFacebook = \(\): Promise<SocialResult> => signInWithBrowserOAuth\('facebook'\)/);
    expect(svc).toMatch(/AppleAuthentication\.signInAsync/);
  });
  it('AuthContext finishes a pending web Google sign-in before its first getSession, web only', () => {
    const ctx = read('contexts/AuthContext.tsx');
    const load = ctx.indexOf('const loadUser = async');
    const complete = ctx.indexOf('await completePendingWebGoogleSignIn()', load);
    const get = ctx.indexOf('supabase.auth.getSession()', load);
    expect(complete).toBeGreaterThan(load);
    expect(complete).toBeLessThan(get);
    expect(ctx.slice(complete - 120, complete)).toMatch(/Platform\.OS === 'web'/);
  });
  it('routes the callback through Pages Functions and contains no Google key or secret', () => {
    const routes = JSON.parse(read('public/_routes.json'));
    expect(routes.include).toContain('/auth/google/callback');
    for (const f of ['services/socialAuthService.ts', 'lib/socialAuthConfig.ts', 'functions/auth/google/callback.js']) {
      expect(read(f)).not.toMatch(/AIza/);
      expect(read(f)).not.toMatch(/GOCSPX/);
    }
  });
});

describe('callback Function security headers', () => {
  const hsts = () => {
    const m = read('public/_headers').match(/^\s*Strict-Transport-Security:\s*(.+)$/m);
    expect(m).not.toBeNull();
    return m![1].trim();
  };
  const state = 'w.' + 'a1'.repeat(16);
  const request = (method: string, body?: BodyInit, type = 'application/x-www-form-urlencoded') =>
    new Request(CB, { method, ...(body !== undefined ? { headers: { 'content-type': type }, body } : {}) });

  const cases: Array<[string, number, () => Promise<Response>]> = [
    ['successful POST page', 200, () => callback.onRequest( { request: request('POST', new URLSearchParams({ state, id_token: 'made-up' }).toString()) })],
    ['cancelled POST page', 200, () => callback.onRequest({ request: request('POST', new URLSearchParams({ state, error: 'access_denied' }).toString()) })],
    ['multipart POST page', 200, () => {
      const f = new FormData(); f.set('state', state); f.set('id_token', 'made-up');
      return callback.onRequest({ request: new Request(CB, { method: 'POST', body: f }) });
    }],
    ['native state redirect', 303, () => callback.onRequest({ request: request('POST', 'state=n.' + 'b'.repeat(32)) })],
    ['missing state redirect', 303, () => callback.onRequest({ request: request('POST', '') })],
    ['malformed POST redirect', 303, () => callback.onRequest({ request: request('POST', 'bad', 'multipart/form-data; boundary=x') })],
    ['oversized POST redirect', 303, () => callback.onRequest({ request: request('POST', 'x'.repeat(17 * 1024)) })],
    ['GET redirect', 303, () => callback.onRequest({ request: request('GET') })],
    ['HEAD redirect', 303, () => callback.onRequest({ request: request('HEAD') })],
    ['OPTIONS method not allowed', 405, () => callback.onRequest({ request: request('OPTIONS') })],
    ['PUT method not allowed', 405, () => callback.onRequest({ request: request('PUT') })],
    ['direct POST export', 200, () => post({ state, id_token: 'made-up' })],
    ['direct POST redirect export', 303, () => post({ state: 'unknown' })],
    ['direct GET export', 303, () => callback.onRequestGet()],
    ['direct HEAD export', 303, () => callback.onRequestHead()],
  ];
  for (const [name, status, call] of cases) {
    it(name + ' sends X-Frame-Options and the site HSTS header', async () => {
      const res = await call();
      expect(res.status).toBe(status);
      expect(res.headers.get('x-frame-options')).toBe('DENY');
      expect(res.headers.get('strict-transport-security')).toBe(hsts());
      if (status === 303) expect(res.headers.get('location')).toBe('/login');
    });
  }
});
