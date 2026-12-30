import { Platform } from 'react-native';

export const PASSWORD_RECOVERY_ACTIVE_KEY = 'rhome.password_recovery_active';
export const AUTH_LOGIN_NOTICE_KEY = 'rhome.auth_login_notice';

export type AuthLoginNoticeTone = 'success' | 'error' | 'info';
export interface AuthLoginNotice {
  message: string;
  tone: AuthLoginNoticeTone;
}

let memoryRecoveryActive = false;
let memoryLoginNotice: AuthLoginNotice | null = null;

function safeSessionStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
  } catch { /* storage blocked */ }
  return null;
}

/** True when pathname targets the web password-reset screen (/auth/new-password). */
export function isRecoveryPath(pathname: string | undefined | null): boolean {
  if (!pathname) return false;
  return /^\/auth\/new-password\/?$/i.test(pathname.trim());
}

/** True when pathname is a group invite link whose ?code= is a group invite code, NOT a Supabase auth code. */
export function isGroupInvitePath(pathname: string | undefined | null): boolean {
  if (!pathname) return false;
  const p = pathname.trim();
  return /^\/groups\/accept\/?$/i.test(p)
    || /^\/join\/[^/]+\/?$/i.test(p)
    || /^\/group-invite\/[^/]+\/?$/i.test(p);
}

/** Parse query and hash parameters into a single URLSearchParams map (query takes precedence). */
export function readAuthUrlParams(search = '', hash = ''): URLSearchParams {
  const out = new URLSearchParams();
  const cleanHash = hash.replace(/^#/, '');
  if (cleanHash && cleanHash.includes('=')) {
    const hashQuery = cleanHash.includes('?') ? cleanHash.slice(cleanHash.indexOf('?') + 1) : cleanHash;
    new URLSearchParams(hashQuery).forEach((v, k) => { if (!out.has(k)) out.set(k, v); });
  }
  const cleanSearch = search.replace(/^\?/, '');
  if (cleanSearch) {
    new URLSearchParams(cleanSearch).forEach((v, k) => out.set(k, v));
  }
  return out;
}

export function hasAuthCallbackCode(search = '', hash = ''): boolean {
  return !!readAuthUrlParams(search, hash).get('code');
}

export function hasRecoveryMarker(search = '', hash = ''): boolean {
  const p = readAuthUrlParams(search, hash);
  const type = (p.get('type') || '').toLowerCase();
  return type === 'recovery' || p.has('token_hash') || p.has('access_token');
}

/**
 * supabase-js stores "<verifier>/PASSWORD_RECOVERY" in "<storageKey>-code-verifier" when resetPasswordForEmail runs.
 * Check case-insensitively for "/PASSWORD_RECOVERY" or "/recovery".
 */
export function verifierHasRecoveryRedirect(rawVerifier: string | null | undefined): boolean {
  if (!rawVerifier || typeof rawVerifier !== 'string') return false;
  const slash = rawVerifier.indexOf('/');
  if (slash < 0) return false;
  const suffix = rawVerifier.slice(slash + 1).trim().toLowerCase();
  return suffix === 'password_recovery' || suffix === 'recovery';
}

/**
 * Detect whether the current initial page load is a Supabase password-recovery callback.
 * Call synchronously BEFORE createClient() consumes "<storageKey>-code-verifier" because
 * @supabase/auth-js@2.99.0's PKCE _getSessionFromURL() discards redirectType and returns null,
 * so PASSWORD_RECOVERY never fires for PKCE reset links.
 */
export function detectInitialPasswordRecovery(
  loc: { pathname?: string; search?: string; hash?: string } | null | undefined,
  rawVerifier: string | null | undefined,
): boolean {
  if (!loc) return false;
  const search = loc.search || '';
  const hash = loc.hash || '';
  const params = readAuthUrlParams(search, hash);
  if ((params.get('type') || '').toLowerCase() === 'recovery') return true;
  if (isRecoveryPath(loc.pathname) && (hasAuthCallbackCode(search, hash) || hasRecoveryMarker(search, hash))) {
    return true;
  }
  if (hasAuthCallbackCode(search, hash) && verifierHasRecoveryRedirect(rawVerifier)) {
    return true;
  }
  return false;
}

export function setPasswordRecoveryActive(active: boolean): void {
  memoryRecoveryActive = active;
  if (Platform.OS !== 'web') return;
  const store = safeSessionStorage();
  if (!store) return;
  try {
    if (active) store.setItem(PASSWORD_RECOVERY_ACTIVE_KEY, '1');
    else store.removeItem(PASSWORD_RECOVERY_ACTIVE_KEY);
  } catch { /* ignore */ }
}

export function isPasswordRecoveryActive(): boolean {
  if (memoryRecoveryActive) return true;
  if (Platform.OS !== 'web') return false;
  try {
    return safeSessionStorage()?.getItem(PASSWORD_RECOVERY_ACTIVE_KEY) === '1';
  } catch {
    return false;
  }
}

export interface UnconsumedCallbackResult {
  kind: 'none' | 'confirmed_cross_device' | 'callback_error' | 'recovery_invalid';
  message?: string;
  tone?: AuthLoginNoticeTone;
}

export const EXPIRED_AUTH_LINK_MESSAGE = 'This link has expired or was already used. Try logging in, or request a new one.';

/** Supabase returns otp_expired for expired or already-used confirmation, recovery and magic links. */
export function isExpiredEmailAuthLink(
  loc: { pathname?: string; search?: string; hash?: string } | null | undefined,
): boolean {
  if (!loc) return false;
  const params = readAuthUrlParams(loc.search || '', loc.hash || '');
  const code = (params.get('error_code') || '').toLowerCase();
  const error = (params.get('error') || '').toLowerCase();
  const desc = (params.get('error_description') || '').replace(/\+/g, ' ').trim().toLowerCase();
  if (code) return code === 'otp_expired';
  if (error === 'otp_expired') return true;
  if (error && error !== 'access_denied') return false;
  return /^(email link is invalid or has expired|email link is invalid or expired|email link has expired|this link has expired)\.?$/.test(desc);
}

let pendingExpiredLinkNavigation = false;
export function hasPendingExpiredLinkNavigation(): boolean {
  return pendingExpiredLinkNavigation;
}
export function clearPendingExpiredLinkNavigation(): void {
  pendingExpiredLinkNavigation = false;
}

/**
 * Inspect window.location AFTER supabase.auth.getSession() returned null.
 * If ?code= is still present (e.g., email confirmed on a different device where the PKCE verifier is missing),
 * Supabase verify already flipped email_confirmed_at, so guide the user to /login with a clear message.
 */
export function parseUnconsumedAuthCallback(
  loc: { pathname?: string; search?: string; hash?: string } | null | undefined,
): UnconsumedCallbackResult {
  if (!loc) return { kind: 'none' };
  const params = readAuthUrlParams(loc.search || '', loc.hash || '');
  const onRecovery = isRecoveryPath(loc.pathname);
  const errDesc = params.get('error_description') || params.get('error') || params.get('error_code');
  if (Platform.OS === 'web' && isExpiredEmailAuthLink(loc)) {
    return { kind: 'callback_error', message: EXPIRED_AUTH_LINK_MESSAGE, tone: 'error' };
  }
  if (errDesc) {
    const clean = errDesc.replace(/\+/g, ' ').trim();
    if (onRecovery) {
      return {
        kind: 'recovery_invalid',
        message: clean || 'Reset link invalid or expired. Please request a new reset email.',
        tone: 'error',
      };
    }
    return {
      kind: 'callback_error',
      message: clean && !/^[a-z0-9_]+$/i.test(clean)
        ? clean
        : 'This link is invalid or has expired. Please try again.',
      tone: 'error',
    };
  }
  if (params.get('code')) {
    if (isGroupInvitePath(loc.pathname)) {
      return { kind: 'none' };
    }
    if (onRecovery) {
      return {
        kind: 'recovery_invalid',
        message: 'Reset link invalid or expired. Please request a new reset email.',
        tone: 'error',
      };
    }
    return {
      kind: 'confirmed_cross_device',
      message: 'Email confirmed! Please sign in.',
      tone: 'success',
    };
  }
  return { kind: 'none' };
}

const AUTH_CALLBACK_PARAM_NAMES = ['code', 'error', 'error_code', 'error_description', 'type', 'token_hash', 'access_token', 'refresh_token', 'expires_in', 'expires_at', 'token_type'];

/** Strip Supabase auth callback params from a URL while preserving unrelated params and path. */
export function stripAuthCallbackParams(href: string): string {
  try {
    const u = new URL(href);
    for (const k of AUTH_CALLBACK_PARAM_NAMES) u.searchParams.delete(k);
    if (u.hash && u.hash.includes('=')) {
      const cleanHash = u.hash.replace(/^#/, '');
      const hp = new URLSearchParams(cleanHash);
      let removedAny = false;
      for (const k of AUTH_CALLBACK_PARAM_NAMES) {
        if (hp.has(k)) { hp.delete(k); removedAny = true; }
      }
      if (removedAny) {
        const nextHash = hp.toString();
        u.hash = nextHash ? `#${nextHash}` : '';
      }
    }
    return `${u.pathname}${u.search}${u.hash}` || '/';
  } catch {
    return '/';
  }
}

export function storeAuthLoginNotice(notice: AuthLoginNotice): void {
  memoryLoginNotice = notice;
  if (Platform.OS !== 'web') return;
  try {
    safeSessionStorage()?.setItem(AUTH_LOGIN_NOTICE_KEY, JSON.stringify(notice));
  } catch { /* ignore */ }
}

/** Save an expired email-link notice before social sign-in treats the URL as a cancelled OAuth attempt. */
export function captureExpiredAuthLinkNotice(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.location) return false;
  try {
    if (!isExpiredEmailAuthLink(window.location)) return false;
  } catch {
    return false;
  }
  try {
    const clean = stripAuthCallbackParams(window.location.href);
    const u = new URL(clean, 'http://localhost');
    if (u.hash === '#sb=') u.hash = '';
    if (u.searchParams.get('sb') === '') u.searchParams.delete('sb');
    window.history.replaceState(window.history.state, '', u.pathname + u.search + u.hash);
  } catch { /* ignore */ }

  // Keep a more specific notice that is already waiting for the login screen.
  const existing = consumeAuthLoginNotice();
  storeAuthLoginNotice(existing && existing.message !== EXPIRED_AUTH_LINK_MESSAGE
    ? existing
    : { message: EXPIRED_AUTH_LINK_MESSAGE, tone: 'error' });
  pendingExpiredLinkNavigation = true;
  return true;
}

/** An already signed-in user should not receive an old expired-link notice after logging out. */
export function clearExpiredAuthLinkForSignedInUser(): void {
  if (Platform.OS !== 'web') return;
  pendingExpiredLinkNavigation = false;
  if (memoryLoginNotice?.message === EXPIRED_AUTH_LINK_MESSAGE) memoryLoginNotice = null;
  try {
    const store = safeSessionStorage();
    const raw = store?.getItem(AUTH_LOGIN_NOTICE_KEY);
    if (raw && JSON.parse(raw)?.message === EXPIRED_AUTH_LINK_MESSAGE) {
      store?.removeItem(AUTH_LOGIN_NOTICE_KEY);
    }
  } catch { /* ignore */ }
}

export function consumeAuthLoginNotice(): AuthLoginNotice | null {
  let notice = memoryLoginNotice;
  memoryLoginNotice = null;
  if (Platform.OS === 'web') {
    try {
      const store = safeSessionStorage();
      const raw = store?.getItem(AUTH_LOGIN_NOTICE_KEY);
      if (raw) {
        store?.removeItem(AUTH_LOGIN_NOTICE_KEY);
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.message === 'string' && parsed.message.trim()) {
          notice = {
            message: parsed.message,
            tone: parsed.tone === 'success' || parsed.tone === 'error' ? parsed.tone : 'info',
          };
        }
      }
    } catch { /* ignore */ }
  }
  return notice;
}

/** Build an explicit web redirect URL for Supabase auth emails (signup confirmation, password reset). */
export function getWebEmailRedirectUrl(path = '/'): string | undefined {
  if (Platform.OS !== 'web') return undefined;
  try {
    if (typeof window === 'undefined' || !window.location?.origin) return undefined;
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    return `${window.location.origin}${normalizedPath}`;
  } catch {
    return undefined;
  }
}
