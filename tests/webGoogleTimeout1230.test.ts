import { setTimeout as realSleep } from 'node:timers/promises';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import ts from 'typescript';
import * as supabaseJs from '@supabase/supabase-js';
import path from 'node:path';

const h = vi.hoisted(() => ({ platform: { OS: 'web' }, client: null as any }));
vi.mock('react-native', () => ({ Platform: h.platform }));
vi.mock('expo-apple-authentication', () => ({ isAvailableAsync: async () => true, signInAsync: async () => ({}) }));
vi.mock('expo-auth-session', () => ({ makeRedirectUri: () => 'rhome://' }));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  getRandomBytesAsync: async (len: number) => new Uint8Array(len),
  digestStringAsync: async () => '',
}));
vi.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: () => {}, openAuthSessionAsync: async () => ({ type: 'cancel' }) }));
vi.mock('../lib/supabase', () => ({
  supabase: { get auth() { return h.client.supabase.auth; } },
  takeWebIdTokenTimeout: () => h.client.takeWebIdTokenTimeout(),
  get WEB_GOOGLE_TIMEOUT_MESSAGE() { return h.client.WEB_GOOGLE_TIMEOUT_MESSAGE; },
}));

import { AUTH_KEY, authMemory, fakeSession, jsonResponse } from './helpers/webGoogleAuth';

// Vitest globally aliases lib/supabase to a mock. Evaluate the real source so these
// tests exercise its actual client configuration and fetch wrapper.
const source = fs.readFileSync(path.resolve(__dirname, '../lib/supabase.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;

const ROOT = 'https://example.supabase.co';
const ID_URL = ROOT + '/auth/v1/token?grant_type=id_token';
const TIMEOUT = 'Google sign-in took too long. Please try again.';

type Call = { input: any; init: any; resolve: (r: Response) => void; reject: (e: unknown) => void };
let calls: Call[];
let storage: ReturnType<typeof authMemory>;
let options: any[];
let clients: any[];
let mode: 'hold' | 'ok' | 'network';
let response: () => Response;
let network: any;
let svc: typeof import('../services/socialAuthService');
let events: string[];

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
async function flush() {
  for (let i = 0; i < 30; i++) await new Promise<void>((r) => setImmediate(r));
}
const urlOf = (input: any) => typeof input === 'object' && !(input instanceof URL) ? input.url : String(input);
const isId = (input: any) => {
  try { return new URL(urlOf(input), ROOT).searchParams.get('grant_type') === 'id_token'; } catch { return false; }
};

function loadClient(os = 'web') {
  h.platform.OS = os;
  const deps: Record<string, any> = {
    'react-native-url-polyfill/auto': {},
    'react-native': { Platform: { OS: os } },
    '@react-native-async-storage/async-storage': { default: storage },
    '@supabase/supabase-js': {
      createClient: (url: string, key: string, opts: any) => {
        options.push(opts);
        const c = supabaseJs.createClient(url, key, {
          ...opts,
          auth: { ...opts.auth, storage, autoRefreshToken: false, detectSessionInUrl: false },
        });
        clients.push(c);
        return c;
      },
    },
    '../utils/appVersion': { buildClientInfo: () => 'test-client' },
    '../utils/appVersionRuntime': { currentAppVersion: () => '1.0.0' },
    '../utils/authSignOut': { supabaseAuthStorageKey: () => AUTH_KEY },
    '../utils/authCallbackUrl': { detectInitialPasswordRecovery: () => false },
  };
  const exports: any = {};
  const req = (name: string) => {
    if (!(name in deps)) throw new Error('Unexpected import: ' + name);
    return deps[name];
  };
  new Function('require', 'exports', 'process', 'window', 'fetch', 'setTimeout', 'clearTimeout', compiled)(
    req, exports,
    { env: { EXPO_PUBLIC_SUPABASE_URL: ROOT, EXPO_PUBLIC_SUPABASE_ANON_KEY: 'test-anon' } },
    globalThis.window,
    (...args: any[]) => network(...args),
    (...args: any[]) => (globalThis.setTimeout as any)(...args),
    (...args: any[]) => (globalThis.clearTimeout as any)(...args),
  );
  return exports;
}

async function preparePending() {
  const nonce = 'raw-nonce-' + Math.random();
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(nonce));
  const state = 'w.' + 'ab'.repeat(32);
  const token = b64({ alg: 'RS256' }) + '.' + b64({ nonce: Buffer.from(digest).toString('hex') }) + '.sig';
  const ss = window.sessionStorage;
  ss.setItem('rhome_google_oauth_state', state);
  ss.setItem('rhome_google_oauth_nonce', nonce);
  ss.setItem('rhome_google_oauth_started', String(Date.now()));
  ss.setItem('rhome_google_oauth_pending', JSON.stringify({ state, id_token: token }));
}

function idCalls() { return calls.filter(c => isId(c.input)); }
const stored = () => {
  const raw = storage.getItem(AUTH_KEY);
  return raw ? JSON.parse(raw) : null;
};

async function begin() {
  await preparePending();
  const before = idCalls().length;
  let settled = false;
  const done = svc.completePendingWebGoogleSignIn().then(() => { settled = true; });
  if (mode === 'hold') {
    for (let i = 0; i < 400 && idCalls().length === before; i++) await realSleep(5);
    expect(idCalls().length).toBe(before + 1);
  }
  return { done, settled: () => settled };
}

function stalledBody() {
  const session = fakeSession('late-google-user');
  const text = JSON.stringify(session);
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let closed = false;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
      c.enqueue(new TextEncoder().encode(text.slice(0, 20)));
    },
  });
  return {
    response: new Response(body, { status: 200, headers: { 'content-type': 'application/json' } }),
    finish() {
      if (closed) return;
      closed = true;
      controller.enqueue(new TextEncoder().encode(text.slice(20)));
      controller.close();
    },
  };
}

beforeEach(async () => {
  vi.resetModules();
  h.platform.OS = 'web';
  calls = []; options = []; clients = []; events = [];
  mode = 'hold';
  storage = authMemory();
  response = () => jsonResponse(fakeSession());
  const target = new EventTarget();
  (globalThis as any).window = {
    location: { origin: 'https://rhomeapp.io', pathname: '/login', search: '', href: 'https://rhomeapp.io/login', assign: vi.fn() },
    sessionStorage: authMemory(),
    localStorage: storage,
    history: { replaceState: () => {} },
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  };
  network = vi.fn((input: any, init?: any) => {
    if (isId(input) && mode !== 'hold') {
      calls.push({ input, init, resolve: () => {}, reject: () => {} });
      if (mode === 'network') return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve(response());
    }
    return new Promise<Response>((resolve, reject) => {
      calls.push({ input, init, resolve, reject });
    });
  });
  vi.stubGlobal('fetch', network);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  h.client = loadClient('web');
  await h.client.supabase.auth.initialize();
  h.client.supabase.auth.onAuthStateChange((e: string) => events.push(e));
  svc = await import('../services/socialAuthService');
  await flush();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(async () => {
  await flush();
  for (const c of clients) {
    await c.auth.stopAutoRefresh();
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('website Google sign-in timeout', () => {
  for (const kind of ['hung request', 'stalled body'] as const) {
    it(kind + ': times out at 15 seconds, discards the late reply, and a retry succeeds', async () => {
      const timersBefore = vi.getTimerCount();
      const a = await begin();
      const call = idCalls()[0];
      const body = kind === 'stalled body' ? stalledBody() : null;
      if (body) {
        call.resolve(body.response);
        await flush();
      }
      await vi.advanceTimersByTimeAsync(14999);
      expect(a.settled()).toBe(false);
      expect(call.init.signal.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await a.done;
      expect(call.init.signal.aborted).toBe(true);
      expect(svc.takeOAuthError()).toBe(TIMEOUT);
      expect(vi.getTimerCount()).toBe(timersBefore);

      if (body) body.finish();
      else call.resolve(jsonResponse(fakeSession('late-google-user')));
      await flush();
      expect(stored()).toBeNull();
      expect(events).not.toContain('SIGNED_IN');
      expect(svc.peekOAuthError()).toBeNull();

      expect((await svc.signInWithGoogle()).success).toBe(true);
      expect(String((window.location.assign as any).mock.calls[0][0])).toContain('https://accounts.google.com/');
      // Returning from Google loads a fresh page.
      vi.resetModules();
      svc = await import('../services/socialAuthService');
      mode = 'ok';
      const retrySession = fakeSession('retry-user', '2');
      response = () => jsonResponse(retrySession);
      const retry = await begin();
      await retry.done;
      await flush();
      expect(stored()).toEqual(retrySession);
      expect(events.filter(e => e === 'SIGNED_IN')).toHaveLength(1);
      expect(svc.peekOAuthError()).toBeNull();
    });
  }

  it('signs in normally and clears the timer', async () => {
    mode = 'ok';
    const before = vi.getTimerCount();
    const a = await begin();
    await a.done;
    await flush();
    expect(stored().user.id).toBe('google-user');
    expect(events).toContain('SIGNED_IN');
    expect(svc.peekOAuthError()).toBeNull();
    expect(vi.getTimerCount()).toBe(before);
    await vi.advanceTimersByTimeAsync(20000);
    expect(idCalls()[0].init.signal.aborted).toBe(false);
    expect(new Headers(idCalls()[0].init.headers).get('X-Client-Info')).toBe('test-client');
  });

  for (const [status, message] of [[400, 'Nonces mismatch'], [400, TIMEOUT]] as const) {
    it('keeps a Supabase ' + status + ' error as returned (' + (message === TIMEOUT ? 'same text as timeout' : message) + ')', async () => {
      mode = 'ok';
      response = () => jsonResponse({ error_code: 'validation_failed', msg: message, message }, status);
      const before = vi.getTimerCount();
      const a = await begin();
      await a.done;
      const shown = svc.takeOAuthError();
      expect(shown).toBe(message);
      expect(stored()).toBeNull();
      expect(events).not.toContain('SIGNED_IN');
      expect(vi.getTimerCount()).toBe(before);
    });
  }

  it('does not report an ordinary network failure as a timeout', async () => {
    for (const message of ['Failed to fetch', 'signal is aborted without reason']) {
      vi.resetModules();
      svc = await import('../services/socialAuthService');
      mode = 'network';
      network.mockImplementationOnce(async () => { throw new TypeError(message); });
      const before = vi.getTimerCount();
      const a = await begin();
      await a.done;
      expect(svc.takeOAuthError()).toBe(message);
      expect(stored()).toBeNull();
      expect(vi.getTimerCount()).toBe(before);
    }
  });

  it('clears a previous timeout before the next attempt', async () => {
    const a = await begin();
    await vi.advanceTimersByTimeAsync(15000);
    await a.done;
    expect(svc.takeOAuthError()).toBe(TIMEOUT);
    vi.resetModules();
    svc = await import('../services/socialAuthService');
    mode = 'network';
    const b = await begin();
    await b.done;
    expect(svc.takeOAuthError()).toBe('Failed to fetch');
  });

  it('reports a timeout even when the server sent error headers and then stalled the body', async () => {
    const a = await begin();
    const body = stalledBody();
    idCalls()[0].resolve(new Response(body.response.body, { status: 400 }));
    await flush();
    await vi.advanceTimersByTimeAsync(15000);
    await a.done;
    expect(svc.takeOAuthError()).toBe(TIMEOUT);
    body.finish();
  });
});

describe('wrapper routing and cancellation', () => {
  const wrapper = () => options[0].global.fetch as typeof fetch;

  it('times out string, URL and Request inputs', async () => {
    const inputs: Array<() => RequestInfo | URL> = [
      () => ID_URL,
      () => new URL(ID_URL),
      () => new Request(ID_URL, { method: 'POST', body: '{}' }),
    ];
    for (const make of inputs) {
      const input = make();
      const p = wrapper()(input, { method: 'POST' });
      const result = p.catch(e => e);
      expect(calls[calls.length - 1].input).toBe(input);
      await vi.advanceTimersByTimeAsync(15000);
      expect((await result).name).toBe('TimeoutError');
      expect(calls[calls.length - 1].init.signal.aborted).toBe(true);
      expect(h.client.takeWebIdTokenTimeout()).toBe(true);
    }
  });

  for (const kind of ['password', 'refresh', 'REST', 'storage'] as const) {
    it('does not abort a slow ' + kind + ' request', async () => {
      const c = h.client.supabase;
      const controller = new AbortController();
      let p: Promise<any>;
      if (kind === 'password') p = c.auth.signInWithPassword({ email: 'a@example.invalid', password: 'made-up' });
      else if (kind === 'refresh') p = c.auth.refreshSession({ refresh_token: 'made-up-refresh' });
      else if (kind === 'REST') p = c.from('users').select('*').abortSignal(controller.signal).then((r: any) => r);
      else p = c.storage.from('avatars').upload('a.txt', new Blob(['a']));
      for (let i = 0; i < 100 && calls.length === 0; i++) await flush();
      expect(calls.length).toBe(1);
      const call = calls[0];
      const url = urlOf(call.input);
      if (kind === 'password') expect(url).toContain('grant_type=password');
      if (kind === 'refresh') expect(url).toContain('grant_type=refresh_token');
      if (kind === 'REST') {
        expect(url).toContain('/rest/v1/users');
        expect(call.init.signal).toBe(controller.signal);
      }
      if (kind === 'storage') expect(url).toContain('/storage/v1/');
      await vi.advanceTimersByTimeAsync(16000);
      expect(call.init?.signal?.aborted ?? false).toBe(false);
      call.resolve(jsonResponse(kind === 'REST' ? [] : kind === 'storage' ? { Key: 'avatars/a.txt', Id: '1' } : fakeSession('email-user')));
      const result = await p;
      expect(result.error).toBeNull();
    });
  }

  it('passes nonmatching URLs through with the original arguments', async () => {
    const controller = new AbortController();
    const urls: Array<RequestInfo | URL> = [
      ROOT + '/rest/v1/users?next=/auth/v1/token?grant_type=id_token',
      ROOT + '/auth/v1/token/extra?grant_type=id_token',
      ROOT + '/prefix/auth/v1/token?grant_type=id_token',
      ROOT + '/auth/v1/token?grant_type=id_token_extra',
      ROOT + '/auth/v1/token?other_grant_type=id_token',
      ROOT + '/auth/v1/token?grant_type=password&redirect_to=grant_type=id_token',
      ROOT + '/auth/v1/token#grant_type=id_token',
      ROOT + '/auth/v1/token?grant_type=id_token&grant_type=password',
      new URL(ROOT + '/storage/v1/object/a'),
      new Request(ROOT + '/auth/v1/token?grant_type=refresh_token', { signal: controller.signal }),
    ];
    const before = vi.getTimerCount();
    for (const input of urls) {
      const init = { signal: controller.signal };
      const p = wrapper()(input, init);
      expect(network.mock.calls[network.mock.calls.length - 1]).toEqual([input, init]);
      expect(network.mock.calls[network.mock.calls.length - 1][1]).toBe(init);
      calls[calls.length - 1].resolve(jsonResponse({}));
      await p;
    }
    const single = wrapper()(ROOT + '/rest/v1/users');
    expect(network.mock.calls[network.mock.calls.length - 1]).toEqual([ROOT + '/rest/v1/users']);
    calls[calls.length - 1].resolve(jsonResponse([]));
    await single;
    expect(vi.getTimerCount()).toBe(before);
    controller.abort();
  });

  for (const kind of ['init', 'request', 'body'] as const) {
    it('respects caller cancellation (' + kind + ') and does not mark it as a timeout', async () => {
      const controller = new AbortController();
      const reason = new Error('cancelled by caller');
      const p = kind === 'request'
        ? wrapper()(new Request(ID_URL, { signal: controller.signal }))
        : wrapper()(ID_URL, { signal: controller.signal });
      const result = p.catch(e => e);
      const body = kind === 'body' ? stalledBody() : null;
      if (body) { calls[0].resolve(body.response); await flush(); }
      controller.abort(reason);
      expect(await result).toBe(reason);
      expect(calls[0].init.signal.aborted).toBe(true);
      expect(h.client.takeWebIdTokenTimeout()).toBe(false);
      body?.finish();
      await vi.advanceTimersByTimeAsync(15000);
      expect(h.client.takeWebIdTokenTimeout()).toBe(false);
    });
  }

  it('does not send a request whose caller signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const before = vi.getTimerCount();
    await expect(wrapper()(ID_URL, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(network).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(before);
  });

  it('preserves an explicit override of the Request signal', async () => {
    const original = new AbortController();
    original.abort();
    const override = new AbortController();
    const p = wrapper()(new Request(ID_URL, { signal: original.signal }), { signal: override.signal });
    expect(calls.length).toBe(1);
    calls[0].resolve(jsonResponse({ ok: true }));
    expect(await (await p).json()).toEqual({ ok: true });
  });

  for (const os of ['ios', 'android']) {
    it(os + ' creates the client without the wrapper', async () => {
      const c = loadClient(os);
      const opts = options[options.length - 1];
      expect(opts.global).toEqual({ headers: { 'X-Client-Info': 'test-client' } });
      expect('fetch' in opts.global).toBe(false);
      const p = c.supabase.auth.signInWithIdToken({ provider: 'apple', token: 'made-up' });
      for (let i = 0; i < 100 && idCalls().length === 0; i++) await flush();
      expect(idCalls().length).toBe(1);
      await vi.advanceTimersByTimeAsync(16000);
      expect(idCalls()[0].init.signal).toBeUndefined();
      idCalls()[0].resolve(jsonResponse(fakeSession('native-user')));
      expect((await p).error).toBeNull();
    });
  }
});
