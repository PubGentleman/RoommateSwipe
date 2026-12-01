import React from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '../../components/VectorIcons';
import { useTheme } from '../../hooks/useTheme';

/**
 * The affiliate program is paused for the preview (Errol, Nov 30 2026): its commission terms referenced
 * plans and prices that no longer exist. All affiliate routes land here; the one button goes to a working screen.
 */
export function AffiliateComingSoonScreen() {
  const navigation = useNavigation<any>();
  const { theme } = useTheme();
  const isWeb = Platform.OS === 'web';
  const back = () => {
    try {
      if (navigation.canGoBack?.()) { navigation.goBack(); return; }
    } catch { /* fall through */ }
    try { navigation.navigate((isWeb ? 'WebProfile' : 'Profile') as never); } catch { /* no-op */ }
  };
  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.backgroundRoot }} contentContainerStyle={styles.wrap} accessibilityLabel="Affiliate program is coming soon">
      <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <View style={[styles.iconWrap, { backgroundColor: theme.surface2 }]}>
          <Feather name="gift" size={28} color={theme.primary} />
        </View>
        <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">Affiliate program is coming soon</Text>
        <Text style={[styles.body, { color: theme.textSecondary }]}>
          We're reworking the affiliate program and it isn't part of this preview. Nothing is needed from you in the meantime.
        </Text>
        <Pressable onPress={back} accessibilityRole="button" style={[styles.btn, { backgroundColor: theme.primary, borderColor: theme.primary }]}>
          <Text style={[styles.btnText, { color: '#fff' }]}>Go back</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 520, borderRadius: 16, borderWidth: 1, padding: 28, alignItems: 'center' },
  iconWrap: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  title: { fontSize: 20, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  body: { fontSize: 14, lineHeight: 21, textAlign: 'center', marginBottom: 20 },
  btn: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, borderWidth: 1 },
  btnText: { fontSize: 14, fontWeight: '700' },
});

export default AffiliateComingSoonScreen;
