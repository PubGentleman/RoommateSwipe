import React from 'react';
import { View, StyleSheet, Platform, Pressable, Linking } from 'react-native';
import WebTermsOfServiceScreen from '../web/WebTermsOfServiceScreen';
import { useTheme } from '../../hooks/useTheme';
import { ThemedText } from '../../components/ThemedText';
import { ScreenScrollView } from '../../components/ScreenScrollView';
import { Typography, Spacing } from '../../constants/theme';
import {
  FAIR_HOUSING_DISCLAIMER_TITLE,
  FAIR_HOUSING_DISCLAIMER_PARAGRAPHS,
} from '../../constants/fairHousingDisclaimer';

export default function FairHousingScreen() {
  if (Platform.OS === 'web') return <WebTermsOfServiceScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);

  return (
    <ScreenScrollView
      style={[styles.container, { backgroundColor: theme.background }]}
      contentContainerStyle={{ paddingTop: Spacing.xl }}
    >
      <View style={styles.content}>
        <ThemedText style={[Typography.h1, { marginBottom: Spacing.xl }]}>
          {FAIR_HOUSING_DISCLAIMER_TITLE}
        </ThemedText>

        <ThemedText style={[Typography.caption, { color: theme.textSecondary, marginBottom: Spacing.xxl }]}>
          Last Updated: December 24, 2026
        </ThemedText>

        {FAIR_HOUSING_DISCLAIMER_PARAGRAPHS.map((paragraph, index) => (
          <ThemedText key={index} style={[Typography.body, { marginBottom: Spacing.lg }]}>
            {paragraph}
          </ThemedText>
        ))}

        <Pressable
          style={[styles.contactCard, { backgroundColor: theme.surface2, borderColor: theme.border }]}
          onPress={() => Linking.openURL('mailto:support@rhomeapp.io')}
          accessibilityRole="link"
        >
          <ThemedText style={[Typography.caption, { color: theme.textSecondary }]}>
            Report suspected fair housing violations
          </ThemedText>
          <ThemedText style={[Typography.body, { color: theme.primary, fontWeight: '600', marginTop: 4 }]}>
            support@rhomeapp.io
          </ThemedText>
        </Pressable>
      </View>
    </ScreenScrollView>
  );
}

const createStyles = (_theme: any) =>
  StyleSheet.create({
    container: { flex: 1 },
    content: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xxl },
    contactCard: {
      marginTop: Spacing.md,
      padding: Spacing.md,
      borderRadius: 12,
      borderWidth: 1,
    },
  });
