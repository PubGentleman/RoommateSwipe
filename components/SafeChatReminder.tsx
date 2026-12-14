import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { Feather } from './VectorIcons';
import { ThemedText } from './ThemedText';
import { SAFE_CHAT_TITLE, SAFE_CHAT_LINES } from '../constants/safeChatCopy';

interface Props { onDismiss?: () => void }

/** Scam / safe-chat reminder banner with an optional dismiss (X). Not a modal, never blocks sending. */
export const SafeChatReminder: React.FC<Props> = ({ onDismiss }) => (
  <View style={styles.box} accessibilityRole="summary" testID="safe-chat-banner">
    <Feather name="shield" size={16} color="#1F6F4A" />
    <View style={{ flex: 1 }}>
      <ThemedText style={styles.title}>{SAFE_CHAT_TITLE}</ThemedText>
      {SAFE_CHAT_LINES.map((l) => (
        <ThemedText key={l} style={styles.line}>{l}</ThemedText>
      ))}
    </View>
    {onDismiss ? (
      <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Dismiss safety reminder" hitSlop={8} style={styles.dismiss}>
        <Feather name="x" size={16} color="#2A4A3A" />
      </Pressable>
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  box: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: 'rgba(31,111,74,0.08)', paddingHorizontal: 14, paddingVertical: 10 },
  title: { color: '#1F6F4A', fontSize: 12, fontWeight: '700', marginBottom: 2 },
  line: { color: '#2A4A3A', fontSize: 12, lineHeight: 17 },
  dismiss: { padding: 4 },
});
export default SafeChatReminder;
