// Pure helpers for social sign-in (no React Native imports, so they are unit-testable).

export type SocialProvider = 'google' | 'apple' | 'facebook';
export type SocialAvailability = Record<SocialProvider, boolean>;

export const NO_SOCIAL_PROVIDERS: SocialAvailability = { google: false, apple: false, facebook: false };

export const SOCIAL_LABELS: Record<SocialProvider, string> = {
  google: 'Google',
  apple: 'Apple',
  facebook: 'Facebook',
};

/**
 * Decide which social buttons to show from the Supabase GET /auth/v1/settings payload.
 * - A button shows only when that provider is switched on server-side.
 * - Apple on the web also needs a Services ID (the web flow cannot use the app bundle ID),
 *   which we cannot read from /settings, so it shows only when appleWebConfigured is true.
 * - Apple on Android is never shown (native Apple sign-in is iOS only).
 */
export function resolveSocialAvailability(
  settings: any,
  opts: { platform: string; appleWebConfigured: boolean },
): SocialAvailability {
  const ext = settings && typeof settings === 'object' ? settings.external : null;
  if (!ext || typeof ext !== 'object') return { ...NO_SOCIAL_PROVIDERS };
  const on = (k: string) => ext[k] === true;
  const apple = on('apple') && (opts.platform === 'ios' || (opts.platform === 'web' && opts.appleWebConfigured));
  return { google: on('google'), facebook: on('facebook'), apple };
}

export function isAppleWebConfigured(raw: string | undefined | null): boolean {
  return String(raw ?? '').trim().toLowerCase() === 'true';
}

/**
 * Apple on the web is ON by default (the Services ID is configured). Only an explicit
 * EXPO_PUBLIC_APPLE_WEB_ENABLED=false hides the web Apple button.
 */
export function isAppleWebDisabled(raw: string | undefined | null): boolean {
  return String(raw ?? '').trim().toLowerCase() === 'false';
}

/**
 * The web redirect must equal an entry in the Supabase Auth redirect allow-list exactly.
 * The allow-list holds the bare origin (no trailing slash), so send exactly the origin.
 */
export function webRedirectTo(origin: string): string {
  return origin.replace(/\/+$/, '');
}

export interface OAuthUrlError { code?: string; description: string }

const FRIENDLY: Record<string, string> = {
  access_denied: 'Sign-in was cancelled.',
  signup_disabled: 'New sign-ups are turned off right now.',
  user_banned: 'This account cannot sign in.',
  provider_email_needs_verification: 'Your email address at that provider is not verified, so we could not sign you in.',
  email_exists: 'An account with this email already exists. Sign in with your password instead.',
  identity_already_exists: 'That login is already linked to another account.',
  bad_oauth_callback: 'The sign-in link was invalid or expired. Please try again.',
  bad_oauth_state: 'The sign-in link was invalid or expired. Please try again.',
  oauth_provider_not_supported: 'That sign-in method is not available yet.',
  validation_failed: 'That sign-in method is not available yet.',
};

/** Pull a provider/Supabase error out of a redirect URL (query or hash). Returns null when there is none. */
export function parseOAuthError(url: string): OAuthUrlError | null {
  let u: URL;
  try { u = new URL(url, 'http://localhost'); } catch { return null; }
  const hash = new URLSearchParams(u.hash.replace(/^#/, ''));
  const q = u.searchParams;
  const get = (k: string) => q.get(k) ?? hash.get(k) ?? undefined;
  const err = get('error');
  const code = get('error_code');
  const desc = get('error_description');
  if (!err && !code) return null;
  const friendly = (code && FRIENDLY[code]) || (err && FRIENDLY[err]);
  const raw = desc ? desc.replace(/\+/g, ' ').slice(0, 200) : '';
  return { code: code || err, description: friendly || raw || 'Sign-in failed. Please try again.' };
}

/** Remove OAuth error params from a URL (so a refresh does not repeat the message). */
export function stripOAuthErrorParams(url: string): string {
  let u: URL;
  try { u = new URL(url); } catch { return url; }
  for (const k of ['error', 'error_code', 'error_description']) u.searchParams.delete(k);
  const hash = new URLSearchParams(u.hash.replace(/^#/, ''));
  for (const k of ['error', 'error_code', 'error_description']) hash.delete(k);
  const h = hash.toString();
  u.hash = h ? `#${h}` : '';
  return u.toString();
}

/** Display-name pieces from the provider metadata Supabase stores on the auth user. */
export function nameFromMetadata(meta: Record<string, any> | null | undefined): { fullName: string; firstName: string; lastName: string } | null {
  const m = meta || {};
  const full = String(
    m.full_name || m.name || [m.given_name || m.first_name, m.family_name || m.last_name].filter(Boolean).join(' ') || '',
  ).trim();
  if (!full) return null;
  const [first, ...rest] = full.split(/\s+/);
  const firstName = String(m.given_name || m.first_name || first || '').trim();
  const lastName = String(m.family_name || m.last_name || rest.join(' ') || '').trim();
  return { fullName: full, firstName, lastName };
}

export function isSocialProvider(p: unknown): p is SocialProvider {
  return p === 'google' || p === 'apple' || p === 'facebook';
}


// ---------------------------------------------------------------------------
// Google Sign-In on the Rhome domain, WEBSITE ONLY (free flow: Google ->
// https://rhomeapp.io/auth/google/callback -> id_token -> supabase.auth.signInWithIdToken).
// Native iOS/Android keep the existing Supabase browser sign-in; nothing here runs on native.
// Pure helpers, unit-testable.
// ---------------------------------------------------------------------------

/** Public OAuth Web client ID (not a secret). */
export const GOOGLE_WEB_CLIENT_ID_FALLBACK = '646977168344-pg6c04lad1o6oqi27gtno0m8s31jjrtq.apps.googleusercontent.com';

export function googleWebClientId(envValue: string | undefined | null): string {
  const v = String(envValue ?? '').trim();
  return v || GOOGLE_WEB_CLIENT_ID_FALLBACK;
}

/** Must be registered in Google Cloud as an authorized redirect URI of the Web client before this flow is deployed. */
export const GOOGLE_RHOME_REDIRECT_URI = 'https://rhomeapp.io/auth/google/callback';
export const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';

export const GOOGLE_STATE_KEY = 'rhome_google_oauth_state';
export const GOOGLE_NONCE_KEY = 'rhome_google_oauth_nonce';
export const GOOGLE_RETURN_KEY = 'rhome_google_oauth_return';
export const GOOGLE_STARTED_KEY = 'rhome_google_oauth_started';
export const GOOGLE_PENDING_KEY = 'rhome_google_oauth_pending';
export const GOOGLE_WEB_STORAGE_KEYS = [
  GOOGLE_STATE_KEY, GOOGLE_NONCE_KEY, GOOGLE_RETURN_KEY, GOOGLE_STARTED_KEY, GOOGLE_PENDING_KEY,
] as const;

/** A website Google sign-in must finish within 10 minutes; an older attempt is refused and cleared. */
export const GOOGLE_WEB_PENDING_TTL_MS = 10 * 60 * 1000;
/** Tolerance for a clock that moved slightly backwards between start and return. */
export const GOOGLE_WEB_CLOCK_SKEW_MS = 60 * 1000;

export const GOOGLE_SESSION_EXPIRED_MESSAGE = 'Your Google sign-in session expired. Please try again.';

/** True when the stored start time is a finite number no older than 10 minutes (and not from the future). */
export function isGoogleWebAttemptFresh(startedAt: unknown, now: number = Date.now()): boolean {
  const t = typeof startedAt === 'number' ? startedAt : typeof startedAt === 'string' && startedAt.trim() ? Number(startedAt) : NaN;
  if (!Number.isFinite(t)) return false;
  if (now - t > GOOGLE_WEB_PENDING_TTL_MS) return false;
  if (now < t - GOOGLE_WEB_CLOCK_SKEW_MS) return false;
  return true;
}

/**
 * The branded rhomeapp.io flow only runs on the production apex origin. www.rhomeapp.io 301s to the apex,
 * and sessionStorage is per origin, so www never starts it. Localhost and previews keep Supabase browser OAuth.
 */
export function isRhomeWebOrigin(origin: string | undefined | null): boolean {
  if (!origin) return false;
  try {
    const u = new URL(origin);
    return u.protocol === 'https:' && u.hostname === 'rhomeapp.io';
  } catch {
    return false;
  }
}

/** Website state: "w.<random>". Anything else (including a native "n." state) is not a website attempt. */
export function makeGoogleWebState(randomHex: string): string {
  return `w.${randomHex}`;
}

export function isGoogleWebState(state: string | null | undefined): boolean {
  return typeof state === 'string' && /^w\.[A-Za-z0-9_-]{16,128}$/.test(state);
}

export function buildGoogleAuthUrl(opts: { clientId: string; state: string; hashedNonce: string }): string {
  const q = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: GOOGLE_RHOME_REDIRECT_URI,
    response_type: 'id_token',
    response_mode: 'form_post',
    scope: 'openid email profile',
    nonce: opts.hashedNonce,
    state: opts.state,
    prompt: 'select_account',
  });
  return `${GOOGLE_AUTH_ENDPOINT}?${q.toString()}`;
}

/** In-app path to return to after Google: must be a same-origin path ("/x"), never "//host" or "/\\host". */
export function sanitizeReturnPath(p: unknown): string {
  if (typeof p !== 'string' || !p.startsWith('/') || p.startsWith('//')) return '/';
  for (let i = 0; i < p.length; i++) {
    const c = p.charCodeAt(i);
    if (c < 32 || c === 92) return '/';
  }
  if (p.startsWith('/auth/google/callback')) return '/';
  return p;
}

function base64UrlDecode(s: string): string | null {
  try {
    const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
    const bin = atob(b64);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/** Read the nonce claim from an (unverified) Google id_token payload. Supabase still verifies the signature. */
export function readIdTokenNonce(token: unknown): string | null {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const json = base64UrlDecode(parts[1]);
  if (!json) return null;
  try {
    const payload = JSON.parse(json);
    return payload && typeof payload.nonce === 'string' && payload.nonce ? payload.nonce : null;
  } catch {
    return null;
  }
}

/**
 * The id_token must carry the SHA-256 hex of the raw nonce this browser created. A missing or different
 * nonce is refused here, before anything is sent to Supabase.
 */
export async function idTokenNonceMatches(token: unknown, rawNonce: string | null | undefined): Promise<boolean> {
  if (!rawNonce) return false;
  const claim = readIdTokenNonce(token);
  if (!claim) return false;
  const expected = await sha256HexWeb(rawNonce);
  if (claim.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= claim.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export function friendlyGoogleError(code: string | null | undefined, description?: string | null): string {
  if (code === 'access_denied') return 'Sign-in was cancelled.';
  if (code === 'google_session_expired' || code === 'invalid_state') return GOOGLE_SESSION_EXPIRED_MESSAGE;
  const raw = description ? description.replace(/\+/g, ' ').slice(0, 200) : '';
  return raw || 'Google sign-in failed. Please try again.';
}

/** Lower-case hex SHA-256 of a string, using WebCrypto (browsers). */
export async function sha256HexWeb(input: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('Secure hashing is not available in this browser.');
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomHexFromBytes(bytes: Uint8Array | number[]): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
