import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';
import {
  beginNativeSocialAttempt,
  clearPendingNativeSocialAttempt,
  completeNativeSocialCallback,
  isNativeSocialRedirect,
  withPkceChallenge,
} from '../utils/nativeSocialPkce';
import { exchangePkceCodeWithoutSaving, revokeUnusedRecoverySession } from '../utils/nativePasswordRecovery';
import { supabase } from '../lib/supabase';
import {
  NO_SOCIAL_PROVIDERS,
  SOCIAL_LABELS,
  isAppleWebDisabled,
  parseOAuthError,
  resolveSocialAvailability,
  stripOAuthErrorParams,
  webRedirectTo,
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
  try {
    window.history.replaceState(null, '', stripOAuthErrorParams(window.location.href));
  } catch { /* ignore */ }
  return found.description;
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
    const attempt = await beginNativeSocialAttempt(provider, redirectTo);

    let result: WebBrowser.WebBrowserAuthSessionResult;
    try {
      result = await WebBrowser.openAuthSessionAsync(withPkceChallenge(data.url, attempt.challenge), redirectTo);
    } catch (e) {
      await clearPendingNativeSocialAttempt(attempt.attemptId);
      throw e;
    }
    if (result.type !== 'success' || !result.url) {
      // cancelled / dismissed: this attempt can no longer complete
      await clearPendingNativeSocialAttempt(attempt.attemptId);
      return { success: false };
    }

    const cbError = parseOAuthError(result.url);
    const outcome = await completeNativeSocialCallback(
      result.url,
      { provider, attemptId: attempt.attemptId, redirectTo },
      { exchange: (code, verifier) => exchangePkceCodeWithoutSaving(code, verifier) as any },
    );
    if (outcome.status === 'success') {
      const { error: sessionError } = await supabase.auth.setSession({
        access_token: outcome.session.access_token,
        refresh_token: outcome.session.refresh_token,
      });
      if (sessionError) return { success: false, error: sessionError.message };
      return { success: true };
    }
    await clearPendingNativeSocialAttempt(attempt.attemptId);
    if (cbError) return { success: false, error: cbError.description };
    if (outcome.status === 'ignored' && outcome.reason === 'no_pending_attempt') {
      // Finished earlier (e.g. cold-start handler) or replaced by a newer attempt.
      const { data: cur } = await supabase.auth.getSession();
      if (cur?.session) return { success: true };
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

export async function signInWithGoogle(): Promise<SocialResult> {
  // Native Google sign-in trial (Dec 30 2026): Google's in-app sheet on iOS/Android, only once that
  // platform's Google client ID is configured. Otherwise, and on the web, today's Supabase browser flow.
  if (Platform.OS === 'ios' || Platform.OS === 'android') {
    try {
      const native = await import('./nativeGoogleAuthService');
      if (native.nativeGoogleSignInEnabled()) {
        const r = await native.signInWithNativeGoogle();
        if (r.status === 'signed_in') return { success: true };
        if (r.status === 'cancelled' || r.status === 'stale') return { success: false };
        if (r.status === 'error') return { success: false, error: r.message };
        // r.status === 'fallback': Google's sheet can't serve this phone; use the PKCE browser flow.
      }
    } catch {
      // If the native path cannot even load, keep today's browser sign-in.
    }
  }
  return signInWithBrowserOAuth('google');
}
export const signInWithFacebook = (): Promise<SocialResult> => signInWithBrowserOAuth('facebook');

export function signInWithProvider(provider: SocialProvider): Promise<SocialResult> {
  if (provider === 'apple') return signInWithApple();
  if (provider === 'facebook') return signInWithFacebook();
  return signInWithGoogle();
}

export type NativeSocialColdStartResult =
  | 'signed_in'            // the exchanged session was applied
  | 'kept_same_account'    // the same account was already signed in: its session is kept
  | 'other_account_signed_in' // a different account is signed in: rejected, unused session revoked
  | 'not_completed';       // not a social redirect, no pending attempt, failed or rejected exchange

export interface NativeSocialColdStartDeps {
  /** Resolves when the app's initial user load has finished (AuthContext initialLoadPromiseRef). */
  waitForInitialLoad?: () => Promise<unknown> | null | undefined;
}

/**
 * Cold start: Android may deliver the browser redirect as the launch URL after the OS killed the app,
 * so openAuthSessionAsync is gone. Complete it only with this device's pending, unexpired attempt.
 *
 * Same rule as the native reset link (Dec 30 2026):
 * - wait for the initial user load first, so a session set here cannot race it;
 * - never replace a different signed-in account; the unused session from this exchange is then revoked on
 *   the server with its own token (local scope only). A failed revoke still rejects;
 * - if the same account is already signed in, keep its existing session.
 * Returns true when the person is signed in to the account from this sign-in.
 */
export async function completeNativeSocialColdStart(
  url: string | null,
  deps: NativeSocialColdStartDeps = {},
): Promise<boolean> {
  return (await completeNativeSocialColdStartDetailed(url, deps)).signedIn;
}

export async function completeNativeSocialColdStartDetailed(
  url: string | null,
  deps: NativeSocialColdStartDeps = {},
): Promise<{ signedIn: boolean; result: NativeSocialColdStartResult }> {
  const done = (result: NativeSocialColdStartResult) =>
    ({ signedIn: result === 'signed_in' || result === 'kept_same_account', result });
  if (Platform.OS === 'web' || !url) return done('not_completed');
  try {
    const redirectTo = makeRedirectUri({ scheme: 'rhome' });
    if (!isNativeSocialRedirect(url, redirectTo)) return done('not_completed');
    // Wait for the initial load before touching the pending attempt or any session.
    try { await deps.waitForInitialLoad?.(); } catch { /* a failed initial load still leaves the stored session readable */ }
    const outcome = await completeNativeSocialCallback(
      url,
      { redirectTo },
      { exchange: (code, verifier) => exchangePkceCodeWithoutSaving(code, verifier) as any },
    );
    if (outcome.status !== 'success') return done('not_completed');
    const fresh = outcome.session;

    let current: any = null;
    try {
      const { data } = await supabase.auth.getSession();
      current = data?.session ?? null;
    } catch { current = null; }
    const currentId: string | null = current?.user?.id ?? null;
    const linkId: string | null = fresh.user?.id ?? null;

    if (currentId && linkId && currentId === linkId) {
      // Same account already signed in: keep its session. End only the unused session this exchange created.
      if (current?.access_token !== fresh.access_token) {
        try { await revokeUnusedRecoverySession(fresh); } catch { /* the kept session is unaffected */ }
      }
      return done('kept_same_account');
    }
    if (currentId) {
      // A different account (or an unknown one) is signed in: never replace it.
      try {
        if (!current?.access_token || current.access_token !== fresh.access_token) {
          await revokeUnusedRecoverySession(fresh);
        }
      } catch { /* still reject */ }
      return done('other_account_signed_in');
    }
    const { error } = await supabase.auth.setSession({
      access_token: fresh.access_token,
      refresh_token: fresh.refresh_token,
    });
    return done(error ? 'not_completed' : 'signed_in');
  } catch {
    return done('not_completed');
  }
}
