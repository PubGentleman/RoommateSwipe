import AsyncStorage from '@react-native-async-storage/async-storage';
import { createPkcePair, type PkceCrypto } from './nativePasswordRecovery';

/**
 * Native Google / Apple(browser) / Facebook sign-in bound to this device with PKCE (security fix, Dec 30 2026).
 *
 * Before: the native Supabase client uses the implicit flow, so the browser sign-in came back to rhome:///
 * with raw access/refresh tokens in the fragment, and socialAuthService called setSession() with them.
 * On Android, expo-web-browser has no native auth session: it resolves openAuthSessionAsync from ANY
 * Linking "url" event whose URL starts with the redirect. Any app or web page that can open a rhome:///
 * link while a sign-in was in progress could therefore put the phone into another person's account.
 *
 * Now the native flow adds an S256 PKCE challenge. The verifier is generated and stored on this device,
 * bound to the provider and the attempt. The redirect must carry a one-time ?code= and no tokens; the code
 * is exchanged only with this device's pending verifier for that provider and attempt, before it expires,
 * and the pending attempt is consumed (single use) before the exchange.
 */

export const NATIVE_SOCIAL_PENDING_KEY = 'rhome.native_social_oauth_pkce';
/** A browser sign-in should finish within minutes; an older pending attempt is ignored. */
export const NATIVE_SOCIAL_PENDING_TTL_MS = 10 * 60 * 1000;

export type Store = Pick<typeof AsyncStorage, 'getItem' | 'setItem' | 'removeItem'>;

export interface PendingNativeSocial {
  verifier: string;
  provider: string;
  attemptId: string;
  redirectTo: string;
  createdAt: number;
}

export async function savePendingNativeSocial(p: PendingNativeSocial, store: Store = AsyncStorage): Promise<void> {
  await store.setItem(NATIVE_SOCIAL_PENDING_KEY, JSON.stringify(p));
}

export async function clearPendingNativeSocial(store: Store = AsyncStorage): Promise<void> {
  try { await store.removeItem(NATIVE_SOCIAL_PENDING_KEY); } catch { /* ignore */ }
}

async function readPendingRaw(store: Store): Promise<PendingNativeSocial | null> {
  try {
    const raw = await store.getItem(NATIVE_SOCIAL_PENDING_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<PendingNativeSocial>;
    if (!p || typeof p.verifier !== 'string' || !p.verifier) return null;
    if (typeof p.provider !== 'string' || typeof p.attemptId !== 'string' || typeof p.createdAt !== 'number') return null;
    return p as PendingNativeSocial;
  } catch {
    return null;
  }
}

/** Clear the pending attempt only if it is still the given attempt (a newer retry is left alone). */
export async function clearPendingNativeSocialAttempt(attemptId: string, store: Store = AsyncStorage): Promise<void> {
  const p = await readPendingRaw(store);
  if (p && p.attemptId === attemptId) await clearPendingNativeSocial(store);
}

function randomId(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Start a new attempt: new verifier + attempt id, stored on this device (replaces any older attempt). */
export async function beginNativeSocialAttempt(
  provider: string,
  redirectTo: string,
  opts: { store?: Store; crypto?: PkceCrypto; now?: number } = {},
): Promise<{ challenge: string; attemptId: string }> {
  const store = opts.store ?? AsyncStorage;
  const { verifier, challenge } = await createPkcePair(opts.crypto);
  const Crypto = opts.crypto ?? null;
  const idBytes = Crypto ? await Crypto.randomBytes(16) : await (await import('expo-crypto')).getRandomBytesAsync(16);
  const attemptId = randomId(idBytes);
  await savePendingNativeSocial({ verifier, provider, attemptId, redirectTo, createdAt: opts.now ?? Date.now() }, store);
  return { challenge, attemptId };
}

/** Add the PKCE challenge to the Supabase /authorize URL returned by signInWithOAuth. */
export function withPkceChallenge(authorizeUrl: string, challenge: string): string {
  const u = new URL(authorizeUrl);
  u.searchParams.set('code_challenge', challenge);
  u.searchParams.set('code_challenge_method', 's256');
  return u.toString();
}

export type NativeSocialCallback =
  | { kind: 'code'; code: string }
  | { kind: 'error'; reason: 'token_link' | 'provider_error' | 'no_code' };

function paramsOf(raw: string): (k: string) => string | null {
  const hashIndex = raw.indexOf('#');
  const qIndex = raw.indexOf('?');
  let query = '';
  let fragment = '';
  if (qIndex >= 0 && (hashIndex < 0 || qIndex < hashIndex)) {
    query = raw.slice(qIndex + 1, hashIndex >= 0 ? hashIndex : undefined);
  }
  if (hashIndex >= 0) fragment = raw.slice(hashIndex + 1);
  const q = new URLSearchParams(query);
  const h = new URLSearchParams(fragment);
  return (k) => q.get(k) ?? h.get(k);
}

/** Does this URL belong to the native social redirect (same scheme/host/path as redirectTo)? */
export function isNativeSocialRedirect(raw: string | null | undefined, redirectTo: string): boolean {
  if (!raw || !redirectTo) return false;
  // Same prefix rule expo-web-browser uses on Android to accept a redirect (startsWith).
  return raw.toLowerCase().startsWith(redirectTo.toLowerCase());
}

/** Classify a native social callback. Raw tokens are never accepted, even next to a code. */
export function parseNativeSocialCallback(raw: string): NativeSocialCallback {
  const get = paramsOf(raw);
  if (get('access_token') || get('refresh_token') || get('id_token')) return { kind: 'error', reason: 'token_link' };
  if (get('error') || get('error_code') || get('error_description')) return { kind: 'error', reason: 'provider_error' };
  const code = get('code');
  if (!code) return { kind: 'error', reason: 'no_code' };
  return { kind: 'code', code };
}

export interface SocialSessionLike { access_token: string; refresh_token: string; user?: any }

export type NativeSocialOutcome =
  | { status: 'success'; session: SocialSessionLike }
  | { status: 'ignored'; reason: 'not_social_redirect' | 'no_pending_attempt' }
  | { status: 'failed'; reason: string; message?: string };

export interface NativeSocialDeps {
  store?: Store;
  now?: () => number;
  /** Exchange the code with the verifier; must NOT save the session itself. */
  exchange: (code: string, verifier: string) => Promise<{ session: SocialSessionLike | null; error: any }>;
}

// Serialize so two deliveries of the same callback can't both read the pending attempt.
let chain: Promise<unknown> = Promise.resolve();

/**
 * Complete a native social callback URL for the given provider/attempt.
 * - attemptId given (the openAuthSessionAsync caller): the pending attempt must be that exact attempt.
 * - attemptId omitted (cold start): any unexpired pending attempt for a social provider is used.
 * The pending attempt is removed before the exchange, so a code can be used once.
 */
export function completeNativeSocialCallback(
  raw: string,
  expect: { provider?: string; attemptId?: string; redirectTo: string },
  deps: NativeSocialDeps,
): Promise<NativeSocialOutcome> {
  const run = async (): Promise<NativeSocialOutcome> => {
    const store = deps.store ?? AsyncStorage;
    const now = deps.now ?? Date.now;
    if (!isNativeSocialRedirect(raw, expect.redirectTo)) return { status: 'ignored', reason: 'not_social_redirect' };
    const pending = await readPendingRaw(store);
    if (!pending) return { status: 'ignored', reason: 'no_pending_attempt' };
    if (expect.attemptId && pending.attemptId !== expect.attemptId) return { status: 'ignored', reason: 'no_pending_attempt' };
    if (expect.provider && pending.provider !== expect.provider) {
      return { status: 'failed', reason: 'provider_mismatch' };
    }
    // Single use: consume before doing anything else with it.
    await clearPendingNativeSocial(store);
    if (now() - pending.createdAt > NATIVE_SOCIAL_PENDING_TTL_MS || now() < pending.createdAt - 60_000) {
      return { status: 'failed', reason: 'expired_attempt' };
    }
    const cb = parseNativeSocialCallback(raw);
    if (cb.kind === 'error') return { status: 'failed', reason: cb.reason };
    const { session, error } = await deps.exchange(cb.code, pending.verifier);
    if (error || !session) return { status: 'failed', reason: 'exchange_failed', message: error?.message };
    return { status: 'success', session };
  };
  const next = chain.then(run, run);
  chain = next.catch(() => {});
  return next;
}
