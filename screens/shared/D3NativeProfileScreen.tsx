import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { isHostSide, resolveAppRole } from '../../utils/roleAccess';
import { countActiveListings } from '../../services/listingService';
import { B1 } from '../../components/d3/batch1Tokens';
import { D3ProfileAndSettingsView } from '../../components/profile/D3ProfileAndSettingsView';
import { ProfileMenu } from '../web/_profileMenu';

/**
 * Native iOS & Android Screen 1 — Merged "Profile & settings".
 * Uses the exact same D3ProfileAndSettingsView as mobile web and desktop web.
 */
export default function D3NativeProfileScreen() {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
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
    const target = nativeKey || webKey;
    try { navigation.navigate(target as any, params); } catch { /* no-op */ }
  }, [navigation]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: B1.canvas }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        style={{
          flex: 1,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          ...(Platform.OS === 'android' ? { elevation: 0 } : null),
        }}
      >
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
      </View>
    </KeyboardAvoidingView>
  );
}
