import React from 'react';
import { View, Text, StyleSheet, Platform, Linking, Pressable } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { RhomeLogo } from '../../components/RhomeLogo';
import { UPDATE_REQUIRED_COPY as COPY } from '../../constants/updateRequiredCopy';
import { D3B2, FONT_DISPLAY, FONT_SANS } from '../../components/d3/batch2Tokens';

// App Store Connect app id from eas.json submit.production.ios.ascAppId.
const APP_STORE_URL = 'https://apps.apple.com/app/id6760971183';
// Android package from app.json expo.android.package.
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.rhome.app';

/**
 * Shown instead of the app when this build is older than the server minimum (hooks/useUpdateRequired).
 * Zero in-app dismiss or bypass controls.
 */
export default function UpdateRequiredScreen() {
  const ctaLabel =
    Platform.OS === 'ios'
      ? COPY.ctaIos
      : Platform.OS === 'android'
        ? COPY.ctaAndroid
        : COPY.ctaWeb;

  const onUpdate = () => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined') window.location.reload();
      return;
    }
    const url = Platform.OS === 'ios' ? APP_STORE_URL : PLAY_STORE_URL;
    void Linking.openURL(url).catch(() => {});
  };

  return (
    <View style={st.wrap} testID="update-required-screen">
      <View style={st.card} accessibilityRole="alert" testID="update-required-card">
        <View style={st.logoWrap}>
          <View style={{ transform: [{ scale: 32 / 48 }] }}>
            <RhomeLogo size="md" darkBackground={false} />
          </View>
        </View>
        <View style={st.iconCircle}>
          <Feather name="download" size={26} color={D3B2.ink} />
        </View>
        <View style={st.textGroup}>
          <Text style={[st.title, FONT_DISPLAY]} accessibilityRole="header">{COPY.title}</Text>
          <Text style={[st.body, FONT_SANS]}>{COPY.body}</Text>
        </View>
        <Pressable
          onPress={onUpdate}
          accessibilityRole="button"
          accessibilityLabel={ctaLabel}
          testID="update-required-cta"
          style={({ pressed }) => [st.cta, pressed ? { opacity: 0.9 } : null]}
        >
          <Text style={[st.ctaText, FONT_SANS]}>{ctaLabel}</Text>
        </Pressable>
        <Text style={[st.footer, FONT_SANS]}>{COPY.footer}</Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    backgroundColor: D3B2.canvas,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: D3B2.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: D3B2.line,
    paddingVertical: 28,
    paddingHorizontal: 26,
    alignItems: 'center',
    gap: 16,
    ...Platform.select({
      web: { boxShadow: '0 4px 16px rgba(17,17,17,0.04)' } as any,
      ios: { shadowColor: '#111111', shadowOpacity: 0.05, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 2 },
      default: {},
    }),
  },
  logoWrap: { height: 32, alignItems: 'center', justifyContent: 'center' },
  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: D3B2.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textGroup: { alignItems: 'center', gap: 8 },
  title: { fontSize: 26, fontWeight: '800', color: D3B2.ink, letterSpacing: -0.5, textAlign: 'center' },
  body: { fontSize: 15, color: D3B2.ink2, textAlign: 'center', lineHeight: 22.5 },
  cta: {
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: D3B2.coral,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  ctaText: { fontSize: 16, fontWeight: '700', color: D3B2.ink },
  footer: { fontSize: 14, color: D3B2.ink2, textAlign: 'center' },
});
