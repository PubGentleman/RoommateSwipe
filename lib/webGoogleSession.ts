import { AuthClient, type Session } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { supabase } from './supabase';

/**
 * Website Google sign-in with a bounded wait.
 *
 * auth-js 2.99.0 saves the session itself as soon as signInWithIdToken() resolves, and neither that call nor
 * signInWithPassword() takes the auth lock. setSession() is also unsuitable here: it makes another network call
 * (/user) while holding the lock. So the exchange runs on an isolated, memory-only client, and the verified session is
 * written to the main client only after a synchronous check under the main client's lock.
 */
export const WEB_GOOGLE_TIMEOUT_MS = 15000;
export const WEB_GOOGLE_TIMEOUT_MESSAGE = 'Google sign-in took too long. Please try again.';

type Stored = { access_token?: string; refresh_token?: string; user?: { id?: string } } | null;

// The internal members used below are the same storage, lock and notification methods auth-js uses for signInWithIdToken.
type MainAuth = {
  url: string;
  headers: Record<string, string>;
  fetch?: typeof fetch;
  storageKey: string;
  storage: { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };
  initializePromise: Promise<unknown> | null;
  lockAcquireTimeout: number;
  suppressGetSessionWarning: boolean;
  _acquireLock<T>(timeout: number, fn: () => Promise<T>): Promise<T>;
  _notifyAllSubscribers(event: string, session: Session | null): Promise<void>;
};

type Callbacks = {
  success: (late: boolean) => void;
  failure: (message: string, late: boolean) => void;
  discarded: () => void;
};

interface Attempt {
  cancelled: boolean;
  finished: boolean;
  timedOut: boolean;
  saved: boolean;
  baseline: Stored;
  cleanups: Array<() => void>;
}

let active: Attempt | null = null;
let sequence = 0;
let cleanupDepth = 0;

let startup: { promise: Promise<void>; resolve: () => void; done: boolean; pending: number } | null = null;

const mainAuth = (): MainAuth => supabase.auth as unknown as MainAuth;

function parse(raw: unknown): Stored {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function readRaw(auth: MainAuth): string | null {
  const raw = auth.storage.getItem(auth.storageKey);
  // Web storage is synchronous. Refuse to write if that ever changes, because the check and write must not yield.
  if (raw && typeof (raw as any).then === 'function') throw new Error('Google sign-in failed. Please try again.');
  return raw || null;
}

function safeRead(): Stored {
  try { return parse(readRaw(mainAuth())); } catch { return null; }
}

function finish(a: Attempt) {
  a.finished = true;
  for (const c of a.cleanups.splice(0)) {
    try { c(); } catch { /* ignore */ }
  }
  if (active === a) active = null;
}

/** A newer sign-in, or a sign-out, makes any unfinished website Google exchange obsolete. No-op on native. */
export function cancelWebGoogleSignIn(): void {
  if (Platform.OS !== 'web' || !active || active.saved) return;
  active.cancelled = true;
}

/** AuthContext holds late results until its initial load (including signed-out cleanup) has finished. */
export function beginWebGoogleStartup(): () => void {
  if (!startup || startup.done) {
    let resolve!: () => void;
    const promise = new Promise<void>((r) => { resolve = r; });
    startup = { promise, resolve, done: false, pending: 0 };
  }
  const gate = startup;
  gate.pending += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    gate.pending -= 1;
    if (gate.pending === 0) {
      gate.done = true;
      gate.resolve();
    }
  };
}

/** Automatic startup cleanup of an empty/invalid session is not a sign-out by the user. */
export function beginWebGoogleStartupCleanup(): () => void {
  cleanupDepth += 1;
  return () => {
    cleanupDepth = Math.max(0, cleanupDepth - 1);
    if (active && !active.finished) {
      const current = safeRead();
      // Never adopt a newly signed-in account as the baseline.
      if (!current) active.baseline = null;
    }
  };
}

function revokeUnused(auth: MainAuth, session: Session) {
  try {
    if (parse(readRaw(auth))?.access_token === session.access_token) return;
    const f = auth.fetch || fetch;
    Promise.resolve(f(auth.url.replace(/\/+$/, '') + '/logout?scope=local', {
      method: 'POST',
      headers: { ...auth.headers, Authorization: 'Bearer ' + session.access_token },
    })).catch(() => {});
  } catch { /* best effort only */ }
}

function track(auth: MainAuth, a: Attempt) {
  const cancel = () => { if (!a.finished && !a.saved) a.cancelled = true; };
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    if (a.finished || a.saved) return;
    if (event === 'INITIAL_SESSION') return;
    if (event === 'SIGNED_OUT' && cleanupDepth > 0) return;
    if (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') {
      // Recovering the session that was already stored when this attempt began is not a new sign-in.
      if (event === 'SIGNED_IN' && a.baseline && session && session.access_token === a.baseline.access_token) return;
      cancel();
    } else if (event === 'SIGNED_OUT') {
      cancel();
    }
  });
  a.cleanups.push(() => data.subscription.unsubscribe());

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && typeof window.removeEventListener === 'function') {
    const onStorage = (e: StorageEvent) => {
      if (a.finished || a.saved) return;
      if (e.storageArea && e.storageArea !== (auth.storage as unknown as Storage)) return;
      if (e.key !== null && e.key !== auth.storageKey) return;
      const before = parse(e.oldValue);
      const after = parse(e.newValue);
      // A token refresh of the same pre-existing session leaves this attempt alone.
      if (before?.user?.id && before.user.id === after?.user?.id && a.baseline?.user?.id === after?.user?.id) return;
      cancel();
    };
    window.addEventListener('storage', onStorage);
    a.cleanups.push(() => window.removeEventListener('storage', onStorage));
  }
}

/**
 * Take the same cross-tab lock auth-js uses. Unlike navigatorLock in auth-js, do not steal it after a timeout:
 * if it cannot be acquired, fail safely and let the user retry.
 */
async function withCommitLock<T>(auth: MainAuth, fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks || typeof locks.request !== 'function') {
    return auth._acquireLock(auth.lockAcquireTimeout, fn);
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), auth.lockAcquireTimeout || 5000);
  try {
    return await locks.request('lock:' + auth.storageKey, { mode: 'exclusive', signal: ctrl.signal }, async () => {
      clearTimeout(timer);
      return await fn();
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Start tracking. Call as soon as a pending website Google response is found, before the nonce check. */
export function startWebGoogleExchange(): Attempt {
  // The new attempt cancels any earlier unfinished one.
  if (active && !active.saved) active.cancelled = true;
  const auth = mainAuth();
  const a: Attempt = {
    cancelled: false, finished: false, timedOut: false, saved: false,
    baseline: parse(readRaw(auth)), cleanups: [],
  };
  active = a;
  track(auth, a);
  return a;
}

export function finishWebGoogleExchange(a: Attempt): void {
  finish(a);
}

export function markWebGoogleTimedOut(a: Attempt): boolean {
  if (a.finished || a.saved || a.timedOut) return false;
  a.timedOut = true;
  return true;
}

export async function exchangeAndCommitWebGoogle(
  a: Attempt,
  idToken: string,
  nonce: string,
  cb: Callbacks,
  describeError: (message: string) => string,
): Promise<void> {
  const auth = mainAuth();
  try {
    if (a.cancelled) return;
    sequence += 1;
    // Memory only: no persistent storage, no broadcast channel, no shared lock, no effect on the main client.
    const isolated = new AuthClient({
      url: auth.url,
      headers: { ...auth.headers },
      fetch: auth.fetch,
      storageKey: 'rhome-google-exchange-' + sequence + '-' + Math.random().toString(36).slice(2),
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      skipAutoInitialize: true,
    });
    const { data, error } = await isolated.signInWithIdToken({ provider: 'google', token: idToken, nonce });
    if (error) {
      if (!a.cancelled) cb.failure(describeError(error.message), a.timedOut);
      return;
    }
    const session = data?.session;
    if (!session || !session.access_token || !session.refresh_token || !session.user?.id) {
      if (!a.cancelled) cb.failure('Google sign-in failed. Please try again.', a.timedOut);
      return;
    }

    await auth.initializePromise;
    for (;;) {
      if (a.timedOut && startup && !startup.done) await startup.promise;
      const outcome = await withCommitLock(auth, async (): Promise<'saved' | 'discarded' | 'deferred'> => {
        if (a.cancelled || active !== a) return 'discarded';
        if (a.timedOut && startup && !startup.done) return 'deferred';
        if (session.expires_at && session.expires_at * 1000 <= Date.now()) {
          throw new Error('Google sign-in failed. Please try again.');
        }

        // From here to the write there is no await: nothing else in this tab can run between the check and the save.
        const current = parse(readRaw(auth));
        const currentUser = current?.user?.id ?? null;
        const initialUser = a.baseline?.user?.id ?? null;
        if (current && currentUser !== session.user.id) return 'discarded';
        if (current && currentUser !== initialUser) return 'discarded';
        if (!current && initialUser) return 'discarded';

        // Same stored format as auth-js _saveSession().
        const serialized = JSON.stringify(session);
        auth.storage.removeItem(auth.storageKey + '-code-verifier');
        auth.storage.setItem(auth.storageKey, serialized);
        if (readRaw(auth) !== serialized) throw new Error('Google sign-in failed. Please try again.');
        auth.suppressGetSessionWarning = true;
        a.saved = true;
        finish(a);
        cb.success(a.timedOut);
        try {
          await auth._notifyAllSubscribers('SIGNED_IN', session);
        } catch {
          // The session is already saved; a subscriber error must not report a failed sign-in.
        }
        return 'saved';
      });
      if (outcome === 'deferred') continue;
      if (outcome === 'discarded') {
        revokeUnused(auth, session);
        if (active === a) cb.discarded();
      }
      return;
    }
  } catch (err: any) {
    if (!a.cancelled && !a.saved) cb.failure(err?.message || 'Google sign-in failed. Please try again.', a.timedOut);
  } finally {
    finish(a);
  }
}
