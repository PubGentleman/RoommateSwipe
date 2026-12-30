import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import {
  NO_SOCIAL_PROVIDERS,
  SOCIAL_LABELS,
  isAppleWebDisabled,
  parseOAuthError,
  resolveSocialAvailability,
  stripOAuthErrorParams,
  webRedirectTo,
  googleWebClientId,
  isRhomeWebOrigin,
  makeGoogleState,
  googleStateSurface,
  buildGoogleAuthUrl,
  sanitizeReturnPath,
  parseGoogleNativeReturn,
  friendlyGoogleError,
  sha256HexWeb,
  randomHexFromBytes,
  GOOGLE_NATIVE_RETURN_URL,
  GOOGLE_STATE_KEY,
  GOOGLE_NONCE_KEY,
  GOOGLE_RETURN_KEY,
  GOOGLE_PENDING_KEY,
  GOOGLE_SESSION_EXPIRED_MESSAGE,
  type SocialAvailability,
  type SocialProvider,
} from '../lib/socialAuthConfig';

WebBrowser.maybeCompleteAuthSession();

export type SocialResult = { success: boolean; error?: string };

// ---------------------------------------------------------------------------
// Which providers are switched on in Supabase (read at runtime from /auth/v1/settings)
// ---------------------------------------------------------------------------
let availabilityPromise: Promise<SocialAvailability> | null = null;

async function loadAvailability(): Promise<SocialAvailability> {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Supabase is not configured');
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 8000) : null;
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, signal: ctrl?.signal });
    if (!res.ok) throw new Error(`settings ${res.status}`);
    const settings = await res.json();
    return resolveSocialAvailability(settings, {
      platform: Platform.OS,
      // Apple web (Services ID com.rhome.web) is configured in Supabase and Apple accepts it with the Supabase callback
      // (verified Dec 7 2026), so the web button shows whenever Apple is enabled server-side. Set
      // EXPO_PUBLIC_APPLE_WEB_ENABLED=false at build time to hide it again.
      appleWebConfigured: !isAppleWebDisabled(process.env.EXPO_PUBLIC_APPLE_WEB_ENABLED),
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Cached per session; a failed lookup is not cached, so the next screen retries. Failure hides all social buttons. */
export function fetchSocialAvailability(): Promise<SocialAvailability> {
  if (!availabilityPromise) {
    availabilityPromise = loadAvailability().catch((e) => {
      availabilityPromise = null;
      console.warn('[SocialAuth] Could not read enabled providers:', e?.message || e);
      return { ...NO_SOCIAL_PROVIDERS };
    });
  }
  return availabilityPromise;
}

// ---------------------------------------------------------------------------
// Web: surface provider errors that come back on the redirect URL
// ---------------------------------------------------------------------------
/** Returns the message for an OAuth error in the current web URL (and removes it from the address bar). */
export function consumeOAuthErrorFromUrl(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const found = parseOAuthError(window.location.href);
  if (!found) return null;
  let expired = false;
  try { expired = new URL(window.location.href).searchParams.get('error') === 'google_session_expired'; } catch { /* ignore */ }
  try {
    window.history.replaceState(null, '', stripOAuthErrorParams(window.location.href));
  } catch { /* ignore */ }
  return expired ? GOOGLE_SESSION_EXPIRED_MESSAGE : found.description;
}

// Read once when the bundle loads, before any screen renders: the provider redirected back with an error.
let pendingOAuthError: string | null = consumeOAuthErrorFromUrl();
export const peekOAuthError = (): string | null => pendingOAuthError;
export function takeOAuthError(): string | null {
  const e = pendingOAuthError;
  pendingOAuthError = null;
  return e;
}

// ---------------------------------------------------------------------------
// Browser OAuth (web redirect, or in-app browser on native): Google, Facebook (and Apple on web)
// ---------------------------------------------------------------------------
async function signInWithBrowserOAuth(provider: SocialProvider): Promise<SocialResult> {
  try {
    const isWeb = Platform.OS === 'web' && typeof window !== 'undefined';
    // Web: must equal an entry in the Supabase redirect allow-list exactly (bare origin).
    // Native: rhome:// is the project Site URL, which is always allowed.
    const redirectTo = isWeb ? webRedirectTo(window.location.origin) : makeRedirectUri({ scheme: 'rhome' });

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo, skipBrowserRedirect: !isWeb },
    });
    if (error) return { success: false, error: friendlyProviderError(provider, error.message) };

    if (isWeb) return { success: true }; // the browser is now navigating to the provider
    if (!data?.url) return { success: false, error: `Could not start ${SOCIAL_LABELS[provider]} sign-in.` };

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success' || !result.url) return { success: false }; // cancelled / dismissed

    const cbError = parseOAuthError(result.url);
    if (cbError) return { success: false, error: cbError.description };

    const url = new URL(result.url);
    const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
    const accessToken = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    if (accessToken && refreshToken) {
      const { error: sessionError } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
      if (sessionError) return { success: false, error: sessionError.message };
      return { success: true };
    }
    const code = url.searchParams.get('code');
    if (code) {
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
      if (exchangeError) return { success: false, error: exchangeError.message };
      return { success: true };
    }
    return { success: false, error: 'Could not complete sign-in. Please try again.' };
  } catch (err: any) {
    return { success: false, error: err?.message || `${SOCIAL_LABELS[provider]} sign-in failed.` };
  }
}

function friendlyProviderError(provider: SocialProvider, message: string): string {
  if (/not enabled|unsupported provider/i.test(message)) {
    return `${SOCIAL_LABELS[provider]} sign-in is not available yet.`;
  }
  return message;
}

// ---------------------------------------------------------------------------
// Apple: native ID-token flow on iOS, browser OAuth on web
// ---------------------------------------------------------------------------
export async function signInWithApple(): Promise<SocialResult> {
  try {
    if (Platform.OS === 'web') return await signInWithBrowserOAuth('apple');
    if (Platform.OS !== 'ios') return { success: false, error: 'Apple sign-in is only available on iPhone, iPad and the web.' };

    if (!(await AppleAuthentication.isAvailableAsync())) {
      return { success: false, error: 'Apple sign-in is not available on this device.' };
    }

    const bytes = await Crypto.getRandomBytesAsync(32);
    const rawNonce = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);

    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });

    if (!credential.identityToken) {
      return { success: false, error: 'No identity token received from Apple.' };
    }

    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
      nonce: rawNonce,
    });
    if (error) return { success: false, error: friendlyProviderError('apple', error.message) };

    // Apple only sends the name on the very first authorization; keep it on the auth user so the
    // app can fill the profile name (AuthContext reads user_metadata on sign-in).
    const given = credential.fullName?.givenName?.trim();
    const family = credential.fullName?.familyName?.trim();
    if (given || family) {
      const full = [given, family].filter(Boolean).join(' ');
      supabase.auth.updateUser({ data: { full_name: full, first_name: given || null, last_name: family || null } })
        .catch((e) => console.warn('[SocialAuth] Could not store Apple name:', e?.message || e));
    }
    return { success: true };
  } catch (err: any) {
    if (err?.code === 'ERR_REQUEST_CANCELED') return { success: false };
    return { success: false, error: err?.message || 'Apple sign-in failed.' };
  }
}

// ---------------------------------------------------------------------------
// Google Sign-In on the Rhome domain (free): Google posts an id_token to
// https://rhomeapp.io/auth/google/callback, and we exchange it with
// supabase.auth.signInWithIdToken using this app's own Supabase client.
// ---------------------------------------------------------------------------
const GOOGLE_CLIENT_ID = googleWebClientId(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID);
const NATIVE_PENDING_KEY = 'rhome_google_native_pending';

function webSessionStorage(): Storage | null {
  try {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}

async function newRandomHex(byteLength = 32): Promise<string> {
  if (Platform.OS === 'web' && typeof globalThis.crypto?.getRandomValues === 'function') {
    const buf = new Uint8Array(byteLength);
    globalThis.crypto.getRandomValues(buf);
    return randomHexFromBytes(buf);
  }
  return randomHexFromBytes(await Crypto.getRandomBytesAsync(byteLength));
}

async function sha256Hex(input: string): Promise<string> {
  if (Platform.OS === 'web' && globalThis.crypto?.subtle) return sha256HexWeb(input);
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
}

function setPendingOAuthError(message: string) {
  pendingOAuthError = message;
}

/** Web (rhomeapp.io only): start the Google id_token flow with a fresh nonce + state kept in sessionStorage. */
async function startWebGoogleSignIn(): Promise<SocialResult> {
  const ss = webSessionStorage();
  if (!ss) return signInWithBrowserOAuth('google');
  try {
    const rawNonce = await newRandomHex();
    const hashedNonce = await sha256Hex(rawNonce);
    const state = makeGoogleState('w', await newRandomHex());
    const returnPath = sanitizeReturnPath(window.location.pathname + window.location.search);
    ss.setItem(GOOGLE_NONCE_KEY, rawNonce);
    ss.setItem(GOOGLE_STATE_KEY, state);
    ss.setItem(GOOGLE_RETURN_KEY, returnPath);
    ss.removeItem(GOOGLE_PENDING_KEY);
    window.location.assign(buildGoogleAuthUrl({ clientId: GOOGLE_CLIENT_ID, state, hashedNonce }));
    return { success: true }; // the browser is navigating to Google
  } catch (err: any) {
    return { success: false, error: err?.message || 'Google sign-in failed.' };
  }
}

let pendingWebCompletion: Promise<void> | null = null;

/**
 * Web: finish a Google sign-in that the callback page stashed in sessionStorage.
 * AuthContext awaits this before its first getSession(), so the app stays on its loading
 * screen until the session exists (no login-screen flash, no race).
 */
export function completePendingWebGoogleSignIn(): Promise<void> {
  if (!pendingWebCompletion) pendingWebCompletion = runPendingWebGoogleSignIn();
  return pendingWebCompletion;
}

async function runPendingWebGoogleSignIn(): Promise<void> {
  const ss = webSessionStorage();
  if (!ss) return;
  let pendingRaw: string | null = null;
  let expected: string | null = null;
  let rawNonce: string | null = null;
  try {
    pendingRaw = ss.getItem(GOOGLE_PENDING_KEY);
    if (!pendingRaw) return;
    expected = ss.getItem(GOOGLE_STATE_KEY);
    rawNonce = ss.getItem(GOOGLE_NONCE_KEY);
  } catch {
    return;
  }
  // One-shot: clear everything before the network call so a reload cannot replay the token.
  try {
    for (const k of [GOOGLE_PENDING_KEY, GOOGLE_STATE_KEY, GOOGLE_NONCE_KEY, GOOGLE_RETURN_KEY]) ss.removeItem(k);
  } catch { /* ignore */ }

  let pending: any = null;
  try { pending = JSON.parse(pendingRaw); } catch { pending = null; }
  if (!pending || typeof pending !== 'object' || !expected || !rawNonce || pending.state !== expected || googleStateSurface(expected) !== 'w') {
    setPendingOAuthError(GOOGLE_SESSION_EXPIRED_MESSAGE);
    return;
  }
  if (pending.error) {
    setPendingOAuthError(friendlyGoogleError(String(pending.error), pending.error_description));
    return;
  }
  if (typeof pending.id_token !== 'string' || !pending.id_token) {
    setPendingOAuthError(friendlyGoogleError('invalid_response'));
    return;
  }
  try {
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: pending.id_token, nonce: rawNonce });
    if (error) setPendingOAuthError(friendlyProviderError('google', error.message));
  } catch (err: any) {
    setPendingOAuthError(err?.message || 'Google sign-in failed. Please try again.');
  }
}

type NativePending = { rawNonce: string; state: string; createdAt: number };

/** A native Google sign-in must finish within 10 minutes; an older pending attempt is ignored. */
export const GOOGLE_NATIVE_PENDING_TTL_MS = 10 * 60 * 1000;

async function saveNativePending(p: NativePending) {
  nativePending = p;
  try { await AsyncStorage.setItem(NATIVE_PENDING_KEY, JSON.stringify(p)); } catch { /* memory copy still works */ }
}

/**
 * Read and consume the pending attempt (single use): it is removed from memory and storage before the
 * caller checks anything, so one attempt can complete at most once. Expired attempts return null.
 */
async function takeNativePending(now = Date.now()): Promise<NativePending | null> {
  let p: any = nativePending;
  if (!p) {
    try {
      const raw = await AsyncStorage.getItem(NATIVE_PENDING_KEY);
      p = raw ? JSON.parse(raw) : null;
    } catch { p = null; }
  }
  await clearNativePending();
  if (!p || typeof p.rawNonce !== 'string' || typeof p.state !== 'string' || typeof p.createdAt !== 'number') return null;
  if (now - p.createdAt > GOOGLE_NATIVE_PENDING_TTL_MS || now < p.createdAt - 60_000) return null;
  return p as NativePending;
}

async function clearNativePending() {
  nativePending = null;
  try { await AsyncStorage.removeItem(NATIVE_PENDING_KEY); } catch { /* ignore */ }
}

let nativePending: NativePending | null = null;

/** Native iOS + Android: Google id_token flow through the rhomeapp.io callback, returning to rhome://auth/google/callback. */
async function signInWithGoogleNative(): Promise<SocialResult> {
  try {
    const rawNonce = await newRandomHex();
    const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
    const state = makeGoogleState('n', await newRandomHex());
    await saveNativePending({ rawNonce, state, createdAt: Date.now() });

    let result: WebBrowser.WebBrowserAuthSessionResult;
    try {
      result = await WebBrowser.openAuthSessionAsync(
        buildGoogleAuthUrl({ clientId: GOOGLE_CLIENT_ID, state, hashedNonce }),
        GOOGLE_NATIVE_RETURN_URL,
      );
    } catch (e) {
      await clearNativePending(); // the browser failed to open: nothing can complete this attempt
      throw e;
    }
    if (result.type !== 'success' || !result.url) {
      await clearNativePending(); // cancelled / dismissed: this attempt can no longer complete
      return { success: false };
    }
    // Single use: consume the attempt before checking the result.
    const pending = await takeNativePending();

    const cb = parseGoogleNativeReturn(result.url);
    if (!pending || !cb.state || cb.state !== pending.state) {
      return { success: false, error: GOOGLE_SESSION_EXPIRED_MESSAGE };
    }
    if (cb.error) return { success: false, error: friendlyGoogleError(cb.error, cb.errorDescription) };
    if (!cb.idToken) return { success: false, error: 'No identity token received from Google.' };

    const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: cb.idToken, nonce: pending.rawNonce });
    if (error) return { success: false, error: friendlyProviderError('google', error.message) };
    return { success: true };
  } catch (err: any) {
    await clearNativePending();
    return { success: false, error: err?.message || 'Google sign-in failed.' };
  }
}

export async function signInWithGoogle(): Promise<SocialResult> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && isRhomeWebOrigin(window.location.origin)) return startWebGoogleSignIn();
    return signInWithBrowserOAuth('google'); // localhost, previews, other hosts
  }
  return signInWithGoogleNative();
}

export const signInWithFacebook = (): Promise<SocialResult> => signInWithBrowserOAuth('facebook');

export function signInWithProvider(provider: SocialProvider): Promise<SocialResult> {
  if (provider === 'apple') return signInWithApple();
  if (provider === 'facebook') return signInWithFacebook();
  return signInWithGoogle();
}
