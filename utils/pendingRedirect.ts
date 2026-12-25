import { matchWebRoutePath } from './webRoutePaths';
import { Platform } from 'react-native';

export const PENDING_REDIRECT_KEY = 'rhome.pending_redirect';

let memoryRedirect: string | null = null;

/** Accept only safe relative in-app paths (never protocol-relative or external URLs). */
export function sanitizeRelativeRedirect(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (normalized.startsWith('//') || normalized.includes('://') || /\\/.test(normalized)) {
    return null;
  }
  return normalized;
}

export function savePendingRedirect(raw: string | null | undefined): string | null {
  const safe = sanitizeRelativeRedirect(raw);
  if (!safe) return null;
  memoryRedirect = safe;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try { window.sessionStorage?.setItem(PENDING_REDIRECT_KEY, safe); } catch { /* ignore */ }
  }
  return safe;
}

export function readPendingRedirect(): string | null {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const stored = sanitizeRelativeRedirect(window.sessionStorage?.getItem(PENDING_REDIRECT_KEY));
      if (stored) return stored;
    } catch { /* ignore */ }
  }
  return memoryRedirect;
}

export function clearPendingRedirect(): void {
  memoryRedirect = null;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try { window.sessionStorage?.removeItem(PENDING_REDIRECT_KEY); } catch { /* ignore */ }
  }
}

export function consumePendingRedirect(): string | null {
  const value = readPendingRedirect();
  clearPendingRedirect();
  return value;
}

/** Map known invite / join-team relative paths back to React Navigation routes. */
export function resolveRedirectTarget(path: string | null | undefined): { screen: string; params?: Record<string, any> } | null {
  const safe = sanitizeRelativeRedirect(path);
  if (!safe) return null;
  const clean = safe.split('?')[0];
  const teamMatch = clean.match(/^\/(?:team\/join|join-team)\/([^/]+)$/i);
  if (teamMatch) {
    return { screen: 'WebJoinTeam', params: { inviteId: decodeURIComponent(teamMatch[1]) } };
  }
  const inviteMatch = clean.match(/^\/invite\/([^/]+)$/i);
  if (inviteMatch) {
    return { screen: 'WebReferralInvite', params: { code: decodeURIComponent(inviteMatch[1]) } };
  }
  const groupMatch = clean.match(/^\/group\/([^/]+)\/?$/i);
  if (groupMatch) {
    let groupId = groupMatch[1];
    try { groupId = decodeURIComponent(groupId); } catch { /* keep */ }
    return { screen: 'WebGroupInfo', params: { id: groupId, groupId } };
  }
  // qa17 Bug D: other safe in-app paths (e.g. /login?redirect=/settings) resume on their own screen after sign-in
  // instead of falling back to the default landing screen. Auth pages (/login, /signup, /auth/*) are never resumed.
  return matchWebRoutePath(safe);

}
