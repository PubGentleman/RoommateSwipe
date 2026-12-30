import { setTimeout as realSleep } from 'node:timers/promises';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const h = vi.hoisted(() => ({ platform: { OS: 'web' }, auth: null as any }));
vi.mock('react-native', () => ({ Platform: h.platform }));
vi.mock('expo-apple-authentication', () => ({ isAvailableAsync: async () => true, signInAsync: async () => ({}) }));
vi.mock('expo-auth-session', () => ({ makeRedirectUri: () => 'rhome://' }));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  getRandomBytesAsync: async (len: number) => new Uint8Array(len),
  digestStringAsync: async () => '',
}));
vi.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: () => {}, openAuthSessionAsync: async () => ({ type: 'cancel' }) }));
vi.mock('../lib/supabase', () => ({ supabase: { get auth() { return h.auth; } } }));

import { AUTH_KEY, authMemory, fakeSession, jsonResponse, realAuth } from './helpers/webGoogleAuth';

type Pending = { resolve: (r: Response) => void; reject: (e: Error) => void; body: any };
let pending: Pending[];
let revokes: string[];
let storage: ReturnType<typeof authMemory>;
let svc: typeof import('../services/socialAuthService');
let lib: typeof import('../lib/webGoogleSession');

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

async function flush() {
  for (let i = 0; i < 30; i++) await new Promise<void>((r) => setImmediate(r));
}

async function preparePending() {
  const nonce = 'raw-nonce-' + Math.random();
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
  const hash = Buffer.from(digest).toString('hex');
  const state = 'w.' + 'ab'.repeat(32);
  const token = b64({ alg: 'RS256' }) + '.' + b64({ nonce: hash }) + '.sig';
  const ss = window.sessionStorage;
  ss.setItem('rhome_google_oauth_state', state);
  ss.setItem('rhome_google_oauth_nonce', nonce);
  ss.setItem('rhome_google_oauth_started', String(Date.now()));
  ss.setItem('rhome_google_oauth_pending', JSON.stringify({ state, id_token: token }));
}

async function begin() {
  await preparePending();
  let settled = false;
  const done = svc.completePendingWebGoogleSignIn().then(() => { settled = true; });
  for (let i = 0; i < 400 && pending.length === 0; i++) await realSleep(5);
  expect(pending.length).toBe(1);
  return { done, settled: () => settled };
}

async function timeout() {
  await vi.advanceTimersByTimeAsync(15000);
  await flush();
}

const stored = () => {
  const raw = storage.getItem(AUTH_KEY);
  return raw ? JSON.parse(raw) : null;
};

beforeEach(async () => {
  vi.resetModules();
  h.platform.OS = 'web';
  pending = [];
  revokes = [];
  storage = authMemory();
  const ss = authMemory();
  const events = new EventTarget();
  (globalThis as any).window = {
    location: { origin: 'https://rhomeapp.io', pathname: '/login', search: '', href: 'https://rhomeapp.io/login', assign: vi.fn() },
    sessionStorage: ss,
    localStorage: storage,
    history: { replaceState: () => {} },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
  };
  h.auth = realAuth(async (input: any, init?: any) => {
    const url = String(input);
    if (url.includes('grant_type=id_token')) {
      return await new Promise<Response>((resolve, reject) => pending.push({ resolve, reject, body: JSON.parse(init.body) }));
    }
    if (url.includes('grant_type=password')) return jsonResponse(fakeSession('email-user'));
    if (url.includes('/user')) return jsonResponse(fakeSession().user);
    if (url.includes('/logout')) {
      revokes.push(url);
      return new Response(null, { status: 204 });
    }
    return jsonResponse({});
  }, storage);
  await h.auth.initialize();
  svc = await import('../services/socialAuthService');
  lib = await import('../lib/webGoogleSession');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(async () => {
  await flush();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('website Google sign-in timeout', () => {
  it('stops waiting after 15 seconds and leaves a retry message', async () => {
    const a = await begin();
    await vi.advanceTimersByTimeAsync(14999);
    expect(a.settled()).toBe(false);
    expect(svc.peekOAuthError()).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    await a.done;
    expect(a.settled()).toBe(true);
    expect(svc.peekOAuthError()).toBe('Google sign-in took too long. Please try again.');
    expect(stored()).toBeNull();
    expect((await h.auth.getSession()).data.session).toBeNull();
    expect(window.sessionStorage.getItem('rhome_google_oauth_pending')).toBeNull();
  });

  it('signs in normally before the timeout and matches the auth-js stored session format', async () => {
    const events: string[] = [];
    h.auth.onAuthStateChange((e: string) => events.push(e));
    const a = await begin();
    const session = fakeSession('google-user');
    pending[0].resolve(jsonResponse(session));
    await a.done;
    await flush();
    expect(stored()).toEqual(session);
    expect(svc.peekOAuthError()).toBeNull();
    expect(events).toContain('SIGNED_IN');
    await vi.advanceTimersByTimeAsync(20000);
    expect(svc.peekOAuthError()).toBeNull();
  });

  it('late success signs in, notifies listeners and clears the timeout error', async () => {
    const a = await begin();
    await timeout();
    expect(svc.takeOAuthError()).toBe(lib.WEB_GOOGLE_TIMEOUT_MESSAGE);
    const updates: Array<string | null> = [];
    svc.subscribeWebGoogleError((m) => updates.push(m));
    const events: string[] = [];
    h.auth.onAuthStateChange((e: string) => events.push(e));
    const session = fakeSession('google-user');
    pending[0].resolve(jsonResponse(session));
    await a.done;
    await flush();
    expect(stored()).toEqual(session);
    expect(svc.peekOAuthError()).toBeNull();
    expect(updates).toEqual([null]);
    expect(events).toContain('SIGNED_IN');
  });

  it('late success does not undo a second Google attempt that has not finished yet', async () => {
    await begin();
    await timeout();
    const retry = svc.signInWithGoogle();
    // Release the old response immediately, while the retry is still creating its nonce.
    pending[0].resolve(jsonResponse(fakeSession('google-user')));
    await retry;
    await flush();
    expect(stored()).toBeNull();
    expect(window.sessionStorage.getItem('rhome_google_oauth_state')).toMatch(/^w\./);
    expect(revokes).toEqual(['https://example.supabase.co/auth/v1/logout?scope=local']);
  });

  it('late success does not replace the session saved by a successful second attempt', async () => {
    await begin();
    await timeout();
    await svc.signInWithGoogle();
    const second = lib.startWebGoogleExchange();
    const saved = lib.exchangeAndCommitWebGoogle(second, 'second-token', 'second-nonce', {
      success() {}, failure() {}, discarded() {},
    }, (m) => m);
    expect(pending.length).toBe(2);
    const newer = fakeSession('google-user', 'second');
    pending[1].resolve(jsonResponse(newer));
    await saved;
    expect(stored()).toEqual(newer);
    pending[0].resolve(jsonResponse(fakeSession('google-user', 'first')));
    await flush();
    expect(stored()).toEqual(newer);
  });

  it('late success never replaces a different account that signed in meanwhile', async () => {
    await begin();
    await timeout();
    await h.auth.signInWithPassword({ email: 'email-user@example.invalid', password: 'made-up' });
    const current = stored();
    pending[0].resolve(jsonResponse(fakeSession('google-user')));
    await flush();
    expect(stored()).toEqual(current);
    expect(stored().user.id).toBe('email-user');
    expect(svc.peekOAuthError()).toBeNull();
  });

  it('checks stored session at commit time, even if another tab wrote it without an event', async () => {
    await begin();
    await timeout();
    const other = fakeSession('other-tab-user');
    storage.setItem(AUTH_KEY, JSON.stringify(other));
    pending[0].resolve(jsonResponse(fakeSession('google-user')));
    await flush();
    expect(stored()).toEqual(other);
  });

  it('rechecks after waiting for the auth lock', async () => {
    let release!: () => void;
    let hold = false;
    let tail = Promise.resolve();
    const locks = {
      request: async (_name: string, _opts: any, fn: () => Promise<any>) => {
        if (hold) await new Promise<void>((r) => { release = r; });
        const previous = tail;
        let done!: () => void;
        tail = new Promise<void>((r) => { done = r; });
        await previous;
        try { return await fn(); } finally { done(); }
      },
    };
    vi.stubGlobal('navigator', { locks });
    await begin();
    await timeout();
    hold = true;
    pending[0].resolve(jsonResponse(fakeSession('google-user')));
    await flush();
    expect(stored()).toBeNull();
    const other = fakeSession('other-user');
    storage.setItem(AUTH_KEY, JSON.stringify(other));
    release();
    await flush();
    expect(stored()).toEqual(other);
  });

  it('does not sign back in after another account signed in and then signed out', async () => {
    await begin();
    await timeout();
    await h.auth.signInWithPassword({ email: 'email-user@example.invalid', password: 'made-up' });
    await h.auth.signOut({ scope: 'local' });
    pending[0].resolve(jsonResponse(fakeSession('google-user')));
    await flush();
    expect(stored()).toBeNull();
  });

  for (const kind of ['response', 'network'] as const) {
    it('late failure (' + kind + ') shows an error and leaves the user signed out', async () => {
      await begin();
      await timeout();
      const updates: Array<string | null> = [];
      svc.subscribeWebGoogleError((m) => updates.push(m));
      if (kind === 'response') pending[0].resolve(jsonResponse({ error_code: 'validation_failed', msg: 'Nonces mismatch' }, 400));
      else pending[0].reject(new Error('Failed to fetch'));
      await flush();
      expect(stored()).toBeNull();
      expect(updates.length).toBe(1);
      expect(updates[0]).toBeTruthy();
      expect(svc.peekOAuthError()).toBe(updates[0]);
      if (kind === 'response') expect(updates[0]).toBe('Nonces mismatch');
    });
  }

  it('a late failure from a superseded attempt does not change the current error', async () => {
    await begin();
    await timeout();
    await svc.signInWithGoogle();
    svc.takeOAuthError();
    const updates: Array<string | null> = [];
    svc.subscribeWebGoogleError((m) => updates.push(m));
    pending[0].reject(new Error('Failed to fetch'));
    await flush();
    expect(updates).toEqual([]);
    expect(svc.peekOAuthError()).toBeNull();
  });

  it('email login works while the first Google request is still hanging', async () => {
    const locks = {
      tail: Promise.resolve(),
      async request(_name: string, opts: any, fn?: any) {
        const callback = typeof opts === 'function' ? opts : fn;
        const previous = this.tail;
        let done!: () => void;
        this.tail = new Promise<void>((r) => { done = r; });
        await previous;
        try { return await callback({ name: _name }); } finally { done(); }
      },
    };
    // Use a browser-style lock for the whole scenario by replacing the main client's lock.
    h.auth.lock = async (name: string, _t: number, fn: () => Promise<any>) => locks.request(name, fn);
    vi.stubGlobal('navigator', { locks });
    await begin();
    await timeout();
    lib.cancelWebGoogleSignIn(); // AuthContext.login does this before calling signInWithPassword.
    const result = await h.auth.signInWithPassword({ email: 'email-user@example.invalid', password: 'made-up' });
    expect(result.error).toBeNull();
    expect((await h.auth.getSession()).data.session.user.id).toBe('email-user');
    pending[0].resolve(jsonResponse(fakeSession('google-user')));
    await flush();
    expect(stored().user.id).toBe('email-user');
  });

  it('waits for initial startup cleanup before committing a late success', async () => {
    const release = lib.beginWebGoogleStartup();
    await begin();
    await timeout();
    pending[0].resolve(jsonResponse(fakeSession('google-user')));
    await flush();
    expect(stored()).toBeNull();
    const end = lib.beginWebGoogleStartupCleanup();
    storage.removeItem(AUTH_KEY);
    end();
    release();
    await flush();
    expect(stored()?.user.id).toBe('google-user');
  });

  it('Apple and Facebook retries on the web also supersede the old attempt', async () => {
    await begin();
    await timeout();
    h.auth.signInWithOAuth = async () => ({ data: { url: 'https://supabase.example' }, error: null });
    await svc.signInWithProvider('apple');
    pending[0].resolve(jsonResponse(fakeSession('google-user')));
    await flush();
    expect(stored()).toBeNull();
  });

  it('a second attempt: Facebook supersedes the old attempt', async () => {
    await begin();
    await timeout();
    h.auth.signInWithOAuth = async () => ({ data: { url: 'https://supabase.example' }, error: null });
    await svc.signInWithFacebook();
    pending[0].resolve(jsonResponse(fakeSession('google-user')));
    await flush();
    expect(stored()).toBeNull();
  });

  it('cancelling is a no-op on native', () => {
    const a = lib.startWebGoogleExchange();
    for (const os of ['ios', 'android']) {
      h.platform.OS = os;
      lib.cancelWebGoogleSignIn();
      expect(a.cancelled).toBe(false);
    }
    lib.finishWebGoogleExchange(a);
  });

  it('AuthContext connects startup cleanup, email login, registration and sign-out to the guard', () => {
    const ctx = fs.readFileSync(path.resolve(__dirname, '../contexts/AuthContext.tsx'), 'utf8');
    const part = (start: string, end: string) => {
      const i = ctx.indexOf(start);
      expect(i).toBeGreaterThan(-1);
      return ctx.slice(i, ctx.indexOf(end, i));
    };
    expect(part('const login = async', 'supabase.auth.signInWithPassword')).toContain("if (Platform.OS === 'web') cancelWebGoogleSignIn()");
    expect(part('const register = async', 'supabase.auth.signUp')).toContain("if (Platform.OS === 'web') cancelWebGoogleSignIn()");
    expect(part('const beginSignOut = ', 'const endSignOut')).toContain("if (Platform.OS === 'web') cancelWebGoogleSignIn()");
    expect(ctx).toContain('releaseGoogle?.()');
  });
});
