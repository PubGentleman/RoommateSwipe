/**
 * Pure helpers for AuthContext bootstrap & recovery (QA Pass 14 fixes).
 */

/**
 * Schedules work on a macrotask outside @supabase/auth-js's Navigator Lock.
 * In @supabase/auth-js@2.99.0, onAuthStateChange callbacks are awaited inside _acquireLock();
 * awaiting any Supabase REST/RPC/auth query directly inside the callback deadlocks the tab's auth lock.
 */
export function scheduleOutsideAuthLock(fn: () => void): ReturnType<typeof setTimeout> {
  return setTimeout(() => {
    try {
      fn();
    } catch {
      // Caller handles async errors internally.
    }
  }, 0);
}

/**
 * Detects Postgres FK violation 23503 when trying to insert into public.users for a JWT whose
 * auth.users row was deleted (e.g. smoke/test account cleanup while browser still holds token).
 */
export function isDeletedAuthUserInsertError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: unknown; message?: unknown; details?: unknown; hint?: unknown };
  if (String(e.code ?? '') !== '23503') return false;
  const haystack = [e.message, e.details, e.hint].map((v) => String(v ?? '')).join(' ');
  return /users_id_fkey|auth\.users|is not present in table "users"/i.test(haystack);
}

/**
 * Races a promise against a cancellable timeout so slow/stuck loads never leave spinners forever
 * and never leak dangling timers when a request completes or retries.
 */
export function withLoadTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}
