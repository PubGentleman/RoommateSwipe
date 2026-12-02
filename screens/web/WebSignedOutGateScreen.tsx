import React from 'react';
import { View, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, Lead, Btn } from './marketing/_shell';

/**
 * Shown instead of the member app for signed-out visitors on member-only routes
 * (/explore, /roommates, /plans, /groups, /messages, /profile, ...).
 */
export default function WebSignedOutGateScreen() {
  const navigation = useNavigation<any>();
  const go = (key: string) => { try { navigation.navigate(key); } catch { /* no-op */ } };
  if (Platform.OS !== 'web') return null;
  return (
    <MarketingShell>
      <Section bg={M.bg2} pad={96}>
        <View style={{ alignItems: 'center' }}>
          <Eyebrow>Members only</Eyebrow>
          <H1 style={{ marginTop: 16, marginBottom: 12, textAlign: 'center' }}>Log in to continue</H1>
          <Lead style={{ maxWidth: 520, textAlign: 'center', marginBottom: 28 }}>
            This page is part of the Rhome app. Log in, or create an account, to open it.
          </Lead>
          <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Btn label="Log in" onPress={() => go('Login')} />
            <Btn label="Create an account" variant="outline" onPress={() => go('WebSignUp')} />
          </View>
        </View>
      </Section>
    </MarketingShell>
  );
}
