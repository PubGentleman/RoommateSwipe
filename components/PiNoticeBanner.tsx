import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { PI_PROFILE_LEGAL_STRINGS as S } from '../constants/piProfileStrings';
import { shouldShowPiNoticeBanner } from '../utils/piProfileTracking';
import { useAdminMfaScreenVisible } from '../utils/adminMfaUi';

const STORAGE_KEY_AT = 'rhome_pi_notice_dismissed_at';
const STORAGE_KEY_VER = 'rhome_pi_notice_dismissed_ver';

export interface PiNoticeBannerProps {
  signedIn: boolean;
  onReviewChanges: () => void;
}

export default function PiNoticeBanner({ signedIn, onReviewChanges }: PiNoticeBannerProps) {
  const [visible, setVisible] = useState(false);
  const adminMfaVisible = useAdminMfaScreenVisible();
  const appVersion = String(Constants.expoConfig?.version ?? '1.0.0');

  useEffect(() => {
    let alive = true;
    if (!signedIn) { setVisible(false); return; }
    (async () => {
      try {
        const [at, ver] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY_AT),
          AsyncStorage.getItem(STORAGE_KEY_VER),
        ]);
        if (!alive) return;
        setVisible(shouldShowPiNoticeBanner({
          signedIn,
          dismissedAt: at,
          dismissedAppVersion: ver,
          currentAppVersion: appVersion,
        }));
      } catch {
        if (alive) setVisible(shouldShowPiNoticeBanner({ signedIn, currentAppVersion: appVersion }));
      }
    })();
    return () => { alive = false; };
  }, [signedIn, appVersion]);

  const dismiss = async () => {
    setVisible(false);
    try {
      await Promise.all([
        AsyncStorage.setItem(STORAGE_KEY_AT, new Date().toISOString()),
        AsyncStorage.setItem(STORAGE_KEY_VER, appVersion),
      ]);
    } catch { /* ignore */ }
  };

  if (!visible || adminMfaVisible) return null;

  return (
    <View style={st.banner} testID="pi-notice-banner" accessibilityRole="summary">
      <View style={st.inner}>
        <Text style={st.text}>
          {S.notice_text}{' '}
          <Text
            style={st.link}
            onPress={onReviewChanges}
            accessibilityRole="link"
            testID="pi-notice-review-link"
          >
            {S.notice_link}
          </Text>
        </Text>
        <Pressable
          onPress={() => { void dismiss(); }}
          accessibilityRole="button"
          accessibilityLabel="Dismiss notice"
          testID="pi-notice-dismiss"
          style={st.closeBtn}
          hitSlop={6}
        >
          <Feather name="x" size={18} color="#111111" />
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  banner: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E4E6EB',
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  inner: {
    maxWidth: 1180,
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  text: { flex: 1, fontSize: 14, lineHeight: 20, color: '#111111' },
  link: { fontWeight: '700', color: '#111111', textDecorationLine: 'underline' },
  closeBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
