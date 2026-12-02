import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useTheme } from '../hooks/useTheme';

/** Neutral stand-in shown in place of a screen whose feature flag is off. No sample data, no dead ends: one button back. */
export function FeatureOffScreen({ title, body }: { title: string; body: string }) {
  const navigation = useNavigation<any>();
  const { theme } = useTheme();
  const back = () => {
    try { if (navigation.canGoBack?.()) { navigation.goBack(); return; } } catch { /* fall through */ }
    try { navigation.navigate((Platform.OS === 'web' ? 'WebHostDashboard' : 'Dashboard') as never); } catch { /* no-op */ }
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.backgroundRoot }} contentContainerStyle={st.wrap} accessibilityLabel={title}>
      <View style={[st.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <Text style={[st.title, { color: theme.text }]} accessibilityRole="header">{title}</Text>
        <Text style={[st.body, { color: theme.textSecondary }]}>{body}</Text>
        <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Go back" style={[st.btn, { backgroundColor: theme.primary }]}>
          <Text style={st.btnText}>Go back</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { maxWidth: 480, width: '100%', borderRadius: 16, borderWidth: 1, padding: 24, alignItems: 'center' },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center', marginBottom: 8 },
  body: { fontSize: 15, lineHeight: 22, textAlign: 'center', marginBottom: 20 },
  btn: { borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12, minHeight: 44, justifyContent: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
