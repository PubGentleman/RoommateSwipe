/** Tiny event so the sidebar reloads unread / match counts without a full page reload. */
type Listener = () => void;
type CountListener = (userId: string, count: number) => void;
const listeners = new Set<Listener>();
const unreadListeners = new Set<CountListener>();
const activeListingsListeners = new Set<CountListener>();
export function notifySidebarRefresh(): void { for (const l of [...listeners]) { try { l(); } catch { /* ignore */ } } }
export function subscribeSidebarRefresh(fn: Listener): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function notifySidebarUnread(userId: string, count: number): void {
  const safe = Math.max(0, Math.round(Number(count) || 0));
  for (const l of [...unreadListeners]) { try { l(userId, safe); } catch { /* ignore */ } }
}
export function subscribeSidebarUnread(fn: CountListener): () => void {
  unreadListeners.add(fn);
  return () => { unreadListeners.delete(fn); };
}
export function notifySidebarActiveListings(userId: string, count: number): void {
  bumpActiveListingsGeneration(userId);
  const safe = Math.max(0, Math.round(Number(count) || 0));
  for (const l of [...activeListingsListeners]) { try { l(userId, safe); } catch { /* ignore */ } }
}
export function subscribeSidebarActiveListings(fn: CountListener): () => void {
  activeListingsListeners.add(fn);
  return () => { activeListingsListeners.delete(fn); };
}

/**
 * Active-listings generation guard. notifySidebarActiveListings bumps the generation for a host;
 * a loadHostWeek started before that bump must not overwrite the fresher pushed count with its stale value.
 */
const activeListingsGen = new Map<string, number>();
export function bumpActiveListingsGeneration(userId: string | undefined | null): number {
  if (!userId) return 0;
  const next = (activeListingsGen.get(userId) ?? 0) + 1;
  activeListingsGen.set(userId, next);
  return next;
}
export function getActiveListingsGeneration(userId: string | undefined | null): number {
  return (userId && activeListingsGen.get(userId)) || 0;
}

/**
 * Pure merge decision: returns the active listings count a finished refresh may apply.
 * If a newer count was pushed after the refresh started, keep the pushed (previous) value.
 */
export function resolveRefreshedActiveListings(opts: {
  fetched: number | null | undefined;
  previous: number | null | undefined;
  startedGeneration: number;
  currentGeneration: number;
}): number | null {
  const prev = opts.previous ?? null;
  if (opts.currentGeneration !== opts.startedGeneration && prev != null) return prev;
  return opts.fetched ?? prev;
}
