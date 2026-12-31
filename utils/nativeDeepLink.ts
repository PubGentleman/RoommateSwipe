/**
 * Native deep link parsing, normalization, and pending-navigation queue.
 * Handles both warm-start (Linking 'url' event) and cold-start (getInitialURL)
 * for rhome:// and https://rhomeapp.io links without dropping them while
 * RootNavigator is still hydrating auth/onboarding state.
 */

export type NativeDeepLinkTarget =
  | { kind: 'listing'; listingId: string }
  | { kind: 'group_invite'; code: string }
  | { kind: 'groups_list' }
  | { kind: 'offer_link'; code: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function splitUrlToPathAndQuery(raw: string): { pathname: string; query: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Strip known schemes so both `rhome://l/123` (where "l" is parsed as host by URL)
  // and `https://rhomeapp.io/l/123` and bare paths `l/123` or `/l/123` work identically.
  let withoutScheme = trimmed;
  const rhomeScheme = trimmed.match(/^rhome:\/\/(.*)$/i);
  if (rhomeScheme) {
    withoutScheme = '/' + rhomeScheme[1].replace(/^\/+/, '');
  } else {
    const httpScheme = trimmed.match(/^https?:\/\/(?:www\.)?rhomeapp\.io(?:\/(.*))?$/i);
    if (httpScheme) {
      withoutScheme = '/' + (httpScheme[1] || '').replace(/^\/+/, '');
    } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
      // Unknown external scheme or Expo dev URL (exp://.../--/...)
      const expoMarker = trimmed.indexOf('/--/');
      if (expoMarker >= 0) {
        withoutScheme = '/' + trimmed.slice(expoMarker + 4).replace(/^\/+/, '');
      } else {
        return null;
      }
    } else {
      withoutScheme = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    }
  }

  const hashIdx = withoutScheme.indexOf('#');
  if (hashIdx >= 0) withoutScheme = withoutScheme.slice(0, hashIdx);

  const qIdx = withoutScheme.indexOf('?');
  const pathname = qIdx >= 0 ? withoutScheme.slice(0, qIdx) : withoutScheme;
  const query = qIdx >= 0 ? withoutScheme.slice(qIdx + 1) : '';
  return { pathname, query };
}

import { offerCodeFromUrl } from './offerLink';

function safeDecode(val: string): string {
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

export function parseNativeDeepLink(raw: string | null | undefined): NativeDeepLinkTarget | null {
  if (!raw || typeof raw !== 'string') return null;
  if (raw.includes('auth/verify') || raw.includes('auth/reset-password')) return null;

  const parts = splitUrlToPathAndQuery(raw);
  if (!parts) return null;

  const pathname = parts.pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(parts.query);

  // CTO-245: offer link rhome://offer/:code or https://rhomeapp.io/offer/:code
  const offerCode = offerCodeFromUrl(pathname);
  if (offerCode) return { kind: 'offer_link', code: offerCode };

  // Listing detail: rhome://l/:id or https://rhomeapp.io/l/:id
  const listingMatch = pathname.match(/^\/l\/([^/]+)$/i);
  if (listingMatch) {
    const listingId = safeDecode(listingMatch[1]).trim();
    if (listingId) return { kind: 'listing', listingId };
  }

  // Group invite accept: rhome://groups/accept?code=CODE or https://rhomeapp.io/groups/accept?code=CODE
  if (/^\/groups\/accept$/i.test(pathname)) {
    const code = (params.get('code') || params.get('inviteCode') || '').trim().toUpperCase();
    return code ? { kind: 'group_invite', code } : { kind: 'groups_list' };
  }

  // Short join link: rhome://join/:code
  const joinMatch = pathname.match(/^\/(?:join|groups\/invite)\/([^/]+)$/i);
  if (joinMatch) {
    const code = safeDecode(joinMatch[1]).trim().toUpperCase();
    if (code) return { kind: 'group_invite', code };
  }

  // Non-UUID /group-invite/:code
  const giMatch = pathname.match(/^\/group-invite\/([^/]+)$/i);
  if (giMatch) {
    const val = safeDecode(giMatch[1]).trim();
    if (val && !UUID_RE.test(val)) {
      return { kind: 'group_invite', code: val.toUpperCase() };
    }
  }

  return null;
}

/**
 * Normalize native deep link paths for React Navigation's getStateFromPath.
 * Handles paths with or without a leading slash.
 */
export function normalizeNativeDeepLinkPath(path: string): string | null {
  const target = parseNativeDeepLink(path);
  if (!target) return null;
  if (target.kind === 'listing') {
    return `/Explore/ExploreMain?viewListingId=${encodeURIComponent(target.listingId)}`;
  }
  if (target.kind === 'group_invite') {
    return `/join/${encodeURIComponent(target.code)}`;
  }
  if (target.kind === 'offer_link') {
    return `/offer/${encodeURIComponent(target.code)}`;
  }
  return '/GroupsList';
}

export function getNativeDeepLinkNavigationArgs(target: NativeDeepLinkTarget): [string, Record<string, any> | undefined] {
  if (target.kind === 'offer_link') {
    return ['WebOfferLink', { code: target.code }];
  }
  if (target.kind === 'listing') {
    return [
      'Main',
      {
        screen: 'Explore',
        params: {
          screen: 'ExploreMain',
          params: { viewListingId: target.listingId },
        },
      },
    ];
  }
  if (target.kind === 'group_invite') {
    return [
      'Main',
      {
        screen: 'Groups',
        params: {
          screen: 'GroupInviteAccept',
          params: { inviteCode: target.code, code: target.code },
        },
      },
    ];
  }
  return [
    'Main',
    {
      screen: 'Groups',
      params: {
        screen: 'GroupsList',
      },
    },
  ];
}

// --- In-memory pending queue for cold-start / warm-start native deep links ---
type Listener = (target: NativeDeepLinkTarget) => void;
let pendingTarget: NativeDeepLinkTarget | null = null;
const listeners = new Set<Listener>();

export function savePendingNativeDeepLink(target: NativeDeepLinkTarget): void {
  pendingTarget = target;
  listeners.forEach((fn) => {
    try {
      fn(target);
    } catch {
      // ignore listener errors
    }
  });
}

export function peekPendingNativeDeepLink(): NativeDeepLinkTarget | null {
  return pendingTarget;
}

export function consumePendingNativeDeepLink(): NativeDeepLinkTarget | null {
  const t = pendingTarget;
  pendingTarget = null;
  return t;
}

export function subscribePendingNativeDeepLink(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
