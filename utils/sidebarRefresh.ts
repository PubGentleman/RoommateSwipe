/** Tiny event so the sidebar reloads unread / match counts without a full page reload. */
type Listener = () => void;
const listeners = new Set<Listener>();
export function notifySidebarRefresh(): void { for (const l of [...listeners]) { try { l(); } catch { /* ignore */ } } }
export function subscribeSidebarRefresh(fn: Listener): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }
