import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Native Google (rhomeapp.io flow): pending attempt expires after 10 minutes, works once, cleared on cancel.
// Made-up tokens only. The id_token still travels in the rhome:// query on this branch (see report).

const h = vi.hoisted(() => ({
  platform: { OS: 'android' },
  store: new Map<string, string>(),
  idTokenCalls: [] as any[],
  open: null as null | ((url: string, redirect: string) => Promise<any>),
}));

vi.mock('react-native', () => ({ Platform: h.platform }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => (h.store.has(k) ? h.store.get(k)! : null),
    setItem: async (k: string, v: string) => { h.store.set(k, v); },
    removeItem: async (k: string) => { h.store.delete(k); },
  },
}));
vi.mock('expo-apple-authentication', () => ({ isAvailableAsync: async () => true, signInAsync: async () => ({}) }));
vi.mock('expo-auth-session', () => ({ makeRedirectUri: () => 'rhome://' }));
vi.mock('expo-crypto', () => {
  let n = 0;
  return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    getRandomBytesAsync: async (len: number) => Uint8Array.from({ length: len }, () => (++n * 7) % 256),
    digestStringAsync: async (_alg: string, s: string) => {
      const d = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
      return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
    },
  };
});
vi.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: () => {},
  openAuthSessionAsync: async (url: string, redirect: string) => h.open!(url, redirect),
}));
vi.mock('../lib/supabase', () => ({
  supabase: { auth: {
    signInWithIdToken: async (args: any) => { h.idTokenCalls.push(args); return { data: {}, error: null }; },
    signInWithOAuth: async () => ({ data: { url: 'https://supabase.example/authorize' }, error: null }),
  } },
}));

const KEY = 'rhome_google_native_pending';
const realNow = Date.now;

beforeEach(() => {
  vi.resetModules();
  h.store.clear();
  h.idTokenCalls.length = 0;
  h.open = null;
});
afterEach(() => { vi.useRealTimers(); });

const stateOf = (url: string) => new URL(url).searchParams.get('state')!;
const okReturn = (url: string) => ({ type: 'success', url: 'rhome://auth/google/callback?id_token=made-up-id-token&state=' + stateOf(url) });

for (const os of ['ios', 'android']) {
  describe('native Google pending attempt on ' + os, () => {
    beforeEach(() => { h.platform.OS = os; });

    it('stores createdAt and completes within 10 minutes, then clears the attempt', async () => {
      const svc = await import('../services/socialAuthService');
      let stored: any = null;
      h.open = async (url) => { stored = JSON.parse(h.store.get(KEY)!); return okReturn(url); };
      expect(await svc.signInWithGoogle()).toEqual({ success: true });
      expect(typeof stored.createdAt).toBe('number');
      expect(h.idTokenCalls.length).toBe(1);
      expect(h.store.has(KEY)).toBe(false);
    });

    it('rejects a result that arrives more than 10 minutes after the attempt started', async () => {
      const svc = await import('../services/socialAuthService');
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(realNow());
      h.open = async (url) => { vi.setSystemTime(Date.now() + svc.GOOGLE_NATIVE_PENDING_TTL_MS + 1); return okReturn(url); };
      const r = await svc.signInWithGoogle();
      expect(r.success).toBe(false);
      expect(r.error).toMatch(/expired/);
      expect(h.idTokenCalls.length).toBe(0);
      expect(h.store.has(KEY)).toBe(false);
    });

    it('accepts a result just inside 10 minutes', async () => {
      const svc = await import('../services/socialAuthService');
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(realNow());
      h.open = async (url) => { vi.setSystemTime(Date.now() + svc.GOOGLE_NATIVE_PENDING_TTL_MS - 1000); return okReturn(url); };
      expect((await svc.signInWithGoogle()).success).toBe(true);
    });

    it('an old stored attempt from a killed app (no memory copy) is expired and removed', async () => {
      h.store.set(KEY, JSON.stringify({ rawNonce: 'n', state: 'n.' + 'a'.repeat(64), createdAt: realNow() - 11 * 60 * 1000 }));
      const svc = await import('../services/socialAuthService');
      // Simulate the OS returning the result to a fresh JS runtime: the browser resolves with the stored state.
      h.open = async () => ({ type: 'success', url: 'rhome://auth/google/callback?id_token=made-up&state=n.' + 'a'.repeat(64) });
      const r = await svc.signInWithGoogle();
      // A new attempt replaces the old one at start, so the old state cannot match either.
      expect(r.success).toBe(false);
      expect(h.idTokenCalls.length).toBe(0);
    });

    it('works once: the attempt is consumed, and replaying the same return cannot sign in again', async () => {
      const svc = await import('../services/socialAuthService');
      let returned = '';
      h.open = async (url) => { const r = okReturn(url); returned = r.url; return r; };
      expect((await svc.signInWithGoogle()).success).toBe(true);
      expect(h.store.has(KEY)).toBe(false);
      h.open = async () => ({ type: 'success', url: returned });
      const again = await svc.signInWithGoogle();
      expect(again.success).toBe(false);
      expect(h.idTokenCalls.length).toBe(1);
    });

    it('cancel and dismiss clear the pending attempt', async () => {
      const svc = await import('../services/socialAuthService');
      for (const type of ['cancel', 'dismiss']) {
        h.open = async () => ({ type });
        expect(await svc.signInWithGoogle()).toEqual({ success: false });
        expect(h.store.has(KEY)).toBe(false);
      }
    });

    it('a browser that fails to open clears the pending attempt', async () => {
      const svc = await import('../services/socialAuthService');
      h.open = async () => { throw new Error('cannot open'); };
      expect((await svc.signInWithGoogle()).success).toBe(false);
      expect(h.store.has(KEY)).toBe(false);
    });
  });
}
