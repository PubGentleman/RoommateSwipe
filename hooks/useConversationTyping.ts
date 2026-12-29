import { useCallback, useEffect, useRef, useState } from 'react';
import {
  joinConversationTyping,
  leaveConversationTyping,
  sendTypingIndicator,
  subscribeToPresence,
  getTypingUsers,
} from '../services/presenceService';

/**
 * CTO-63: typing indicator data for a conversation, using the same presence channel as native chat.
 * Free for everyone. UI placement waits for Designer's Messages spec.
 */
export function useConversationTyping(conversationId: string | null | undefined, userId: string | null | undefined) {
  const [typingUserIds, setTypingUserIds] = useState<string[]>([]);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!conversationId || !userId) {
      setTypingUserIds([]);
      return;
    }
    joinConversationTyping(conversationId, userId);
    const sync = () => setTypingUserIds(getTypingUsers(conversationId).filter((id) => id !== userId));
    sync();
    const unsub = subscribeToPresence(sync);
    return () => {
      try { unsub?.(); } catch { /* no-op */ }
      leaveConversationTyping(conversationId);
      if (stopTimer.current) clearTimeout(stopTimer.current);
    };
  }, [conversationId, userId]);

  const notifyTyping = useCallback((isTyping: boolean) => {
    if (!conversationId || !userId) return;
    sendTypingIndicator(conversationId, isTyping);
    if (stopTimer.current) clearTimeout(stopTimer.current);
    if (isTyping) {
      stopTimer.current = setTimeout(() => sendTypingIndicator(conversationId, false), 2500);
    }
  }, [conversationId, userId]);

  return { typingUserIds, otherTyping: typingUserIds.length > 0, notifyTyping };
}
