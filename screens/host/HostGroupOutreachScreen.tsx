import React from 'react';
import { View, StyleSheet } from 'react-native';
import { ThemedText } from '../../components/ThemedText';
import { Feather } from '../../components/VectorIcons';
import { AppHeader } from '../../components/AppHeader';
import { useTheme } from '../../hooks/useTheme';
import { Typography, Spacing } from '../../constants/theme';

interface Props {
  route?: { params?: { listingId?: string; listingTitle?: string } };
  navigation?: any;
}

/**
 * Per-outreach purchases were removed: Rhome is on flat subscriptions, and the payment function they
 * relied on (create-outreach-payment) was never deployed. Hosts reach groups through the included
 * outreach tools on the web host dashboard instead.
 */
export function HostGroupOutreachScreen({ route }: Props) {
  const { theme } = useTheme();
  const title = route?.params?.listingTitle;
  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader title="Group Outreach" mode="back" role="host" />
      <View style={styles.body}>
        <Feather name="send" size={36} color={theme.textSecondary} />
        <ThemedText style={[Typography.body, styles.title]}>Group outreach is coming to this screen soon</ThemedText>
        <ThemedText style={[Typography.body, { color: theme.textSecondary, textAlign: 'center' }]}>
          {title ? `For "${title}", ` : ''}outreach is part of your Rhome subscription. There are no per-message charges.
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.md },
  title: { textAlign: 'center', fontWeight: '700' },
});
