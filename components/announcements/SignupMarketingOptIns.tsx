/**
 * CTO-246: optional "Rhome updates" choices on the sign-up form (before the account exists).
 * Both are off by default and never required. Choices are kept on the device and applied to the
 * new account the first time it is signed in (see applyPendingSignupMarketingChoices).
 */
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Switch } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ANNOUNCEMENT_STRINGS as S, SMS_MARKETING_CONSENT_TEXT } from '../../constants/announcementStrings';

export const PENDING_SIGNUP_MARKETING_KEY = 'rhome.pendingSignupMarketing.v1';

export interface PendingSignupMarketing { push: boolean; sms: boolean; phone: string }

async function store(p: PendingSignupMarketing) {
  try {
    if (!p.push && !p.sms) await AsyncStorage.removeItem(PENDING_SIGNUP_MARKETING_KEY);
    else await AsyncStorage.setItem(PENDING_SIGNUP_MARKETING_KEY, JSON.stringify(p));
  } catch { /* storage unavailable: choices simply aren't kept */ }
}

export default function SignupMarketingOptIns() {
  const [p, setP] = useState<PendingSignupMarketing>({ push: false, sms: false, phone: '' });
  const update = (n: Partial<PendingSignupMarketing>) => setP((x) => { const y = { ...x, ...n }; void store(y); return y; });
  return (
    <View style={st.box} testID="signup-marketing-optins">
      <Text style={st.heading}>{S.prefsSection} <Text style={st.optional}>({S.optional})</Text></Text>
      <View style={st.row}>
        <Text style={st.label}>{S.pushToggle}</Text>
        <View style={st.hit}><Switch value={p.push} onValueChange={(v) => update({ push: v })} trackColor={{ false: '#D5D8DD', true: '#FF5A4A' }} thumbColor="#FFFFFF" accessibilityLabel={S.pushToggle} testID="signup-push-marketing" /></View>
      </View>
      <View style={st.row}>
        <Text style={st.label}>{S.smsToggle}</Text>
        <View style={st.hit}><Switch value={p.sms} onValueChange={(v) => update({ sms: v })} trackColor={{ false: '#D5D8DD', true: '#FF5A4A' }} thumbColor="#FFFFFF" accessibilityLabel={S.smsToggle} testID="signup-sms-marketing" /></View>
      </View>
      <Text style={st.consent}>{SMS_MARKETING_CONSENT_TEXT}</Text>
      {p.sms ? (
        <View style={{ gap: 6 }}>
          <Text style={st.label}>{S.mobileNumber}</Text>
          <TextInput value={p.phone} onChangeText={(v) => update({ phone: v })} placeholder={S.mobilePlaceholder} placeholderTextColor="#8A8F98" keyboardType="phone-pad" accessibilityLabel={S.mobileNumber} style={st.input} testID="signup-sms-phone" />
          <Text style={st.help}>{S.needNumber}</Text>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  box: { marginTop: 16, gap: 8, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)' },
  heading: { fontSize: 15, fontWeight: '700', color: '#111111' },
  optional: { fontWeight: '500', color: '#55595E' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  hit: { minHeight: 44, justifyContent: 'center' },
  label: { flex: 1, fontSize: 15, fontWeight: '600', color: '#111111' },
  consent: { fontSize: 14, lineHeight: 20, color: '#55595E', minHeight: 60 },
  help: { fontSize: 14, color: '#55595E' },
  input: { minHeight: 48, borderWidth: 1, borderColor: 'rgba(17,17,17,0.16)', borderRadius: 12, paddingHorizontal: 14, fontSize: 16, color: '#111111', backgroundColor: '#FFFFFF' },
});

/** Applies sign-up choices once the new account is signed in. SMS is only turned on with a saved number. */
export async function applyPendingSignupMarketingChoices(): Promise<void> {
  let raw: string | null = null;
  try { raw = await AsyncStorage.getItem(PENDING_SIGNUP_MARKETING_KEY); } catch { return; }
  if (!raw) return;
  try { await AsyncStorage.removeItem(PENDING_SIGNUP_MARKETING_KEY); } catch { /* ignore */ }
  let p: PendingSignupMarketing;
  try { p = JSON.parse(raw); } catch { return; }
  const svc = await import('../../services/marketingPrefsService');
  const { SMS_MARKETING_CONSENT_VERSION } = await import('../../constants/announcementStrings');
  if (p.push) await svc.setMyMarketingPush(true, 'signup');
  if (p.sms && p.phone && p.phone.trim()) {
    const r: any = await svc.setMyMarketingSmsPhone(p.phone.trim());
    if (r?.ok && r.sms_phone) await svc.setMyMarketingPreferences({ smsMarketing: true, smsConsentSource: 'signup', smsConsentTextVersion: SMS_MARKETING_CONSENT_VERSION });
  }
}
