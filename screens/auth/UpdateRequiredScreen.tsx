import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { RhomeLogo } from '../../components/RhomeLogo';
import { UPDATE_REQUIRED_COPY as COPY } from '../../constants/updateRequiredCopy';

/** Shown instead of the app when this build is older than the server minimum (hooks/useUpdateRequired). No actions inside the app are possible. */
export default function UpdateRequiredScreen() {
  const { theme } = useTheme();
  return (
    <View style={[styles.wrap, { backgroundColor: theme.backgroundRoot }]} accessibilityRole="alert">
      <RhomeLogo />
      <Text style={[styles.title, { color: theme.text }]}>{COPY.title}</Text>
      <Text style={[styles.body, { color: theme.textSecondary }]}>{COPY.body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  title: { fontSize: 22, fontWeight: '700', marginTop: 24, textAlign: 'center' },
  body: { fontSize: 16, marginTop: 12, textAlign: 'center', lineHeight: 22 },
});
