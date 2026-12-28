import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => ({
  platform: { OS: 'web' },
  idTokenCalls: [] as any[],
  oauthCalls: [] as any[],
  authResult: null as string | null,
  idTokenError: null as any,
}));

vi.mock('react-native', () => ({ Platform: h.platform }));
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
  openAuthSessionAsync: async (url: string, redirect: string) => {
    (globalThis as any).__lastAuth = { url, redirect };
    return h.authResult ? { type: 'success', url: h.authResult } : { type: 'cancel' };
  },
}));
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithIdToken: async (args: any) => { h.idTokenCalls.push(args); return { data: {}, error: h.idTokenError }; },
      signInWithOAuth: async (args: any) => { h.oauthCalls.push(args); return { data: { url: 'https://supabase.example/authorize' }, error: null }; },
    },
  },
}));

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    _m: m,
  };
}

async function sha256(s: string) {
  const d = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

beforeEach(() => {
  vi.resetModules();
  h.idTokenCalls.length = 0;
  h.oauthCalls.length = 0;
  h.authResult = null;
  h.idTokenError = null;
});

describe('web service flow', () => {
  function setupWindow(origin: string, pathname = '/login') {
    const ss = memoryStorage();
    const assigned: string[] = [];
    (globalThis as any).window = {
      location: { origin, pathname, search: '', href: origin + pathname, assign: (u: string) => assigned.push(u) },
      sessionStorage: ss,
      history: { replaceState: () => {} },
    };
    return { ss, assigned };
  }

  it('on rhomeapp.io stores nonce/state/return and navigates to Google with the hashed nonce', async () => {
    h.platform.OS = 'web';
    const { ss, assigned } = setupWindow('https://rhomeapp.io', '/discover');
    const svc = await import('../services/socialAuthService');
    const res = await svc.signInWithGoogle();
    expect(res.success).toBe(true);
    expect(assigned.length).toBe(1);
    const u = new URL(assigned[0]);
    expect(u.searchParams.get('redirect_uri')).toBe('https://rhomeapp.io/auth/google/callback');
    expect(u.searchParams.get('client_id')).toBe('646977168344-pg6c04lad1o6oqi27gtno0m8s31jjrtq.apps.googleusercontent.com');
    const state = ss.getItem('rhome_google_oauth_state')!;
    expect(state).toMatch(/^w\.[0-9a-f]{64}$/);
    expect(u.searchParams.get('state')).toBe(state);
    expect(u.searchParams.get('nonce')).toBe(await sha256(ss.getItem('rhome_google_oauth_nonce')!));
    expect(ss.getItem('rhome_google_oauth_return')).toBe('/discover');
    expect(h.oauthCalls.length).toBe(0);
  });

  it('on localhost falls back to Supabase browser OAuth', async () => {
    h.platform.OS = 'web';
    const { assigned } = setupWindow('http://localhost:8081');
    const svc = await import('../services/socialAuthService');
    await svc.signInWithGoogle();
    expect(assigned.length).toBe(0);
    expect(h.oauthCalls[0]?.provider).toBe('google');
  });

  it('completes a pending web sign-in with signInWithIdToken and clears storage once', async () => {
    h.platform.OS = 'web';
    const { ss } = setupWindow('https://rhomeapp.io');
    const state = 'w.' + 'a'.repeat(64);
    ss.setItem('rhome_google_oauth_state', state);
    ss.setItem('rhome_google_oauth_nonce', 'raw-nonce');
    ss.setItem('rhome_google_oauth_pending', JSON.stringify({ state, id_token: 'tok' }));
    const svc = await import('../services/socialAuthService');
    await svc.completePendingWebGoogleSignIn();
    await svc.completePendingWebGoogleSignIn();
    expect(h.idTokenCalls).toEqual([{ provider: 'google', token: 'tok', nonce: 'raw-nonce' }]);
    expect(ss._m.size).toBe(0);
    expect(svc.peekOAuthError()).toBeNull();
  });

  it('rejects a pending token whose state does not match, and surfaces Google errors', async () => {
    h.platform.OS = 'web';
    const { ss } = setupWindow('https://rhomeapp.io');
    ss.setItem('rhome_google_oauth_state', 'w.' + 'a'.repeat(64));
    ss.setItem('rhome_google_oauth_nonce', 'raw');
    ss.setItem('rhome_google_oauth_pending', JSON.stringify({ state: 'w.' + 'b'.repeat(64), id_token: 'tok' }));
    let svc = await import('../services/socialAuthService');
    await svc.completePendingWebGoogleSignIn();
    expect(h.idTokenCalls.length).toBe(0);
    expect(svc.peekOAuthError()).toMatch(/expired/);

    vi.resetModules();
    const w2 = setupWindow('https://rhomeapp.io');
    const st = 'w.' + 'c'.repeat(64);
    w2.ss.setItem('rhome_google_oauth_state', st);
    w2.ss.setItem('rhome_google_oauth_nonce', 'raw');
    w2.ss.setItem('rhome_google_oauth_pending', JSON.stringify({ state: st, error: 'access_denied' }));
    svc = await import('../services/socialAuthService');
    await svc.completePendingWebGoogleSignIn();
    expect(h.idTokenCalls.length).toBe(0);
    expect(svc.peekOAuthError()).toBe('Sign-in was cancelled.');
  });

  it('surfaces a Supabase exchange error', async () => {
    h.platform.OS = 'web';
    h.idTokenError = { message: 'Nonces mismatch' };
    const { ss } = setupWindow('https://rhomeapp.io');
    const st = 'w.' + 'd'.repeat(64);
    ss.setItem('rhome_google_oauth_state', st);
    ss.setItem('rhome_google_oauth_nonce', 'raw');
    ss.setItem('rhome_google_oauth_pending', JSON.stringify({ state: st, id_token: 'tok' }));
    const svc = await import('../services/socialAuthService');
    await svc.completePendingWebGoogleSignIn();
    expect(svc.peekOAuthError()).toBe('Nonces mismatch');
  });
});

describe('native service flow (iOS and Android)', () => {
  for (const os of ['ios', 'android']) {
    it(os + ': opens Google, verifies state, exchanges the id_token with the raw nonce', async () => {
      h.platform.OS = os;
      const svc = await import('../services/socialAuthService');
      // Capture the state sent to Google by intercepting the returned URL.
      const wb = await import('expo-web-browser');
      const orig = wb.openAuthSessionAsync;
      let sentState = '';
      let sentNonce = '';
      (wb as any).openAuthSessionAsync = async (url: string, redirect: string) => {
        const u = new URL(url);
        sentState = u.searchParams.get('state')!;
        sentNonce = u.searchParams.get('nonce')!;
        expect(redirect).toBe('rhome://auth/google/callback');
        expect(u.searchParams.get('redirect_uri')).toBe('https://rhomeapp.io/auth/google/callback');
        return { type: 'success', url: 'rhome://auth/google/callback?id_token=native-tok&state=' + sentState };
      };
      const res = await svc.signInWithGoogle();
      (wb as any).openAuthSessionAsync = orig;
      expect(res).toEqual({ success: true });
      expect(sentState).toMatch(/^n\.[0-9a-f]{64}$/);
      expect(h.idTokenCalls.length).toBe(1);
      expect(h.idTokenCalls[0].provider).toBe('google');
      expect(h.idTokenCalls[0].token).toBe('native-tok');
      expect(await sha256(h.idTokenCalls[0].nonce)).toBe(sentNonce);
    });

    it(os + ': rejects a mismatched state and treats cancel as a silent failure', async () => {
      h.platform.OS = os;
      let svc = await import('../services/socialAuthService');
      const wb: any = await import('expo-web-browser');
      wb.openAuthSessionAsync = async () => ({ type: 'success', url: 'rhome://auth/google/callback?id_token=t&state=n.' + '0'.repeat(64) });
      let res = await svc.signInWithGoogle();
      expect(res.success).toBe(false);
      expect(res.error).toMatch(/expired/);
      expect(h.idTokenCalls.length).toBe(0);

      vi.resetModules();
      svc = await import('../services/socialAuthService');
      const wb2: any = await import('expo-web-browser');
      wb2.openAuthSessionAsync = async () => ({ type: 'cancel' });
      res = await svc.signInWithGoogle();
      expect(res).toEqual({ success: false });
    });
  }

  it('facebook on native still uses Supabase browser OAuth', async () => {
    h.platform.OS = 'ios';
    const svc = await import('../services/socialAuthService');
    const wb: any = await import('expo-web-browser');
    wb.openAuthSessionAsync = async () => ({ type: 'cancel' });
    await svc.signInWithFacebook();
    expect(h.oauthCalls[0]?.provider).toBe('facebook');
  });
});
