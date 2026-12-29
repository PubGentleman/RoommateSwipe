import { useEffect, useState } from 'react';
import { getUnreadMessageCount } from '../services/messageService';
import { subscribeSidebarRefresh, subscribeSidebarUnread } from '../utils/sidebarRefresh';

/**
 * CTO-63: unread message count for the Messages badge. Uses the shared getUnreadMessageCount
 * (server count when available) and refreshes when the inbox reports a change.
 */
export function useUnreadMessageBadge(userId: string | null | undefined): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!userId) { setCount(0); return; }
    let alive = true;
    const load = () => {
      getUnreadMessageCount(userId).then((n) => { if (alive) setCount(n || 0); }).catch(() => undefined);
    };
    load();
    const offRefresh = subscribeSidebarRefresh(() => load());
    const offUnread = subscribeSidebarUnread((uid: string, n: number) => { if (uid === userId && alive) setCount(n || 0); });
    const timer = setInterval(load, 30000);
    return () => {
      alive = false;
      clearInterval(timer);
      try { offRefresh?.(); } catch { /* no-op */ }
      try { offUnread?.(); } catch { /* no-op */ }
    };
  }, [userId]);

  return count;
}
