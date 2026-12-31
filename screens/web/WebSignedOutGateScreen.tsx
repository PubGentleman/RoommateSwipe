import React from 'react';
import { View, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { PublicBatch3Shell } from './marketing/_publicBatch3Shell';
import { B3, B3_PHOTOS, B3Lead, B3H1, B3Pill, B3Button, B3Card, B3Link, B3PhotoBox } from './marketing/_batch3';
import { savePendingRedirect } from '../../utils/pendingRedirect';

/**
 * Shown instead of the member app for signed-out visitors on member-only routes
 * (/explore, /roommates, /plans, /groups, /messages, /profile, ...).
 * Redesign Batch 3 (P15).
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
    <PublicBatch3Shell>
      <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 28, paddingHorizontal: 16 }}>
        <B3Card testID="signed-out-gate-card" style={{ maxWidth: 500, width: '100%', alignItems: 'center', paddingVertical: 32, paddingHorizontal: 26 }}>
          <B3PhotoBox photo={B3_PHOTOS.cabs} height={150} radius={14} style={{ width: '100%' }} />
          <B3Pill label="Members only · NYC 18+" tone="tint" style={{ alignSelf: 'center' }} />
          <B3H1 style={{ textAlign: 'center' }}>Log in to open this page</B3H1>
          <B3Lead style={{ fontSize: 16, lineHeight: 25, textAlign: 'center' }}>Sign in or create a free account to continue. We'll bring you right back where you left off.</B3Lead>
          <View style={{ gap: 10, width: '100%', marginTop: 4 }}>
            <B3Button label="Log in" full onPress={() => go('Login')} testID="gate-login" />
            <B3Button label="Create account" variant="outline" full onPress={() => go('WebSignUp')} testID="gate-signup" />
          </View>
          {canBrowse ? (
            <B3Link
              label="Or browse NYC rooms and roommates first →"
              href="/discover"
              testID="gate-browse-discover"
              style={{ paddingHorizontal: 8, alignSelf: 'center' }}
              onPress={() => { try { navigation.navigate('WebDiscover'); } catch { /* no-op */ } }}
            />
          ) : null}
        </B3Card>
      </View>
    </PublicBatch3Shell>
  );
}
