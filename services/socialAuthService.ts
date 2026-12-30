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
export const peekOAuthError = (): string | null =>
  pendingOAuthError || (hasPendingExpiredLinkNavigation() ? EXPIRED_AUTH_LINK_MESSAGE : null);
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

export const signInWithGoogle = (): Promise<SocialResult> => signInWithBrowserOAuth('google');
export const signInWithFacebook = (): Promise<SocialResult> => signInWithBrowserOAuth('facebook');

export function signInWithProvider(provider: SocialProvider): Promise<SocialResult> {
  if (provider === 'apple') return signInWithApple();
  if (provider === 'facebook') return signInWithFacebook();
  return signInWithGoogle();
}
