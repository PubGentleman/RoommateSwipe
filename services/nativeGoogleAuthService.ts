import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { supabase } from '../lib/supabase';
import { isNativeGoogleSignInEnabled, readNativeGoogleConfig } from '../lib/nativeGoogleConfig';
import {
  loadNativeGoogleLibrary,
  nativeGoogleErrorCode,
  type NativeGoogleLibrary,
} from '../lib/nativeGoogleSignIn';
import { checkGoogleIdToken } from '../utils/googleIdTokenChecks';
import { revokeUnusedRecoverySession } from '../utils/nativePasswordRecovery';

/**
 * Google's in-app sign-in on iOS and Android (trial branch, Dec 30 2026).
 *
 * - Used only when the platform's own Google client ID is set in public config. Otherwise the caller
 *   keeps today's Supabase browser Google sign-in.
 * - Every attempt gets a new random nonce. Google receives its SHA-256 hex hash through configure(),
 *   and Supabase receives the raw nonce, which it hashes and compares with the token's nonce claim.
 * - Only the interactive Google UI is used (presentExplicitSignIn). The library's signIn() can return an
 *   earlier iOS token without any UI.
 * - Before Supabase is called, the token's issuer, audience, expiry and nonce are checked.
 * - The Supabase exchange is done directly, so supabase-js does not save the session. The session is
 *   applied only if this is still the newest attempt and no different account has signed in meanwhile.
 *   Attempts are single use.
 */

export type NativeGoogleResult =
  | { status: 'signed_in' }
  | { status: 'cancelled' }
  | { status: 'fallback'; reason: string }   // caller should use the existing browser sign-in
  | { status: 'error'; message: string }
  | { status: 'stale' };                     // replaced by a newer attempt or another sign-in: say nothing

export interface NativeGoogleDeps {
  platform?: string;
  env?: { webClientId?: string; iosClientId?: string; androidClientId?: string };
  library?: () => NativeGoogleLibrary | null;
  randomBytes?: (n: number) => Promise<Uint8Array>;
  sha256Hex?: (input: string) => Promise<string>;
  fetchFn?: typeof fetch;
  supabaseUrl?: string;
  anonKey?: string;
  getSession?: () => Promise<any>;
  setSession?: (s: { access_token: string; refresh_token: string }) => Promise<{ error: any }>;
  revokeUnused?: (s: { access_token: string }) => Promise<unknown>;
  now?: () => number;
  timeoutMs?: number;
}

export const NATIVE_GOOGLE_MESSAGES = {
  noAccount: 'No Google account is available on this phone. Add a Google account in your phone settings, or sign in with email.',
  offline: 'You appear to be offline. Check your internet connection and try again.',
  unavailable: 'Google sign-in is not available on this phone right now. Please sign in with email.',
  failed: 'Could not complete Google sign-in. Please try again.',
  otherAccount: 'You are already signed in to a different account. Sign out first to use Google sign-in.',
} as const;

const EXCHANGE_TIMEOUT_MS = 20000;
const CLEAR_TIMEOUT_MS = 5000;

function envFromProcess() {
  return {
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  };
}

/** True when this platform should use Google's in-app sign-in instead of the browser flow. */
export function nativeGoogleSignInEnabled(deps: Pick<NativeGoogleDeps, 'platform' | 'env' | 'library'> = {}): boolean {
  const platform = deps.platform ?? Platform.OS;
  const cfg = readNativeGoogleConfig(deps.env ?? envFromProcess());
  if (!isNativeGoogleSignInEnabled(platform, cfg)) return false;
  const lib = (deps.library ?? loadNativeGoogleLibrary)();
  return !!lib;
}

// Attempt bookkeeping (module state, per app process).
let attemptCounter = 0;
let activeAttempt: number | null = null;
let usedNativeGoogle = false;
/** Incremented on logout / account deletion so an attempt that finishes afterwards is dropped. */
let signOutEpoch = 0;

/** Test helper. */
export function __resetNativeGoogleStateForTests() {
  attemptCounter = 0;
  activeAttempt = null;
  usedNativeGoogle = false;
  signOutEpoch = 0;
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

async function currentSession(deps: NativeGoogleDeps): Promise<any> {
  try {
    if (deps.getSession) return await deps.getSession();
    const { data } = await supabase.auth.getSession();
    return data?.session ?? null;
  } catch {
    return null;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'TIMEOUT' })), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

function looksOffline(e: any): boolean {
  const msg = String(e?.message ?? e ?? '');
  return e?.code === 'TIMEOUT' || /network|offline|internet|timed? ?out|unreachable|connection/i.test(msg);
}

async function exchangeIdTokenWithoutSaving(
  idToken: string,
  rawNonce: string,
  deps: NativeGoogleDeps,
): Promise<{ session: any | null; error: any }> {
  const supabaseUrl = deps.supabaseUrl ?? process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anonKey = deps.anonKey ?? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) return { session: null, error: new Error('Supabase is not configured') };
  try {
    const res = await withTimeout((deps.fetchFn ?? fetch)(supabaseUrl.replace(/\/+$/, '') + '/auth/v1/token?grant_type=id_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: 'Bearer ' + anonKey },
      body: JSON.stringify({ provider: 'google', id_token: idToken, nonce: rawNonce }),
    }), deps.timeoutMs ?? EXCHANGE_TIMEOUT_MS);
    let data: any = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) {
      return { session: null, error: { status: res.status, message: String(data?.msg || data?.error_description || data?.message || 'id_token exchange failed') } };
    }
    if (!data || typeof data.access_token !== 'string' || typeof data.refresh_token !== 'string') {
      return { session: null, error: { message: 'id_token exchange returned no session' } };
    }
    return { session: { access_token: data.access_token, refresh_token: data.refresh_token, user: data.user ?? null }, error: null };
  } catch (e) {
    return { session: null, error: e };
  }
}

export async function signInWithNativeGoogle(deps: NativeGoogleDeps = {}): Promise<NativeGoogleResult> {
  const platform = deps.platform ?? Platform.OS;
  const cfg = readNativeGoogleConfig(deps.env ?? envFromProcess());
  const lib = (deps.library ?? loadNativeGoogleLibrary)();
  if (!isNativeGoogleSignInEnabled(platform, cfg) || !lib) return { status: 'fallback', reason: 'not_configured' };

  const attempt = ++attemptCounter;
  activeAttempt = attempt;
  const epoch = signOutEpoch;
  // Current = no newer attempt has started and nobody signed out since this attempt began.
  const isCurrent = () => attemptCounter === attempt && signOutEpoch === epoch;
  const finish = () => { if (activeAttempt === attempt) activeAttempt = null; };

  const before = await currentSession(deps);
  const beforeUserId: string | null = before?.user?.id ?? null;

  // New nonce for every attempt.
  const randomBytes = deps.randomBytes ?? ((n: number) => Crypto.getRandomBytesAsync(n));
  const sha256Hex = deps.sha256Hex ?? ((s: string) =>
    Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, s, { encoding: Crypto.CryptoEncoding.HEX }));
  let rawNonce: string;
  let hashedNonce: string;
  try {
    rawNonce = hex(await randomBytes(32));
    hashedNonce = (await sha256Hex(rawNonce)).toLowerCase();
  } catch {
    finish();
    return { status: 'error', message: NATIVE_GOOGLE_MESSAGES.failed };
  }
  if (!isCurrent()) return { status: 'stale' };

  try {
    lib.configure({
      webClientId: cfg.webClientId,
      iosClientId: platform === 'ios' ? cfg.iosClientId : null,
      nonce: hashedNonce,
    });
  } catch (e) {
    finish();
    // Misconfiguration (for example the iOS client ID missing from the native build): the browser flow still works.
    return { status: 'fallback', reason: 'configure_failed:' + (nativeGoogleErrorCode(e) ?? 'unknown') };
  }

  if (platform === 'android') {
    try {
      await lib.checkPlayServices(false);
    } catch (e) {
      finish();
      if (!isCurrent()) return { status: 'stale' };
      if (nativeGoogleErrorCode(e) === 'PLAY_SERVICES_NOT_AVAILABLE') {
        // Google's sheet needs Play services. The existing browser flow is PKCE-bound and works without them.
        return { status: 'fallback', reason: 'play_services_unavailable' };
      }
      return { status: 'error', message: NATIVE_GOOGLE_MESSAGES.failed };
    }
  }

  let result;
  try {
    usedNativeGoogle = true;
    result = await lib.presentExplicitSignIn();
  } catch (e) {
    finish();
    if (!isCurrent()) return { status: 'stale' };
    const code = nativeGoogleErrorCode(e);
    if (code === 'SIGN_IN_CANCELLED') return { status: 'cancelled' };
    if (code === 'PLAY_SERVICES_NOT_AVAILABLE') return { status: 'fallback', reason: 'play_services_unavailable' };
    if (code === 'DEVELOPER_ERROR' || code === 'IN_PROGRESS') return { status: 'fallback', reason: 'native_error:' + code };
    if (looksOffline(e)) return { status: 'error', message: NATIVE_GOOGLE_MESSAGES.offline };
    return { status: 'error', message: NATIVE_GOOGLE_MESSAGES.failed };
  }

  if (!isCurrent()) {
    // A newer attempt started, or the person signed out, while Google's sheet was open. Drop this result.
    return { status: 'stale' };
  }
  // Single use: this attempt is consumed now, before anything is sent anywhere.
  finish();

  if (!result || result.type === 'cancelled') return { status: 'cancelled' };
  if (result.type === 'noSavedCredentialFound') return { status: 'error', message: NATIVE_GOOGLE_MESSAGES.noAccount };
  if (result.type !== 'success' || !result.idToken) return { status: 'error', message: NATIVE_GOOGLE_MESSAGES.failed };

  const check = checkGoogleIdToken(result.idToken, {
    webClientId: cfg.webClientId,
    expectedHashedNonce: hashedNonce,
    nowMs: deps.now?.(),
  });
  if (!check.ok) {
    // Never send a token that does not belong to this attempt.
    return { status: 'error', message: NATIVE_GOOGLE_MESSAGES.failed };
  }

  const { session, error } = await exchangeIdTokenWithoutSaving(result.idToken, rawNonce, deps);
  const revoke = deps.revokeUnused ?? ((s: { access_token: string }) => revokeUnusedRecoverySession(s));

  if (error || !session) {
    if (!isCurrent()) return { status: 'stale' };
    if (looksOffline(error)) return { status: 'error', message: NATIVE_GOOGLE_MESSAGES.offline };
    const msg = String(error?.message ?? '');
    if (/not enabled|unsupported provider/i.test(msg)) return { status: 'error', message: 'Google sign-in is not available yet.' };
    return { status: 'error', message: NATIVE_GOOGLE_MESSAGES.failed };
  }

  const dropUnused = async () => { try { await revoke(session); } catch { /* the device session is untouched */ } };

  if (!isCurrent()) { await dropUnused(); return { status: 'stale' }; }
  if (signOutEpoch !== epoch) { await dropUnused(); return { status: 'stale' }; }

  const now = await currentSession(deps);
  const nowUserId: string | null = now?.user?.id ?? null;
  const newUserId: string | null = session.user?.id ?? null;
  if (nowUserId && nowUserId !== newUserId) {
    // A different account is signed in on this phone: never replace it.
    await dropUnused();
    return { status: 'error', message: NATIVE_GOOGLE_MESSAGES.otherAccount };
  }
  if (nowUserId && beforeUserId && nowUserId !== beforeUserId && nowUserId === newUserId) {
    // The same account got signed in by something else meanwhile: keep that session.
    if (now?.access_token !== session.access_token) await dropUnused();
    return { status: 'signed_in' };
  }
  if (nowUserId && nowUserId === newUserId && beforeUserId === newUserId) {
    return { status: 'signed_in' };
  }
  if (!isCurrent()) { await dropUnused(); return { status: 'stale' }; }

  const setSession = deps.setSession ?? ((s) => supabase.auth.setSession(s));
  const { error: setError } = await setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  if (setError) return { status: 'error', message: NATIVE_GOOGLE_MESSAGES.failed };
  return { status: 'signed_in' };
}

/**
 * Clear Google's cached sign-in on this phone after logout or account deletion, so the next Google
 * sign-in shows the account choice instead of silently reusing the previous account.
 * Never throws and never waits longer than a few seconds, so it cannot block logout or deletion.
 */
export async function clearNativeGoogleSessionOnSignOut(
  deps: Pick<NativeGoogleDeps, 'platform' | 'env' | 'library'> = {},
): Promise<void> {
  signOutEpoch++;
  activeAttempt = null;
  try {
    const platform = deps.platform ?? Platform.OS;
    if (platform !== 'ios' && platform !== 'android') return;
    const cfg = readNativeGoogleConfig(deps.env ?? envFromProcess());
    if (!isNativeGoogleSignInEnabled(platform, cfg) && !usedNativeGoogle) return;
    const lib = (deps.library ?? loadNativeGoogleLibrary)();
    if (!lib) return;
    await withTimeout(Promise.resolve().then(() => lib.signOut()), CLEAR_TIMEOUT_MS);
  } catch {
    /* best effort */
  }
}
