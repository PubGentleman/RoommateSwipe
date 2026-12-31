import { a11yState } from '../../utils/a11y';
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { RhomeLogo } from '../../components/RhomeLogo';
import { CONSENT_COPY as COPY, LEGACY_CONSENT_PI_LABEL, TERMS_VERSION } from '../../utils/legalConsent';

/**
 * CTO-60 (Wave 1): required Terms/Privacy consent before the app (native and web). The server records the time and the terms
 * version (draft 181, record_terms_acceptance). The Pi chat-learning box is optional and unchecked by default; it only stores the
 * choice (no code reads chats). Shown by RootNavigator when utils/legalConsent.needsTermsConsent(user) is true.
 *
 * Dec 27 2026: Designer D3 visual redesign ("Before you start"). Visual polish only — copy, links, destinations, checkboxes,
 * testIDs, a11y roles and behavior are unchanged. Pinned to the light D3 palette on every surface (mobile web, desktop web,
 * native iOS, native Android) so the measured WCAG AA contrast holds in dark mode too.
 */
const D3 = {
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  hairlineCard: 'rgba(17,17,17,0.08)',
  ink: '#111111',
  secondary: '#4A4F55',
  coral: '#FF5A4A',
  deepCoral: '#C62F28',
  checkedTint: '#FFF5F4',
  optionalFill: '#F7F8FA',
  hairline: '#E4E6EB',
  uncheckedBox: '#6B7280',
  disabledFill: '#E5E7EB',
  disabledInk: '#4B5563',
  error: '#DC2626',
} as const;

const FONT_DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {};
const FONT_SANS = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};

export default function LegacyConsentGateScreen({ onInteraction }: { onInteraction?: () => void }) {
  const { acceptTerms, logout } = useAuth();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [agree, setAgree] = useState(false);
  const [piLearning, setPiLearning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const desktop = width >= 1024;
  const narrow = width <= 389;
  const gutter = desktop ? 32 : narrow ? 12 : 16;
  const logoHeight = desktop ? 40 : 36;
  const logoScale = logoHeight / 64; // RhomeLogo size="lg" renders 64px tall

  const submit = async () => {
    if (!agree) { setError(COPY.mustAgree); return; }
    setSaving(true); setError('');
    try {
      await acceptTerms(TERMS_VERSION, piLearning);
    } catch (e: any) {
      setError(e?.message || COPY.failed);
    } finally {
      setSaving(false);
    }
  };

  const openDoc = (which: 'terms' | 'privacy' | 'fair_housing') => {
    const name = Platform.OS === 'web'
      ? (which === 'privacy' ? 'WebPrivacyPolicy' : 'WebTermsOfService')
      : (which === 'terms' ? 'TermsOfService' : which === 'privacy' ? 'PrivacyPolicy' : 'FairHousing');
    try { navigation.navigate(name, which === 'fair_housing' ? { section: 'fair-housing' } : undefined); } catch { /* the screen is registered in the gate stack */ }
  };

  const Box = ({ on, onPress, label, testID, optional }: { on: boolean; onPress: () => void; label: string; testID: string; optional?: boolean }) => (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityLabel={label} {...a11yState({ checked: on })} testID={testID}
      style={[st.row, optional && !on ? st.rowOptional : null, on ? st.rowOn : null]} hitSlop={6}>
      <View style={[st.box, on ? st.boxOn : null]}>
        {on ? <Feather name="check" size={16} color={D3.ink} /> : null}
      </View>
      <Text style={[st.label, FONT_SANS]}>{label}</Text>
    </Pressable>
  );

  const Link = ({ label, onPress }: { label: string; onPress: () => void }) => (
    <Pressable onPress={onPress} accessibilityRole="link" style={st.linkTap}>
      <Text style={[st.link, FONT_SANS]}>{label}</Text>
    </Pressable>
  );

  const continueOff = !agree;

  return (
    <ScrollView
      style={st.screen}
      contentContainerStyle={[
        st.wrap,
        {
          paddingHorizontal: gutter,
          paddingTop: gutter + (Platform.OS === 'web' ? 0 : insets.top),
          paddingBottom: gutter + (Platform.OS === 'web' ? 0 : insets.bottom),
        },
      ]}
      testID="consent-gate"
    >
      {/* Shadow wrapper: carries the iOS shadow / Android elevation and never clips (overflow is left visible). */}
      <View style={st.shadowWrap} testID="consent-card-shadow">
        <View
          style={[
            st.card,
            desktop
              ? { paddingTop: 36, paddingHorizontal: 36, paddingBottom: 20 }
              : narrow
                ? { paddingTop: 24, paddingHorizontal: 16, paddingBottom: 12 }
                : { paddingTop: 28, paddingHorizontal: 20, paddingBottom: 16 },
          ]}
          testID="consent-card"
        >
          <View style={[st.logoWrap, { height: logoHeight, marginBottom: desktop ? 20 : 18 }]}>
            <View style={{ transform: [{ scale: logoScale }] }}>
              <RhomeLogo size="lg" darkBackground={false} />
            </View>
          </View>
          <Text style={[st.title, FONT_DISPLAY, { fontSize: desktop ? 30 : 28, lineHeight: desktop ? 36 : 33.6 }]} accessibilityRole="header">{COPY.title}</Text>
          <Text style={[st.body, FONT_SANS, { fontSize: desktop ? 16 : 15, lineHeight: desktop ? 24 : 22.5 }]}>{COPY.body}</Text>
          <View style={st.links}>
            <Link label="Read the Terms" onPress={() => openDoc('terms')} />
            <Link label="Read the Privacy Policy" onPress={() => openDoc('privacy')} />
            <Link label="Fair Housing Notice" onPress={() => openDoc('fair_housing')} />
          </View>
          <View style={st.checks}>
            <Box on={agree} onPress={() => { onInteraction?.(); setAgree(!agree); setError(''); }} label={COPY.termsLabel} testID="consent-terms" />
            <View testID="consent-pi-learning-group" style={st.optionalGroup}>
              <Text style={[st.optionalHeading, FONT_SANS]}>Optional — not required to continue</Text>
              <Box on={piLearning} onPress={() => { onInteraction?.(); setPiLearning(!piLearning); }} label={LEGACY_CONSENT_PI_LABEL} testID="consent-pi-learning" optional />
            </View>
          </View>
          {error ? <Text style={[st.error, FONT_SANS]} accessibilityRole="alert">{error}</Text> : null}
          <Pressable onPress={submit} disabled={saving || !agree} {...a11yState({ disabled: saving || !agree })} accessibilityRole="button" testID="consent-continue"
            style={[st.btn, continueOff ? st.btnOff : st.btnOn]}>
            {saving ? <ActivityIndicator color={continueOff ? D3.disabledInk : D3.ink} /> : <Text style={[st.btnText, FONT_SANS, continueOff ? st.btnTextOff : null]}>{COPY.continue}</Text>}
          </Pressable>
          <Pressable onPress={() => logout()} accessibilityRole="button" hitSlop={8} style={st.logout}>
            <Text style={[st.logoutText, FONT_SANS]}>Log out</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: D3.canvas },
  wrap: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: D3.canvas },
  shadowWrap: {
    width: '100%',
    maxWidth: 540,
    borderRadius: 16,
    backgroundColor: D3.card,
    ...Platform.select({
      web: { boxShadow: '0 12px 32px rgba(17,17,17,0.08)' } as any,
      ios: { shadowColor: '#111111', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 12 } },
      android: { elevation: 4 },
      default: {},
    }),
  },
  card: { width: '100%', borderRadius: 16, borderWidth: 1, borderColor: D3.hairlineCard, backgroundColor: D3.card },
  logoWrap: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  title: { fontWeight: '800', letterSpacing: -0.6, textAlign: 'center', color: D3.ink },
  body: { textAlign: 'center', color: D3.secondary, marginTop: 8 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 4, rowGap: 0, marginTop: 10 },
  linkTap: { minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  link: { fontSize: 15, fontWeight: '600', textDecorationLine: 'underline', color: D3.deepCoral, textAlign: 'center' },
  checks: { marginTop: 8, gap: 12 },
  row: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: 44,
    paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5, borderColor: D3.hairline, backgroundColor: D3.card,
  },
  rowOptional: { backgroundColor: D3.optionalFill },
  rowOn: { backgroundColor: D3.checkedTint, borderColor: D3.deepCoral },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: D3.uncheckedBox, backgroundColor: D3.card, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  boxOn: { backgroundColor: D3.coral, borderWidth: 1.5, borderColor: D3.deepCoral },
  label: { flex: 1, fontSize: 15, lineHeight: 22.5, color: D3.ink },
  error: { color: D3.error, fontSize: 14, lineHeight: 20, marginTop: 12 },
  optionalGroup: { borderTopWidth: 1, borderTopColor: D3.hairline, paddingTop: 14, marginTop: 2, gap: 8 },
  optionalHeading: { fontSize: 14, fontWeight: '700', color: D3.secondary, letterSpacing: 0.14, paddingLeft: 2 },
  btn: { height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 18 },
  btnOn: { backgroundColor: D3.coral },
  btnOff: { backgroundColor: D3.disabledFill },
  btnText: { color: D3.ink, fontSize: 16, fontWeight: '700' },
  btnTextOff: { color: D3.disabledInk },
  logout: { marginTop: 6, alignSelf: 'center', minHeight: 44, minWidth: 44, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  logoutText: { color: D3.secondary, fontSize: 15, fontWeight: '600' },
});
