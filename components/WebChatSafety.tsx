import React from 'react';
import { Pressable, Text, StyleSheet } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { ReportBlockSheet } from './ReportBlockSheet';
import { SafeChatReminder } from './SafeChatReminder';
import { useSafeChatBanner } from '../hooks/useSafeChatBanner';
import { reportUser, blockUser } from '../services/moderationService';
import { chatReportDetails, isAlreadyBlockedError } from '../utils/chatSafety';

/** Dismissible, per-conversation scam / safe-chat reminder for the web chat screens. Always on (no flag). */
export function WebSafeChatBanner({ conversationId }: { conversationId?: string | null }) {
  const { visible, dismiss } = useSafeChatBanner(conversationId);
  if (!visible) return null;
  return <SafeChatReminder onDismiss={dismiss} />;
}

/** Report button for a chat header (agent / company chat screens, which had none). */
export function WebChatReportButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Report or block this chat" style={styles.btn} testID="chat-report-block">
      <Text style={styles.text}>Report or block</Text>
    </Pressable>
  );
}

/**
 * Report / block sheet. Same existing path as the renter web chats: moderationService.reportUser writes a row to the
 * existing `reports` table (reported_type 'user', details prefixed with the conversation id) and blockUser writes
 * `blocked_users`. No new table.
 */
export function WebChatReportSheet({ visible, onClose, conversationId, participantId, name }: {
  visible: boolean; onClose: () => void; conversationId?: string | null; participantId?: string | null; name?: string | null;
}) {
  const { user } = useAuth();
  if (!user?.id || !participantId) return null;
  return (
    <ReportBlockSheet
      visible={visible}
      onClose={onClose}
      userName={name || 'this person'}
      type="user"
      onReport={async (reason, details) => {
        await reportUser(user.id, participantId, reason, chatReportDetails(conversationId || '', details));
      }}
      onBlock={async () => {
        try { await blockUser(user.id, participantId); }
        catch (e: any) { if (!isAlreadyBlockedError(e)) throw e; }
      }}
    />
  );
}

const styles = StyleSheet.create({
  btn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: '#D6B4B1', backgroundColor: 'rgba(180,35,27,0.06)' },
  text: { color: '#B4231B', fontSize: 13, fontWeight: '700' },
});
