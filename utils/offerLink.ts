/**
 * CTO-245: admin offer links (https://rhomeapp.io/offer/<token|alias>, rhome://offer/<code>).
 * Pure helpers for the /offer/:code route and for keeping the code across sign-up / login.
 * Separate namespace from /invite/ (referrals) and /join/ (groups).
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const PENDING_OFFER_KEY = 'rhome.pending_offer_code';
export const OFFER_LINK_BASE = 'https://rhomeapp.io/offer/';

const TOKEN_RE = /^[0-9A-Za-z]{20,32}$/;
const ALIAS_RE = /^[A-Za-z0-9][A-Za-z0-9-]{2,31}$/;

/** Returns the code as given (tokens are case-sensitive), or null when it cannot be an offer code. */
export function normalizeOfferCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  try { s = decodeURIComponent(s); } catch { /* keep raw */ }
  s = s.trim();
  return TOKEN_RE.test(s) || ALIAS_RE.test(s) ? s : null;
}

function stripToPath(raw: string): string | null {
  const t = raw.trim();
  const scheme = t.match(/^rhome:\/\/(.*)$/i);
  if (scheme) return '/' + scheme[1].replace(/^\/+/, '');
  const http = t.match(/^https?:\/\/(?:www\.)?rhomeapp\.io(?:\/(.*))?$/i);
  if (http) return '/' + (http[1] || '');
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) return null;
  return t.startsWith('/') ? t : '/' + t;
}

/** Code from /offer/:code, rhome://offer/:code or https://rhomeapp.io/offer/:code. */
export function offerCodeFromUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const path = stripToPath(url.split('#')[0].split('?')[0]);
  if (!path) return null;
  const m = /^\/offer\/([^/]+)\/?$/i.exec(path);
  return m ? normalizeOfferCode(m[1]) : null;
}

export function offerPath(code: string): string {
  return '/offer/' + encodeURIComponent(code);
}

export function offerUrl(code: string): string {
  return OFFER_LINK_BASE + encodeURIComponent(code);
}

let memoryOffer: string | null = null;

export function savePendingOfferCode(raw: unknown): string | null {
  const code = normalizeOfferCode(raw);
  if (!code) return null;
  memoryOffer = code;
  if (Platform.OS !== 'web') {
    AsyncStorage.setItem(PENDING_OFFER_KEY, code).catch(() => { /* ignore */ });
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try { window.sessionStorage?.setItem(PENDING_OFFER_KEY, code); } catch { /* ignore */ }
    try { window.localStorage?.setItem(PENDING_OFFER_KEY, code); } catch { /* ignore */ }
  }
  return code;
}

/** Native cold start: restore a code saved before sign-up / login. */
export async function loadPendingOfferCode(): Promise<string | null> {
  const current = readPendingOfferCode();
  if (current || Platform.OS === 'web') return current;
  try {
    const stored = normalizeOfferCode(await AsyncStorage.getItem(PENDING_OFFER_KEY));
    if (stored && !memoryOffer) memoryOffer = stored;
    return stored;
  } catch { return null; }
}

export function readPendingOfferCode(): string | null {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try { const s = normalizeOfferCode(window.sessionStorage?.getItem(PENDING_OFFER_KEY)); if (s) return s; } catch { /* ignore */ }
    try { const s = normalizeOfferCode(window.localStorage?.getItem(PENDING_OFFER_KEY)); if (s) return s; } catch { /* ignore */ }
  }
  return memoryOffer;
}

export function clearPendingOfferCode(): void {
  memoryOffer = null;
  if (Platform.OS !== 'web') {
    AsyncStorage.removeItem(PENDING_OFFER_KEY).catch(() => { /* ignore */ });
  }
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try { window.sessionStorage?.removeItem(PENDING_OFFER_KEY); } catch { /* ignore */ }
    try { window.localStorage?.removeItem(PENDING_OFFER_KEY); } catch { /* ignore */ }
  }
}
