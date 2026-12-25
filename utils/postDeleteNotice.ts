import { Platform } from 'react-native';

export const ACCOUNT_DELETED_NOTICE_KEY = 'rhome.account_deleted_notice';
export const RESTORE_WINDOW_DAYS = 30;

let memoryNotice: string | null = null;

/** Format the 30-day restore deadline date (NOT a purge date — Legal rule). */
export function formatRestoreDeadline(from: Date = new Date()): string {
  const deadline = new Date(from.getTime() + RESTORE_WINDOW_DAYS * 86400000);
  try {
    return deadline.toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'America/New_York',
    });
  } catch {
    return deadline.toISOString().slice(0, 10);
  }
}

/** Build the post-deletion banner shown on /login after soft-delete completes. */
export function buildAccountDeletedNotice(from: Date = new Date()): string {
  const deadline = formatRestoreDeadline(from);
  return `Your account is deactivated and your profile and listings are no longer shown to other users. You can restore it by signing back in by ${deadline} (within ${RESTORE_WINDOW_DAYS} days).`;
}

/** Persist the notice across the signed-in -> signed-out stack swap and move browser URL to /login. */
export function storeAccountDeletedNotice(from: Date = new Date()): string {
  const msg = buildAccountDeletedNotice(from);
  memoryNotice = msg;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try { window.sessionStorage?.setItem(ACCOUNT_DELETED_NOTICE_KEY, msg); } catch { /* ignore */ }
    try {
      if (window.location.pathname !== '/login') {
        window.history.replaceState(null, '', '/login');
      }
    } catch { /* ignore */ }
  }
  return msg;
}

/**
 * qa12: after a successful delete the signed-in stack unmounts while the URL is still the settings page, so the signed-out
 * stack opened that member route's "Members only" gate instead of /login. Store the notice, then hard-navigate web to /login
 * (the login screen reads the stored notice). Native keeps the in-app navigation.
 */
export function finishAccountDeletion(navigateToLogin?: () => void, from: Date = new Date()): string {
  const msg = storeAccountDeletedNotice(from);
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
    try { window.location.replace('/login'); return msg; } catch { /* fall through */ }
  }
  try { navigateToLogin?.(); } catch { /* ignore */ }
  return msg;
}

/** Non-consuming peek so AuthContext.loadUser() can block hydrating a revoked session on /login. */
export function peekAccountDeletedNotice(): string | null {
  if (memoryNotice) return memoryNotice;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage?.getItem(ACCOUNT_DELETED_NOTICE_KEY);
      if (stored) return stored;
    } catch { /* ignore */ }
  }
  return null;
}

/** Clear the pending post-deletion notice (e.g. when the user explicitly signs back in to restore). */
export function clearAccountDeletedNotice(): void {
  memoryNotice = null;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try { window.sessionStorage?.removeItem(ACCOUNT_DELETED_NOTICE_KEY); } catch { /* ignore */ }
  }
}

/** Read and clear the pending post-deletion notice (returns null when none exists). */
export function consumeAccountDeletedNotice(): string | null {
  let msg = memoryNotice;
  memoryNotice = null;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const stored = window.sessionStorage?.getItem(ACCOUNT_DELETED_NOTICE_KEY);
      if (stored) {
        msg = stored;
        window.sessionStorage?.removeItem(ACCOUNT_DELETED_NOTICE_KEY);
      }
    } catch { /* ignore */ }
  }
  return msg;
}
