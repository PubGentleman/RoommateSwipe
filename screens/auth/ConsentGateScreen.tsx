import { a11yState } from '../../utils/a11y';
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { RhomeLogo } from '../../components/RhomeLogo';
import { isNewTermsConsentAvailable } from '../../services/termsAcceptanceService';
import { isPiProfileCollectionActive } from '../../constants/piProfileStrings';
import LegacyConsentGateScreen from './LegacyConsentGateScreen';
import { CONSENT_COPY as COPY, TERMS_VERSION } from '../../utils/legalConsent';

/**
 * Signup Consent Gate (D3 spec 07-pi-profiles §1).
 * Terms acceptance + required separate Allow / Don't allow choice for xAI Pi summaries.
 * Neither radio card uses coral; both are equal width/height and unselected by default.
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
  selectedFill: '#F2F3F5',
  hairline: '#E4E6EB',
  uncheckedBox: '#6B7280',
  disabledFill: '#E5E7EB',
  disabledInk: '#4B5563',
} as const;

const FONT_DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {};
const FONT_SANS = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};

export default function ConsentGateScreen() {
  const { user } = useAuth();
  const [availableFor, setAvailableFor] = useState<string | null>(null);
  const interacted = useRef(false);
  const userId = user?.id;

  useEffect(() => {
    let alive = true;
    interacted.current = false;
    setAvailableFor(null);
    if (userId && isPiProfileCollectionActive()) {
      isNewTermsConsentAvailable().then((available) => {
        if (alive && available && !interacted.current) setAvailableFor(userId);
      }).catch(() => {});
    }
    return () => { alive = false; };
  }, [userId]);

  if (userId && availableFor === userId && isPiProfileCollectionActive()) return <PiProfileConsentGateScreen />;
  return <LegacyConsentGateScreen key={userId} onInteraction={() => { interacted.current = true; }} />;
}

function PiProfileConsentGateScreen() {
  const { acceptTerms, logout } = useAuth();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [agree, setAgree] = useState(false);
  const [aiChoice, setAiChoice] = useState<'allow' | 'dont_allow' | null>(null);
  const [choiceError, setChoiceError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const desktop = width >= 1024;
  const narrow = width <= 389;
  const gutter = desktop ? 32 : narrow ? 12 : 16;
  const logoHeight = desktop ? 40 : 36;
  const logoScale = logoHeight / 64;

  const submit = async () => {
    if (!agree) { setError(COPY.mustAgree); return; }
    if (aiChoice === null) {
      setChoiceError(true);
      setError('');
      return;
    }
    setSaving(true); setError(''); setChoiceError(false);
    try {
      const allowed = aiChoice === 'allow';
      await acceptTerms(TERMS_VERSION, allowed, allowed);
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
    try { navigation.navigate(name, which === 'fair_housing' ? { section: 'fair-housing' } : undefined); } catch { /* gate stack */ }
  };

  const selectChoice = (val: 'allow' | 'dont_allow') => {
    setAiChoice(val);
    setChoiceError(false);
  };

  const RadioCard = ({ value, label, testID }: { value: 'allow' | 'dont_allow'; label: string; testID: string }) => {
    const selected = aiChoice === value;
    return (
      <Pressable
        onPress={() => selectChoice(value)}
        accessibilityRole="radio"
        accessibilityLabel={label}
        {...a11yState({ checked: selected })}
        testID={testID}
        style={[
          st.radioCard,
          selected ? st.radioCardSelected : null,
          choiceError && !selected ? st.radioCardError : null,
        ]}
      >
        <View style={[st.radioCircle, selected ? st.radioCircleSelected : null]}>
          {selected ? <Feather name="check" size={13} color="#FFFFFF" /> : null}
        </View>
        <Text style={[st.radioLabel, FONT_SANS]} numberOfLines={1}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <View style={[st.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <ScrollView contentContainerStyle={[st.wrap, { paddingHorizontal: gutter, paddingVertical: desktop ? 40 : 24 }]} keyboardShouldPersistTaps="handled">
        <View style={[st.card, { padding: desktop ? 32 : narrow ? 18 : 22 }]}>
          <View style={st.logoWrap}>
            <View style={{ transform: [{ scale: logoScale }], transformOrigin: 'left center' } as any}>
              <RhomeLogo size="lg" />
            </View>
          </View>

          <Text style={[st.title, FONT_DISPLAY, { fontSize: desktop ? 26 : 22 }]}>{COPY.title}</Text>
          <Text style={[st.body, FONT_SANS]}>{COPY.body}</Text>

          <View style={st.links}>
            <Pressable onPress={() => openDoc('terms')} accessibilityRole="link" testID="consent-open-terms" style={st.linkBtn} hitSlop={6}>
              <Text style={[st.linkText, FONT_SANS]}>Read the Terms</Text>
            </Pressable>
            <Pressable onPress={() => openDoc('privacy')} accessibilityRole="link" testID="consent-open-privacy" style={st.linkBtn} hitSlop={6}>
              <Text style={[st.linkText, FONT_SANS]}>Read the Privacy Policy</Text>
            </Pressable>
            <Pressable onPress={() => openDoc('fair_housing')} accessibilityRole="link" testID="consent-open-fair-housing" style={st.linkBtn} hitSlop={6}>
              <Text style={[st.linkText, FONT_SANS]}>Fair Housing Notice</Text>
            </Pressable>
          </View>

          <Pressable
            onPress={() => { setAgree((v) => !v); setError(''); }}
            accessibilityRole="checkbox"
            accessibilityLabel={COPY.termsLabel}
            {...a11yState({ checked: agree })}
            testID="consent-terms-checkbox"
            style={[st.row, agree ? st.rowOn : null]}
            hitSlop={6}
          >
            <View style={[st.box, agree ? st.boxOn : null]}>
              {agree ? <Feather name="check" size={16} color={D3.ink} /> : null}
            </View>
            <Text style={[st.label, FONT_SANS]}>{COPY.termsLabel}</Text>
          </Pressable>

          {/* New xAI summary choice block (Designer spec §1) */}
          <View style={st.xaiDivider} />
          <View testID="consent-xai-choice" accessibilityRole="radiogroup">
            <Text style={[st.xaiTitle, FONT_DISPLAY, { fontSize: desktop ? 22 : 20 }]}>{COPY.piPromptTitle}</Text>
            <Text style={[st.xaiBody, FONT_SANS]}>{COPY.piPromptBody1}</Text>
            <Text style={[st.xaiBody, st.xaiBodySecond, FONT_SANS]}>{COPY.piPromptBody2}</Text>
            <View style={st.radioGrid}>
              <RadioCard value="allow" label={COPY.piAllow} testID="consent-xai-allow" />
              <RadioCard value="dont_allow" label={COPY.piDontAllow} testID="consent-xai-dont-allow" />
            </View>
            {choiceError ? (
              <View style={st.choiceErrorRow} accessibilityRole="alert" testID="consent-xai-error">
                <Feather name="alert-circle" size={16} color={D3.deepCoral} />
                <Text style={[st.choiceErrorText, FONT_SANS]}>{COPY.piChoiceRequired}</Text>
              </View>
            ) : null}
          </View>

          {error ? <Text style={[st.err, FONT_SANS]} accessibilityRole="alert">{error}</Text> : null}

          <Pressable
            onPress={submit}
            disabled={saving || !agree}
            {...a11yState({ disabled: saving || !agree })}
            accessibilityRole="button"
            testID="consent-continue-btn"
            style={[st.btn, !agree || saving ? st.btnDisabled : null]}
          >
            {saving ? <ActivityIndicator color={D3.ink} /> : <Text style={[st.btnText, FONT_SANS, !agree || saving ? st.btnTextDisabled : null]}>{COPY.continue}</Text>}
          </Pressable>

          <Pressable onPress={() => { void logout(); }} accessibilityRole="button" testID="consent-logout-btn" style={st.logoutBtn}>
            <Text style={[st.logoutText, FONT_SANS]}>Log out</Text>
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: D3.canvas },
  wrap: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  card: {
    width: '100%', maxWidth: 540, backgroundColor: D3.card, borderRadius: 16,
    borderWidth: 1, borderColor: D3.hairlineCard,
    shadowColor: '#111111', shadowOpacity: 0.08, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 4,
  },
  logoWrap: { height: 42, justifyContent: 'center', marginBottom: 14, overflow: 'hidden' },
  title: { fontWeight: '800', color: D3.ink, lineHeight: 30, marginBottom: 8 },
  body: { fontSize: 15, lineHeight: 22, color: D3.secondary, marginBottom: 14 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 16 },
  linkBtn: { paddingVertical: 4 },
  linkText: { fontSize: 14, fontWeight: '600', color: D3.ink, textDecorationLine: 'underline' },
  row: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 12,
    borderWidth: 1.5, borderColor: D3.hairline, backgroundColor: D3.card,
  },
  rowOn: { borderColor: D3.coral, backgroundColor: D3.checkedTint },
  box: {
    width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: D3.uncheckedBox,
    alignItems: 'center', justifyContent: 'center', marginTop: 1, backgroundColor: D3.card,
  },
  boxOn: { borderColor: D3.coral, backgroundColor: D3.coral },
  label: { flex: 1, fontSize: 15, lineHeight: 21, color: D3.ink, fontWeight: '500' },
  xaiDivider: { height: 1, backgroundColor: D3.hairline, marginTop: 16, marginBottom: 18 },
  xaiTitle: { fontWeight: '800', color: D3.ink, lineHeight: 27, marginBottom: 10 },
  xaiBody: { fontSize: 15, lineHeight: 22.5, color: D3.ink },
  xaiBodySecond: { marginTop: 10, marginBottom: 14 },
  radioGrid: { flexDirection: 'row', gap: 10 },
  radioCard: {
    flex: 1, minHeight: 56, borderRadius: 14, borderWidth: 2, borderColor: D3.uncheckedBox,
    backgroundColor: D3.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingHorizontal: 10, paddingVertical: 12,
  },
  radioCardSelected: {
    backgroundColor: D3.selectedFill, borderColor: D3.ink, borderWidth: 3,
  },
  radioCardError: { borderColor: D3.deepCoral },
  radioCircle: {
    width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: D3.uncheckedBox,
    alignItems: 'center', justifyContent: 'center', backgroundColor: D3.card,
  },
  radioCircleSelected: { borderColor: D3.ink, backgroundColor: D3.ink },
  radioLabel: { fontSize: 16, fontWeight: '700', color: D3.ink },
  choiceErrorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  choiceErrorText: { fontSize: 14, fontWeight: '600', color: D3.deepCoral, flex: 1 },
  err: { fontSize: 14, fontWeight: '600', color: D3.deepCoral, marginTop: 12 },
  btn: {
    marginTop: 20, minHeight: 50, borderRadius: 12, backgroundColor: D3.coral,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16,
  },
  btnDisabled: { backgroundColor: D3.disabledFill },
  btnText: { fontSize: 16, fontWeight: '700', color: D3.ink },
  btnTextDisabled: { color: D3.disabledInk },
  logoutBtn: { marginTop: 12, alignItems: 'center', paddingVertical: 10 },
  logoutText: { fontSize: 14, fontWeight: '600', color: D3.secondary },
});
