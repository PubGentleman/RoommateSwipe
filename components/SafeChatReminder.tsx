import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { Feather } from './VectorIcons';
import { ThemedText } from './ThemedText';
import { useTheme } from '../hooks/useTheme';
import { SAFE_CHAT_TITLE, SAFE_CHAT_LINES } from '../constants/safeChatCopy';

interface Props { onDismiss?: () => void }

/**
 * Scam / safe-chat reminder banner with an optional dismiss (X). Not a modal, never blocks sending.
 * Used on web (live since c88a0e65) and, from Wave 1 (CTO-63), in native chat threads. Theme colors so it reads in light and dark;
 * text is 14px; the dismiss target is 44pt.
 */
export const SafeChatReminder: React.FC<Props> = ({ onDismiss }) => {
  const { theme, isDark } = useTheme() as any;
  const green = isDark ? '#6EE7B7' : '#1F6F4A';
  return (
    <View style={[styles.box, { backgroundColor: isDark ? 'rgba(110,231,183,0.10)' : 'rgba(31,111,74,0.08)' }]} accessibilityRole="summary" testID="safe-chat-banner">
      <Feather name="shield" size={18} color={green} />
      <View style={{ flex: 1 }}>
        <ThemedText style={[styles.title, { color: green }]}>{SAFE_CHAT_TITLE}</ThemedText>
        {SAFE_CHAT_LINES.map((l) => (
          <ThemedText key={l} style={[styles.line, { color: theme?.text }]}>{l}</ThemedText>
        ))}
      </View>
      {onDismiss ? (
        <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Dismiss safety reminder" hitSlop={8} style={styles.dismiss}>
          <Feather name="x" size={18} color={theme?.textSecondary || green} />
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingHorizontal: 14, paddingVertical: 10 },
  title: { fontSize: 14, fontWeight: '700', marginBottom: 2 },
  line: { fontSize: 14, lineHeight: 20 },
  dismiss: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginTop: -10, marginRight: -10 },
});
export default SafeChatReminder;
