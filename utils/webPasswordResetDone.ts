import { Platform } from 'react-native';
import { isRecoveryPath, readAuthUrlParams } from './authCallbackUrl';

/**
 * After a successful web password reset (Dec 30 2026).
 *
 * RootNavigator shows WebNewPasswordScreen directly while passwordRecoveryMode is on. Saving the new password
 * ends recovery mode and signs out, so RootNavigator swaps to the signed-out stack, which opens whatever the
 * URL says. If the URL was still /auth/new-password at that moment, the reset screen mounted again with no
 * session and showed "Reset link invalid or expired", and the later replaceState('/login') changed only the
 * address bar. So the URL is moved to /login BEFORE recovery mode ends.
 *
 * A marker in this tab's sessionStorage lets a reload or Back that lands on /auth/new-password right after a
 * success go to login instead of showing that false error. It is cleared when a new reset email is requested
 * or a new reset link opens, so a genuinely bad or expired link still shows the error.
 */

export const PASSWORD_RESET_DONE_KEY = 'rhome.password_reset_done';
export const RESET_DONE_LOGIN_PATH = '/login';

function store(): Storage | null {
  if (Platform.OS !== 'web') return null;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
  } catch { /* storage blocked */ }
  return null;
}

export function markPasswordResetDone(): void {
  try { store()?.setItem(PASSWORD_RESET_DONE_KEY, '1'); } catch { /* ignore */ }
}

export function clearPasswordResetDone(): void {
  try { store()?.removeItem(PASSWORD_RESET_DONE_KEY); } catch { /* ignore */ }
}

export function isPasswordResetDone(): boolean {
  try { return store()?.getItem(PASSWORD_RESET_DONE_KEY) === '1'; } catch { return false; }
}

/** Move the address bar to /login without adding a history entry (the reset page is replaced). */
export function replaceUrlWithLogin(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.history) return;
  try { window.history.replaceState(window.history.state ?? null, '', RESET_DONE_LOGIN_PATH); } catch { /* ignore */ }
}

/**
 * True when the reset screen is opened with no session right after a successful reset in this tab, and the
 * URL carries no reset code or error (a real link, good or bad, always carries one of those).
 */
export function shouldReturnToLoginAfterReset(
  loc: { pathname?: string; search?: string; hash?: string } | null | undefined,
): boolean {
  if (Platform.OS !== 'web' || !loc || !isRecoveryPath(loc.pathname)) return false;
  if (!isPasswordResetDone()) return false;
  const p = readAuthUrlParams(loc.search || '', loc.hash || '');
  for (const k of ['code', 'error', 'error_code', 'error_description', 'token_hash', 'access_token', 'refresh_token']) {
    if (p.has(k)) return false;
  }
  return true;
}
