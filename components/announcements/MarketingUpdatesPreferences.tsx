/**
 * CTO-246: "Rhome updates" marketing preferences.
 * Three independent switches: marketing email, marketing push (opt-in, off by default) and
 * marketing texts (opt-in, off by default, needs a mobile number and Legal's consent text).
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Switch, Platform } from 'react-native';
import {
  getMyMarketingPreferencesV2, setMyMarketingPreferences, setMyMarketingPush, setMyMarketingSmsPhone,
} from '../../services/marketingPrefsService';
import { ANNOUNCEMENT_STRINGS as S, SMS_MARKETING_CONSENT_TEXT, SMS_MARKETING_CONSENT_VERSION } from '../../constants/announcementStrings';

export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return '';
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(e164);
  return m ? '(' + m[1] + ') ' + m[2] + '-' + m[3] : e164;
}

export default function MarketingUpdatesPreferences({ source = 'settings' }: { source?: 'settings' | 'signup' }) {
  const [email, setEmail] = useState(true);
  const [push, setPush] = useState(false);
  const [sms, setSms] = useState(false);
  const [phone, setPhone] = useState<string | null>(null);
  const [editingPhone, setEditingPhone] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    const p = await getMyMarketingPreferencesV2();
    if (!p) return;
    setEmail(!!p.email_marketing);
    setPush(!!p.push_marketing);
    setSms(!!p.sms_marketing);
    setPhone(p.sms_phone ?? null);
  };
  useEffect(() => { void load(); }, []);

  const onEmail = async (v: boolean) => { setEmail(v); await setMyMarketingPreferences({ emailMarketing: v }); };
  const onPush = async (v: boolean) => { setPush(v); await setMyMarketingPush(v, source); };
  const onSms = async (v: boolean) => {
    setErr(null); setMsg(null);
    if (v && !phone) { setSms(true); setEditingPhone(true); return; } // ask for the number first; consent saved after Save number
    setSms(v);
    const r: any = await setMyMarketingPreferences({ smsMarketing: v, smsConsentSource: source, smsConsentTextVersion: v ? SMS_MARKETING_CONSENT_VERSION : undefined });
    if (!r.ok) { setSms(!v); if (r.status === 'sms_phone_required') setEditingPhone(true); else setErr(S.errorGeneric); }
  };
  const savePhone = async () => {
    setErr(null);
    const r: any = await setMyMarketingSmsPhone(phoneInput);
    if (!r.ok) { setErr(r.status === 'invalid_phone' ? S.invalidNumber : S.errorGeneric); return; }
    const hadPhone = !!phone;
    setPhone(r.sms_phone ?? null);
    setEditingPhone(false);
    if (hadPhone) {
      // Legal: a changed number clears consent; the person must agree again.
      setSms(false);
      setMsg(r.sms_phone ? S.consentCleared : null);
    } else if (sms && r.sms_phone) {
      // The number is saved; record consent for this number now.
      const c: any = await setMyMarketingPreferences({ smsMarketing: true, smsConsentSource: source, smsConsentTextVersion: SMS_MARKETING_CONSENT_VERSION });
      if (c.ok) setSms(true); else { setSms(false); setErr(S.errorGeneric); }
    } else if (!r.sms_marketing) {
      setSms(false);
    }
  };

  const showPhoneField = sms && (!phone || editingPhone);
  return (
    <View style={st.section} testID="marketing-updates-prefs">
      <Text style={st.heading} accessibilityRole="header">{S.prefsSection}</Text>
      <View style={st.card}>
        <Row label={S.pushToggle} help={S.pushToggleHelp} value={push} onChange={onPush} testID="pref-push-marketing" />
        <View style={st.divider} />
        <Row label={S.smsToggle} value={sms} onChange={onSms} testID="pref-sms-marketing" />
        <Text style={st.consent} testID="sms-consent-text">{SMS_MARKETING_CONSENT_TEXT}</Text>
        {showPhoneField ? (
          <View style={st.phoneBox} testID="sms-phone-field">
            <Text style={st.label}>{S.mobileNumber}</Text>
            <TextInput value={phoneInput} onChangeText={setPhoneInput} placeholder={S.mobilePlaceholder} placeholderTextColor="#8A8F98" keyboardType="phone-pad"
              accessibilityLabel={S.mobileNumber} style={st.input} testID="sms-phone-input" />
            <Text style={st.help}>{S.needNumber}</Text>
            <Pressable onPress={savePhone} accessibilityRole="button" style={st.saveBtn} testID="sms-save-number"><Text style={st.saveText}>{S.saveNumber}</Text></Pressable>
          </View>
        ) : sms && phone ? (
          <View style={st.phoneSaved} testID="sms-phone-saved">
            <Text style={st.help}>{S.textsGoTo} {formatPhone(phone)}.</Text>
            <Pressable onPress={() => { setPhoneInput(''); setEditingPhone(true); setMsg(S.consentCleared); }} accessibilityRole="button" style={st.changeBtn}><Text style={st.changeText}>{S.change}</Text></Pressable>
          </View>
        ) : null}
        {msg ? <Text style={st.help}>{msg}</Text> : null}
        {err ? <Text accessibilityRole="alert" style={st.err}>{err}</Text> : null}
        <View style={st.divider} />
        <Row label={S.emailToggle} help={S.emailToggleHelp} value={email} onChange={onEmail} testID="pref-email-marketing" />
      </View>
    </View>
  );
}

function Row({ label, help, value, onChange, testID }: { label: string; help?: string; value: boolean; onChange: (v: boolean) => void; testID: string }) {
  return (
    <View style={st.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.label}>{label}</Text>
        {help ? <Text style={st.help}>{help}</Text> : null}
      </View>
      <View style={st.switchHit}>
        <Switch value={value} onValueChange={onChange} trackColor={{ false: '#D5D8DD', true: '#FF5A4A' }} thumbColor="#FFFFFF" accessibilityLabel={label} testID={testID} />
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  section: { marginTop: 20, gap: 8, paddingHorizontal: Platform.OS === 'web' ? 0 : 0 },
  heading: { fontSize: 18, fontWeight: '700', color: '#111111' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 16, gap: 10, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  switchHit: { minHeight: 44, justifyContent: 'center' },
  label: { fontSize: 15, fontWeight: '600', color: '#111111' },
  help: { fontSize: 14, lineHeight: 20, color: '#55595E' },
  consent: { fontSize: 14, lineHeight: 20, color: '#55595E', minHeight: 60 },
  divider: { height: 1, backgroundColor: 'rgba(17,17,17,0.08)' },
  phoneBox: { gap: 6, backgroundColor: '#F2F3F5', borderRadius: 12, padding: 12 },
  input: { minHeight: 48, borderWidth: 1, borderColor: 'rgba(17,17,17,0.16)', borderRadius: 12, paddingHorizontal: 14, fontSize: 16, color: '#111111', backgroundColor: '#FFFFFF' },
  saveBtn: { alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 18, borderRadius: 999, backgroundColor: '#FF5A4A', justifyContent: 'center' },
  saveText: { color: '#111111', fontWeight: '700', fontSize: 15 },
  phoneSaved: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  changeBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  changeText: { color: '#C62F28', fontWeight: '700', fontSize: 14 },
  err: { color: '#C62F28', fontSize: 14, fontWeight: '600' },
});
