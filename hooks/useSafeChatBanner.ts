import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const safeChatDismissKey = (conversationId: string) => `safe_chat_banner_dismissed_${conversationId}`;

/**
 * Per-conversation, dismissible safe-chat banner. Hidden until the stored choice is read (no flash for people who already
 * dismissed it); if storage fails the banner shows. Dismissal is remembered per conversation on this device.
 */
export function useSafeChatBanner(conversationId?: string | null): { visible: boolean; dismiss: () => void } {
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    if (!conversationId) { setDismissed(true); return; }
    let cancelled = false;
    setDismissed(true);
    AsyncStorage.getItem(safeChatDismissKey(conversationId))
      .then((v) => { if (!cancelled) setDismissed(v === '1'); })
      .catch(() => { if (!cancelled) setDismissed(false); });
    return () => { cancelled = true; };
  }, [conversationId]);
  const dismiss = useCallback(() => {
    setDismissed(true);
    if (conversationId) AsyncStorage.setItem(safeChatDismissKey(conversationId), '1').catch(() => { /* ignore */ });
  }, [conversationId]);
  return { visible: !dismissed && !!conversationId, dismiss };
}
