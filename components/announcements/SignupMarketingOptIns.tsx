/**
 * CTO-246: optional "Rhome updates" choices on the sign-up form (before the account exists).
 * Both are off by default and never required. Choices are kept on the device and applied to the
 * new account the first time it is signed in (see applyPendingSignupMarketingChoices).
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Switch } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fetchAnnouncementSmsEnabled, useAnnouncementSmsEnabled } from '../../services/announcementSmsFlag';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ANNOUNCEMENT_STRINGS as S, SMS_MARKETING_CONSENT_TEXT } from '../../constants/announcementStrings';

export const PENDING_SIGNUP_MARKETING_KEY = 'rhome.pendingSignupMarketing.v1';

export interface PendingSignupMarketing { push: boolean; sms: boolean; phone: string }

/** Digits of a US mobile number (10), or null if it isn't one. */
export function usPhoneDigits(v: string): string | null {
  const d = (v || '').replace(/\D/g, '');
  const n = d.length === 11 && d[0] === '1' ? d.slice(1) : d;
  return n.length === 10 ? n : null;
}

let current: PendingSignupMarketing = { push: false, sms: false, phone: '' };

/** Error to show on the sign-up form when texts are chosen without a valid mobile number. */
export function signupSmsPhoneProblem(): string | null {
  return current.sms && !usPhoneDigits(current.phone) ? S.smsPhoneRequired : null;
}

async function store(p: PendingSignupMarketing) {
  try {
    if (!p.push && !p.sms) await AsyncStorage.removeItem(PENDING_SIGNUP_MARKETING_KEY);
    else await AsyncStorage.setItem(PENDING_SIGNUP_MARKETING_KEY, JSON.stringify(p));
  } catch { /* storage unavailable: choices simply aren't kept */ }
}

export default function SignupMarketingOptIns() {
  const [p, setP] = useState<PendingSignupMarketing>({ push: false, sms: false, phone: '' });
  const [touched, setTouched] = useState(false);
  const smsEnabled = useAnnouncementSmsEnabled();
  const update = (n: Partial<PendingSignupMarketing>) => setP((x) => {
    const y = { ...x, ...n };
    if (!smsEnabled) { y.sms = false; y.phone = ''; }
    current = y; void store(y); return y;
  });
  useEffect(() => {
    if (!smsEnabled && (current.sms || current.phone)) {
      current = { ...current, sms: false, phone: '' };
      setP(current);
      void store(current);
    }
    if (!smsEnabled) {
      void AsyncStorage.getItem(PENDING_SIGNUP_MARKETING_KEY).then((raw) => {
        if (!raw) return;
        try {
          const saved = JSON.parse(raw) as PendingSignupMarketing;
          if (saved.sms || saved.phone) return store({ ...saved, sms: false, phone: '' });
        } catch { /* ignore malformed saved choice */ }
      }).catch(() => {});
    }
  }, [smsEnabled]);
  const phoneBad = p.sms && !usPhoneDigits(p.phone);
  return (
    <View style={st.box} testID="signup-marketing-optins">
      <Text style={st.heading}>{S.prefsSection} <Text style={st.optional}>({S.optional})</Text></Text>
      <View style={st.row}>
        <Text style={st.label}>{S.pushToggle}</Text>
        <View style={st.hit}><Switch value={p.push} onValueChange={(v) => update({ push: v })} trackColor={{ false: '#D1D5DB', true: '#111111' }} thumbColor="#FFFFFF" ios_backgroundColor="#D1D5DB" {...({ activeThumbColor: '#FFFFFF' } as any)} accessibilityLabel={S.pushToggle} testID="signup-push-marketing" /></View>
      </View>
      {smsEnabled ? (<>
      <Pressable onPress={() => update({ sms: !p.sms })} accessibilityRole="checkbox" accessibilityState={{ checked: p.sms }} aria-checked={p.sms} accessibilityLabel={SMS_MARKETING_CONSENT_TEXT} style={st.checkRow} testID="signup-sms-marketing">
        <View style={[st.check, p.sms && st.checkOn]}>{p.sms ? <Ionicons name="checkmark" size={18} color="#FFFFFF" /> : null}</View>
        <Text style={st.consent}>{SMS_MARKETING_CONSENT_TEXT}</Text>
      </Pressable>
      {p.sms ? (
        <View style={st.phoneBox} testID="signup-sms-phone-field">
          <Text style={st.phoneLabel} testID="signup-sms-phone-label">{S.mobileNumber} ({S.required})</Text>
          <TextInput value={p.phone} onChangeText={(v) => update({ phone: v })} onBlur={() => setTouched(true)} placeholder={S.mobilePlaceholder} placeholderTextColor="#8A8F98" keyboardType="phone-pad" accessibilityLabel={S.mobileNumber + ' (' + S.required + ')'} style={[st.input, touched && phoneBad && st.inputBad]} testID="signup-sms-phone" />
          {touched && phoneBad ? <Text style={st.err} testID="signup-sms-phone-error">{S.smsPhoneRequired}</Text> : <Text style={st.help}>{S.needNumber}</Text>}
        </View>
      ) : null}
      </>) : null}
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
  consent: { flex: 1, flexShrink: 1, fontSize: 14, lineHeight: 20, color: '#55595E' },
  phoneBox: { width: '100%', alignSelf: 'stretch', gap: 6, marginTop: 4, flexShrink: 0 },
  phoneLabel: { alignSelf: 'stretch', fontSize: 16, lineHeight: 22, fontWeight: '600', color: '#111111' },
  help: { fontSize: 14, color: '#55595E' },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, minHeight: 44, paddingVertical: 4 },
  check: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: '#8A8F98', alignItems: 'center', justifyContent: 'center', marginTop: 0 },
  checkOn: { backgroundColor: '#FF5A4A', borderColor: '#FF5A4A' },
  req: { fontWeight: '500', color: '#55595E' },
  err: { fontSize: 14, color: '#C62F28' },
  inputBad: { borderColor: '#C62F28' },
  input: { minHeight: 48, borderWidth: 1, borderColor: 'rgba(17,17,17,0.16)', borderRadius: 12, paddingHorizontal: 14, fontSize: 16, color: '#111111', backgroundColor: '#FFFFFF' },
});

/** Applies sign-up choices once the new account is signed in. SMS is only turned on with a saved number. */
export async function applyPendingSignupMarketingChoices(): Promise<void> {
  let raw: string | null = null;
  try { raw = await AsyncStorage.getItem(PENDING_SIGNUP_MARKETING_KEY); } catch { return; }
  if (!raw) return;
  let p: PendingSignupMarketing;
  try { p = JSON.parse(raw); } catch { try { await AsyncStorage.removeItem(PENDING_SIGNUP_MARKETING_KEY); } catch { /* ignore */ } return; }
  const svc = await import('../../services/marketingPrefsService');
  const { SMS_MARKETING_CONSENT_VERSION } = await import('../../constants/announcementStrings');
  let keep = false;
  if (p.sms && !(await fetchAnnouncementSmsEnabled())) {
    // SMS consent must not be collected while the public flag is off.
    p = { ...p, sms: false, phone: '' };
  }
  if (p.push) { const r: any = await svc.setMyMarketingPush(true, 'signup'); if (r && r.ok === false) keep = true; }
  if (p.sms) {
    // Never drop the choice silently: if the number is missing or a save fails, keep it on the device
    // so Settings can ask for the number and record the consent.
    if (!usPhoneDigits(p.phone)) keep = true;
    else {
      const r: any = await svc.setMyMarketingSmsPhone(p.phone.trim());
      if (r?.ok && r.sms_phone) {
        const c: any = await svc.setMyMarketingPreferences({ smsMarketing: true, smsConsentSource: 'signup', smsConsentTextVersion: SMS_MARKETING_CONSENT_VERSION });
        if (!c?.ok) keep = true;
      } else keep = true;
    }
  }
  if (!keep) { try { await AsyncStorage.removeItem(PENDING_SIGNUP_MARKETING_KEY); } catch { /* ignore */ } }
}
