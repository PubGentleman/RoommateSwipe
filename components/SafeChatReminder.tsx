import React, { useState } from 'react';
import { View, Pressable, StyleSheet, ScrollView } from 'react-native';
import { Feather } from './VectorIcons';
import { ThemedText } from './ThemedText';
import { useTheme } from '../hooks/useTheme';
import { SAFE_CHAT_TITLE, SAFE_CHAT_LINES } from '../constants/safeChatCopy';
import { a11yState } from '../utils/a11y';

interface Props { onDismiss?: () => void }

/**
 * Scam / safe-chat reminder banner with an optional dismiss (X). Not a modal, never blocks sending.
 * Collapsed to one line by default; tapping it shows the full safety reminder.
 */
export const SafeChatReminder: React.FC<Props> = ({ onDismiss }) => {
  const { theme, isDark } = useTheme() as any;
  const [expanded, setExpanded] = useState(false);
  const green = isDark ? '#6EE7B7' : '#1F6F4A';
  return (
    <View style={[styles.box, { backgroundColor: isDark ? 'rgba(110,231,183,0.10)' : 'rgba(31,111,74,0.08)' }]} testID="safe-chat-banner">
      <View style={styles.row}>
        <Pressable
          onPress={() => setExpanded((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={expanded ? "Show less safety advice" : "Stay safe: never send money before you've seen a place in person. Show more safety advice"}
          {...a11yState({ expanded })}
          testID="safe-chat-banner-toggle"
          style={styles.toggle}
        >
          <Feather name="shield" size={15} color={green} />
          <ThemedText style={[styles.summary, { color: theme?.text }]} numberOfLines={2}>
            <ThemedText style={[styles.title, { color: green }]}>{SAFE_CHAT_TITLE}:</ThemedText>
            {" never send money before you've seen a place in person."}
          </ThemedText>
          <ThemedText style={[styles.more, { color: green }]}>{expanded ? 'Less' : 'More'}</ThemedText>
        </Pressable>
        {onDismiss ? (
          <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Dismiss safety reminder" hitSlop={4} style={styles.dismiss}>
            <Feather name="x" size={18} color={theme?.textSecondary || green} />
          </Pressable>
        ) : null}
      </View>
      {expanded ? (
        <ScrollView style={styles.details} contentContainerStyle={styles.detailsContent} testID="safe-chat-banner-details" nestedScrollEnabled>
          {SAFE_CHAT_LINES.map((l) => (
            <ThemedText key={l} style={[styles.line, { color: theme?.text }]}>{l}</ThemedText>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { paddingLeft: 14, paddingRight: 4, flexShrink: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  toggle: { flex: 1, minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7 },
  summary: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 20 },
  title: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
  more: { fontSize: 14, lineHeight: 20, fontWeight: '700', textDecorationLine: 'underline', flexShrink: 0 },
  details: { maxHeight: 180 },
  detailsContent: { paddingLeft: 22, paddingRight: 10, paddingBottom: 10, gap: 2 },
  line: { fontSize: 14, lineHeight: 20 },
  dismiss: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
});
export default SafeChatReminder;
