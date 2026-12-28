import React from 'react';
import { View, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, Lead, Btn } from './marketing/_shell';

/** Real "page not found" page for unknown URLs (these used to silently show the home page). */
export default function WebNotFoundScreen() {
  const navigation = useNavigation<any>();
  const go = (key: string) => { try { navigation.navigate(key); } catch { /* no-op */ } };
  if (Platform.OS !== 'web') return null;
  const canBrowse = (navigation.getState?.()?.routeNames || []).includes('WebDiscover');
  return (
    <MarketingShell>
      <Section bg={M.bg2} pad={96}>
        <View style={{ alignItems: 'center' }}>
          <Eyebrow center>Error 404</Eyebrow>
          <H1 style={{ marginTop: 16, marginBottom: 12, textAlign: 'center' }}>Page not found</H1>
          <Lead style={{ maxWidth: 520, textAlign: 'center', marginBottom: 28 }}>
            We could not find the page you were looking for. It may have moved, or the link may be mistyped.
          </Lead>
          <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Btn label="Go to the home page" onPress={() => go('WebHome')} />
            {canBrowse ? <Btn label="Start browsing" variant="outline" onPress={() => go('WebDiscover')} /> : null}
          </View>
        </View>
      </Section>
    </MarketingShell>
  );
}
