/**
 * Client-side request throttling and auth-load cooldown helpers.
 * Prevents unthrottled presence/activity PATCH writes and auth-event fetch storms
 * from exhausting the Supabase connection pool.
 */
export const ACTIVITY_WRITE_THROTTLE_MS = 5 * 60 * 1000;
export const AUTH_LOAD_COOLDOWN_MS = 3_000;

const lastRunAt = new Map<string, number>();

/**
 * Pass 19: throttle timestamps also persist in localStorage (web) so a page reload, a new tab, or a fresh JS
 * context does not reset the 5-minute window and fire another PATCH /rest/v1/users.
 */
const STORAGE_PREFIX = 'rhome_throttle:';

function storage(): Storage | null {
  try {
    const ls = (globalThis as any).localStorage;
    return ls && typeof ls.getItem === 'function' ? (ls as Storage) : null;
  } catch {
    return null;
  }
}

function readPersisted(key: string): number | undefined {
  const ls = storage();
  if (!ls) return undefined;
  try {
    const raw = ls.getItem(STORAGE_PREFIX + key);
    if (raw == null) return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
  } catch {
    return undefined;
  }
}

function writePersisted(key: string, value: number | string): void {
  const ls = storage();
  if (!ls) return;
  try { ls.setItem(STORAGE_PREFIX + key, String(value)); } catch { /* quota / private mode */ }
}

function lastRun(key: string): number | undefined {
  const mem = lastRunAt.get(key);
  const stored = readPersisted(key);
  if (mem === undefined) return stored;
  if (stored === undefined) return mem;
  return Math.max(mem, stored);
}

function recordRun(key: string, nowMs: number): void {
  lastRunAt.set(key, nowMs);
  writePersisted(key, nowMs);
}

/** Returns true (and records nowMs) when the keyed action has not run within minIntervalMs. */
export function shouldRunThrottled(key: string, minIntervalMs: number, nowMs: number = Date.now()): boolean {
  const prev = lastRun(key);
  // A clock that moved backwards should not lock writes out forever.
  if (prev !== undefined && nowMs >= prev && nowMs - prev < minIntervalMs) {
    return false;
  }
  recordRun(key, nowMs);
  return true;
}

const PRESENCE_STATE_PREFIX = 'presence_state:';

function readPresenceState(userId: string): boolean | undefined {
  const mem = presenceMem.get(userId);
  if (mem !== undefined) return mem;
  const ls = storage();
  if (!ls) return undefined;
  try {
    const raw = ls.getItem(STORAGE_PREFIX + PRESENCE_STATE_PREFIX + userId);
    if (raw === '1') return true;
    if (raw === '0') return false;
    return undefined;
  } catch {
    return undefined;
  }
}

const presenceMem = new Map<string, boolean>();

/**
 * Presence writes (is_online / last_seen_at): write immediately only when is_online actually transitions
 * (true <-> false, or unknown -> a state). Otherwise at most once per ACTIVITY_WRITE_THROTTLE_MS.
 */
export function shouldWritePresence(userId: string, nextOnline: boolean, nowMs: number = Date.now()): boolean {
  const prev = readPresenceState(userId);
  const timeKey = `presence_seen:${userId}`;
  const transition = prev === undefined || prev !== nextOnline;
  if (!transition) {
    const last = lastRun(timeKey);
    if (last !== undefined && nowMs >= last && nowMs - last < ACTIVITY_WRITE_THROTTLE_MS) return false;
  }
  presenceMem.set(userId, nextOnline);
  writePersisted(PRESENCE_STATE_PREFIX + userId, nextOnline ? '1' : '0');
  recordRun(timeKey, nowMs);
  return true;
}

/** Records a completed run timestamp without gating. */
export function markThrottled(key: string, nowMs: number = Date.now()): void {
  recordRun(key, nowMs);
}

/** Clears throttle timestamps (used in unit tests and sign-out). */
export function clearThrottleKey(keyPrefix?: string): void {
  const ls = storage();
  if (!keyPrefix) {
    lastRunAt.clear();
    presenceMem.clear();
    try {
      if (ls) {
        for (let i = ls.length - 1; i >= 0; i--) {
          const k = ls.key(i);
          if (k && k.startsWith(STORAGE_PREFIX)) ls.removeItem(k);
        }
      }
    } catch { /* ignore */ }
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
