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
export const LOCAL_SIGN_OUT_TIMEOUT_MS = 3000;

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
export async function clearSupabaseStoredSession(supabaseUrl: string | undefined | null): Promise<string[]> {
  const base = supabaseAuthStorageKey(supabaseUrl);
  if (!base) return [];
  const removed: string[] = [];
  try {
    const all = await AsyncStorage.getAllKeys();
    for (const k of all || []) {
      if (k && (k === base || k.startsWith(base + '-') || k.startsWith(base + '.'))) removed.push(k);
    }
  } catch { /* getAllKeys unavailable: fall back to the known key names */ }
  for (const k of [base, base + '-code-verifier', base + '-user']) if (!removed.includes(k)) removed.push(k);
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

export async function forceLocalSignOut(
  auth: SignOutAuthClient,
  opts: { remoteScope?: SignOutScope | null; remoteTimeoutMs?: number; supabaseUrl?: string | null } = {},
): Promise<{ remote: Outcome | 'skipped'; local: Outcome; removedWebKeys: string[] }> {
  const remoteScope = opts.remoteScope === undefined ? 'global' : opts.remoteScope;
  let remote: Outcome | 'skipped' = 'skipped';
  if (remoteScope) {
    remote = await bounded(() => auth.signOut({ scope: remoteScope }), opts.remoteTimeoutMs ?? REMOTE_SIGN_OUT_TIMEOUT_MS);
  }
  // NOTE: in auth-js 2.99 the 'local' scope ALSO calls POST /logout?scope=local and keeps the stored session if that
  // call fails, so the explicit storage removal below is what guarantees the session is gone.
  const local = await bounded(() => auth.signOut({ scope: 'local' }), LOCAL_SIGN_OUT_TIMEOUT_MS);
  const url = opts.supabaseUrl === undefined ? process.env.EXPO_PUBLIC_SUPABASE_URL : opts.supabaseUrl;
  const removedKeys = await clearSupabaseStoredSession(url);
  const removedWebKeys = clearSupabaseWebAuthStorage(url);
  return { remote, local, removedWebKeys: Array.from(new Set([...removedKeys, ...removedWebKeys])) };
}
