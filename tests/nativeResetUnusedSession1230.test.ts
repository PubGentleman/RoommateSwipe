import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  resolveNativeRecoveryLink,
  revokeUnusedRecoverySession,
  savePendingNativeReset,
} from '../utils/nativePasswordRecovery';

const auth = vi.hoisted(() => ({ signOut: vi.fn(), setSession: vi.fn(), getSession: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { auth }, isSupabaseConfigured: true }));

const unused = { access_token: 'unused-b-token', refresh_token: 'unused-b-refresh', user: { id: 'user-b' } };
const signedIn = { access_token: 'signed-in-a-token', refresh_token: 'signed-in-a-refresh', user: { id: 'user-a' } };
const config = { supabaseUrl: 'https://example.supabase.co', anonKey: 'anon' };

let store: ReturnType<typeof memStore>;
function memStore() {
  const m = new Map<string, string>();
  return { m, getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => { m.set(k, v); }, removeItem: async (k: string) => { m.delete(k); } };
}

beforeEach(async () => {
  vi.clearAllMocks();
  store = memStore();
  await savePendingNativeReset('verifier', store);
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', config.supabaseUrl);
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY', config.anonKey);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function run(fetchFn: any, current: any = signedIn, linkSession: any = unused) {
  return resolveNativeRecoveryLink('rhome://auth/reset-password?code=c', {
    store,
    exchange: async () => ({ session: linkSession, error: null }),
    currentSession: async () => current,
    revokeUnusedSession: (s) => revokeUnusedRecoverySession(s, { ...config, fetchFn }),
  });
}

describe('unused session from a different account reset link', () => {
  it('revokes only the unused session, locally, with its own token', async () => {
    const before = structuredClone(signedIn);
    const fetchFn = vi.fn(async () => ({ ok: true, status: 204 }));
    expect(await run(fetchFn)).toEqual({ status: 'invalid', reason: 'other_account_signed_in' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as any;
    expect(url).toBe('https://example.supabase.co/auth/v1/logout?scope=local');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer unused-b-token');
    expect(JSON.stringify(fetchFn.mock.calls)).not.toContain('signed-in-a-token');
    expect(signedIn).toEqual(before);
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(auth.setSession).not.toHaveBeenCalled();
  });

  it.each(['http', 'network'])('still rejects the link when revocation fails (%s)', async (kind) => {
    const fetchFn = vi.fn(async () => {
      if (kind === 'network') throw new TypeError('Network request failed');
      return { ok: false, status: 500 };
    });
    expect(await run(fetchFn)).toEqual({ status: 'invalid', reason: 'other_account_signed_in' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(await revokeUnusedRecoverySession(unused, { ...config, fetchFn: fetchFn as any })).toBe(false);
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(auth.setSession).not.toHaveBeenCalled();
  });

  it('still rejects the link if the injected revoke throws', async () => {
    const out = await resolveNativeRecoveryLink('rhome://auth/reset-password?code=c', {
      store,
      exchange: async () => ({ session: unused, error: null }),
      currentSession: async () => signedIn,
      revokeUnusedSession: async () => { throw new Error('failed'); },
    });
    expect(out).toEqual({ status: 'invalid', reason: 'other_account_signed_in' });
  });

  it('uses the server revoke by default and revokes when the exchanged session has no user', async () => {
    const fetchFn = vi.fn(async () => ({ ok: true, status: 204 }));
    vi.stubGlobal('fetch', fetchFn);
    const out = await resolveNativeRecoveryLink('rhome://auth/reset-password?code=c', {
      store,
      exchange: async () => ({ session: { ...unused, user: null }, error: null }),
      currentSession: async () => signedIn,
    });
    expect(out).toEqual({ status: 'invalid', reason: 'other_account_signed_in' });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect((fetchFn.mock.calls[0] as any)[0]).toBe('https://example.supabase.co/auth/v1/logout?scope=local');
  });

  it('does not revoke sessions when nobody is signed in', async () => {
    const fetchFn = vi.fn();
    expect((await run(fetchFn, null)).status).toBe('recovery');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('never revokes the signed-in session even if tokens were identical', async () => {
    const fetchFn = vi.fn();
    expect(await run(fetchFn, signedIn, { ...unused, access_token: signedIn.access_token }))
      .toEqual({ status: 'invalid', reason: 'other_account_signed_in' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('is wired into AuthContext', () => {
    const src = readFileSync(resolve(__dirname, '../contexts/AuthContext.tsx'), 'utf8');
    expect(src).toContain('revokeUnusedSession: (unused) => revokeUnusedRecoverySession(unused)');
  });
});
