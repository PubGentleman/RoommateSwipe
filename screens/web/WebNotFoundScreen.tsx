import React from 'react';
import { View, Text, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, Lead, Btn } from './marketing/_shell';

/** Real "page not found" page for unknown URLs (these used to silently show the home page). */
export default function WebNotFoundScreen() {
  const navigation = useNavigation<any>();
  const go = (key: string) => { try { navigation.navigate(key); } catch { /* no-op */ } };
  if (Platform.OS !== 'web') return null;
  return (
    <MarketingShell>
      <Section bg={M.bg2} pad={96}>
        <View style={{ alignItems: 'center' }}>
          <Eyebrow>Error 404</Eyebrow>
          <H1 style={{ marginTop: 16, marginBottom: 12, textAlign: 'center' }}>Page not found</H1>
          <Lead style={{ maxWidth: 520, textAlign: 'center', marginBottom: 28 }}>
            We could not find the page you were looking for. It may have moved, or the link may be mistyped.
          </Lead>
          <Btn label="Go to the home page" onPress={() => go('WebHome')} />
        </View>
      </Section>
    </MarketingShell>
  );
}
