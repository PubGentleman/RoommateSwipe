import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NATIVE_RECOVERY_PENDING_KEY,
  NATIVE_RECOVERY_PENDING_TTL_MS,
  base64ToBase64Url,
  createPkcePair,
  parseNativeRecoveryLink,
  readPendingNativeReset,
  requestNativePasswordReset,
  resolveNativeRecoveryLink,
  savePendingNativeReset,
  exchangePkceCodeWithoutSaving,
} from '../utils/nativePasswordRecovery';

function memStore() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: async (k: string) => m.get(k) ?? null,
    setItem: async (k: string, v: string) => { m.set(k, v); },
    removeItem: async (k: string) => { m.delete(k); },
  };
}

const session = (id: string) => ({ access_token: 'at-' + id, refresh_token: 'rt-' + id, user: { id } });

let store: ReturnType<typeof memStore>;
beforeEach(() => { store = memStore(); });

describe('native reset link parsing', () => {
  it('rejects a crafted link carrying raw session tokens', () => {
    expect(parseNativeRecoveryLink('rhome://auth/reset-password#access_token=a&refresh_token=b&type=recovery')).toEqual({ kind: 'error' });
    expect(parseNativeRecoveryLink('rhome://auth/reset-password?access_token=a&refresh_token=b')).toEqual({ kind: 'error' });
    expect(parseNativeRecoveryLink('rhome://auth/reset-password?code=abc#access_token=a&refresh_token=b')).toEqual({ kind: 'error' });
  });
  it('accepts a PKCE code link and keeps ignoring unrelated URLs', () => {
    expect(parseNativeRecoveryLink('rhome://auth/reset-password?code=abc123')).toEqual({ kind: 'code', code: 'abc123' });
    expect(parseNativeRecoveryLink('rhome://auth/reset-password#error=access_denied&error_code=otp_expired')).toEqual({ kind: 'error' });
    expect(parseNativeRecoveryLink('rhome://auth/reset-password-other?code=abc')).toBeNull();
    expect(parseNativeRecoveryLink('rhome://auth/callback?code=abc')).toBeNull();
    expect(parseNativeRecoveryLink('rhome://google-auth?code=abc')).toBeNull();
    expect(parseNativeRecoveryLink(null)).toBeNull();
  });
});

describe('PKCE helpers', () => {
  it('builds an S256 challenge from the verifier', async () => {
    const pair = await createPkcePair({
      randomBytes: async (n) => new Uint8Array(n).map((_, i) => (i * 37) % 256),
      sha256Base64: async (input) => {
        const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
        return Buffer.from(d).toString('base64');
      },
    });
    expect(pair.verifier).toMatch(/^[A-Za-z0-9\-_]{43}$/);
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pair.verifier));
    expect(pair.challenge).toBe(base64ToBase64Url(Buffer.from(d).toString('base64')));
  });
});

describe('native reset request', () => {
  it('sends a PKCE challenge and stores the verifier on this device', async () => {
    const calls: any[] = [];
    const fetchFn = vi.fn(async (url: string, init: any) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => ({}) } as any; });
    await requestNativePasswordReset('person@rhome.test', {
      supabaseUrl: 'https://example.supabase.co', anonKey: 'anon', fetchFn: fetchFn as any, store,
      crypto: { randomBytes: async (n) => new Uint8Array(n).fill(7), sha256Base64: async () => 'abc+def/ghi=' },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('https://example.supabase.co/auth/v1/recover?redirect_to=rhome%3A%2F%2Fauth%2Freset-password');
    expect(calls[0].body.code_challenge_method).toBe('s256');
    expect(calls[0].body.code_challenge).toBe('abc-def_ghi');
    const pending = JSON.parse(store.m.get(NATIVE_RECOVERY_PENDING_KEY)!);
    expect(typeof pending.verifier).toBe('string');
    expect(calls[0].body.code_challenge).not.toBe(pending.verifier);
  });
  it('clears the pending reset when the email could not be sent', async () => {
    const fetchFn = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({ msg: 'rate limit' }) } as any));
    await expect(requestNativePasswordReset('person@rhome.test', {
      supabaseUrl: 'https://example.supabase.co', anonKey: 'anon', fetchFn: fetchFn as any, store,
      crypto: { randomBytes: async (n) => new Uint8Array(n).fill(7), sha256Base64: async () => 'abc=' },
    })).rejects.toThrow('rate limit');
    expect(store.m.has(NATIVE_RECOVERY_PENDING_KEY)).toBe(false);
  });
});

describe('native reset link handling', () => {
  it('never exchanges or signs in from a crafted token link', async () => {
    await savePendingNativeReset('verifier-1', store);
    const exchange = vi.fn();
    const out = await resolveNativeRecoveryLink('rhome://auth/reset-password#access_token=attacker&refresh_token=attacker&type=recovery', {
      store, exchange, currentSession: async () => null,
    });
    expect(out).toEqual({ status: 'invalid', reason: 'token_link' });
    expect(exchange).not.toHaveBeenCalled();
    expect(store.m.has(NATIVE_RECOVERY_PENDING_KEY)).toBe(true);
  });

  it('rejects a code link when this device has no pending reset', async () => {
    const exchange = vi.fn();
    const out = await resolveNativeRecoveryLink('rhome://auth/reset-password?code=stolen-code', {
      store, exchange, currentSession: async () => null,
    });
    expect(out).toEqual({ status: 'invalid', reason: 'no_pending_reset' });
    expect(exchange).not.toHaveBeenCalled();
  });

  it('rejects a code link when the pending reset is too old', async () => {
    await savePendingNativeReset('verifier-1', store, 1_000);
    const exchange = vi.fn();
    const out = await resolveNativeRecoveryLink('rhome://auth/reset-password?code=c', {
      store, exchange, currentSession: async () => null, now: () => 1_000 + NATIVE_RECOVERY_PENDING_TTL_MS + 1,
    });
    expect(out).toEqual({ status: 'invalid', reason: 'no_pending_reset' });
    expect(exchange).not.toHaveBeenCalled();
  });

  it('does not replace a different account that is already signed in', async () => {
    await savePendingNativeReset('verifier-1', store);
    const exchange = vi.fn(async () => ({ session: session('user-b'), error: null }));
    const out = await resolveNativeRecoveryLink('rhome://auth/reset-password?code=c', {
      store, exchange, currentSession: async () => ({ user: { id: 'user-a' } }),
    });
    expect(out).toEqual({ status: 'invalid', reason: 'other_account_signed_in' });
  });

  it('lets the same signed-in user reset without replacing the session', async () => {
    await savePendingNativeReset('verifier-1', store);
    const exchange = vi.fn(async () => ({ session: session('user-a'), error: null }));
    const out = await resolveNativeRecoveryLink('rhome://auth/reset-password?code=c', {
      store, exchange, currentSession: async () => ({ user: { id: 'user-a' } }),
    });
    expect(out.status).toBe('recovery');
    expect((out as any).sameUserSignedIn).toBe(true);
  });

  it('rejects an expired or already-used link', async () => {
    await savePendingNativeReset('verifier-1', store);
    const exchange = vi.fn(async () => ({ session: null, error: new Error('invalid flow state') }));
    const out = await resolveNativeRecoveryLink('rhome://auth/reset-password?code=expired', {
      store, exchange, currentSession: async () => null,
    });
    expect(out).toEqual({ status: 'invalid', reason: 'exchange_failed' });
  });

  it('rejects an expired link reported by Supabase on the redirect', async () => {
    await savePendingNativeReset('verifier-1', store);
    const exchange = vi.fn();
    const out = await resolveNativeRecoveryLink('rhome://auth/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', {
      store, exchange, currentSession: async () => null,
    });
    expect(out).toEqual({ status: 'invalid', reason: 'link_error' });
    expect(exchange).not.toHaveBeenCalled();
  });

  it('completes the valid path: pending reset on this device, signed out, matching code', async () => {
    await savePendingNativeReset('verifier-1', store);
    const exchange = vi.fn(async (code: string, verifier: string) => {
      expect(code).toBe('good-code');
      expect(verifier).toBe('verifier-1');
      return { session: session('user-a'), error: null };
    });
    const out = await resolveNativeRecoveryLink('rhome://auth/reset-password?code=good-code', {
      store, exchange, currentSession: async () => null,
    });
    expect(out).toEqual({ status: 'recovery', session: session('user-a'), sameUserSignedIn: false });
    expect(await readPendingNativeReset(store)).toBeNull();
  });

  it('ignores URLs that are not reset links (e.g. social sign-in callbacks)', async () => {
    const exchange = vi.fn();
    expect(await resolveNativeRecoveryLink('rhome://?code=oauth-code', { store, exchange, currentSession: async () => null })).toEqual({ status: 'ignored' });
    expect(await resolveNativeRecoveryLink('rhome://#access_token=x&refresh_token=y', { store, exchange, currentSession: async () => null })).toEqual({ status: 'ignored' });
    expect(exchange).not.toHaveBeenCalled();
  });
});

describe('PKCE exchange without saving', () => {
  it('posts the code and verifier and returns the session without touching storage', async () => {
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ access_token: 'a', refresh_token: 'r', user: { id: 'u' } }) } as any));
    const out = await exchangePkceCodeWithoutSaving('c', 'v', { supabaseUrl: 'https://example.supabase.co', anonKey: 'anon', fetchFn: fetchFn as any });
    expect(out.session).toEqual({ access_token: 'a', refresh_token: 'r', user: { id: 'u' } });
    const [url, init] = fetchFn.mock.calls[0] as any;
    expect(url).toBe('https://example.supabase.co/auth/v1/token?grant_type=pkce');
    expect(JSON.parse(init.body)).toEqual({ auth_code: 'c', code_verifier: 'v' });
  });
  it('reports failure for a rejected code', async () => {
    const fetchFn = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) } as any));
    const out = await exchangePkceCodeWithoutSaving('c', 'v', { supabaseUrl: 'https://example.supabase.co', anonKey: 'anon', fetchFn: fetchFn as any });
    expect(out.session).toBeNull();
    expect(out.error).toBeTruthy();
  });
});
