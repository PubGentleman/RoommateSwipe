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
