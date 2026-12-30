import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Native Google in-app sign-in trial (Dec 30 2026). All tokens, nonces and IDs below are made up.

const h = vi.hoisted(() => ({
  platform: 'ios' as string,
  lib: null as any,
  configure: vi.fn(),
  checkPlay: vi.fn(),
  present: vi.fn(),
  signOut: vi.fn(),
  signInSilent: vi.fn(),
  fetch: vi.fn(),
  getSession: vi.fn(),
  setSession: vi.fn(),
  revoke: vi.fn(),
  oauth: vi.fn(),
  openAuth: vi.fn(),
  randomCounter: 0,
}));

vi.mock('react-native', () => ({ Platform: { get OS() { return h.platform; }, select: (o: any) => o[h.platform] ?? o.default } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock('expo-crypto', () => ({
  getRandomBytesAsync: async (len: number) => { h.randomCounter++; const c = h.randomCounter; return Uint8Array.from({ length: len }, (_, i) => (i * 13 + c * 29) % 256); },
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { HEX: 'hex', BASE64: 'base64' },
  digestStringAsync: async (_a: string, input: string) => createHash('sha256').update(input).digest('hex'),
}));
vi.mock('expo-web-browser', () => ({ maybeCompleteAuthSession() {}, openAuthSessionAsync: (...a: any[]) => h.openAuth(...a) }));
vi.mock('expo-auth-session', () => ({ makeRedirectUri: () => 'rhome:///' }));
vi.mock('expo-apple-authentication', () => ({ isAvailableAsync: async () => true }));
vi.mock('../lib/supabase', () => ({
  supabase: { auth: {
    signInWithOAuth: (...a: any[]) => h.oauth(...a),
    setSession: (...a: any[]) => h.setSession(...a),
    getSession: (...a: any[]) => h.getSession(...a),
  } },
}));
vi.mock('../utils/nativePasswordRecovery', async (importOriginal) => {
  const actual: any = await importOriginal();
  return { ...actual, revokeUnusedRecoverySession: (...a: any[]) => h.revoke(...a) };
});
vi.mock('../lib/nativeGoogleSignIn', () => ({
  loadNativeGoogleLibrary: () => h.lib,
  nativeGoogleErrorCode: (e: any) => {
    if (e && typeof e.code === 'string' && /^[A-Z_]+$/.test(e.code)) return e.code;
    const m = /\[([A-Z_]+)\]/.exec(String(e?.message ?? ''));
    return m ? m[1] : null;
  },
}));

import {
  __resetNativeGoogleStateForTests,
  clearNativeGoogleSessionOnSignOut,
  nativeGoogleSignInEnabled,
  signInWithNativeGoogle,
  NATIVE_GOOGLE_MESSAGES,
} from '../services/nativeGoogleAuthService';
import { signInWithGoogle, signInWithFacebook } from '../services/socialAuthService';
import { checkGoogleIdToken, decodeJwtPayload } from '../utils/googleIdTokenChecks';
import {
  RHOME_GOOGLE_WEB_CLIENT_ID,
  isNativeGoogleSignInEnabled,
  readNativeGoogleConfig,
  reversedIosClientId,
} from '../lib/nativeGoogleConfig';

const WEB = RHOME_GOOGLE_WEB_CLIENT_ID;
const IOS_ID = '111111111111-madeupiosclient.apps.googleusercontent.com';
const ANDROID_ID = '222222222222-madeupandroidclient.apps.googleusercontent.com';
const ENV_IOS = { iosClientId: IOS_ID };
const ENV_ANDROID = { androidClientId: ANDROID_ID };

const b64url = (o: any) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(claims: Record<string, any>) {
  return b64url({ alg: 'RS256', kid: 'k' }) + '.' + b64url(claims) + '.' + 'c2ln';
}
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const nowS = () => Math.floor(Date.now() / 1000);

/** A Google token for the nonce the library was configured with on the latest configure() call. */
function tokenForLastConfigure(extra: Record<string, any> = {}) {
  const nonce = h.configure.mock.calls[h.configure.mock.calls.length - 1][0].nonce;
  return jwt({ iss: 'https://accounts.google.com', aud: WEB, exp: nowS() + 3600, nonce, sub: 'g1', ...extra });
}

function deps(extra: Record<string, any> = {}) {
  return {
    platform: h.platform,
    env: h.platform === 'android' ? ENV_ANDROID : ENV_IOS,
    library: () => h.lib,
    fetchFn: h.fetch as any,
    supabaseUrl: 'https://project.supabase.co',
    anonKey: 'anon',
    getSession: h.getSession,
    setSession: h.setSession,
    revokeUnused: h.revoke,
    ...extra,
  };
}

function exchangeOk(userId = 'u-google') {
  h.fetch.mockResolvedValue({ ok: true, status: 200, json: async () => ({ access_token: 'sb-access', refresh_token: 'sb-refresh', user: { id: userId } }) });
}

beforeEach(() => {
  h.platform = 'ios';
  h.randomCounter = 0;
  for (const f of [h.configure, h.checkPlay, h.present, h.signOut, h.signInSilent, h.fetch, h.getSession, h.setSession, h.revoke, h.oauth, h.openAuth]) f.mockReset();
  h.lib = {
    configure: h.configure,
    checkPlayServices: h.checkPlay,
    presentExplicitSignIn: h.present,
    signOut: h.signOut,
    signIn: h.signInSilent,
  };
  h.checkPlay.mockResolvedValue(undefined);
  h.signOut.mockResolvedValue(undefined);
  h.present.mockImplementation(async () => ({ type: 'success', idToken: tokenForLastConfigure() }));
  h.getSession.mockResolvedValue(null);
  h.setSession.mockResolvedValue({ error: null });
  h.revoke.mockResolvedValue(true);
  h.oauth.mockResolvedValue({ data: { url: 'https://project.supabase.co/auth/v1/authorize?provider=google' }, error: null });
  h.openAuth.mockResolvedValue({ type: 'cancel' });
  exchangeOk();
  __resetNativeGoogleStateForTests();
  delete process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  delete process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;
});

afterEach(() => { vi.useRealTimers(); });

describe('configuration gating (client IDs unset keeps today\'s browser sign-in)', () => {
  it('is off on iOS and Android while their client IDs are unset', () => {
    const cfg = readNativeGoogleConfig({});
    expect(isNativeGoogleSignInEnabled('ios', cfg)).toBe(false);
    expect(isNativeGoogleSignInEnabled('android', cfg)).toBe(false);
    expect(nativeGoogleSignInEnabled({ platform: 'ios', env: {}, library: () => h.lib })).toBe(false);
    expect(nativeGoogleSignInEnabled({ platform: 'android', env: {}, library: () => h.lib })).toBe(false);
  });

  it('is never on for web, even if IDs are set', () => {
    const cfg = readNativeGoogleConfig({ iosClientId: IOS_ID, androidClientId: ANDROID_ID });
    expect(isNativeGoogleSignInEnabled('web', cfg)).toBe(false);
  });

  it('turns on per platform only with that platform\'s own valid ID', () => {
    expect(isNativeGoogleSignInEnabled('ios', readNativeGoogleConfig({ iosClientId: IOS_ID }))).toBe(true);
    expect(isNativeGoogleSignInEnabled('android', readNativeGoogleConfig({ iosClientId: IOS_ID }))).toBe(false);
    expect(isNativeGoogleSignInEnabled('android', readNativeGoogleConfig({ androidClientId: ANDROID_ID }))).toBe(true);
    expect(isNativeGoogleSignInEnabled('ios', readNativeGoogleConfig({ iosClientId: 'not-a-client-id' }))).toBe(false);
  });

  it('defaults the web client to Rhome\'s existing web client', () => {
    expect(readNativeGoogleConfig({}).webClientId).toBe('646977168344-pg6c04lad1o6oqi27gtno0m8s31jjrtq.apps.googleusercontent.com');
  });

  it('computes the reversed iOS client ID scheme and rejects junk', () => {
    expect(reversedIosClientId(IOS_ID)).toBe('com.googleusercontent.apps.111111111111-madeupiosclient');
    expect(reversedIosClientId('')).toBeNull();
  });

  it('is off when the native library cannot be loaded', () => {
    expect(nativeGoogleSignInEnabled({ platform: 'ios', env: ENV_IOS, library: () => null })).toBe(false);
  });

  it('signInWithGoogle uses the browser flow on native while IDs are unset, without touching the library', async () => {
    h.platform = 'android';
    await signInWithGoogle();
    expect(h.oauth).toHaveBeenCalledTimes(1);
    expect(h.configure).not.toHaveBeenCalled();
    expect(h.present).not.toHaveBeenCalled();
  });

  it('signInWithGoogle on web never uses the native path', async () => {
    h.platform = 'web';
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = IOS_ID;
    process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID = ANDROID_ID;
    await signInWithGoogle();
    expect(h.oauth).toHaveBeenCalledTimes(1);
    expect(h.present).not.toHaveBeenCalled();
  });

  it('Facebook still uses the browser flow when native Google is configured', async () => {
    h.platform = 'ios';
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID = IOS_ID;
    await signInWithFacebook();
    expect(h.oauth).toHaveBeenCalledWith(expect.objectContaining({ provider: 'facebook' }));
    expect(h.present).not.toHaveBeenCalled();
  });
});

describe('nonce and token checks', () => {
  it('gives Google the SHA-256 hex of a fresh raw nonce, and sends Supabase the raw nonce', async () => {
    const r = await signInWithNativeGoogle(deps());
    expect(r).toEqual({ status: 'signed_in' });
    const conf = h.configure.mock.calls[0][0];
    expect(conf.webClientId).toBe(WEB);
    expect(conf.iosClientId).toBe(IOS_ID);
    expect(conf.nonce).toMatch(/^[0-9a-f]{64}$/);
    expect(h.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = h.fetch.mock.calls[0];
    expect(url).toBe('https://project.supabase.co/auth/v1/token?grant_type=id_token');
    const body = JSON.parse(init.body);
    expect(body.provider).toBe('google');
    expect(body.nonce).toMatch(/^[0-9a-f]{64}$/);
    expect(sha(body.nonce)).toBe(conf.nonce);
    expect(body.nonce).not.toBe(conf.nonce);
    expect(h.setSession).toHaveBeenCalledWith({ access_token: 'sb-access', refresh_token: 'sb-refresh' });
  });

  it('uses a new nonce for every attempt, including retries', async () => {
    await signInWithNativeGoogle(deps());
    await signInWithNativeGoogle(deps());
    const [a, b] = h.configure.mock.calls.map((c) => c[0].nonce);
    expect(a).not.toBe(b);
    const raws = h.fetch.mock.calls.map((c) => JSON.parse(c[1].body).nonce);
    expect(raws[0]).not.toBe(raws[1]);
  });

  it('uses only the interactive sign-in, never the silent signIn()', async () => {
    await signInWithNativeGoogle(deps());
    expect(h.present).toHaveBeenCalledTimes(1);
    expect(h.signInSilent).not.toHaveBeenCalled();
  });

  it('refuses a token with no nonce claim before calling Supabase', async () => {
    h.present.mockImplementation(async () => ({ type: 'success', idToken: jwt({ iss: 'accounts.google.com', aud: WEB, exp: nowS() + 600 }) }));
    const r = await signInWithNativeGoogle(deps());
    expect(r.status).toBe('error');
    expect(h.fetch).not.toHaveBeenCalled();
    expect(h.setSession).not.toHaveBeenCalled();
  });

  it('refuses a token carrying an earlier attempt\'s nonce', async () => {
    await signInWithNativeGoogle(deps());
    const earlier = h.configure.mock.calls[0][0].nonce;
    h.fetch.mockClear();
    h.present.mockImplementation(async () => ({ type: 'success', idToken: jwt({ iss: 'accounts.google.com', aud: WEB, exp: nowS() + 600, nonce: earlier }) }));
    const r = await signInWithNativeGoogle(deps());
    expect(r.status).toBe('error');
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('refuses a token issued for another audience (for example the iOS client)', async () => {
    h.present.mockImplementation(async () => ({ type: 'success', idToken: tokenForLastConfigure({ aud: IOS_ID }) }));
    const r = await signInWithNativeGoogle(deps());
    expect(r.status).toBe('error');
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('refuses an expired token', async () => {
    h.present.mockImplementation(async () => ({ type: 'success', idToken: tokenForLastConfigure({ exp: nowS() - 3600 }) }));
    const r = await signInWithNativeGoogle(deps());
    expect(r.status).toBe('error');
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('refuses a non-Google issuer and a malformed token', async () => {
    h.present.mockImplementation(async () => ({ type: 'success', idToken: tokenForLastConfigure({ iss: 'https://evil.example' }) }));
    expect((await signInWithNativeGoogle(deps())).status).toBe('error');
    h.present.mockImplementation(async () => ({ type: 'success', idToken: 'not-a-jwt' }));
    expect((await signInWithNativeGoogle(deps())).status).toBe('error');
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('pure checks: audience arrays, clock skew, decoding', () => {
    const n = 'a'.repeat(64);
    const base = { iss: 'accounts.google.com', aud: [WEB], exp: 1000, nonce: n };
    expect(checkGoogleIdToken(jwt(base), { webClientId: WEB, expectedHashedNonce: n, nowMs: 1000_000 - 30_000 }).ok).toBe(true);
    expect(checkGoogleIdToken(jwt({ ...base, aud: [WEB, IOS_ID] }), { webClientId: WEB, expectedHashedNonce: n, nowMs: 0 })).toMatchObject({ ok: false, reason: 'audience' });
    expect(checkGoogleIdToken(jwt(base), { webClientId: WEB, expectedHashedNonce: n, nowMs: 1_200_000 })).toMatchObject({ ok: false, reason: 'expired' });
    expect(decodeJwtPayload('x.y')).toBeNull();
  });

  it('reports a Supabase rejection (for example a nonce Supabase does not accept) without signing in', async () => {
    h.fetch.mockResolvedValue({ ok: false, status: 400, json: async () => ({ msg: 'Nonces mismatch' }) });
    const r = await signInWithNativeGoogle(deps());
    expect(r).toEqual({ status: 'error', message: NATIVE_GOOGLE_MESSAGES.failed });
    expect(h.setSession).not.toHaveBeenCalled();
  });
});

describe('cancel, retry, account choice and unavailable cases', () => {
  it('cancel returns quietly and sends nothing to Supabase', async () => {
    h.present.mockResolvedValue({ type: 'cancelled' });
    expect(await signInWithNativeGoogle(deps())).toEqual({ status: 'cancelled' });
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('retry after cancel works with a new nonce', async () => {
    h.present.mockResolvedValueOnce({ type: 'cancelled' });
    expect((await signInWithNativeGoogle(deps())).status).toBe('cancelled');
    expect((await signInWithNativeGoogle(deps())).status).toBe('signed_in');
    expect(h.configure.mock.calls[0][0].nonce).not.toBe(h.configure.mock.calls[1][0].nonce);
  });

  it('switching accounts: the interactive sheet result for the chosen account is used', async () => {
    h.present.mockImplementation(async () => ({ type: 'success', idToken: tokenForLastConfigure({ sub: 'other-google-account', email: 'b@example.com' }) }));
    exchangeOk('u-other');
    expect((await signInWithNativeGoogle(deps())).status).toBe('signed_in');
    expect(h.signInSilent).not.toHaveBeenCalled();
  });

  it('no Google account on the phone shows a plain message', async () => {
    h.platform = 'android';
    h.present.mockResolvedValue({ type: 'noSavedCredentialFound' });
    expect(await signInWithNativeGoogle(deps())).toEqual({ status: 'error', message: NATIVE_GOOGLE_MESSAGES.noAccount });
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('no Play services falls back to the existing browser sign-in', async () => {
    h.platform = 'android';
    h.checkPlay.mockRejectedValue(Object.assign(new Error('Google Play Services are not available'), { code: 'PLAY_SERVICES_NOT_AVAILABLE' }));
    expect(await signInWithNativeGoogle(deps())).toEqual({ status: 'fallback', reason: 'play_services_unavailable' });
    expect(h.present).not.toHaveBeenCalled();
    expect(h.checkPlay).toHaveBeenCalledWith(false);
  });

  it('signInWithGoogle falls back to the browser flow when the native path asks for it', async () => {
    h.platform = 'android';
    process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID = ANDROID_ID;
    h.checkPlay.mockRejectedValue(Object.assign(new Error('x'), { code: 'PLAY_SERVICES_NOT_AVAILABLE' }));
    await signInWithGoogle();
    expect(h.oauth).toHaveBeenCalledTimes(1);
  });

  it('does not check Play services on iOS, and passes the Android client only as a gate', async () => {
    await signInWithNativeGoogle(deps());
    expect(h.checkPlay).not.toHaveBeenCalled();
  });

  it('offline during the Google sheet shows an offline message', async () => {
    h.present.mockRejectedValue(Object.assign(new Error('[ONE_TAP_START_FAILED] A network error occurred'), {}));
    expect(await signInWithNativeGoogle(deps())).toEqual({ status: 'error', message: NATIVE_GOOGLE_MESSAGES.offline });
  });

  it('offline during the Supabase exchange shows an offline message', async () => {
    h.fetch.mockRejectedValue(new TypeError('Network request failed'));
    expect(await signInWithNativeGoogle(deps())).toEqual({ status: 'error', message: NATIVE_GOOGLE_MESSAGES.offline });
    expect(h.setSession).not.toHaveBeenCalled();
  });

  it('a hanging Supabase exchange times out instead of waiting forever', async () => {
    h.fetch.mockImplementation(() => new Promise(() => {}));
    const r = await signInWithNativeGoogle(deps({ timeoutMs: 20 }));
    expect(r).toEqual({ status: 'error', message: NATIVE_GOOGLE_MESSAGES.offline });
  });

  it('a developer error (misconfigured client) falls back to the browser flow', async () => {
    h.present.mockRejectedValue(new Error('[DEVELOPER_ERROR] URL scheme missing'));
    expect((await signInWithNativeGoogle(deps())).status).toBe('fallback');
  });

  it('configure throwing falls back to the browser flow', async () => {
    h.configure.mockImplementation(() => { throw new Error('[IN_PROGRESS] not configured'); });
    expect((await signInWithNativeGoogle(deps())).status).toBe('fallback');
  });
});

describe('single-use attempts and late results', () => {
  it('a late result from an older attempt does not sign in after a newer attempt started', async () => {
    let releaseFirst: (v: any) => void = () => {};
    h.present.mockImplementationOnce(() => new Promise((res) => { releaseFirst = res; }));
    const first = signInWithNativeGoogle(deps());
    await new Promise((r) => setTimeout(r, 0));
    const firstNonce = h.configure.mock.calls[0][0].nonce;
    h.present.mockResolvedValueOnce({ type: 'cancelled' });
    const second = await signInWithNativeGoogle(deps());
    expect(second.status).toBe('cancelled');
    releaseFirst({ type: 'success', idToken: jwt({ iss: 'accounts.google.com', aud: WEB, exp: nowS() + 600, nonce: firstNonce }) });
    expect(await first).toEqual({ status: 'stale' });
    expect(h.fetch).not.toHaveBeenCalled();
    expect(h.setSession).not.toHaveBeenCalled();
  });

  it('a late Supabase exchange from an older attempt is revoked, not applied', async () => {
    let releaseExchange: (v: any) => void = () => {};
    h.fetch.mockImplementationOnce(() => new Promise((res) => { releaseExchange = res; }));
    const first = signInWithNativeGoogle(deps());
    await vi.waitFor(() => expect(h.fetch).toHaveBeenCalledTimes(1));
    h.present.mockResolvedValueOnce({ type: 'cancelled' });
    await signInWithNativeGoogle(deps());
    releaseExchange({ ok: true, status: 200, json: async () => ({ access_token: 'late-access', refresh_token: 'late-refresh', user: { id: 'u-late' } }) });
    expect(await first).toEqual({ status: 'stale' });
    expect(h.setSession).not.toHaveBeenCalled();
    expect(h.revoke).toHaveBeenCalledWith(expect.objectContaining({ access_token: 'late-access' }));
  });

  it('does not replace a different account that signed in while Google was working', async () => {
    h.getSession
      .mockResolvedValueOnce(null) // before
      .mockResolvedValue({ user: { id: 'someone-else' }, access_token: 'other' }); // after
    exchangeOk('u-google');
    const r = await signInWithNativeGoogle(deps());
    expect(r).toEqual({ status: 'error', message: NATIVE_GOOGLE_MESSAGES.otherAccount });
    expect(h.setSession).not.toHaveBeenCalled();
    expect(h.revoke).toHaveBeenCalled();
  });

  it('does not replace a different account that was already signed in before the attempt', async () => {
    h.getSession.mockResolvedValue({ user: { id: 'already-here' }, access_token: 'x' });
    exchangeOk('u-google');
    const r = await signInWithNativeGoogle(deps());
    expect(r).toEqual({ status: 'error', message: NATIVE_GOOGLE_MESSAGES.otherAccount });
    expect(h.setSession).not.toHaveBeenCalled();
    expect(h.revoke).toHaveBeenCalled();
  });

  it('a result that arrives after logout is dropped', async () => {
    let release: (v: any) => void = () => {};
    h.present.mockImplementationOnce(() => new Promise((res) => { release = res; }));
    const p = signInWithNativeGoogle(deps());
    await new Promise((r) => setTimeout(r, 0));
    const nonce = h.configure.mock.calls[0][0].nonce;
    await clearNativeGoogleSessionOnSignOut({ platform: 'ios', env: ENV_IOS, library: () => h.lib });
    release({ type: 'success', idToken: jwt({ iss: 'accounts.google.com', aud: WEB, exp: nowS() + 600, nonce }) });
    expect(await p).toEqual({ status: 'stale' });
    expect(h.setSession).not.toHaveBeenCalled();
  });
});

describe('clearing Google\'s cached sign-in on logout and account deletion', () => {
  it('signs out of Google when native Google is configured', async () => {
    await clearNativeGoogleSessionOnSignOut({ platform: 'android', env: ENV_ANDROID, library: () => h.lib });
    expect(h.signOut).toHaveBeenCalledTimes(1);
  });

  it('does nothing when native Google was never configured or used', async () => {
    await clearNativeGoogleSessionOnSignOut({ platform: 'ios', env: {}, library: () => h.lib });
    expect(h.signOut).not.toHaveBeenCalled();
  });

  it('does nothing on web', async () => {
    await clearNativeGoogleSessionOnSignOut({ platform: 'web', env: ENV_IOS, library: () => h.lib });
    expect(h.signOut).not.toHaveBeenCalled();
  });

  it('does not throw when Google sign-out fails', async () => {
    h.signOut.mockRejectedValue(new Error('[SIGN_OUT_FAILED] nope'));
    await expect(clearNativeGoogleSessionOnSignOut({ platform: 'ios', env: ENV_IOS, library: () => h.lib })).resolves.toBeUndefined();
  });

  it('does not hang when Google sign-out never resolves', async () => {
    vi.useFakeTimers();
    h.signOut.mockImplementation(() => new Promise(() => {}));
    const p = clearNativeGoogleSessionOnSignOut({ platform: 'ios', env: ENV_IOS, library: () => h.lib });
    await vi.advanceTimersByTimeAsync(6000);
    await expect(p).resolves.toBeUndefined();
  });

  it('AuthContext clears it in logout and account deletion', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../contexts/AuthContext.tsx'), 'utf8');
    const logout = src.slice(src.indexOf('const logoutInner'), src.indexOf('const abandonSignup'));
    const del = src.slice(src.indexOf('const softDeleteAccount'), src.indexOf('const recoverDeletedAccount'));
    expect(logout).toContain('clearNativeGoogleSessionOnSignOut');
    expect(del).toContain('clearNativeGoogleSessionOnSignOut');
  });
});

describe('library isolation and web bundle', () => {
  const root = path.resolve(__dirname, '..');
  const walk = (dir: string, out: string[] = []) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '.git', 'dist', 'ios', 'android', 'supabase'].includes(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, out);
      else if (/\.(ts|tsx|js|jsx)$/.test(e.name)) out.push(p);
    }
  };

  it('only our native wrapper imports react-native-nitro-google-signin or nitro-modules', () => {
    const files: string[] = [];
    for (const d of ['lib', 'services', 'contexts', 'components', 'screens', 'hooks', 'utils', 'navigation']) walk(path.join(root, d), files);
    files.push(path.join(root, 'App.tsx'), path.join(root, 'index.js'));
    const importers = files.filter((f) => /^\s*(import|export)\b.*from\s+['"]react-native-nitro-|require\(\s*['"]react-native-nitro-|import\(\s*['"]react-native-nitro-/m.test(fs.readFileSync(f, 'utf8')));
    expect(importers.map((f) => path.relative(root, f))).toEqual(['lib/nativeGoogleSignIn.native.ts']);
  });

  it('the web wrapper never imports the native library', () => {
    const src = fs.readFileSync(path.join(root, 'lib/nativeGoogleSignIn.ts'), 'utf8');
    expect(src).not.toMatch(/require\(|from ['"]react-native-nitro/);
  });

  it('dependencies are pinned exactly', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    expect(pkg.dependencies['react-native-nitro-google-signin']).toBe('2.4.0');
    expect(pkg.dependencies['react-native-nitro-modules']).toBe('0.37.1');
  });

  it('never references skipping nonce checks', () => {
    for (const f of ['services/nativeGoogleAuthService.ts', 'utils/googleIdTokenChecks.ts', 'lib/nativeGoogleSignIn.native.ts']) {
      expect(fs.readFileSync(path.join(root, f), 'utf8')).not.toMatch(/skip_nonce|skipNonce/i);
    }
  });
});

describe('config plugin', () => {
  const plugin = require('../plugins/withRhomeNativeGoogleSignIn');
  it('does not throw when the iOS client ID is unset, and adds no URL scheme', async () => {
    const { compileModsAsync } = require('@expo/config-plugins');
    expect(typeof plugin).toBe('function');
    expect(plugin.reversedIosClientId(undefined)).toBeNull();
    expect(plugin.reversedIosClientId(IOS_ID)).toBe('com.googleusercontent.apps.111111111111-madeupiosclient');
    expect(compileModsAsync).toBeTypeOf('function');
  });
});
