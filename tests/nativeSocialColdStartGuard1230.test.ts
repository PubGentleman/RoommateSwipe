import { beforeEach, describe, expect, it, vi } from 'vitest';

// Native social cold start: wait for the initial load, never replace a different signed-in account,
// keep the same account's session; junk rhome:/// link mid sign-in. Made-up codes/tokens only.

const h = vi.hoisted(() => ({
  platform: 'android' as string,
  store: new Map<string, string>(),
  oauth: vi.fn(),
  openAuth: vi.fn(),
  setSession: vi.fn(),
  getSession: vi.fn(),
  exchange: vi.fn(),
  revoke: vi.fn(),
  redirect: 'rhome:///',
}));

vi.mock('react-native', () => ({ Platform: { get OS() { return h.platform; }, select: (o: any) => o[h.platform] ?? o.default } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => (h.store.has(k) ? h.store.get(k)! : null),
    setItem: async (k: string, v: string) => { h.store.set(k, v); },
    removeItem: async (k: string) => { h.store.delete(k); },
  },
}));
vi.mock('expo-crypto', () => {
  let n = 0;
  return {
    getRandomBytesAsync: async (len: number) => { n++; return Uint8Array.from({ length: len }, (_, i) => (i * 11 + n * 17) % 256); },
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    CryptoEncoding: { BASE64: 'base64', HEX: 'hex' },
    digestStringAsync: async (_a: string, input: string) => {
      const { createHash } = await import('node:crypto');
      return createHash('sha256').update(input).digest('base64');
    },
  };
});
vi.mock('expo-web-browser', () => ({ maybeCompleteAuthSession() {}, openAuthSessionAsync: (...a: any[]) => h.openAuth(...a) }));
vi.mock('expo-auth-session', () => ({ makeRedirectUri: () => h.redirect }));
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
  return {
    ...actual,
    exchangePkceCodeWithoutSaving: (...a: any[]) => h.exchange(...a),
    revokeUnusedRecoverySession: (...a: any[]) => h.revoke(...a),
  };
});

import { readFileSync } from 'node:fs';
import { NATIVE_SOCIAL_PENDING_KEY, beginNativeSocialAttempt } from '../utils/nativeSocialPkce';
import {
  signInWithGoogle,
  signInWithFacebook,
  completeNativeSocialColdStart,
  completeNativeSocialColdStartDetailed,
} from '../services/socialAuthService';

const REDIRECT = 'rhome:///';
const CODE_LINK = REDIRECT + '?code=made-up-code-cold';
const TOKEN_LINK = REDIRECT + '#access_token=made-up-access&refresh_token=made-up-refresh';
const FRESH = { access_token: 'fresh-access', refresh_token: 'fresh-refresh', user: { id: 'user-A' } };
const pending = () => { const raw = h.store.get(NATIVE_SOCIAL_PENDING_KEY); return raw ? JSON.parse(raw) : null; };
const signedInAs = (id: string, token = 'current-access') =>
  h.getSession.mockResolvedValue({ data: { session: { access_token: token, refresh_token: 'current-refresh', user: { id } } } });

beforeEach(() => {
  h.platform = 'android';
  h.store.clear();
  for (const f of [h.oauth, h.openAuth, h.setSession, h.getSession, h.exchange, h.revoke]) f.mockReset();
  h.oauth.mockResolvedValue({ data: { url: 'https://project.supabase.co/auth/v1/authorize?provider=google&redirect_to=rhome%3A%2F%2F%2F' }, error: null });
  h.setSession.mockResolvedValue({ data: { session: { user: { id: 'user-A' } } }, error: null });
  h.getSession.mockResolvedValue({ data: { session: null } });
  h.exchange.mockResolvedValue({ session: { ...FRESH }, error: null });
  h.revoke.mockResolvedValue(true);
});

describe('AuthContext cold-start wiring', () => {
  const src = readFileSync(new URL('../contexts/AuthContext.tsx', import.meta.url), 'utf8');
  it('waits for the initial user load before completing a native social cold start', () => {
    const start = src.indexOf('Cold start after a native Google/Facebook browser sign-in');
    expect(start).toBeGreaterThan(0);
    const block = src.slice(start, src.indexOf('completeNativeSocialColdStart(url', start));
    expect(block).toContain('await initialLoadPromiseRef.current');
    expect(src.slice(start, start + 900)).toContain('waitForInitialLoad: () => initialLoadPromiseRef.current');
  });
});

for (const platform of ['android', 'ios']) {
  for (const provider of ['google', 'facebook'] as const) {
    describe(`cold start ${provider} on ${platform}`, () => {
      beforeEach(() => { h.platform = platform; });

      it('load race: does not read or set any session until the initial load finishes', async () => {
        await beginNativeSocialAttempt(provider, REDIRECT);
        let release!: () => void;
        const load = new Promise<void>((r) => { release = r; });
        const p = completeNativeSocialColdStartDetailed(CODE_LINK, { waitForInitialLoad: () => load });
        await new Promise((r) => setTimeout(r, 20));
        expect(h.exchange).not.toHaveBeenCalled();
        expect(h.getSession).not.toHaveBeenCalled();
        expect(h.setSession).not.toHaveBeenCalled();
        expect(pending()).not.toBeNull();
        release();
        expect((await p).result).toBe('signed_in');
        expect(h.setSession).toHaveBeenCalledTimes(1);
      });

      it('load race: an account restored by the initial load is seen, so a different account is not replaced', async () => {
        await beginNativeSocialAttempt(provider, REDIRECT);
        let release!: () => void;
        const load = new Promise<void>((r) => { release = r; });
        const p = completeNativeSocialColdStartDetailed(CODE_LINK, { waitForInitialLoad: () => load });
        await new Promise((r) => setTimeout(r, 10));
        signedInAs('user-B'); // initial load restores user-B while the cold start waits
        release();
        expect((await p).result).toBe('other_account_signed_in');
        expect(h.setSession).not.toHaveBeenCalled();
      });

      it('different account signed in: rejected, only the unused session revoked with its own token', async () => {
        await beginNativeSocialAttempt(provider, REDIRECT);
        signedInAs('user-B');
        const out = await completeNativeSocialColdStartDetailed(CODE_LINK);
        expect(out).toEqual({ signedIn: false, result: 'other_account_signed_in' });
        expect(h.setSession).not.toHaveBeenCalled();
        expect(h.revoke).toHaveBeenCalledTimes(1);
        expect(h.revoke.mock.calls[0][0]).toMatchObject({ access_token: 'fresh-access' });
        expect(JSON.stringify(h.revoke.mock.calls[0])).not.toContain('current-access');
      });

      it('failed revoke still rejects and keeps the signed-in account', async () => {
        await beginNativeSocialAttempt(provider, REDIRECT);
        signedInAs('user-B');
        h.revoke.mockRejectedValueOnce(new Error('network'));
        expect(await completeNativeSocialColdStart(CODE_LINK)).toBe(false);
        h.revoke.mockResolvedValueOnce(false);
        await beginNativeSocialAttempt(provider, REDIRECT);
        expect(await completeNativeSocialColdStart(CODE_LINK)).toBe(false);
        expect(h.setSession).not.toHaveBeenCalled();
      });

      it('same account already signed in: keeps its session and ends only the unused new session', async () => {
        await beginNativeSocialAttempt(provider, REDIRECT);
        signedInAs('user-A');
        const out = await completeNativeSocialColdStartDetailed(CODE_LINK);
        expect(out).toEqual({ signedIn: true, result: 'kept_same_account' });
        expect(h.setSession).not.toHaveBeenCalled();
        expect(h.revoke).toHaveBeenCalledTimes(1);
        expect(h.revoke.mock.calls[0][0]).toMatchObject({ access_token: 'fresh-access' });
      });

      it('nobody signed in: applies the exchanged session and revokes nothing', async () => {
        await beginNativeSocialAttempt(provider, REDIRECT);
        expect(await completeNativeSocialColdStart(CODE_LINK)).toBe(true);
        expect(h.setSession).toHaveBeenCalledWith({ access_token: 'fresh-access', refresh_token: 'fresh-refresh' });
        expect(h.revoke).not.toHaveBeenCalled();
      });

      it('crafted token link on cold start with another account signed in changes nothing', async () => {
        await beginNativeSocialAttempt(provider, REDIRECT);
        signedInAs('user-B');
        expect(await completeNativeSocialColdStart(TOKEN_LINK)).toBe(false);
        expect(h.setSession).not.toHaveBeenCalled();
        expect(h.revoke).not.toHaveBeenCalled();
      });
    });

    describe(`junk rhome:/// link during ${provider} sign-in on ${platform}`, () => {
      const signIn = provider === 'google' ? signInWithGoogle : signInWithFacebook;
      beforeEach(() => { h.platform = platform; });

      for (const junk of ['rhome:///', 'rhome:///?', 'rhome:///#', 'rhome:///junk/path', 'rhome:///?foo=bar']) {
        it(`"${junk}" only fails that attempt with a clear try-again message`, async () => {
          h.openAuth.mockResolvedValueOnce({ type: 'success', url: junk });
          const r = await signIn();
          expect(r).toEqual({ success: false, error: 'Could not complete sign-in. Please try again.' });
          expect(h.setSession).not.toHaveBeenCalled();
          expect(h.exchange).not.toHaveBeenCalled();
          expect(pending()).toBeNull(); // the pending attempt is used up
        });
      }

      it('immediate retry works with a new verifier; a late code from the junked attempt cannot sign in', async () => {
        let firstVerifier = '';
        h.openAuth.mockImplementationOnce(async () => { firstVerifier = pending().verifier; return { type: 'success', url: 'rhome:///' }; });
        expect((await signIn()).success).toBe(false);
        // Late delivery of the real code from the failed attempt: nothing pending, no sign-in.
        expect(await completeNativeSocialColdStart(CODE_LINK)).toBe(false);
        expect(h.setSession).not.toHaveBeenCalled();

        let retryVerifier = '';
        h.openAuth.mockImplementationOnce(async () => { retryVerifier = pending().verifier; return { type: 'success', url: CODE_LINK }; });
        expect((await signIn()).success).toBe(true);
        expect(retryVerifier).not.toBe(firstVerifier);
        expect(h.exchange).toHaveBeenCalledTimes(1);
        expect(h.exchange.mock.calls[0][1]).toBe(retryVerifier);
        expect(h.setSession).toHaveBeenCalledTimes(1);
      });
    });
  }
}
