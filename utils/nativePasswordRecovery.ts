import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Native password-reset links (security fix, Dec 30 2026).
 *
 * The native Supabase client uses the implicit flow, so a reset email used to come back to
 * rhome://auth/reset-password with raw access/refresh tokens in the fragment, and the app called
 * setSession() with whatever tokens the link carried. Any app or web page that can open a rhome:// URL
 * could therefore sign the phone into someone else's account.
 *
 * Now the native reset request is sent with a PKCE challenge (S256). The verifier is generated and stored
 * on this device only. The email link then comes back with a one-time ?code=, which is exchanged only
 * when this device has a pending reset. Raw tokens in a reset link are always rejected.
 */

export const NATIVE_RESET_REDIRECT = 'rhome://auth/reset-password';
export const NATIVE_RECOVERY_PENDING_KEY = 'rhome.native_password_recovery_pkce';
/** Supabase email links expire well within this window; an older pending reset is ignored. */
export const NATIVE_RECOVERY_PENDING_TTL_MS = 24 * 60 * 60 * 1000;

export type NativeRecoveryLink =
  | { kind: 'code'; code: string }
  | { kind: 'error' };

function splitParams(raw: string, matchLength: number) {
  const rest = raw.slice(matchLength);
  const hashIndex = rest.indexOf('#');
  const query = hashIndex >= 0 ? rest.slice(0, hashIndex) : rest;
  const fragment = hashIndex >= 0 ? rest.slice(hashIndex + 1) : '';
  const q = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query);
  const h = new URLSearchParams(fragment);
  return (k: string) => q.get(k) ?? h.get(k);
}

/** Parse a native password-reset URL. Returns null when the URL is not a reset link. */
export function parseNativeRecoveryLink(raw: string | null | undefined): NativeRecoveryLink | null {
  if (!raw) return null;
  const match = /^rhome:\/\/auth\/reset-password\/?(?=[?#]|$)/i.exec(raw);
  if (!match) return null;
  const get = splitParams(raw, match[0].length);
  if (get('error') || get('error_code') || get('error_description')) return { kind: 'error' };
  // Raw session tokens are never accepted from a link, even alongside a code.
  if (get('access_token') || get('refresh_token')) return { kind: 'error' };
  const code = get('code');
  if (!code) return { kind: 'error' };
  return { kind: 'code', code };
}

// ---------------------------------------------------------------------------
// PKCE helpers (pure; randomness and hashing are injected)
// ---------------------------------------------------------------------------

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function base64UrlFromBytes(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < bytes.length ? B64[((b & 15) << 2) | (c >> 6)] : '';
    out += i + 2 < bytes.length ? B64[c & 63] : '';
  }
  return out.replace(/\+/g, '-').replace(/\//g, '_');
}

export function base64ToBase64Url(b64: string): string {
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export interface PkceCrypto {
  randomBytes: (n: number) => Promise<Uint8Array>;
  /** SHA-256 of an ASCII string, returned as standard base64. */
  sha256Base64: (input: string) => Promise<string>;
}

async function defaultCrypto(): Promise<PkceCrypto> {
  const Crypto = await import('expo-crypto');
  return {
    randomBytes: (n) => Crypto.getRandomBytesAsync(n),
    sha256Base64: (input) =>
      Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input, { encoding: Crypto.CryptoEncoding.BASE64 }),
  };
}

export async function createPkcePair(crypto?: PkceCrypto): Promise<{ verifier: string; challenge: string }> {
  const c = crypto ?? (await defaultCrypto());
  const verifier = base64UrlFromBytes(await c.randomBytes(32));
  const challenge = base64ToBase64Url(await c.sha256Base64(verifier));
  return { verifier, challenge };
}

// ---------------------------------------------------------------------------
// Pending reset stored on this device
// ---------------------------------------------------------------------------

interface PendingReset { verifier: string; createdAt: number }

type Store = Pick<typeof AsyncStorage, 'getItem' | 'setItem' | 'removeItem'>;

export async function savePendingNativeReset(verifier: string, store: Store = AsyncStorage, now = Date.now()): Promise<void> {
  const pending: PendingReset = { verifier, createdAt: now };
  await store.setItem(NATIVE_RECOVERY_PENDING_KEY, JSON.stringify(pending));
}

export async function clearPendingNativeReset(store: Store = AsyncStorage): Promise<void> {
  try { await store.removeItem(NATIVE_RECOVERY_PENDING_KEY); } catch { /* ignore */ }
}

/** Returns the stored verifier, or null when there is no pending reset (or it is too old). */
export async function readPendingNativeReset(store: Store = AsyncStorage, now = Date.now()): Promise<string | null> {
  try {
    const raw = await store.getItem(NATIVE_RECOVERY_PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingReset>;
    if (!parsed || typeof parsed.verifier !== 'string' || !parsed.verifier) return null;
    if (typeof parsed.createdAt !== 'number' || now - parsed.createdAt > NATIVE_RECOVERY_PENDING_TTL_MS) {
      await clearPendingNativeReset(store);
      return null;
    }
    return parsed.verifier;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Reset request (native): PKCE challenge, verifier kept on this device
// ---------------------------------------------------------------------------

export interface NativeResetRequestDeps {
  supabaseUrl?: string;
  anonKey?: string;
  fetchFn?: typeof fetch;
  store?: Store;
  crypto?: PkceCrypto;
}

/**
 * Send a native password-reset email whose link returns a PKCE ?code= instead of raw tokens.
 * Throws on failure (same contract as supabase.auth.resetPasswordForEmail callers expect).
 */
export async function requestNativePasswordReset(email: string, deps: NativeResetRequestDeps = {}): Promise<void> {
  const supabaseUrl = deps.supabaseUrl ?? process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anonKey = deps.anonKey ?? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) throw new Error('Supabase is not configured');
  const fetchFn = deps.fetchFn ?? fetch;
  const store = deps.store ?? AsyncStorage;
  const { verifier, challenge } = await createPkcePair(deps.crypto);
  // Store before sending so a fast tap on the email link always finds the verifier.
  await savePendingNativeReset(verifier, store);
  const url = `${supabaseUrl.replace(/\/+$/, '')}/auth/v1/recover?redirect_to=${encodeURIComponent(NATIVE_RESET_REDIRECT)}`;
  let res: Response;
  try {
    res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      body: JSON.stringify({ email, code_challenge: challenge, code_challenge_method: 's256' }),
    });
  } catch (e) {
    await clearPendingNativeReset(store);
    throw e;
  }
  if (!res.ok) {
    await clearPendingNativeReset(store);
    let body: any = null;
    try { body = await res.json(); } catch { /* ignore */ }
    const message = (body && (body.msg || body.message || body.error_description || body.error)) || 'Could not send a reset link. Please try again.';
    const err: any = new Error(String(message));
    err.status = res.status;
    if (body && (body.error_code || body.code)) err.code = body.error_code || body.code;
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Link handling
// ---------------------------------------------------------------------------

export interface RecoverySessionLike {
  access_token: string;
  refresh_token: string;
  user?: { id?: string } | null;
}

export type NativeRecoveryOutcome =
  | { status: 'ignored' }
  | { status: 'invalid'; reason: 'link_error' | 'token_link' | 'no_pending_reset' | 'exchange_failed' | 'other_account_signed_in' }
  | { status: 'recovery'; session: RecoverySessionLike; sameUserSignedIn: boolean };

export interface NativeRecoveryDeps {
  store?: Store;
  /** Exchange a PKCE code with the given verifier WITHOUT saving the session. */
  exchange: (code: string, verifier: string) => Promise<{ session: RecoverySessionLike | null; error: unknown }>;
  /** The session currently on this device, if any. */
  currentSession: () => Promise<{ user?: { id?: string } | null } | null>;
  /** Revoke only the unused session created by the exchange. */
  revokeUnusedSession?: (session: RecoverySessionLike) => Promise<unknown>;
  now?: () => number;
}

/**
 * Decide what a native reset link may do. Never saves or replaces a session itself; the caller applies
 * a 'recovery' outcome. Never logs the URL, code, verifier or tokens.
 */
export async function resolveNativeRecoveryLink(raw: string | null | undefined, deps: NativeRecoveryDeps): Promise<NativeRecoveryOutcome> {
  const link = parseNativeRecoveryLink(raw);
  if (!link) return { status: 'ignored' };
  if (link.kind === 'error') {
    const get = splitParams(raw as string, (/^rhome:\/\/auth\/reset-password\/?(?=[?#]|$)/i.exec(raw as string) as RegExpExecArray)[0].length);
    const tokenLink = !!(get('access_token') || get('refresh_token')) && !(get('error') || get('error_code') || get('error_description'));
    return { status: 'invalid', reason: tokenLink ? 'token_link' : 'link_error' };
  }
  const store = deps.store ?? AsyncStorage;
  const verifier = await readPendingNativeReset(store, deps.now ? deps.now() : Date.now());
  if (!verifier) return { status: 'invalid', reason: 'no_pending_reset' };

  let exchanged: { session: RecoverySessionLike | null; error: unknown };
  try {
    exchanged = await deps.exchange(link.code, verifier);
  } catch (e) {
    exchanged = { session: null, error: e };
  }
  if (exchanged.error || !exchanged.session) {
    // Expired, already used, or not issued for this device's verifier. Keep the pending reset so the
    // legitimate link from the latest email can still be used.
    return { status: 'invalid', reason: 'exchange_failed' };
  }

  const current = await deps.currentSession().catch(() => null);
  const currentId = current?.user?.id ?? null;
  const linkId = exchanged.session.user?.id ?? null;
  if (currentId && (!linkId || currentId !== linkId)) {
    // Never replace a signed-in account with a different one.
    // Revoke only the unused session from this exchange. A failed revoke must not make the link valid.
    try {
      const currentToken = (current as { access_token?: string } | null)?.access_token;
      if (!currentToken || currentToken !== exchanged.session.access_token) {
        await (deps.revokeUnusedSession ?? revokeUnusedRecoverySession)(exchanged.session);
      }
    } catch { /* still reject the link */ }
    return { status: 'invalid', reason: 'other_account_signed_in' };
  }
  await clearPendingNativeReset(store);
  return { status: 'recovery', session: exchanged.session, sameUserSignedIn: !!currentId };
}

/** Exchange a PKCE auth code directly, without letting supabase-js save the session. */
export async function exchangePkceCodeWithoutSaving(
  code: string,
  verifier: string,
  opts: { supabaseUrl?: string; anonKey?: string; fetchFn?: typeof fetch } = {},
): Promise<{ session: RecoverySessionLike | null; error: unknown }> {
  const supabaseUrl = opts.supabaseUrl ?? process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anonKey = opts.anonKey ?? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) return { session: null, error: new Error('Supabase is not configured') };
  try {
    const res = await (opts.fetchFn ?? fetch)(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/token?grant_type=pkce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
    });
    if (!res.ok) return { session: null, error: new Error(`pkce exchange failed (${res.status})`) };
    const data: any = await res.json();
    if (!data || typeof data.access_token !== 'string' || typeof data.refresh_token !== 'string') {
      return { session: null, error: new Error('pkce exchange returned no session') };
    }
    return { session: { access_token: data.access_token, refresh_token: data.refresh_token, user: data.user ?? null }, error: null };
  } catch (e) {
    return { session: null, error: e };
  }
}

/** End only this unused session on the server. Never touches the device's stored session. */
export async function revokeUnusedRecoverySession(
  session: Pick<RecoverySessionLike, 'access_token'>,
  opts: { supabaseUrl?: string; anonKey?: string; fetchFn?: typeof fetch } = {},
): Promise<boolean> {
  const supabaseUrl = opts.supabaseUrl ?? process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anonKey = opts.anonKey ?? process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey || !session?.access_token) return false;
  try {
    const f = opts.fetchFn ?? fetch;
    const res = await f(supabaseUrl.replace(/\/+$/, '') + '/auth/v1/logout?scope=local', {
      method: 'POST',
      headers: { apikey: anonKey, Authorization: 'Bearer ' + session.access_token },
    });
    return res.ok;
  } catch {
    return false;
  }
}
