
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Native Google/Facebook browser sign-in: PKCE binding (Dec 30 2026). Made-up codes/tokens only.

const h = vi.hoisted(() => ({
  platform: 'android' as string,
  store: new Map<string, string>(),
  oauth: vi.fn(),
  openAuth: vi.fn(),
  setSession: vi.fn(),
  getSession: vi.fn(),
  exchange: vi.fn(),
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
    getRandomBytesAsync: async (len: number) => { n++; return Uint8Array.from({ length: len }, (_, i) => (i * 7 + n * 31) % 256); },
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    CryptoEncoding: { BASE64: 'base64', HEX: 'hex' },
    digestStringAsync: async (_a: string, input: string) => {
      const { createHash } = await import('node:crypto');
      return createHash('sha256').update(input).digest('base64');
    },
  };
});
vi.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession() {},
  openAuthSessionAsync: (...a: any[]) => h.openAuth(...a),
}));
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
  return { ...actual, exchangePkceCodeWithoutSaving: (...a: any[]) => h.exchange(...a) };
});

import {
  NATIVE_SOCIAL_PENDING_KEY,
  NATIVE_SOCIAL_PENDING_TTL_MS,
  beginNativeSocialAttempt,
  completeNativeSocialCallback,
  parseNativeSocialCallback,
} from '../utils/nativeSocialPkce';
import { signInWithGoogle, signInWithFacebook, completeNativeSocialColdStart } from '../services/socialAuthService';

const REDIRECT = 'rhome:///';
const TOKEN_LINK = REDIRECT + '#access_token=made-up-access&refresh_token=made-up-refresh&token_type=bearer';
const CODE_LINK = REDIRECT + '?code=made-up-code-1';

const pending = () => { const raw = h.store.get(NATIVE_SOCIAL_PENDING_KEY); return raw ? JSON.parse(raw) : null; };

beforeEach(() => {
  h.platform = 'android';
  h.store.clear();
  for (const f of [h.oauth, h.openAuth, h.setSession, h.getSession, h.exchange]) f.mockReset();
  h.oauth.mockResolvedValue({ data: { url: 'https://project.supabase.co/auth/v1/authorize?provider=google&redirect_to=rhome%3A%2F%2F%2F' }, error: null });
  h.setSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } }, error: null });
  h.getSession.mockResolvedValue({ data: { session: null } });
  h.exchange.mockResolvedValue({ session: { access_token: 'exchanged-access', refresh_token: 'exchanged-refresh' }, error: null });
});

describe('callback parsing', () => {
  it('rejects raw tokens in hash or query, even beside a code', () => {
    expect(parseNativeSocialCallback(TOKEN_LINK)).toEqual({ kind: 'error', reason: 'token_link' });
    expect(parseNativeSocialCallback(REDIRECT + '?access_token=a&refresh_token=b')).toEqual({ kind: 'error', reason: 'token_link' });
    expect(parseNativeSocialCallback(REDIRECT + '?code=c#refresh_token=b')).toEqual({ kind: 'error', reason: 'token_link' });
    expect(parseNativeSocialCallback(REDIRECT + '?id_token=x&state=y')).toEqual({ kind: 'error', reason: 'token_link' });
  });
  it('reads a code and flags errors / missing code', () => {
    expect(parseNativeSocialCallback(CODE_LINK)).toEqual({ kind: 'code', code: 'made-up-code-1' });
    expect(parseNativeSocialCallback(REDIRECT + '?error=access_denied')).toEqual({ kind: 'error', reason: 'provider_error' });
    expect(parseNativeSocialCallback(REDIRECT)).toEqual({ kind: 'error', reason: 'no_code' });
  });
});

describe('completeNativeSocialCallback rules', () => {
  const deps = () => ({ exchange: h.exchange });

  it('code with no pending attempt is ignored and never exchanged', async () => {
    const out = await completeNativeSocialCallback(CODE_LINK, { redirectTo: REDIRECT }, deps());
    expect(out).toEqual({ status: 'ignored', reason: 'no_pending_attempt' });
    expect(h.exchange).not.toHaveBeenCalled();
  });

  it('valid path: exchanges with this device verifier, once', async () => {
    const a = await beginNativeSocialAttempt('google', REDIRECT);
    const v = pending().verifier;
    const out = await completeNativeSocialCallback(CODE_LINK, { provider: 'google', attemptId: a.attemptId, redirectTo: REDIRECT }, deps());
    expect(out.status).toBe('success');
    expect(h.exchange).toHaveBeenCalledWith('made-up-code-1', v);
    expect(pending()).toBeNull();
    const again = await completeNativeSocialCallback(CODE_LINK, { redirectTo: REDIRECT }, deps());
    expect(again).toEqual({ status: 'ignored', reason: 'no_pending_attempt' });
    expect(h.exchange).toHaveBeenCalledTimes(1);
  });

  it('wrong attempt (older attempt id) is ignored and keeps the current attempt', async () => {
    await beginNativeSocialAttempt('google', REDIRECT);
    const out = await completeNativeSocialCallback(CODE_LINK, { provider: 'google', attemptId: 'some-older-attempt', redirectTo: REDIRECT }, deps());
    expect(out.status).toBe('ignored');
    expect(h.exchange).not.toHaveBeenCalled();
    expect(pending()).not.toBeNull();
  });

  it('provider mismatch fails and consumes the attempt', async () => {
    const a = await beginNativeSocialAttempt('facebook', REDIRECT);
    const out = await completeNativeSocialCallback(CODE_LINK, { provider: 'google', attemptId: a.attemptId, redirectTo: REDIRECT }, deps());
    expect(out).toEqual({ status: 'failed', reason: 'provider_mismatch' });
    expect(h.exchange).not.toHaveBeenCalled();
  });

  it('expired attempt fails', async () => {
    const t0 = 1_000_000;
    const a = await beginNativeSocialAttempt('google', REDIRECT, { now: t0 });
    const out = await completeNativeSocialCallback(CODE_LINK, { provider: 'google', attemptId: a.attemptId, redirectTo: REDIRECT }, { exchange: h.exchange, now: () => t0 + NATIVE_SOCIAL_PENDING_TTL_MS + 1 });
    expect(out).toEqual({ status: 'failed', reason: 'expired_attempt' });
    expect(h.exchange).not.toHaveBeenCalled();
    expect(pending()).toBeNull();
  });

  it('crafted token link during a pending attempt fails and is never exchanged', async () => {
    const a = await beginNativeSocialAttempt('google', REDIRECT);
    const out = await completeNativeSocialCallback(TOKEN_LINK, { provider: 'google', attemptId: a.attemptId, redirectTo: REDIRECT }, deps());
    expect(out).toEqual({ status: 'failed', reason: 'token_link' });
    expect(h.exchange).not.toHaveBeenCalled();
  });

  it('a code the server rejects (wrong verifier) fails', async () => {
    h.exchange.mockResolvedValue({ session: null, error: { message: 'invalid request' } });
    const a = await beginNativeSocialAttempt('google', REDIRECT);
    const out = await completeNativeSocialCallback(CODE_LINK, { provider: 'google', attemptId: a.attemptId, redirectTo: REDIRECT }, deps());
    expect(out.status).toBe('failed');
  });

  it('reset links, calendar and invite links are not social redirects', async () => {
    await beginNativeSocialAttempt('google', REDIRECT);
    for (const u of ['rhome://auth/reset-password?code=x', 'rhome://groups/accept?code=x', 'rhome://calendar/callback?code=x', 'rhome://l/123']) {
      expect(await completeNativeSocialCallback(u, { redirectTo: REDIRECT }, deps())).toEqual({ status: 'ignored', reason: 'not_social_redirect' });
    }
    expect(pending()).not.toBeNull();
  });
});

for (const platform of ['android', 'ios']) {
  describe('signInWithGoogle / Facebook through the real service on ' + platform, () => {
    beforeEach(() => { h.platform = platform; });

    it('sends an S256 challenge and stores the verifier on the device', async () => {
      h.openAuth.mockResolvedValue({ type: 'cancel' });
      await signInWithGoogle();
      const opened: string = h.openAuth.mock.calls[0][0];
      const u = new URL(opened);
      expect(u.searchParams.get('code_challenge_method')).toBe('s256');
      expect((u.searchParams.get('code_challenge') || '').length).toBeGreaterThan(20);
      expect(h.openAuth.mock.calls[0][1]).toBe(REDIRECT);
      expect(h.oauth.mock.calls[0][0].options.redirectTo).toBe(REDIRECT);
    });

    it('crafted token link delivered as the result never sets a session', async () => {
      h.openAuth.mockResolvedValue({ type: 'success', url: TOKEN_LINK });
      const r = await signInWithGoogle();
      expect(r.success).toBe(false);
      expect(h.setSession).not.toHaveBeenCalled();
      expect(h.exchange).not.toHaveBeenCalled();
    });

    it('valid code path signs in with the exchanged session', async () => {
      h.openAuth.mockResolvedValue({ type: 'success', url: CODE_LINK });
      const r = await signInWithGoogle();
      expect(r.success).toBe(true);
      expect(h.exchange).toHaveBeenCalledTimes(1);
      expect(h.setSession).toHaveBeenCalledWith({ access_token: 'exchanged-access', refresh_token: 'exchanged-refresh' });
    });

    it('Facebook uses the same protection', async () => {
      h.openAuth.mockResolvedValue({ type: 'success', url: TOKEN_LINK });
      expect((await signInWithFacebook()).success).toBe(false);
      expect(h.setSession).not.toHaveBeenCalled();
      h.openAuth.mockResolvedValue({ type: 'success', url: CODE_LINK });
      expect((await signInWithFacebook()).success).toBe(true);
      expect(pending()).toBeNull();
    });

    it('cancel then retry: cancel clears the attempt; the retry gets a new verifier and works', async () => {
      h.openAuth.mockResolvedValueOnce({ type: 'cancel' });
      expect((await signInWithGoogle()).success).toBe(false);
      expect(pending()).toBeNull();
      // A late code from the cancelled attempt cannot sign in.
      expect(await completeNativeSocialColdStart(CODE_LINK)).toBe(false);

      let firstChallenge = '';
      h.openAuth.mockImplementationOnce(async (url: string) => { firstChallenge = new URL(url).searchParams.get('code_challenge')!; return { type: 'dismiss' }; });
      await signInWithGoogle();
      let secondChallenge = '';
      let storedVerifier = '';
      h.openAuth.mockImplementationOnce(async (url: string) => {
        secondChallenge = new URL(url).searchParams.get('code_challenge')!;
        storedVerifier = pending().verifier;
        return { type: 'success', url: CODE_LINK };
      });
      expect((await signInWithGoogle()).success).toBe(true);
      expect(secondChallenge).not.toBe(firstChallenge);
      expect(h.exchange.mock.calls[0][1]).toBe(storedVerifier);
    });

    it('a reused code cannot sign in twice', async () => {
      h.openAuth.mockResolvedValue({ type: 'success', url: CODE_LINK });
      expect((await signInWithGoogle()).success).toBe(true);
      h.setSession.mockClear();
      expect(await completeNativeSocialColdStart(CODE_LINK)).toBe(false);
      expect(h.setSession).not.toHaveBeenCalled();
    });
  });
}

describe('cold start', () => {
  it('crafted token link on cold start does nothing', async () => {
    await beginNativeSocialAttempt('google', REDIRECT);
    expect(await completeNativeSocialColdStart(TOKEN_LINK)).toBe(false);
    expect(h.setSession).not.toHaveBeenCalled();
  });
  it('code with no pending attempt on cold start does nothing', async () => {
    expect(await completeNativeSocialColdStart(CODE_LINK)).toBe(false);
    expect(h.exchange).not.toHaveBeenCalled();
  });
  it('valid code with a pending attempt completes the sign-in', async () => {
    await beginNativeSocialAttempt('google', REDIRECT);
    expect(await completeNativeSocialColdStart(CODE_LINK)).toBe(true);
    expect(h.setSession).toHaveBeenCalledTimes(1);
    expect(await completeNativeSocialColdStart(CODE_LINK)).toBe(false);
  });
  it('expired pending attempt on cold start does nothing', async () => {
    await beginNativeSocialAttempt('google', REDIRECT, { now: Date.now() - NATIVE_SOCIAL_PENDING_TTL_MS - 5 });
    expect(await completeNativeSocialColdStart(CODE_LINK)).toBe(false);
    expect(h.setSession).not.toHaveBeenCalled();
  });
  it('reset link is left to the reset handler', async () => {
    await beginNativeSocialAttempt('google', REDIRECT);
    expect(await completeNativeSocialColdStart('rhome://auth/reset-password?code=x')).toBe(false);
    expect(pending()).not.toBeNull();
  });
  it('does nothing on web', async () => {
    h.platform = 'web';
    await beginNativeSocialAttempt('google', REDIRECT);
    expect(await completeNativeSocialColdStart(CODE_LINK)).toBe(false);
  });
});
