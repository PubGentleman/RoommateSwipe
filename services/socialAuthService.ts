import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';
import { supabase } from '../lib/supabase';
import {
  captureExpiredAuthLinkNotice,
  hasPendingExpiredLinkNavigation,
  EXPIRED_AUTH_LINK_MESSAGE,
} from '../utils/authCallbackUrl';
import {
  WEB_GOOGLE_TIMEOUT_MS,
  WEB_GOOGLE_TIMEOUT_MESSAGE,
  cancelWebGoogleSignIn,
  exchangeAndCommitWebGoogle,
  finishWebGoogleExchange,
  markWebGoogleTimedOut,
  startWebGoogleExchange,
} from '../lib/webGoogleSession';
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
  isGoogleWebState,
  buildGoogleAuthUrl,
  sanitizeReturnPath,
  friendlyGoogleError,
  isGoogleWebAttemptFresh,
  idTokenNonceMatches,
  sha256HexWeb,
  randomHexFromBytes,
  GOOGLE_STATE_KEY,
  GOOGLE_NONCE_KEY,
  GOOGLE_RETURN_KEY,
  GOOGLE_STARTED_KEY,
  GOOGLE_PENDING_KEY,
  GOOGLE_WEB_STORAGE_KEYS,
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
  // Email-link expiry is displayed by WebLoginScreen's one-time notice, not as a cancelled social sign-in.
  if (captureExpiredAuthLinkNotice()) return null;
  const found = parseOAuthError(window.location.href);
  if (!found) return null;
  try {
    window.history.replaceState(null, '', stripOAuthErrorParams(window.location.href));
  } catch { /* ignore */ }
  return found.description;
}

// Read once when the bundle loads, before any screen renders: the provider redirected back with an error.
let pendingOAuthError: string | null = consumeOAuthErrorFromUrl();
const webGoogleErrorListeners = new Set<(next: string | null) => void>();
export const peekOAuthError = (): string | null =>
  pendingOAuthError || (hasPendingExpiredLinkNavigation() ? EXPIRED_AUTH_LINK_MESSAGE : null);
export function takeOAuthError(): string | null {
  const e = pendingOAuthError;
  pendingOAuthError = null;
  return e;
}
/** Late website Google results update (or clear) the timeout message already shown on the login screen. */
export function subscribeWebGoogleError(listener: (next: string | null) => void): () => void {
  webGoogleErrorListeners.add(listener);
  return () => { webGoogleErrorListeners.delete(listener); };
}
function publishWebGoogleError(next: string | null) {
  pendingOAuthError = next;
  for (const l of Array.from(webGoogleErrorListeners)) l(next);
}

// ---------------------------------------------------------------------------
// Browser OAuth (web redirect, or in-app browser on native): Google, Facebook (and Apple on web)
// ---------------------------------------------------------------------------
async function signInWithBrowserOAuth(provider: SocialProvider): Promise<SocialResult> {
  if (Platform.OS === 'web') cancelWebGoogleSignIn();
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
// Google Sign-In on the Rhome domain, WEBSITE ONLY (free): Google posts an id_token to
// https://rhomeapp.io/auth/google/callback, and we exchange it with
// supabase.auth.signInWithIdToken using this app's own Supabase client.
// Native iOS and Android are untouched and keep signInWithBrowserOAuth('google').
// ---------------------------------------------------------------------------
const GOOGLE_CLIENT_ID = googleWebClientId(process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID);

function webSessionStorage(): Storage | null {
  try {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
    return window.sessionStorage ?? null;
  } catch {
    return null;
  }
}

function clearWebGoogleAttempt(ss: Storage) {
  for (const k of GOOGLE_WEB_STORAGE_KEYS) {
    try { ss.removeItem(k); } catch { /* ignore */ }
  }
}

function newRandomHex(byteLength = 32): string {
  const buf = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(buf);
  return randomHexFromBytes(buf);
}

/** Web (https://rhomeapp.io only): start the Google id_token flow with a fresh nonce + state kept in sessionStorage. */
async function startWebGoogleSignIn(): Promise<SocialResult> {
  // Invalidate any earlier exchange synchronously, before hashing or navigating.
  cancelWebGoogleSignIn();
  if (pendingOAuthError === WEB_GOOGLE_TIMEOUT_MESSAGE) pendingOAuthError = null;
  const ss = webSessionStorage();
  if (!ss || !globalThis.crypto?.getRandomValues || !globalThis.crypto?.subtle) return signInWithBrowserOAuth('google');
  try {
    const rawNonce = newRandomHex();
    const hashedNonce = await sha256HexWeb(rawNonce);
    const state = 'w.' + newRandomHex();
    const returnPath = sanitizeReturnPath(window.location.pathname + window.location.search);
    // A retry replaces any earlier attempt, so an old response can no longer match.
    clearWebGoogleAttempt(ss);
    ss.setItem(GOOGLE_NONCE_KEY, rawNonce);
    ss.setItem(GOOGLE_STATE_KEY, state);
    ss.setItem(GOOGLE_RETURN_KEY, returnPath);
    ss.setItem(GOOGLE_STARTED_KEY, String(Date.now()));
    window.location.assign(buildGoogleAuthUrl({ clientId: GOOGLE_CLIENT_ID, state, hashedNonce }));
    return { success: true }; // the browser is navigating to Google
  } catch (err: any) {
    clearWebGoogleAttempt(ss);
    return { success: false, error: err?.message || 'Google sign-in failed.' };
  }
}

let pendingWebCompletion: Promise<void> | null = null;

/**
 * Web: finish a Google sign-in that the callback page stashed in sessionStorage.
 * AuthContext awaits this before its first getSession(), so the app stays on its loading
 * screen until the session exists (no login-screen flash, no race).
 * Single use: everything is removed before any check or network call, so a reload cannot replay it.
 */
export function completePendingWebGoogleSignIn(): Promise<void> {
  if (Platform.OS !== 'web') return Promise.resolve();
  if (!pendingWebCompletion) pendingWebCompletion = runPendingWebGoogleSignIn();
  return pendingWebCompletion;
}

async function runPendingWebGoogleSignIn(): Promise<void> {
  const ss = webSessionStorage();
  if (!ss) return;
  let pendingRaw: string | null = null;
  let expected: string | null = null;
  let rawNonce: string | null = null;
  let started: string | null = null;
  try {
    pendingRaw = ss.getItem(GOOGLE_PENDING_KEY);
    if (!pendingRaw) {
      // Back from Google without a response is handled by the pageshow listener; an attempt older than
      // 10 minutes that never came back is dropped here.
      const startedAt = ss.getItem(GOOGLE_STARTED_KEY);
      if (startedAt !== null && !isGoogleWebAttemptFresh(startedAt)) clearWebGoogleAttempt(ss);
      return;
    }
    expected = ss.getItem(GOOGLE_STATE_KEY);
    rawNonce = ss.getItem(GOOGLE_NONCE_KEY);
    started = ss.getItem(GOOGLE_STARTED_KEY);
  } catch {
    return;
  }
  clearWebGoogleAttempt(ss);

  let pending: any = null;
  try { pending = JSON.parse(pendingRaw); } catch { pending = null; }
  if (!pending || typeof pending !== 'object') {
    pendingOAuthError = GOOGLE_SESSION_EXPIRED_MESSAGE;
    return;
  }
  if (pending.error) {
    // The callback already checked state, freshness and cleared the attempt before recording a cancel or Google error.
    pendingOAuthError = friendlyGoogleError(String(pending.error), pending.error_description);
    return;
  }
  if (!expected || !rawNonce || !isGoogleWebState(expected) || pending.state !== expected || !isGoogleWebAttemptFresh(started)) {
    pendingOAuthError = GOOGLE_SESSION_EXPIRED_MESSAGE;
    return;
  }
  if (typeof pending.id_token !== 'string' || !pending.id_token) {
    pendingOAuthError = friendlyGoogleError('invalid_response');
    return;
  }
  let attempt: ReturnType<typeof startWebGoogleExchange>;
  try {
    attempt = startWebGoogleExchange();
  } catch {
    pendingOAuthError = 'Google sign-in failed. Please try again.';
    return;
  }
  const token = pending.id_token as string;
  const expectedNonce = rawNonce;

  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      if (markWebGoogleTimedOut(attempt) && !attempt.cancelled) {
        // A late success can still sign in in the background, but only if this attempt is still current.
        publishWebGoogleError(WEB_GOOGLE_TIMEOUT_MESSAGE);
      }
      resolve();
    }, WEB_GOOGLE_TIMEOUT_MS);

    const showError = (message: string) => {
      if (attempt.timedOut) publishWebGoogleError(message);
      else pendingOAuthError = message;
    };
    const run = async () => {
      // Nonce: the token must carry the hash of the nonce this browser created. Missing or different: refuse.
      let nonceOk = false;
      try { nonceOk = await idTokenNonceMatches(token, expectedNonce); } catch { nonceOk = false; }
      if (!nonceOk) {
        if (!attempt.cancelled) showError(GOOGLE_SESSION_EXPIRED_MESSAGE);
        finishWebGoogleExchange(attempt);
        return;
      }
      await exchangeAndCommitWebGoogle(attempt, token, expectedNonce, {
        success: () => {
          if (attempt.timedOut) publishWebGoogleError(null);
        },
        failure: (message) => showError(message),
        discarded: () => {
          if (attempt.timedOut && (pendingOAuthError === WEB_GOOGLE_TIMEOUT_MESSAGE || pendingOAuthError === null)) {
            publishWebGoogleError(null);
          }
        },
      }, (message) => friendlyProviderError('google', message));
    };
    run().catch(() => {
      finishWebGoogleExchange(attempt);
      if (!attempt.cancelled && !attempt.saved) showError('Google sign-in failed. Please try again.');
    }).finally(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/**
 * Web: when the browser restores the sign-in page from the back/forward cache after the user leaves
 * Google without finishing (Back / cancel), drop the unfinished attempt so it cannot be completed later.
 */
export function clearAbandonedWebGoogleAttempt(): void {
  const ss = webSessionStorage();
  if (!ss) return;
  try {
    if (ss.getItem(GOOGLE_PENDING_KEY)) return; // a response is waiting to be completed
    if (ss.getItem(GOOGLE_STATE_KEY) || ss.getItem(GOOGLE_STARTED_KEY)) clearWebGoogleAttempt(ss);
  } catch { /* ignore */ }
}

if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('pageshow', (event: PageTransitionEvent) => {
    if (event && event.persisted) clearAbandonedWebGoogleAttempt();
  });
}

export function signInWithGoogle(): Promise<SocialResult> {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && isRhomeWebOrigin(window.location.origin)) {
    return startWebGoogleSignIn();
  }
  // Native iOS/Android, localhost, previews and other hosts: unchanged Supabase browser OAuth.
  return signInWithBrowserOAuth('google');
}
export const signInWithFacebook = (): Promise<SocialResult> => signInWithBrowserOAuth('facebook');

export function signInWithProvider(provider: SocialProvider): Promise<SocialResult> {
  if (provider === 'apple') return signInWithApple();
  if (provider === 'facebook') return signInWithFacebook();
  return signInWithGoogle();
}
