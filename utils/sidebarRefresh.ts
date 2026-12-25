/** Tiny event so the sidebar reloads unread / match counts without a full page reload. */
type Listener = () => void;
type UnreadListener = (userId: string, count: number) => void;
const listeners = new Set<Listener>();
const unreadListeners = new Set<UnreadListener>();
export function notifySidebarRefresh(): void { for (const l of [...listeners]) { try { l(); } catch { /* ignore */ } } }
export function subscribeSidebarRefresh(fn: Listener): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function notifySidebarUnread(userId: string, count: number): void {
  const safe = Math.max(0, Math.round(Number(count) || 0));
  for (const l of [...unreadListeners]) { try { l(userId, safe); } catch { /* ignore */ } }
}
export function subscribeSidebarUnread(fn: UnreadListener): () => void {
  unreadListeners.add(fn);
  return () => { unreadListeners.delete(fn); };
}
