import { a11yState } from '../../utils/a11y';
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { RhomeLogo } from '../../components/RhomeLogo';
import { CONSENT_COPY as COPY, TERMS_VERSION } from '../../utils/legalConsent';
import { D3B2, FONT_DISPLAY, FONT_SANS } from '../../components/d3/batch2Tokens';

/**
 * Batch 2 D3 Redesign of "Before you start" Consent Gate (A08).
 *
 * HARD LOGIC RULES:
 * - Calls ONLY the existing 2-parameter acceptTerms(TERMS_VERSION, xaiChoice === 'allow')
 *   which invokes record_terms_acceptance(p_version, p_pi_learning).
 * - Does NOT write any Pi profile data or call any new Pi RPC before the Jan 13, 2027 GO.
 * - Fallback in AuthContext only runs on PGRST202/42883; any other error shows a retry message
 *   and never records acceptance or allows a skip.
 * - Neutral equal radio cards (Allow / Don't allow) with zero coral on either card.
 */
type XaiChoice = 'none' | 'allow' | 'dont';

export default function ConsentGateScreen() {
  const { acceptTerms, logout } = useAuth();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [agree, setAgree] = useState(false);
  const [xaiChoice, setXaiChoice] = useState<XaiChoice>('none');
  const [xaiError, setXaiError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const desktop = width >= 1024;
  const compact = width <= 340;
  const gutter = desktop ? 32 : compact ? 12 : 16;
  const logoHeight = desktop ? 40 : 36;
  const logoScale = logoHeight / 64;

  const submit = async () => {
    if (!agree) { setError(COPY.mustAgree); return; }
    if (xaiChoice === 'none') {
      setXaiError(true);
      setError('');
      return;
    }
    setSaving(true);
    setError('');
    setXaiError(false);
    try {
      await acceptTerms(TERMS_VERSION, xaiChoice === 'allow');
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
    try {
      navigation.navigate(name, which === 'fair_housing' ? { section: 'fair-housing' } : undefined);
    } catch { /* registered in gate stack */ }
  };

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
      <View style={st.shadowWrap} testID="consent-card-shadow">
        <View
          style={[
            st.card,
            desktop
              ? { paddingTop: 32, paddingHorizontal: 32, paddingBottom: 22 }
              : compact
                ? { paddingTop: 20, paddingHorizontal: 14, paddingBottom: 14 }
                : { paddingTop: 26, paddingHorizontal: 22, paddingBottom: 18 },
          ]}
          testID="consent-card"
        >
          <View style={[st.logoWrap, { height: logoHeight }]}>
            <View style={{ transform: [{ scale: logoScale }] }}>
              <RhomeLogo size="lg" darkBackground={false} />
            </View>
          </View>

          <View style={{ gap: 8 }}>
            <Text style={[st.title, FONT_DISPLAY]} accessibilityRole="header">{COPY.title}</Text>
            <Text style={[st.body, FONT_SANS]}>{COPY.body}</Text>
            <View style={st.links}>
              <Pressable onPress={() => openDoc('terms')} accessibilityRole="link" style={st.linkTap}>
                <Text style={[st.link, FONT_SANS]}>Read the Terms</Text>
              </Pressable>
              <Pressable onPress={() => openDoc('privacy')} accessibilityRole="link" style={st.linkTap}>
                <Text style={[st.link, FONT_SANS]}>Read the Privacy Policy</Text>
              </Pressable>
              <Pressable onPress={() => openDoc('fair_housing')} accessibilityRole="link" style={st.linkTap}>
                <Text style={[st.link, FONT_SANS]}>Fair Housing Notice</Text>
              </Pressable>
            </View>
          </View>

          <Pressable
            onPress={() => { setAgree(!agree); setError(''); }}
            accessibilityRole="checkbox"
            accessibilityLabel={COPY.termsLabel}
            {...a11yState({ checked: agree })}
            testID="consent-terms"
            style={[st.chkRow, agree ? st.chkRowOn : null]}
            hitSlop={4}
          >
            <View style={[st.chkBox, agree ? st.chkBoxOn : null]}>
              {agree ? <Feather name="check" size={15} color={D3B2.ink} /> : null}
            </View>
            <Text style={[st.chkLabel, FONT_SANS]}>{COPY.termsLabel}</Text>
          </Pressable>

          <View style={st.xaiSection} testID="consent-xai-group">
            <Text style={[st.xaiHeading, FONT_DISPLAY]}>Let Pi use AI to summarize your preferences?</Text>
            <Text style={[st.xaiBody, FONT_SANS]}>
              If you allow this, Rhome may send your profile answers and activity summary to our AI provider (xAI) so Pi can give more relevant NYC roommate and listing suggestions.
            </Text>
            <Text style={[st.xaiBody, FONT_SANS]}>
              This is separate from agreeing to the Terms. You can change your choice any time in Settings.
            </Text>

            <View
              style={st.xaiGrid}
              accessibilityRole="radiogroup"
              accessibilityLabel="AI preference summary"
              testID="consent-xai-radiogroup"
            >
              <Pressable
                onPress={() => { setXaiChoice('allow'); setXaiError(false); }}
                accessibilityRole="radio"
                accessibilityState={{ checked: xaiChoice === 'allow', selected: xaiChoice === 'allow' }}
                testID="consent-xai-allow"
                style={[
                  st.xaiCard,
                  compact ? st.xaiCardCompact : null,
                  xaiChoice === 'allow' ? st.xaiCardSel : null,
                  xaiError ? st.xaiCardErr : null,
                ]}
              >
                <View style={[st.xaiRad, xaiChoice === 'allow' ? st.xaiRadSel : null]}>
                  {xaiChoice === 'allow' ? <Feather name="check" size={13} color="#FFFFFF" /> : null}
                </View>
                <Text style={[st.xaiLabel, FONT_SANS, compact ? { fontSize: 15 } : null]} numberOfLines={1}>
                  Allow
                </Text>
              </Pressable>

              <Pressable
                onPress={() => { setXaiChoice('dont'); setXaiError(false); }}
                accessibilityRole="radio"
                accessibilityState={{ checked: xaiChoice === 'dont', selected: xaiChoice === 'dont' }}
                testID="consent-xai-dont"
                style={[
                  st.xaiCard,
                  compact ? st.xaiCardCompact : null,
                  xaiChoice === 'dont' ? st.xaiCardSel : null,
                  xaiError ? st.xaiCardErr : null,
                ]}
              >
                <View style={[st.xaiRad, xaiChoice === 'dont' ? st.xaiRadSel : null]}>
                  {xaiChoice === 'dont' ? <Feather name="check" size={13} color="#FFFFFF" /> : null}
                </View>
                <Text style={[st.xaiLabel, FONT_SANS, compact ? { fontSize: 15 } : null]} numberOfLines={1}>
                  Don&apos;t allow
                </Text>
              </Pressable>
            </View>

            {xaiError ? (
              <View style={st.xaiErrLine} accessibilityRole="alert" testID="consent-xai-error">
                <Text style={[st.xaiErrText, FONT_SANS]}>!</Text>
                <Text style={[st.xaiErrText, FONT_SANS]}>Choose Allow or Don&apos;t allow to continue.</Text>
              </View>
            ) : null}
          </View>

          {error ? (
            <Text style={[st.error, FONT_SANS]} accessibilityRole="alert" testID="consent-submit-error">
              {error}
            </Text>
          ) : null}

          <Pressable
            onPress={submit}
            disabled={saving || !agree}
            {...a11yState({ disabled: saving || !agree })}
            accessibilityRole="button"
            testID="consent-continue"
            style={[st.btn, continueOff ? st.btnOff : st.btnOn]}
          >
            {saving ? (
              <ActivityIndicator color={continueOff ? D3B2.disabledInk : D3B2.ink} />
            ) : (
              <Text style={[st.btnText, FONT_SANS, continueOff ? st.btnTextOff : null]}>{COPY.continue}</Text>
            )}
          </Pressable>

          <Pressable onPress={() => logout()} accessibilityRole="button" hitSlop={8} style={st.logout} testID="consent-logout">
            <Text style={[st.logoutText, FONT_SANS]}>Log out</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: D3B2.canvas },
  wrap: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: D3B2.canvas },
  shadowWrap: {
    width: '100%',
    maxWidth: 540,
    borderRadius: 16,
    backgroundColor: D3B2.surface,
    ...Platform.select({
      web: { boxShadow: '0 4px 16px rgba(17,17,17,0.06)' } as any,
      ios: { shadowColor: '#111111', shadowOpacity: 0.08, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
      android: { elevation: 4 },
      default: {},
    }),
  },
  card: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: D3B2.line,
    backgroundColor: D3B2.surface,
    gap: 16,
  },
  logoWrap: { alignSelf: 'flex-start', alignItems: 'flex-start', justifyContent: 'center' },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5, lineHeight: 31, color: D3B2.ink },
  body: { fontSize: 15, lineHeight: 22.5, color: D3B2.ink },
  links: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14, rowGap: 2, paddingTop: 2 },
  linkTap: { minHeight: 44, justifyContent: 'center' },
  link: { fontSize: 14, fontWeight: '600', textDecorationLine: 'underline', color: D3B2.link },
  chkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    minHeight: 48,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: D3B2.hairline,
    backgroundColor: D3B2.surface,
  },
  chkRowOn: { backgroundColor: D3B2.checkedTint, borderColor: D3B2.ink },
  chkBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: D3B2.uncheckedBox,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  chkBoxOn: { backgroundColor: D3B2.coral, borderColor: D3B2.coral },
  chkLabel: { flex: 1, fontSize: 15, fontWeight: '600', lineHeight: 22, color: D3B2.ink },
  xaiSection: { borderTopWidth: 1, borderTopColor: D3B2.hairline, paddingTop: 18, gap: 12 },
  xaiHeading: { fontSize: 20, fontWeight: '800', lineHeight: 25.6, letterSpacing: -0.4, color: D3B2.ink },
  xaiBody: { fontSize: 15, lineHeight: 22.5, color: D3B2.ink },
  xaiGrid: { flexDirection: 'row', gap: 10 },
  xaiCard: {
    flex: 1,
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: D3B2.uncheckedBox,
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  xaiCardCompact: { paddingHorizontal: 4, gap: 6 },
  xaiCardSel: {
    backgroundColor: D3B2.canvas,
    borderColor: D3B2.ink,
    ...Platform.select({
      web: { boxShadow: 'inset 0 0 0 1px #111111' } as any,
      default: {},
    }),
  },
  xaiCardErr: { borderColor: D3B2.link },
  xaiRad: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: D3B2.uncheckedBox,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  xaiRadSel: { backgroundColor: D3B2.ink, borderColor: D3B2.ink },
  xaiLabel: { fontSize: 16, fontWeight: '700', color: D3B2.ink, flexShrink: 1 },
  xaiErrLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  xaiErrText: { fontSize: 14, fontWeight: '600', color: D3B2.link },
  error: { color: D3B2.link, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  btn: { height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnOn: { backgroundColor: D3B2.coral },
  btnOff: { backgroundColor: D3B2.disabledFill },
  btnText: { color: D3B2.ink, fontSize: 16, fontWeight: '700' },
  btnTextOff: { color: D3B2.disabledInk },
  logout: { alignSelf: 'center', minHeight: 44, minWidth: 44, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  logoutText: { color: D3B2.link, fontSize: 15, fontWeight: '600' },
});
