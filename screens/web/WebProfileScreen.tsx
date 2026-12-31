import React, { useCallback, useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { isHostSide, resolveAppRole } from '../../utils/roleAccess';
import { countActiveListings } from '../../services/listingService';
import { WebPage } from './_shell';
import { HostShell } from './host/_shell';
import { B1 } from '../../components/d3/batch1Tokens';
import { D3ProfileAndSettingsView } from '../../components/profile/D3ProfileAndSettingsView';
import { ProfileMenu } from './_profileMenu';

/**
 * Screen 1 — Merged "Profile & settings" (Renter & Host).
 * One shared D3 layout for both renters and hosts. Replaces separate Profile and Settings entries.
 */
export default function WebProfileScreen() {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const monetization = useMonetizationFlags();
  const isHost = isHostSide(resolveAppRole(user));
  const [activeListings, setActiveListings] = useState(0);

  useEffect(() => {
    if (!isHost || !user?.id) return;
    let alive = true;
    countActiveListings(user.id)
      .then((n) => { if (alive && typeof n === 'number') setActiveListings(n); })
      .catch(() => {});
    return () => { alive = false; };
  }, [isHost, user?.id]);

  const onNavigate = useCallback((webKey: string, nativeKey?: string, params?: any) => {
    const target = Platform.OS === 'web' ? webKey : (nativeKey || webKey);
    try { navigation.navigate(target as any, params); } catch { /* no-op */ }
  }, [navigation]);

  const Shell: any = isHost ? HostShell : WebPage;
  const shellProps: any = isHost
    ? { activeKey: 'WebProfile', noPadding: true, bg: B1.canvas }
    : { bg: B1.canvas };

  return (
    <Shell {...shellProps}>
      <View style={{ flex: 1, maxWidth: 1040, alignSelf: 'center', width: '100%' }}>
        <D3ProfileAndSettingsView
          isHost={isHost}
          onNavigate={onNavigate}
          hostCounts={{ activeListings, openInquiries: 0 }}
          footer={(
            // The role-based profile menu used to end both Profile pages; it keeps Match priorities,
            // Lifestyle questions, Saved listings, My interests and the other destinations reachable.
            <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 16 }} testID="profile-menu-section">
              <ProfileMenu />
            </View>
          )}
        />
        {/* The role-based profile menu used to end both Profile pages; it keeps Match priorities,
            Lifestyle questions, Saved listings, My interests and the other destinations reachable. */}
        {monetization.paywallLive ? null : null}
      </View>
    </Shell>
  );
}
