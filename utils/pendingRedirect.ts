import { matchWebRoutePath } from './webRoutePaths';
import { Platform } from 'react-native';

export const PENDING_REDIRECT_KEY = 'rhome.pending_redirect';

let memoryRedirect: string | null = null;

/** Normalize /join/:code, /group-invite/:code, and /groups/accept?code=... to /groups/accept?code=<CODE>. */
export function normalizeGroupInvitePath(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (normalized.startsWith('//') || normalized.includes('://') || /\\/.test(normalized)) return null;
  const qIdx = normalized.indexOf('?');
  const pathname = (qIdx >= 0 ? normalized.slice(0, qIdx) : normalized).replace(/\/+$/, '') || '/';
  const search = qIdx >= 0 ? normalized.slice(qIdx + 1) : '';
  const joinMatch = pathname.match(/^\/(?:join|groups\/invite)\/([^/]+)$/i);
  if (joinMatch) {
    let code = joinMatch[1];
    try { code = decodeURIComponent(code); } catch { /* keep */ }
    const clean = code.trim().toUpperCase();
    return clean ? `/groups/accept?code=${encodeURIComponent(clean)}` : '/groups/accept';
  }
  const acceptMatch = pathname.match(/^\/groups\/accept$/i);
  if (acceptMatch) {
    const params = new URLSearchParams(search);
    const code = (params.get('code') || '').trim().toUpperCase();
    return code ? `/groups/accept?code=${encodeURIComponent(code)}` : '/groups/accept';
  }
  const giMatch = pathname.match(/^\/group-invite\/([^/]+)$/i);
  if (giMatch) {
    let val = giMatch[1];
    try { val = decodeURIComponent(val); } catch { /* keep */ }
    // UUIDs belong to the existing WebGroupInvite screen (invitation id); short codes belong to /groups/accept.
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val)) return null;
    const clean = val.trim().toUpperCase();
    return clean ? `/groups/accept?code=${encodeURIComponent(clean)}` : '/groups/accept';
  }
  return null;
}

/** True when a pending redirect points to the group invite accept screen. */
export function isPendingGroupInviteRedirect(raw: string | null | undefined): boolean {
  const safe = sanitizeRelativeRedirect(raw);
  if (!safe) return false;
  return /^\/groups\/accept(\?|$)/i.test(safe) || /^\/join\/[^/]+/i.test(safe);
}

/** Extract the uppercase group invite code from a pending redirect path, or null. */
export function extractGroupInviteCode(raw: string | null | undefined): string | null {
  const norm = normalizeGroupInvitePath(raw);
  if (!norm) return null;
  const qIdx = norm.indexOf('?');
  if (qIdx < 0) return null;
  const code = new URLSearchParams(norm.slice(qIdx + 1)).get('code');
  return code ? code.trim().toUpperCase() : null;
}

/** Accept only safe relative in-app paths (never protocol-relative or external URLs). */
export function sanitizeRelativeRedirect(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (normalized.startsWith('//') || normalized.includes('://') || /\\/.test(normalized)) {
    return null;
  }
  return normalizeGroupInvitePath(normalized) ?? normalized;
}

export function savePendingRedirect(raw: string | null | undefined): string | null {
  const safe = sanitizeRelativeRedirect(raw);
  if (!safe) return null;
  memoryRedirect = safe;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try { window.sessionStorage?.setItem(PENDING_REDIRECT_KEY, safe); } catch { /* ignore */ }
    // Persist across email-confirmation links opening in a new tab/window.
    try { window.localStorage?.setItem(PENDING_REDIRECT_KEY, safe); } catch { /* ignore */ }
  }
  return safe;
}

export function readPendingRedirect(): string | null {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const fromSession = sanitizeRelativeRedirect(window.sessionStorage?.getItem(PENDING_REDIRECT_KEY));
      if (fromSession) return fromSession;
    } catch { /* ignore */ }
    try {
      const fromLocal = sanitizeRelativeRedirect(window.localStorage?.getItem(PENDING_REDIRECT_KEY));
      if (fromLocal) return fromLocal;
    } catch { /* ignore */ }
  }
  return memoryRedirect;
}

export function clearPendingRedirect(): void {
  memoryRedirect = null;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try { window.sessionStorage?.removeItem(PENDING_REDIRECT_KEY); } catch { /* ignore */ }
    try { window.localStorage?.removeItem(PENDING_REDIRECT_KEY); } catch { /* ignore */ }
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
  const qIdx = safe.indexOf('?');
  const clean = qIdx >= 0 ? safe.slice(0, qIdx) : safe;
  const search = qIdx >= 0 ? safe.slice(qIdx + 1) : '';
  if (/^\/groups\/accept\/?$/i.test(clean)) {
    const code = (new URLSearchParams(search).get('code') || '').trim().toUpperCase();
    return { screen: 'WebAcceptGroupInvite', params: code ? { code } : undefined };
  }
  const teamMatch = clean.match(/^\/(?:team\/join|join-team)\/([^/]+)$/i);
  if (teamMatch) {
    return { screen: 'WebJoinTeam', params: { inviteId: decodeURIComponent(teamMatch[1]) } };
  }
  // CTO-245: offer links resume on the offer screen, which redeems for the signed-in user.
  const offerMatch = clean.match(/^\/offer\/([^/]+)$/i);
  if (offerMatch) {
    let code = offerMatch[1];
    try { code = decodeURIComponent(code); } catch { /* keep */ }
    return { screen: 'WebOfferLink', params: { code } };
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
