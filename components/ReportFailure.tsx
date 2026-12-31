import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { tokens, MIN_TAP, MIN_TEXT } from '../constants/tokens';

export const REPORT_FAILURE_TITLE = 'Report not sent';
export const REPORT_FAILURE_BODY = "Something went wrong and your report didn't go through. Please try again.";

export function ReportFailure({ onRetry, onCancel, busy }: { onRetry: () => void; onCancel: () => void; busy: boolean }) {
  return (
    <View style={st.wrap} accessibilityLiveRegion="assertive" accessibilityRole="alert" testID="report-failure">
      <Text style={st.title}>{REPORT_FAILURE_TITLE}</Text>
      <Text style={st.body}>{REPORT_FAILURE_BODY}</Text>
      <View style={st.actions}>
        <Pressable onPress={onRetry} disabled={busy} style={[st.retry, busy && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel="Try again" aria-disabled={busy} testID="report-retry">
          <Text style={st.retryText}>Try again</Text>
        </Pressable>
        <Pressable onPress={onCancel} disabled={busy} style={st.cancel} accessibilityRole="button" accessibilityLabel="Cancel" testID="report-cancel">
          <Text style={st.cancelText}>Cancel</Text>
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { marginTop: 12, gap: 6 },
  title: { color: '#C62F28', fontSize: 16, fontWeight: '600' },
  body: { color: '#C62F28', fontSize: MIN_TEXT, lineHeight: 20 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 6 },
  retry: { flex: 1, backgroundColor: tokens.primary, borderRadius: 10, minHeight: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: tokens.onPrimary, fontWeight: '700', fontSize: 16 },
  cancel: { flex: 1, borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, minHeight: MIN_TAP, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: '#111111', fontWeight: '600', fontSize: 16 },
});
