import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Sign-out fix (Dec 24 2026): "Sign out" on the birthday gate left the Supabase session in the browser.
 *
 * supabase-js signOut() (default scope 'global') calls the server first and only removes the stored session
 * (localStorage 'sb-<project-ref>-auth-token' on web) when that call succeeds or fails with 401/403/404. On any other
 * error (network failure, 5xx, 429, ...) it returns { error } and the session stays stored, so the next visit signs the
 * person straight back in. The old logout() also stopped waiting after 3 s, and closing the tab cancelled the request.
 *
 * forceLocalSignOut():
 *   1. best-effort remote revoke (scope 'global' by default), bounded by a timeout and never throwing;
 *   2. ALWAYS a local-scope sign-out ({ scope: 'local' }), bounded by a timeout;
 *   3. ALWAYS removes this project's 'sb-<project-ref>-auth-token*' keys (session, chunks, code verifier, cached user)
 *      from the Supabase storage (AsyncStorage / localStorage) and, on web, from localStorage/sessionStorage directly.
 */
export type SignOutScope = 'global' | 'local' | 'others';

export interface SignOutAuthClient {
  signOut: (options?: { scope?: SignOutScope }) => Promise<unknown>;
}

export const REMOTE_SIGN_OUT_TIMEOUT_MS = 3000;
export const LOCAL_SIGN_OUT_TIMEOUT_MS = 1500;

/** Supabase's default web storage key for a project URL: sb-<project-ref>-auth-token. */
export function supabaseAuthStorageKey(supabaseUrl: string | undefined | null): string | null {
  if (!supabaseUrl) return null;
  try {
    const ref = new URL(supabaseUrl).hostname.split('.')[0];
    return ref ? 'sb-' + ref + '-auth-token' : null;
  } catch {
    return null;
  }
}

/** Removes this project's Supabase auth keys (session, chunked parts, code verifier, cached user) from web storage. */
export function clearSupabaseWebAuthStorage(
  supabaseUrl: string | undefined | null = process.env.EXPO_PUBLIC_SUPABASE_URL,
  storages?: Array<Storage | null | undefined>,
  options?: { preserveCodeVerifier?: boolean },
): string[] {
  if (Platform.OS !== 'web' && !storages) return [];
  const base = supabaseAuthStorageKey(supabaseUrl);
  if (!base) return [];
  let targets = storages;
  if (!targets) {
    targets = [];
    try {
      if (typeof window !== 'undefined') {
        targets.push(window.localStorage);
        targets.push(window.sessionStorage);
      }
    } catch { /* storage blocked */ }
  }
  const removed: string[] = [];
  for (const store of targets) {
    if (!store) continue;
    try {
      const keys: string[] = [];
      for (let i = 0; i < store.length; i += 1) {
        const k = store.key(i);
        // Only this project's keys: the session itself, chunk parts ('<key>.0'), '-code-verifier', '-user'.
        if (options?.preserveCodeVerifier && k === base + '-code-verifier') continue;
        if (k && (k === base || k.startsWith(base + '-') || k.startsWith(base + '.'))) keys.push(k);
      }
      for (const k of keys) { store.removeItem(k); removed.push(k); }
    } catch { /* storage blocked: nothing to clear */ }
  }
  return removed;
}

/**
 * Removes this project's stored Supabase session through the same storage the Supabase client uses
 * (localStorage on web, AsyncStorage on native), including chunked parts.
 */
export async function clearSupabaseStoredSession(
  supabaseUrl: string | undefined | null,
  options?: { preserveCodeVerifier?: boolean },
): Promise<string[]> {
  const base = supabaseAuthStorageKey(supabaseUrl);
  if (!base) return [];
  const removed: string[] = [];
  const verifierKey = base + '-code-verifier';
  try {
    const all = await AsyncStorage.getAllKeys();
    for (const k of all || []) {
      if (options?.preserveCodeVerifier && k === verifierKey) continue;
      if (k && (k === base || k.startsWith(base + '-') || k.startsWith(base + '.'))) removed.push(k);
    }
  } catch { /* getAllKeys unavailable: fall back to the known key names */ }
  const defaults = options?.preserveCodeVerifier ? [base, base + '-user'] : [base, verifierKey, base + '-user'];
  for (const k of defaults) if (!removed.includes(k)) removed.push(k);
  try { await AsyncStorage.multiRemove(removed); } catch {
    for (const k of removed) { try { await AsyncStorage.removeItem(k); } catch { /* ignore */ } }
  }
  return removed;
}

type Outcome = 'ok' | 'error' | 'timeout';

async function bounded(run: () => Promise<unknown>, timeoutMs: number): Promise<Outcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race<Outcome>([
      Promise.resolve().then(run).then(
        (res: any) => (res && typeof res === 'object' && res.error ? 'error' : 'ok'),
        () => 'error',
      ),
      new Promise<Outcome>((resolve) => { timer = setTimeout(() => resolve('timeout'), timeoutMs); }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** App keys that hold the signed-in person's details and must not outlive the session on a shared browser. */
export const SIGN_OUT_APP_STORAGE_KEYS = ['@rhome/current_user', '@rhome/users'];

function isProjectAuthKey(k: string | null | undefined, base: string): boolean {
  return !!k && (k === base || k.startsWith(base + '-') || k.startsWith(base + '.'));
}

function webStorages(): Storage[] {
  const out: Storage[] = [];
  try {
    if (typeof window !== 'undefined') {
      try { if (window.localStorage) out.push(window.localStorage); } catch { /* blocked */ }
      try { if (window.sessionStorage) out.push(window.sessionStorage); } catch { /* blocked */ }
    }
  } catch { /* ignore */ }
  return out;
}

function accessTokenFromStored(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed?.access_token === 'string' ? parsed.access_token : null;
  } catch {
    return null;
  }
}

/** Reads the stored access token WITHOUT touching the network (never calls getSession, which could refresh). */
function readStoredAccessTokenSync(base: string | null): string | null {
  if (!base || Platform.OS !== 'web') return null;
  for (const store of webStorages()) {
    try {
      const direct = accessTokenFromStored(store.getItem(base));
      if (direct) return direct;
      // Chunked session ('<key>.0', '<key>.1', ...).
      let joined = '';
      for (let i = 0; ; i += 1) {
        const part = store.getItem(base + '.' + i);
        if (part === null) break;
        joined += part;
      }
      const chunked = accessTokenFromStored(joined || null);
      if (chunked) return chunked;
    } catch { /* ignore */ }
  }
  return null;
}

async function readStoredAccessToken(base: string | null): Promise<string | null> {
  const sync = readStoredAccessTokenSync(base);
  if (sync || !base) return sync;
  try {
    const direct = accessTokenFromStored(await AsyncStorage.getItem(base));
    if (direct) return direct;
    let joined = '';
    for (let i = 0; ; i += 1) {
      const part = await AsyncStorage.getItem(base + '.' + i);
      if (part === null || part === undefined) break;
      joined += part;
    }
    return accessTokenFromStored(joined || null);
  } catch {
    return null;
  }
}

/** Synchronously removes the app's cached user keys from web storage. */
function clearAppUserKeysWeb(): void {
  if (Platform.OS !== 'web') return;
  for (const store of webStorages()) {
    for (const k of SIGN_OUT_APP_STORAGE_KEYS) {
      try { store.removeItem(k); } catch { /* ignore */ }
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Re-persist guard. supabase-js may have a token refresh in flight when sign-out starts; when it completes it writes
// the (refreshed) session back to storage, and another tab's refresh can broadcast a session too. While a sign-out is
// running, writes of this project's auth keys are dropped unless they carry a DIFFERENT user (a fresh sign-in).
// ---------------------------------------------------------------------------------------------------------------
interface GuardState { base: string; userId: string | null; preserveCodeVerifier: boolean; depth: number; timer: ReturnType<typeof setTimeout> | null }
let guard: GuardState | null = null;
let patched = false;
const GUARD_MAX_MS = 15000;

function userIdFromStored(value: string): string | null {
  try {
    const parsed = JSON.parse(value);
    if (typeof parsed?.user?.id === 'string') return parsed.user.id;
    const tok = parsed?.access_token;
    if (typeof tok === 'string') {
      const payload = tok.split('.')[1];
      if (payload) {
        const json = typeof atob === 'function'
          ? atob(payload.replace(/-/g, '+').replace(/_/g, '/'))
          : null;
        const sub = json ? JSON.parse(json)?.sub : null;
        if (typeof sub === 'string') return sub;
      }
    }
  } catch { /* ignore */ }
  return null;
}

function shouldDropWrite(key: string, value: string): boolean {
  const g = guard;
  if (!g) return false;
  if (!isProjectAuthKey(key, g.base)) return false;
  if (g.preserveCodeVerifier && key === g.base + '-code-verifier') return false;
  if (key !== g.base && !/\.\d+$/.test(key)) return true; // code verifier / cached user: drop while signing out
  if (!g.userId) return true;
  const uid = userIdFromStored(value);
  // A different user signing in during the window is allowed; same user (refresh) or unknown is dropped.
  return !(uid && uid !== g.userId);
}

const wrappedStores = new WeakSet<object>();

/** Wraps a storage object's own setItem (used when it is not inherited from Storage.prototype). */
function wrapStoreInstance(store: any): void {
  try {
    if (!store || wrappedStores.has(store)) return;
    if (typeof Storage !== 'undefined' && store instanceof Storage) return; // covered by the prototype patch
    if (typeof store.setItem !== 'function') return;
    wrappedStores.add(store);
    const orig = store.setItem;
    store.setItem = function (key: string, value: string) {
      try { if (shouldDropWrite(String(key), String(value))) return undefined; } catch { /* ignore */ }
      return orig.call(store, key, value);
    };
  } catch { /* ignore */ }
}

function installGuardPatches(): void {
  if (Platform.OS === 'web' || typeof window !== 'undefined') {
    for (const st of webStorages()) wrapStoreInstance(st);
  }
  if (patched) return;
  patched = true;
  try {
    if (typeof Storage !== 'undefined' && Storage.prototype && typeof Storage.prototype.setItem === 'function') {
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (this: Storage, key: string, value: string) {
        try { if (shouldDropWrite(String(key), String(value))) return; } catch { /* ignore */ }
        return orig.call(this, key, value);
      };
    }
  } catch { /* ignore */ }
  try {
    const as: any = AsyncStorage as any;
    if (as && typeof as.setItem === 'function') {
      const orig = as.setItem.bind(as);
      as.setItem = (key: string, value: string, ...rest: any[]) => {
        try { if (shouldDropWrite(String(key), String(value))) return Promise.resolve(); } catch { /* ignore */ }
        return orig(key, value, ...rest);
      };
    }
    if (as && typeof as.multiSet === 'function') {
      const origMulti = as.multiSet.bind(as);
      as.multiSet = (pairs: Array<[string, string]>, ...rest: any[]) => {
        try {
          if (guard && Array.isArray(pairs)) pairs = pairs.filter(([k, v]) => !shouldDropWrite(String(k), String(v)));
        } catch { /* ignore */ }
        return origMulti(pairs, ...rest);
      };
    }
  } catch { /* ignore */ }
}

function storedUserId(base: string | null): string | null {
  if (!base) return null;
  if (Platform.OS === 'web') {
    for (const store of webStorages()) {
      try {
        const raw = store.getItem(base);
        if (raw) { const id = userIdFromStored(raw); if (id) return id; }
      } catch { /* ignore */ }
    }
  }
  return null;
}

function beginRepersistGuard(base: string | null, preserveCodeVerifier = false): void {
  if (!base) return;
  installGuardPatches();
  if (guard && guard.base === base) {
    guard.depth += 1;
    if (!preserveCodeVerifier) guard.preserveCodeVerifier = false;
    return;
  }
  guard = { base, userId: storedUserId(base), preserveCodeVerifier, depth: 1, timer: null };
  const g = guard;
  g.timer = setTimeout(() => { if (guard === g) guard = null; }, GUARD_MAX_MS);
}

function endRepersistGuard(): void {
  if (!guard) return;
  guard.depth -= 1;
  if (guard.depth <= 0) {
    if (guard.timer) clearTimeout(guard.timer);
    guard = null;
  }
}

/**
 * Pass13 Bug #5: keep the re-persist guard active after sign-out finishes (e.g. during post-delete page reload on web)
 * so an in-flight token refresh cannot write a revoked session back into localStorage before unload completes.
 */
export function extendRepersistGuard(
  supabaseUrl: string | undefined | null = process.env.EXPO_PUBLIC_SUPABASE_URL,
  durationMs: number = GUARD_MAX_MS,
): void {
  const base = supabaseAuthStorageKey(supabaseUrl);
  if (!base) return;
  installGuardPatches();
  const existingUserId = guard?.userId ?? storedUserId(base);
  if (guard?.timer) clearTimeout(guard.timer);
  const g: GuardState = { base, userId: existingUserId, preserveCodeVerifier: false, depth: 0, timer: null };
  guard = g;
  g.timer = setTimeout(() => { if (guard === g) guard = null; }, durationMs);
}

/** Best-effort server revoke with a token captured before storage was cleared. Never throws. */
async function remoteRevokeWithToken(
  supabaseUrl: string,
  accessToken: string,
  scope: SignOutScope,
  timeoutMs: number,
): Promise<Outcome> {
  const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (typeof fetch !== 'function') return 'error';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  try {
    const url = supabaseUrl.replace(/\/+$/, '') + '/auth/v1/logout?scope=' + encodeURIComponent(scope);
    const headers: Record<string, string> = { Authorization: 'Bearer ' + accessToken };
    if (anon) headers.apikey = anon;
    const run = fetch(url, { method: 'POST', headers, keepalive: true, signal: controller?.signal } as any).then(
      (res: any) => (res && (res.ok || res.status === 401 || res.status === 403 || res.status === 404) ? 'ok' : 'error') as Outcome,
      () => 'error' as Outcome,
    );
    return await Promise.race<Outcome>([
      run,
      new Promise<Outcome>((resolve) => { timer = setTimeout(() => { try { controller?.abort(); } catch { /* ignore */ } resolve('timeout'); }, timeoutMs); }),
    ]);
  } catch {
    return 'error';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface ForceLocalSignOutOptions {
  remoteScope?: SignOutScope | null;
  remoteTimeoutMs?: number;
  supabaseUrl?: string | null;
  /**
   * Preserve pending PKCE '<base>-code-verifier' across load-time stale/signed-out cleanup.
   * Must remain false/omitted for explicit Sign out so all auth keys are wiped.
   */
  preserveCodeVerifier?: boolean;
}

/**
 * qa17 (Dec 24 2026): the stored session is now removed SYNCHRONOUSLY at the very start, before any await, so closing the
 * tab right after clicking Sign out on a slow network can no longer leave the person signed in. The access token is read
 * first (no network) so the best-effort server revoke can still run afterwards.
 */
export async function forceLocalSignOut(
  auth: SignOutAuthClient,
  opts: ForceLocalSignOutOptions = {},
): Promise<{ remote: Outcome | 'skipped'; local: Outcome; removedWebKeys: string[] }> {
  const remoteScope = opts.remoteScope === undefined ? 'global' : opts.remoteScope;
  const preserveCodeVerifier = opts.preserveCodeVerifier === true;
  const url = opts.supabaseUrl === undefined ? process.env.EXPO_PUBLIC_SUPABASE_URL : opts.supabaseUrl;
  const base = supabaseAuthStorageKey(url);
  const verifierKey = base ? base + '-code-verifier' : null;
  const clearOpts = preserveCodeVerifier ? { preserveCodeVerifier: true } : undefined;

  // When preserving a pending PKCE verifier during signed-out startup cleanup, snapshot it so
  // supabase-js _removeSession() cannot wipe it if a local sign-out runs for an invalid stored token.
  const savedWebVerifiers: Array<{ store: Storage; value: string }> = [];
  let savedAsyncVerifier: string | null = null;
  if (preserveCodeVerifier && verifierKey && Platform.OS === 'web') {
    for (const store of webStorages()) {
      try {
        const v = store.getItem(verifierKey);
        if (v !== null) savedWebVerifiers.push({ store, value: v });
      } catch { /* ignore */ }
    }
  }

  // 1. Capture the token, start the re-persist guard, and wipe storage synchronously.
  const syncToken = readStoredAccessTokenSync(base);
  beginRepersistGuard(base, preserveCodeVerifier);
  const removedEarly = clearSupabaseWebAuthStorage(url, undefined, clearOpts);
  clearAppUserKeysWeb();

  try {
    if (preserveCodeVerifier && verifierKey) {
      try { savedAsyncVerifier = await AsyncStorage.getItem(verifierKey); } catch { /* ignore */ }
    }
    const token = syncToken ?? (await readStoredAccessToken(base));
    // Native (AsyncStorage) clear; on web this repeats the synchronous clear above.
    const removedStored = await clearSupabaseStoredSession(url, clearOpts);
    try { await AsyncStorage.multiRemove(SIGN_OUT_APP_STORAGE_KEYS); } catch {
      for (const k of SIGN_OUT_APP_STORAGE_KEYS) { try { await AsyncStorage.removeItem(k); } catch { /* ignore */ } }
    }

    // 2. Best-effort remote revoke with the captured token (bounded, never throws).
    let remote: Outcome | 'skipped' = 'skipped';
    if (remoteScope) {
      if (token && url) {
        remote = await remoteRevokeWithToken(url, token, remoteScope, opts.remoteTimeoutMs ?? REMOTE_SIGN_OUT_TIMEOUT_MS);
      } else {
        // Token not readable here (custom storage adapter): fall back to supabase-js, which still holds it in memory.
        remote = await bounded(() => auth.signOut({ scope: remoteScope }), opts.remoteTimeoutMs ?? REMOTE_SIGN_OUT_TIMEOUT_MS);
      }
    }
    // 3. Local-scope sign-out so supabase-js drops its in-memory session and notifies SIGNED_OUT (bounded).
    // When preserving a pending PKCE verifier and no session token existed (normal signed-out page load),
    // skip auth.signOut({ scope: 'local' }) because GoTrueClient._removeSession() unconditionally deletes -code-verifier.
    let local: Outcome = 'ok';
    if (!preserveCodeVerifier || token) {
      local = await bounded(() => auth.signOut({ scope: 'local' }), LOCAL_SIGN_OUT_TIMEOUT_MS);
    }
    // 4. Final sweep in case anything re-persisted the session, and restore any preserved PKCE verifier.
    const removedAgain = await clearSupabaseStoredSession(url, clearOpts);
    const removedWebKeys = clearSupabaseWebAuthStorage(url, undefined, clearOpts);
    if (preserveCodeVerifier && verifierKey) {
      for (const { store, value } of savedWebVerifiers) {
        try { if (store.getItem(verifierKey) === null) store.setItem(verifierKey, value); } catch { /* ignore */ }
      }
      if (savedAsyncVerifier !== null) {
        try {
          if ((await AsyncStorage.getItem(verifierKey)) === null) {
            await AsyncStorage.setItem(verifierKey, savedAsyncVerifier);
          }
        } catch { /* ignore */ }
      }
    }
    return { remote, local, removedWebKeys: Array.from(new Set([...removedEarly, ...removedStored, ...removedAgain, ...removedWebKeys])) };
  } finally {
    endRepersistGuard();
  }
}
