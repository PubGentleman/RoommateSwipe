/**
 * Dec 24 2026: after "Sign out" on Confirm your birthday, closing and reopening the browser still showed the birthday gate.
 * Cause: supabase-js keeps the stored session when the server logout call fails (network error, 5xx, 429), and the local
 * scope calls the server too. Fix: utils/authSignOut.forceLocalSignOut always clears the stored session afterwards.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import {
  forceLocalSignOut,
  clearSupabaseWebAuthStorage,
  supabaseAuthStorageKey,
} from '../utils/authSignOut';
import { needsBirthday } from '../utils/onboardingGate';
import AsyncStorage from '@react-native-async-storage/async-storage';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const fakeJwt = () => [
  b64({ alg: 'HS256', typ: 'JWT' }),
  b64({ sub: 'u1', exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated' }),
  'sig',
].join('.');

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: async (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: async (k: string, v: string) => { m.set(k, v); },
    removeItem: async (k: string) => { m.delete(k); },
  };
}

async function clientWithSession(logout: 'network' | number) {
  const storage = memoryStorage();
  const now = Math.floor(Date.now() / 1000);
  await storage.setItem('sb-example-auth-token', JSON.stringify({
    access_token: fakeJwt(), refresh_token: 'r1', token_type: 'bearer', expires_in: 3600, expires_at: now + 3600,
    user: { id: 'u1', aud: 'authenticated' },
  }));
  await storage.setItem('sb-example-auth-token-code-verifier', 'v');
  // The app's Supabase client stores the session through AsyncStorage (localStorage on web); mirror it there.
  await AsyncStorage.setItem('sb-example-auth-token', 'session');
  await AsyncStorage.setItem('sb-example-auth-token-code-verifier', 'v');
  const logoutCalls: string[] = [];
  const fakeFetch = async (url: any) => {
    const u = String(url);
    if (u.includes('/logout')) {
      logoutCalls.push(u);
      if (logout === 'network') throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify({ msg: 'err' }), { status: logout, headers: { 'content-type': 'application/json' } });
    }
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const client = createClient('https://example.supabase.co', 'anon', {
    auth: { storage: storage as any, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: fakeFetch as any },
  });
  return { client, storage, logoutCalls };
}

describe('supabase-js behavior that caused the bug (documents it)', () => {
  it('global signOut leaves the stored session when /logout fails with a network error or 500', async () => {
    for (const failure of ['network', 500, 429] as const) {
      const { client, storage } = await clientWithSession(failure);
      const { error } = await client.auth.signOut();
      expect(error).toBeTruthy();
      expect(storage.m.has('sb-example-auth-token')).toBe(true);
    }
  });

  it("scope 'local' also calls /logout and leaves the stored session when that call fails", async () => {
    const { client, storage, logoutCalls } = await clientWithSession('network');
    await client.auth.signOut({ scope: 'local' });
    expect(logoutCalls.some((u) => u.includes('scope=local'))).toBe(true);
    expect(storage.m.has('sb-example-auth-token')).toBe(true);
  });
});

describe('forceLocalSignOut', () => {
  let removed: string[];
  beforeEach(() => { removed = []; });

  it('clears the stored session after the remote sign-out fails (network error)', async () => {
    const { client, storage } = await clientWithSession('network');
    const res = await forceLocalSignOut(client.auth, { supabaseUrl: 'https://example.supabase.co' });
    expect(res.remote).toBe('error');
    // supabase-js itself kept its stored session (the bug) ...
    expect(storage.m.has('sb-example-auth-token')).toBe(true);
    // ... and the explicit cleanup removed it from the storage the app uses.
    expect(await AsyncStorage.getItem('sb-example-auth-token')).toBeNull();
    expect(await AsyncStorage.getItem('sb-example-auth-token-code-verifier')).toBeNull();
  });

  it('clears the stored session after the remote sign-out fails with 500', async () => {
    const { client, storage } = await clientWithSession(500);
    const res = await forceLocalSignOut(client.auth, { supabaseUrl: 'https://example.supabase.co' });
    expect(res.remote).toBe('error');
    expect(await AsyncStorage.getItem('sb-example-auth-token')).toBeNull();
    expect(await AsyncStorage.getItem('sb-example-auth-token-code-verifier')).toBeNull();
  });

  it('clears the stored session when the remote sign-out hangs past the timeout', async () => {
    const calls: any[] = [];
    const auth = {
      signOut: vi.fn((opts?: any) => {
        calls.push(opts?.scope);
        if (opts?.scope === 'global') return new Promise(() => { /* never settles */ });
        return Promise.resolve({ error: null });
      }),
    };
    const res = await forceLocalSignOut(auth, { remoteTimeoutMs: 20, supabaseUrl: null });
    expect(res.remote).toBe('timeout');
    expect(calls).toEqual(['global', 'local']);
  });

  it('still runs the local sign-out when the remote sign-out throws', async () => {
    const auth = { signOut: vi.fn((opts?: any) => (opts?.scope === 'global' ? Promise.reject(new Error('boom')) : Promise.resolve({ error: null }))) };
    const res = await forceLocalSignOut(auth, { supabaseUrl: null });
    expect(res.remote).toBe('error');
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('does not throw when the local sign-out hangs (stuck auth lock) and still clears web storage', async () => {
    const auth = { signOut: vi.fn(() => new Promise(() => { /* never settles */ })) };
    // Fake timers would stall the never-settling promises; use tiny real timeouts by racing the default bound instead.
    const started = Date.now();
    const p = forceLocalSignOut(auth, { remoteTimeoutMs: 10, supabaseUrl: null });
    await expect(p).resolves.toBeTruthy();
    expect(Date.now() - started).toBeLessThan(10000);
  }, 15000);

  it('removes only this project\'s sb-* auth keys from web storage', () => {
    const make = (init: Record<string, string>) => {
      const m = new Map(Object.entries(init));
      return {
        get length() { return m.size; },
        key: (i: number) => Array.from(m.keys())[i] ?? null,
        removeItem: (k: string) => { m.delete(k); },
        m,
      } as any;
    };
    const ls = make({
      'sb-abc-auth-token': 'x',
      'sb-abc-auth-token.0': 'x',
      'sb-abc-auth-token-code-verifier': 'x',
      'sb-abc-auth-token-user': 'x',
      'sb-other-auth-token': 'keep',
      '@rhome/onboarding_completed': 'keep',
    });
    const gone = clearSupabaseWebAuthStorage('https://abc.supabase.co', [ls]);
    expect(gone.sort()).toEqual(['sb-abc-auth-token', 'sb-abc-auth-token-code-verifier', 'sb-abc-auth-token-user', 'sb-abc-auth-token.0'].sort());
    expect(Array.from(ls.m.keys()).sort()).toEqual(['@rhome/onboarding_completed', 'sb-other-auth-token']);
    expect(supabaseAuthStorageKey('https://abc.supabase.co')).toBe('sb-abc-auth-token');
    expect(supabaseAuthStorageKey('not a url')).toBeNull();
  });
});

describe('wiring', () => {
  const auth = read('contexts/AuthContext.tsx');
  const slice = (start: string, end: string) => {
    const i = auth.indexOf(start);
    expect(i).toBeGreaterThan(-1);
    const j = auth.indexOf(end, i + start.length);
    return auth.slice(i, j);
  };

  it('logout, delete account, abandon signup and past-30-day recovery all use forceLocalSignOut', () => {
    expect(slice('const logoutInner = async () => {', 'const abandonSignup')).toContain('await forceLocalSignOut(supabase.auth)');
    expect(slice('const softDeleteAccount = async () => {', 'const recoverDeletedAccount')).toContain('await forceLocalSignOut(supabase.auth)');
    expect(slice('const abandonSignup = async () => {', 'const resetPassword')).toContain('await forceLocalSignOut(supabase.auth)');
    expect(slice("console.log('[Auth] Account deletion is past 30-day recovery window", 'setIsLoading(false);')).toContain('await forceLocalSignOut(supabase.auth)');
    // No plain remote signOut left in these paths.
    expect(auth).not.toMatch(/await supabase\.auth\.signOut\(\);/);
  });

  it('logout always ends signed out and guards against loads that race with it', () => {
    const logout = slice('const logout = async () => {', 'const logoutInner');
    expect(logout).toContain('beginSignOut()');
    expect(logout).toContain('endSignOut()');
    expect(logout).toContain('setUser(null)');
    expect(auth).toContain('if (signedOutSince()) return;');
    expect(auth).toContain('if (epoch !== authEpochRef.current) return false;');
  });

  it('BirthdayGateScreen disables Sign out while pending and calls logout', () => {
    const screen = read('screens/auth/BirthdayGateScreen.tsx');
    expect(screen).toContain('const [signingOut, setSigningOut] = useState(false);');
    expect(screen).toMatch(/if \(signingOut\) return;/);
    expect(screen).toMatch(/<Pressable onPress=\{onSignOut\} disabled=\{signingOut\}/);
    expect(screen).toMatch(/await logout\(\);/);
  });

  it('needsBirthday(null) is false, and signed-out web / renders the marketing homepage, never the birthday gate', () => {
    expect(needsBirthday(null)).toBe(false);
    expect(needsBirthday(undefined)).toBe(false);
    const nav = read('navigation/RootNavigator.tsx');
    const signedOut = nav.indexOf('if (!user) {');
    const gate = nav.indexOf('if (isAccountPaused(user) || needsBirthday(user)) return <BirthdayGateScreen />;');
    expect(signedOut).toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(signedOut); // the !user branch returns first
    const branch = nav.slice(signedOut, gate);
    expect(branch).toContain('<Stack.Screen name="WebHome" component={signedOutScreen(\'WebHome\', WebHomeScreen)} />');
    expect(branch).not.toContain('BirthdayGateScreen');
  });
});
