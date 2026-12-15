import { useEffect, useState } from 'react';
import { RENTER_PAYWALL_ENABLED } from '../constants/renterPaywall';
import { useRenterAccess } from './useRenterAccess';
import { assertRoommateChatAllowed, type ChatScope } from '../services/renterPaywallService';
import { maskContactInfo } from '../utils/contactMask';
import type { RenterFeature } from '../supabase/functions/_shared/renterPaywall.ts';

/**
 * True when this chat is a ROOMMATE chat (1:1 renter-to-renter or a roommate group) and the viewer's plan does not include it.
 * Host / listing / inquiry-group / support chats are never locked. Always false (no queries) while the switch is OFF.
 */
export function useRoommateChatLock(userId: string | null | undefined, scope: ChatScope | null) {
  const ra = useRenterAccess();
  const [locked, setLocked] = useState(false);
  const key = scope ? JSON.stringify(scope) : '';
  const reason: RenterFeature = scope && 'groupId' in scope ? 'groups' : 'roommate_chat';
  const needsCheck = RENTER_PAYWALL_ENABLED && !!userId && !!scope && !ra.loading && ra.locked(reason);

  useEffect(() => {
    let alive = true;
    if (!needsCheck || !scope || !userId) { setLocked(false); return; }
    assertRoommateChatAllowed(userId, scope, { enabled: true, openSheet: false })
      .then(() => { if (alive) setLocked(false); })
      .catch(() => { if (alive) setLocked(true); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsCheck, key, userId]);

  return {
    locked,
    reason,
    /** Masks phone numbers / emails in other people's messages while locked. */
    display: (text: string, isMine: boolean) => (locked && !isMine ? maskContactInfo(text).text : text),
  };
}
