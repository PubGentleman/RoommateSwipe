import { getLegalPathAliases } from '../utils/legalRoutes';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  isRecoveryPath,
  verifierHasRecoveryRedirect,
  detectInitialPasswordRecovery,
  parseUnconsumedAuthCallback,
  stripAuthCallbackParams,
  storeAuthLoginNotice,
  consumeAuthLoginNotice,
  setPasswordRecoveryActive,
  isPasswordRecoveryActive,
  PASSWORD_RECOVERY_ACTIVE_KEY,
  AUTH_LOGIN_NOTICE_KEY,
} from '../utils/authCallbackUrl';
import {
  forceLocalSignOut,
  clearSupabaseWebAuthStorage,
  clearSupabaseStoredSession,
} from '../utils/authSignOut';
import { parseInlineBold } from '../utils/inlineMarkdown';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

function createFakeStorage(): Storage & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return {
    m,
    get length() { return m.size; },
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(String(k), String(v)); },
    removeItem: (k: string) => { m.delete(String(k)); },
    clear: () => { m.clear(); },
  };
}

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
const makeSession = (uid = 'u1') => JSON.stringify({
  access_token: [b64({ alg: 'HS256', typ: 'JWT' }), b64({ sub: uid, exp: Math.floor(Date.now() / 1000) + 3600 }), 'sig'].join('.'),
  refresh_token: 'r1',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: uid, aud: 'authenticated' },
});

describe('Pass 13 P0 #1: /signup with Confirm email ON (no session)', () => {
  it('AuthContext.register() returns needsEmailConfirmation and skips ALL authenticated mutations when session is null', () => {
    const auth = read('contexts/AuthContext.tsx');
    const start = auth.indexOf('const register = async (');
    const end = auth.indexOf('const completeOnboardingStep =', start);
    const body = auth.slice(start, end);

    expect(body).toContain('emailRedirectTo');
    expect(body).toContain('if (!data.session)');
    expect(body).toContain('return { needsEmailConfirmation: true, email: sanitizedEmail };');

    const earlyReturnIdx = body.indexOf('return { needsEmailConfirmation: true, email: sanitizedEmail };');
    expect(body.indexOf('upsertStarterProfile(')).toBeGreaterThan(earlyReturnIdx);
    expect(body.indexOf('claimPendingReferral')).toBeGreaterThan(earlyReturnIdx);
    expect(body.indexOf('setMyHostSetup')).toBeGreaterThan(earlyReturnIdx);
    expect(body.indexOf("from('users').update")).toBeGreaterThan(earlyReturnIdx);
    expect(body.indexOf('@rhome/active_mode:')).toBeGreaterThan(earlyReturnIdx);
    expect(body.indexOf('@rhome/host_backup:')).toBeGreaterThan(earlyReturnIdx);
    // No fake local user created when session is null (previously triggered BirthdayGate & 401s).
    expect(body).not.toContain('StorageService.setCurrentUser(newUser)');
    expect(body).not.toContain('setUser(newUser)');
  });

  it('WebSignUpScreen navigates to WebVerificationPending when needsEmailConfirmation is true', () => {
    const src = read('screens/web/WebSignUpScreen.tsx');
    expect(src).toContain('if (result?.needsEmailConfirmation)');
    expect(src).toContain("navigation.navigate('WebVerificationPending'");
    expect(src.indexOf('WebVerificationPending')).toBeLessThan(src.indexOf('WebHostOnboarding'));
  });

  it('WebVerificationPendingScreen passes emailRedirectTo, shows inline feedback, and offers Back to sign in', () => {
    const src = read('screens/web/WebVerificationPendingScreen.tsx');
    expect(src).toContain('getWebEmailRedirectUrl');
    expect(src).toContain('emailRedirectTo');
    expect(src).toContain('Back to sign in');
    expect(src).toContain('accessibilityRole="alert"');
  });

  it('native SignUpFlow returns early when needsEmailConfirmation is true', () => {
    const src = read('screens/auth/SignUpFlow.tsx');
    expect(src).toContain('if (regResult?.needsEmailConfirmation)');
    expect(src.indexOf('regResult?.needsEmailConfirmation')).toBeLessThan(src.indexOf('saveSignupChoices('));
  });
});

describe('Pass 13 P0 #2: Email confirmation redirect & cross-device ?code= handling', () => {
  it('treats unconsumed ?code= on / as confirmed_cross_device and redirects to /login message', () => {
    const res = parseUnconsumedAuthCallback({ pathname: '/', search: '?code=abc123', hash: '' });
    expect(res).toEqual({
      kind: 'confirmed_cross_device',
      message: 'Email confirmed! Please sign in.',
      tone: 'success',
    });
  });

  it('treats unconsumed error params on / as callback_error with readable message', () => {
    const res = parseUnconsumedAuthCallback({
      pathname: '/',
      search: '?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
      hash: '',
    });
    expect(res.kind).toBe('callback_error');
    expect(res.tone).toBe('error');
    expect(res.message).toContain('Email link is invalid or has expired');
  });

  it('treats unconsumed ?code= on /auth/new-password as recovery_invalid', () => {
    const res = parseUnconsumedAuthCallback({ pathname: '/auth/new-password', search: '?code=xyz', hash: '' });
    expect(res.kind).toBe('recovery_invalid');
    expect(res.tone).toBe('error');
  });

  it('strips auth callback params while keeping unrelated query parameters', () => {
    expect(stripAuthCallbackParams('https://rhomeapp.io/?code=abc&ref=RHOME-123')).toBe('/?ref=RHOME-123');
    expect(stripAuthCallbackParams('https://rhomeapp.io/auth/new-password?code=xyz')).toBe('/auth/new-password');
    expect(stripAuthCallbackParams('https://rhomeapp.io/#error=access_denied&error_description=Expired')).toBe('/');
  });

  it('AuthContext handles unconsumed callbacks and claims pending referrals on fresh URL sign-in', () => {
    const auth = read('contexts/AuthContext.tsx');
    expect(auth).toContain('parseUnconsumedAuthCallback(window.location)');
    expect(auth).toContain("storeAuthLoginNotice({ message: unconsumed.message, tone: unconsumed.tone || 'info' })");
    expect(auth).toContain("window.history.replaceState(null, '', '/login')");
    const loadStart = auth.indexOf('const loadUser = async');
    const loadBody = auth.slice(loadStart, auth.indexOf('const login = async', loadStart));
    expect(loadBody).toContain('claimPendingReferral');
  });

  it('WebLoginScreen consumes and displays authNotice banner', () => {
    const src = read('screens/web/WebLoginScreen.tsx');
    expect(src).toContain('consumeAuthLoginNotice');
    expect(src).toContain('testID="login-auth-notice"');
  });
});

describe('Pass 13 P0 #3: Signed-out startup preserves pending PKCE -code-verifier', () => {
  const URL_ = 'https://lnjupgvvsbdooomvdjho.supabase.co';
  const KEY = 'sb-lnjupgvvsbdooomvdjho-auth-token';
  const VERIFIER_KEY = KEY + '-code-verifier';
  const g = globalThis as any;
  let origWin: any;
  let ls: ReturnType<typeof createFakeStorage>;
  let ss: ReturnType<typeof createFakeStorage>;

  beforeEach(async () => {
    origWin = g.window;
    ls = createFakeStorage();
    ss = createFakeStorage();
    g.localStorage = ls;
    g.sessionStorage = ss;
    g.window = { localStorage: ls, sessionStorage: ss };
    for (const k of [KEY, VERIFIER_KEY, KEY + '-user', '@rhome/current_user', '@rhome/users']) {
      await AsyncStorage.removeItem(k);
    }
  });

  afterEach(() => {
    g.window = origWin;
    vi.restoreAllMocks();
  });

  it('clearSupabaseWebAuthStorage preserves -code-verifier when preserveCodeVerifier is true', () => {
    ls.setItem(KEY, makeSession('u1'));
    ls.setItem(VERIFIER_KEY, 'pkce_secret/PASSWORD_RECOVERY');
    ls.setItem(KEY + '-user', '{"id":"u1"}');
    clearSupabaseWebAuthStorage(URL_, [ls], { preserveCodeVerifier: true });
    expect(ls.m.has(KEY)).toBe(false);
    expect(ls.m.has(KEY + '-user')).toBe(false);
    expect(ls.m.get(VERIFIER_KEY)).toBe('pkce_secret/PASSWORD_RECOVERY');
  });

  it('clearSupabaseStoredSession preserves -code-verifier when preserveCodeVerifier is true', async () => {
    await AsyncStorage.setItem(KEY, 'sess');
    await AsyncStorage.setItem(VERIFIER_KEY, 'pkce_secret');
    await clearSupabaseStoredSession(URL_, { preserveCodeVerifier: true });
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
    expect(await AsyncStorage.getItem(VERIFIER_KEY)).toBe('pkce_secret');
  });

  it('forceLocalSignOut({ remoteScope: null, preserveCodeVerifier: true }) keeps -code-verifier when no session exists and skips auth.signOut', async () => {
    ls.setItem(VERIFIER_KEY, 'pkce_secret/PASSWORD_RECOVERY');
    ls.setItem('@rhome/current_user', '{"id":"stale"}');
    await AsyncStorage.setItem(VERIFIER_KEY, 'pkce_secret/PASSWORD_RECOVERY');
    const auth = { signOut: vi.fn(async () => {
      ls.removeItem(VERIFIER_KEY);
      await AsyncStorage.removeItem(VERIFIER_KEY);
      return { error: null };
    }) };
    await forceLocalSignOut(auth as any, { remoteScope: null, preserveCodeVerifier: true, supabaseUrl: URL_ });
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(ls.m.has('@rhome/current_user')).toBe(false);
    expect(ls.m.get(VERIFIER_KEY)).toBe('pkce_secret/PASSWORD_RECOVERY');
    expect(await AsyncStorage.getItem(VERIFIER_KEY)).toBe('pkce_secret/PASSWORD_RECOVERY');
  });

  it('forceLocalSignOut({ remoteScope: null, preserveCodeVerifier: true }) restores -code-verifier if invalid token forced local signOut', async () => {
    ls.setItem(KEY, makeSession('u1'));
    ls.setItem(VERIFIER_KEY, 'pkce_secret/PASSWORD_RECOVERY');
    await AsyncStorage.setItem(VERIFIER_KEY, 'pkce_secret/PASSWORD_RECOVERY');
    const auth = { signOut: vi.fn(async () => {
      // Simulate supabase-js _removeSession() wiping -code-verifier.
      ls.removeItem(VERIFIER_KEY);
      await AsyncStorage.removeItem(VERIFIER_KEY);
      return { error: null };
    }) };
    await forceLocalSignOut(auth as any, { remoteScope: null, preserveCodeVerifier: true, supabaseUrl: URL_ });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(ls.m.has(KEY)).toBe(false);
    expect(ls.m.get(VERIFIER_KEY)).toBe('pkce_secret/PASSWORD_RECOVERY');
    expect(await AsyncStorage.getItem(VERIFIER_KEY)).toBe('pkce_secret/PASSWORD_RECOVERY');
  });

  it('explicit Sign out (default preserveCodeVerifier=false) STILL clears -code-verifier', async () => {
    ls.setItem(KEY, makeSession('u1'));
    ls.setItem(VERIFIER_KEY, 'pkce_secret/PASSWORD_RECOVERY');
    await AsyncStorage.setItem(VERIFIER_KEY, 'pkce_secret/PASSWORD_RECOVERY');
    const auth = { signOut: vi.fn(async () => ({ error: null })) };
    await forceLocalSignOut(auth as any, { supabaseUrl: URL_, remoteTimeoutMs: 50 });
    expect(ls.m.has(KEY)).toBe(false);
    expect(ls.m.has(VERIFIER_KEY)).toBe(false);
    expect(await AsyncStorage.getItem(VERIFIER_KEY)).toBeNull();
  });

  it('AuthContext.clearStaleSession passes preserveCodeVerifier: true', () => {
    const auth = read('contexts/AuthContext.tsx');
    const i = auth.indexOf('const clearStaleSession = async () => {');
    const body = auth.slice(i, auth.indexOf('const loadUser', i));
    expect(body).toContain('preserveCodeVerifier: true');
  });
});

describe('Pass 13 P0 #4: PKCE password recovery detection & WebNewPasswordScreen', () => {
  it('detects recovery callback on /auth/new-password?code=... or from /PASSWORD_RECOVERY verifier suffix', () => {
    expect(isRecoveryPath('/auth/new-password')).toBe(true);
    expect(isRecoveryPath('/auth/new-password/')).toBe(true);
    expect(isRecoveryPath('/login')).toBe(false);
    expect(verifierHasRecoveryRedirect('abc/PASSWORD_RECOVERY')).toBe(true);
    expect(verifierHasRecoveryRedirect('abc/recovery')).toBe(true);
    expect(verifierHasRecoveryRedirect('abc')).toBe(false);
    expect(detectInitialPasswordRecovery({ pathname: '/auth/new-password', search: '?code=123', hash: '' }, null)).toBe(true);
    expect(detectInitialPasswordRecovery({ pathname: '/', search: '?code=123', hash: '' }, 'abc/PASSWORD_RECOVERY')).toBe(true);
    expect(detectInitialPasswordRecovery({ pathname: '/', search: '?code=123', hash: '' }, 'abc')).toBe(false);
    expect(detectInitialPasswordRecovery({ pathname: '/auth/new-password', search: '', hash: '' }, null)).toBe(false);
  });

  it('stores and consumes auth login notices and recovery active flag safely', () => {
    setPasswordRecoveryActive(true);
    expect(isPasswordRecoveryActive()).toBe(true);
    setPasswordRecoveryActive(false);
    expect(isPasswordRecoveryActive()).toBe(false);

    storeAuthLoginNotice({ message: 'Email confirmed! Please sign in.', tone: 'success' });
    expect(consumeAuthLoginNotice()).toEqual({ message: 'Email confirmed! Please sign in.', tone: 'success' });
    expect(consumeAuthLoginNotice()).toBeNull();
    expect(PASSWORD_RECOVERY_ACTIVE_KEY).toBeTruthy();
    expect(AUTH_LOGIN_NOTICE_KEY).toBeTruthy();
  });

  it('lib/supabase.ts snapshots initial password recovery BEFORE createClient()', () => {
    const src = read('lib/supabase.ts');
    expect(src).toContain('detectInitialPasswordRecovery');
    expect(src.indexOf('detectInitialPasswordRecovery')).toBeLessThan(src.indexOf('createClient('));
    expect(src).toContain('consumeInitialPasswordRecovery');
  });

  it('RootNavigator renders WebNewPasswordScreen on web when passwordRecoveryMode is true', () => {
    const src = read('navigation/RootNavigator.tsx');
    expect(src).toContain('if (passwordRecoveryMode)');
    expect(src).toContain('<WebNewPasswordScreen onComplete=');
  });

  it('WebNewPasswordScreen never assumes ?code= means valid session and clears recovery on submit/back', () => {
    const src = read('screens/web/WebNewPasswordScreen.tsx');
    expect(src).not.toContain('/type=recovery|access_token=|code=|token_hash=/i');
    expect(src).toContain('supabase.auth.getSession()');
    expect(src).toContain('testID="invalid-reset-link"');
    expect(src).toContain('testID="checking-reset-link"');
    expect(src).toContain('setPasswordRecoveryActive(false)');
    expect(src).toContain('clearPasswordRecovery()');
    expect(src).toContain('Password updated. You can now log in.');
  });

  it('WebResetEmailSentScreen includes redirectTo=/auth/new-password on resend', () => {
    const src = read('screens/web/WebResetEmailSentScreen.tsx');
    expect(src).toContain("getWebEmailRedirectUrl('/auth/new-password')");
    expect(src).toContain('redirectTo ? { redirectTo } : undefined');
  });
});

describe('Pass 13 small web/UI bugs: legal aliases + Pi bold text + Ask AI about profile', () => {
  it('App.tsx aliases /privacy-policy -> /privacy and /terms-of-service -> /terms', () => {
    const app = read('App.tsx');
    // Aliases now come from utils/legalRoutes (single source), spread into App.tsx.
    expect(app).toContain('...getLegalPathAliases(Platform.OS)');
    expect(getLegalPathAliases('web')['/privacy-policy']).toBe('/privacy');
    expect(getLegalPathAliases('web')['/terms-of-service']).toBe('/terms');
  });

  it('parseInlineBold parses **bold** safely without HTML and leaves unclosed markers literal', () => {
    expect(parseInlineBold('Hello **world**!')).toEqual([
      { text: 'Hello ', bold: false },
      { text: 'world', bold: true },
      { text: '!', bold: false },
    ]);
    expect(parseInlineBold('**A** and **B**')).toEqual([
      { text: 'A', bold: true },
      { text: ' and ', bold: false },
      { text: 'B', bold: true },
    ]);
    expect(parseInlineBold('unclosed **marker')).toEqual([
      { text: 'unclosed **marker', bold: false },
    ]);
    expect(parseInlineBold('plain text')).toEqual([
      { text: 'plain text', bold: false },
    ]);
    expect(parseInlineBold('')).toEqual([]);
  });

  it('WebAIAssistantScreen renders inline bold via React <Text> (no dangerouslySetInnerHTML) and routes aboutUserId to askAIAboutProfile', () => {
    const ai = read('screens/web/WebAIAssistantScreen.tsx');
    expect(ai).toContain('parseInlineBold(m.body)');
    expect(ai).not.toContain('dangerouslySetInnerHTML');
    expect(ai).toContain('aboutUserId');
    expect(ai).toContain('askAIAboutProfile(');

    const svc = read('utils/aiService.ts');
    expect(svc).toContain('/functions/v1/ai-ask-about-profile');
    expect(svc).toContain('export async function askAIAboutProfile(');
  });
});
