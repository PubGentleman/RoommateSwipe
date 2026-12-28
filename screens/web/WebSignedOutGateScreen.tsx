import React from 'react';
import { View, Text, Pressable, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, Lead, Btn, FONT_BODY } from './marketing/_shell';
import { savePendingRedirect } from '../../utils/pendingRedirect';

/**
 * Shown instead of the member app for signed-out visitors on member-only routes
 * (/explore, /roommates, /plans, /groups, /messages, /profile, ...).
 */
export default function WebSignedOutGateScreen() {
  const navigation = useNavigation<any>();
  // qa12: keep the page the visitor asked for, so signing in / signing up returns them there (?redirect= + pending redirect).
  const go = (key: string) => {
    let redirect: string | null = null;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const here = (window.location.pathname || '') + (window.location.search || '');
      if (here && here !== '/' && !/^\/(login|signup)(\/|\?|$)/i.test(here)) redirect = savePendingRedirect(here);
    }
    try { navigation.navigate(key, redirect ? { redirect } : undefined); } catch { /* no-op */ }
  };
  if (Platform.OS !== 'web') return null;
  // Discover is public for signed-out visitors (Option H1). Browsing does not overwrite the pending redirect.
  const canBrowse = (navigation.getState?.()?.routeNames || []).includes('WebDiscover');
  return (
    <MarketingShell>
      <Section bg={M.bg2} pad={96}>
        <View style={{ alignItems: 'center' }}>
          <Eyebrow center>Members only</Eyebrow>
          <H1 style={{ marginTop: 16, marginBottom: 12, textAlign: 'center' }}>Log in to continue</H1>
          <Lead style={{ maxWidth: 520, textAlign: 'center', marginBottom: 28 }}>
            This page is part of the Rhome app. Log in, or create an account, to open it.
          </Lead>
          <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Btn label="Log in" onPress={() => go('Login')} />
            <Btn label="Create an account" variant="outline" onPress={() => go('WebSignUp')} />
          </View>
          {canBrowse ? (
            <Pressable
              accessibilityRole="link"
              testID="gate-browse-discover"
              {...({ href: '/discover' } as any)}
              onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } try { navigation.navigate('WebDiscover'); } catch { /* no-op */ } }}
              style={{ minHeight: 44, justifyContent: 'center', marginTop: 12, paddingHorizontal: 8 }}
            >
              <Text style={[{ color: M.primaryText, fontSize: 15, fontWeight: '700', textAlign: 'center' }, FONT_BODY]}>Or browse rooms and roommates first →</Text>
            </Pressable>
          ) : null}
        </View>
      </Section>
    </MarketingShell>
  );
}
