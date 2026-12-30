import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  googleWebClientId, GOOGLE_WEB_CLIENT_ID_FALLBACK, isRhomeWebOrigin, makeGoogleState, googleStateSurface,
  buildGoogleAuthUrl, sanitizeReturnPath, parseGoogleNativeReturn, friendlyGoogleError, sha256HexWeb,
  GOOGLE_RHOME_REDIRECT_URI, GOOGLE_SESSION_EXPIRED_MESSAGE,
} from '../lib/socialAuthConfig';
import * as callback from '../functions/auth/google/callback.js';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const W = 'w.' + 'a1'.repeat(16);
const N = 'n.' + 'b2'.repeat(16);
const CB = 'https://rhomeapp.io/auth/google/callback';

function post(fields: Record<string, string>, type = 'application/x-www-form-urlencoded') {
  const body = new URLSearchParams(fields).toString();
  return callback.onRequestPost({ request: new Request(CB, { method: 'POST', headers: { 'content-type': type }, body }) });
}

function inlineScript(html: string): string {
  const m = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  expect(m.length).toBe(1);
  return m[0][1];
}

function runPage(html: string, store: Record<string, string>) {
  const data: Record<string, string> = { ...store };
  const sessionStorage = {
    getItem: (k: string) => (k in data ? data[k] : null),
    setItem: (k: string, v: string) => { data[k] = String(v); },
    removeItem: (k: string) => { delete data[k]; },
  };
  let replaced: string | null = null;
  const ctx = { window: { sessionStorage, location: { replace: (p: string) => { replaced = p; } } }, JSON };
  vm.runInNewContext(inlineScript(html), ctx);
  return { replaced, store: data };
}

function expectSecurityHeaders(res: Response) {
  expect(res.headers.get('cache-control')).toBe('no-store');
  expect(res.headers.get('referrer-policy')).toBe('no-referrer');
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
}

describe('Google client ID + URL building', () => {
  it('falls back to the public web client ID when the env var is unset', () => {
    expect(GOOGLE_WEB_CLIENT_ID_FALLBACK).toBe('646977168344-pg6c04lad1o6oqi27gtno0m8s31jjrtq.apps.googleusercontent.com');
    expect(googleWebClientId(undefined)).toBe(GOOGLE_WEB_CLIENT_ID_FALLBACK);
    expect(googleWebClientId('  ')).toBe(GOOGLE_WEB_CLIENT_ID_FALLBACK);
    expect(googleWebClientId('other.apps.googleusercontent.com')).toBe('other.apps.googleusercontent.com');
    expect(read('services/socialAuthService.ts')).toMatch(/googleWebClientId\(process\.env\.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID\)/);
  });
  it('builds the Google authorization URL with the rhomeapp.io redirect and form_post id_token', () => {
    const u = new URL(buildGoogleAuthUrl({ clientId: 'cid', state: W, hashedNonce: 'abc' }));
    expect(u.origin + u.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(u.searchParams)).toEqual({
      client_id: 'cid', redirect_uri: 'https://rhomeapp.io/auth/google/callback', response_type: 'id_token',
      response_mode: 'form_post', scope: 'openid email profile', nonce: 'abc', state: W, prompt: 'select_account',
    });
    expect(GOOGLE_RHOME_REDIRECT_URI).toBe('https://rhomeapp.io/auth/google/callback');
  });
  it('uses the branded flow only on the rhomeapp.io origins', () => {
    expect(isRhomeWebOrigin('https://rhomeapp.io')).toBe(true);
    expect(isRhomeWebOrigin('https://www.rhomeapp.io')).toBe(true);
    for (const o of ['http://localhost:8081', 'https://rhome-web-preview.pages.dev', 'http://rhomeapp.io', 'https://rhomeapp.io.evil.com', 'https://evilrhomeapp.io', '', null]) {
      expect(isRhomeWebOrigin(o as any)).toBe(false);
    }
  });
  it('validates state prefixes and shape', () => {
    expect(googleStateSurface(makeGoogleState('w', 'c'.repeat(32)))).toBe('w');
    expect(googleStateSurface(makeGoogleState('n', 'c'.repeat(32)))).toBe('n');
    for (const s of ['x.' + 'c'.repeat(32), 'w.short', 'w.' + 'c'.repeat(200), 'n.<script>', '', null]) expect(googleStateSurface(s as any)).toBeNull();
  });
  it('hashes the nonce as lower-case hex SHA-256 (matches Google/Supabase expectation)', async () => {
    expect(await sha256HexWeb('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('return path + native return parsing', () => {
  it('only allows same-origin paths', () => {
    expect(sanitizeReturnPath('/discover?x=1')).toBe('/discover?x=1');
    for (const bad of ['//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', '', null, '/a\\b', '/\u0001', '/auth/google/callback']) {
      expect(sanitizeReturnPath(bad)).toBe('/');
    }
  });
  it('reads id_token, state and errors from the fixed native deep link', () => {
    expect(parseGoogleNativeReturn('rhome://auth/google/callback?id_token=tok&state=' + N)).toMatchObject({ idToken: 'tok', state: N, error: null });
    expect(parseGoogleNativeReturn('rhome://auth/google/callback?error=access_denied&state=' + N)).toMatchObject({ error: 'access_denied', idToken: null });
    expect(parseGoogleNativeReturn('::::')).toEqual({ idToken: null, state: null, error: null, errorDescription: null });
  });
  it('maps Google errors to friendly text', () => {
    expect(friendlyGoogleError('access_denied')).toBe('Sign-in was cancelled.');
    expect(friendlyGoogleError('google_session_expired')).toBe(GOOGLE_SESSION_EXPIRED_MESSAGE);
  });
});

describe('Pages Function /auth/google/callback', () => {
  it('is routed to the Function and keeps existing routes', () => {
    const routes = JSON.parse(read('public/_routes.json'));
    expect(routes.include).toContain('/_expo/static/*');
    expect(routes.include).toContain('/auth/google/callback');
    expect(routes.include).toContain('/privacy');
    expect(routes.include).toContain('/privacy/');
    expect(routes.include).toContain('/terms');
    expect(routes.include).toContain('/terms/');
  });
  it('GET redirects to /login with security headers', async () => {
    const res = await callback.onRequestGet();
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('/login');
    expectSecurityHeaders(res);
  });
  it('native: 303 to the FIXED rhome:// deep link with id_token + state', async () => {
    const res = await post({ state: N, id_token: 'id.tok.en' });
    expect(res.status).toBe(303);
    const loc = res.headers.get('location')!;
    expect(loc.split('?')[0]).toBe('rhome://auth/google/callback');
    const q = new URLSearchParams(loc.split('?')[1]);
    expect(q.get('id_token')).toBe('id.tok.en');
    expect(q.get('state')).toBe(N);
    expectSecurityHeaders(res);
  });
  it('native: forwards Google errors, and never derives the redirect from state', async () => {
    const res = await post({ state: N, error: 'access_denied', error_description: 'The user cancelled' });
    const loc = res.headers.get('location')!;
    expect(loc.startsWith('rhome://auth/google/callback?')).toBe(true);
    expect(new URLSearchParams(loc.split('?')[1]).get('error')).toBe('access_denied');
    for (const evil of ['n.https://evil.com/' + 'a'.repeat(10), 'n.//evil.com' + 'a'.repeat(16), 'n.' + 'a'.repeat(15) + '/x', 'n.evil:' + 'a'.repeat(16)]) {
      const r = await post({ state: evil, id_token: 'tok' });
      const l = r.headers.get('location') || '';
      expect(l.startsWith('rhome://auth/google/callback') || l.startsWith('/login')).toBe(true);
      expect(l).not.toContain('evil');
    }
  });
  it('web: returns the HTML hand-off page that stores the token and returns to the saved path', async () => {
    const res = await post({ state: W, id_token: 'id.tok.en' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expectSecurityHeaders(res);
    const html = await res.text();
    expect(html).not.toContain('supabase');
    expect(html).not.toMatch(/apikey|anon/i);
    const out = runPage(html, { rhome_google_oauth_state: W, rhome_google_oauth_nonce: 'raw', rhome_google_oauth_return: '/discover' });
    expect(out.replaced).toBe('/discover');
    expect(JSON.parse(out.store.rhome_google_oauth_pending)).toEqual({ state: W, id_token: 'id.tok.en' });
    expect(out.store.rhome_google_oauth_nonce).toBe('raw');
  });
  it('web: sanitizes the stored return path', async () => {
    const html = await (await post({ state: W, id_token: 'tok' })).text();
    for (const bad of ['//evil.com', '/\\evil.com', 'https://evil.com', '/auth/google/callback']) {
      const out = runPage(html, { rhome_google_oauth_state: W, rhome_google_oauth_nonce: 'raw', rhome_google_oauth_return: bad });
      expect(out.replaced).toBe('/');
    }
    expect(runPage(html, { rhome_google_oauth_state: W, rhome_google_oauth_nonce: 'raw' }).replaced).toBe('/');
  });
  it('web: state mismatch, missing state or missing nonce -> /login?error=google_session_expired and clears storage', async () => {
    const html = await (await post({ state: W, id_token: 'tok' })).text();
    const cases: Record<string, string>[] = [
      { rhome_google_oauth_state: 'w.' + 'f'.repeat(32), rhome_google_oauth_nonce: 'raw' },
      { rhome_google_oauth_nonce: 'raw' },
      { rhome_google_oauth_state: W },
      {},
    ];
    for (const c of cases) {
      const out = runPage(html, { ...c, rhome_google_oauth_return: '/x' });
      expect(out.replaced).toBe('/login?error=google_session_expired');
      expect(out.store.rhome_google_oauth_pending).toBeUndefined();
      expect(out.store.rhome_google_oauth_state).toBeUndefined();
    }
  });
  it('web: Google error is stashed for the app and sent to /login', async () => {
    const html = await (await post({ state: W, error: 'access_denied', error_description: 'nope' })).text();
    const out = runPage(html, { rhome_google_oauth_state: W, rhome_google_oauth_nonce: 'raw' });
    expect(out.replaced).toBe('/login');
    expect(JSON.parse(out.store.rhome_google_oauth_pending)).toMatchObject({ state: W, error: 'access_denied' });
  });
  it('escapes <, >, & and script-closing payloads (no XSS)', async () => {
    const payload = '<\/script><script>alert(1)<\/script><!--<img src=x onerror=alert(2)>&\u2028';
    const res = await post({ state: W, id_token: payload });
    const html = await res.text();
    expect(html).not.toContain('<\/script><script>alert(1)');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('\u2028');
    const out = runPage(html, { rhome_google_oauth_state: W, rhome_google_oauth_nonce: 'raw' });
    expect(JSON.parse(out.store.rhome_google_oauth_pending).id_token).toBe(payload);
    const errHtml = await (await post({ state: W, error: 'x', error_description: '<\/script><b>' })).text();
    expect(errHtml).not.toContain('<\/script><b>');
    expect(callback.safeJsonForScript({ a: '<' })).toBe('{"a":"\\u003c"}');
  });
  it('unknown state or bad body goes to /login; unsupported methods get 405', async () => {
    expect((await post({ state: 'zzz', id_token: 'tok' })).headers.get('location')).toBe('/login?error=google_session_expired');
    expect((await post({ id_token: 'tok' })).headers.get('location')).toBe('/login?error=google_session_expired');
    expect((await post({ state: W }, 'application/json')).headers.get('location')).toBe('/login?error=google_session_expired');
    const res = await callback.onRequest({ request: new Request(CB, { method: 'PUT' }) });
    expect(res.status).toBe(405);
  });
  it('never logs request contents', () => {
    expect(read('functions/auth/google/callback.js')).not.toMatch(/console\./);
  });
});

describe('client wiring (source checks)', () => {
  const svc = read('services/socialAuthService.ts');
  it('web completion exchanges the id_token with the app Supabase client and clears storage', () => {
    expect(svc).toMatch(/export function completePendingWebGoogleSignIn/);
    expect(svc).toMatch(/signInWithIdToken\(\{ provider: 'google', token: pending\.id_token, nonce: rawNonce \}\)/);
    expect(svc).toMatch(/signInWithBrowserOAuth\('google'\)/);
  });
  it('native uses the auth session with the fixed rhome:// return and verifies state', () => {
    expect(svc).toMatch(/WebBrowser\.openAuthSessionAsync\(\s*buildGoogleAuthUrl\([^)]*\),\s*GOOGLE_NATIVE_RETURN_URL,?\s*\)/);
    expect(svc).toMatch(/cb\.state !== pending\.state/);
    expect(svc).toMatch(/signInWithIdToken\(\{ provider: 'google', token: cb\.idToken, nonce: pending\.rawNonce \}\)/);
  });
  it('leaves Apple and Facebook on their existing flows', () => {
    expect(svc).toMatch(/export const signInWithFacebook = \(\): Promise<SocialResult> => signInWithBrowserOAuth\('facebook'\)/);
    expect(svc).toMatch(/AppleAuthentication\.signInAsync/);
  });
  it('AuthContext finishes a pending web Google sign-in before its first getSession', () => {
    const ctx = read('contexts/AuthContext.tsx');
    const load = ctx.indexOf('const loadUser = async');
    const complete = ctx.indexOf('await completePendingWebGoogleSignIn()', load);
    const get = ctx.indexOf('supabase.auth.getSession()', load);
    expect(complete).toBeGreaterThan(load);
    expect(complete).toBeLessThan(get);
  });
  it('contains no Google API key or client secret', () => {
    for (const f of ['services/socialAuthService.ts', 'lib/socialAuthConfig.ts', 'functions/auth/google/callback.js']) {
      expect(read(f)).not.toMatch(/AIza/);
      expect(read(f)).not.toMatch(/GOCSPX/);
    }
  });
});
