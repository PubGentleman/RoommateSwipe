/**
 * Client-side request throttling and auth-load cooldown helpers.
 * Prevents unthrottled presence/activity PATCH writes and auth-event fetch storms
 * from exhausting the Supabase connection pool.
 */
export const ACTIVITY_WRITE_THROTTLE_MS = 5 * 60 * 1000;
export const AUTH_LOAD_COOLDOWN_MS = 3_000;

const lastRunAt = new Map<string, number>();

/** Returns true (and records nowMs) when the keyed action has not run within minIntervalMs. */
export function shouldRunThrottled(key: string, minIntervalMs: number, nowMs: number = Date.now()): boolean {
  const prev = lastRunAt.get(key);
  if (prev !== undefined && nowMs - prev < minIntervalMs) {
    return false;
  }
  lastRunAt.set(key, nowMs);
  return true;
}

/** Records a completed run timestamp without gating. */
export function markThrottled(key: string, nowMs: number = Date.now()): void {
  lastRunAt.set(key, nowMs);
}

/** Clears throttle timestamps (used in unit tests and sign-out). */
export function clearThrottleKey(keyPrefix?: string): void {
  if (!keyPrefix) {
    lastRunAt.clear();
    return;
  }
  for (const k of Array.from(lastRunAt.keys())) {
    if (k.startsWith(keyPrefix)) lastRunAt.delete(k);
  }
}

/** Returns true when an automatic auth-event load should be skipped due to cooldown. */
export function shouldSkipAuthLoad(lastCompletedAtMs: number | undefined, cooldownMs: number = AUTH_LOAD_COOLDOWN_MS, nowMs: number = Date.now()): boolean {
  return lastCompletedAtMs !== undefined && nowMs - lastCompletedAtMs < cooldownMs;
}
