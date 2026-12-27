import { a11yState } from '../../utils/a11y';
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, ScrollView, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '@/hooks/useTheme';
import { RhomeLogo } from '../../components/RhomeLogo';
import { CONSENT_COPY as COPY, TERMS_VERSION } from '../../utils/legalConsent';

/**
 * CTO-60 (Wave 1): required Terms/Privacy consent before the app (native and web). The server records the time and the terms
 * version (draft 181, record_terms_acceptance). The Pi chat-learning box is optional and unchecked by default; it only stores the
 * choice (no code reads chats). Shown by RootNavigator when utils/legalConsent.needsTermsConsent(user) is true.
 */
export default function ConsentGateScreen() {
  const { theme } = useTheme();
  const { acceptTerms, logout } = useAuth();
  const navigation = useNavigation<any>();
  const [agree, setAgree] = useState(false);
  const [piLearning, setPiLearning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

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

  const Box = ({ on, onPress, label, testID }: { on: boolean; onPress: () => void; label: string; testID: string }) => (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityLabel={label} {...a11yState({ checked: on })} testID={testID}
      style={st.row} hitSlop={6}>
      <View style={[st.box, { borderColor: on ? theme.primary : theme.border, backgroundColor: on ? theme.primary : 'transparent' }]}>
        {on ? <Feather name="check" size={16} color="#fff" /> : null}
      </View>
      <Text style={[st.label, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );

  return (
    <ScrollView contentContainerStyle={[st.wrap, { backgroundColor: theme.background }]} testID="consent-gate">
      <View style={[st.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
        <RhomeLogo size="lg" />
        <Text style={[st.title, { color: theme.text }]} accessibilityRole="header">{COPY.title}</Text>
        <Text style={[st.body, { color: theme.textSecondary }]}>{COPY.body}</Text>
        <View style={st.links}>
          <Pressable onPress={() => openDoc('terms')} accessibilityRole="link" hitSlop={8}><Text style={[st.link, { color: theme.primary }]}>Read the Terms</Text></Pressable>
          <Pressable onPress={() => openDoc('privacy')} accessibilityRole="link" hitSlop={8}><Text style={[st.link, { color: theme.primary }]}>Read the Privacy Policy</Text></Pressable>
          <Pressable onPress={() => openDoc('fair_housing')} accessibilityRole="link" hitSlop={8}><Text style={[st.link, { color: theme.primary }]}>Fair Housing Notice</Text></Pressable>
        </View>
        <Box on={agree} onPress={() => { setAgree(!agree); setError(''); }} label={COPY.termsLabel} testID="consent-terms" />
        <View testID="consent-pi-learning-group" style={[st.optionalGroup, { borderColor: theme.border }]}>
          <Text style={[st.optionalHeading, { color: theme.textSecondary }]}>Optional — not required to continue</Text>
          <Box on={piLearning} onPress={() => setPiLearning(!piLearning)} label={COPY.piLabel} testID="consent-pi-learning" />
        </View>
        {error ? <Text style={st.error} accessibilityRole="alert">{error}</Text> : null}
        <Pressable onPress={submit} disabled={saving || !agree} {...a11yState({ disabled: saving || !agree })} accessibilityRole="button" testID="consent-continue"
          style={[st.btn, { backgroundColor: theme.primary, opacity: agree && !saving ? 1 : 0.5 }]}>
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={st.btnText}>{COPY.continue}</Text>}
        </Pressable>
        <Pressable onPress={() => logout()} accessibilityRole="button" hitSlop={8} style={{ marginTop: 14, alignSelf: 'center' }}>
          <Text style={{ color: theme.textMuted, fontSize: 14 }}>Log out</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 480, borderRadius: 20, borderWidth: 1, padding: 24, gap: 14 },
  title: { fontSize: 24, fontWeight: '700', textAlign: 'center' },
  body: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: 10, columnGap: 16 },
  link: { fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: 44 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  label: { flex: 1, fontSize: 15, lineHeight: 21 },
  error: { color: '#DC2626', fontSize: 14 },
  optionalGroup: { borderTopWidth: 1, paddingTop: 12, gap: 8 },
  optionalHeading: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  btn: { height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
