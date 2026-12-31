/**
 * Optional "Rhome updates" choices on the sign-up form (before the account exists).
 * Both are off by default and never required.
 *
 * SMS consent block is behind SMS_CONSENT_SIGNUP_ENABLED (default OFF) AND the server
 * announcement_sms_enabled flag so the [LEGAL PLACEHOLDER] wording never ships live.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { fetchAnnouncementSmsEnabled, useAnnouncementSmsEnabled } from '../../services/announcementSmsFlag';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ANNOUNCEMENT_STRINGS as S } from '../../constants/announcementStrings';
import { SMS_CONSENT_LEGAL_PLACEHOLDER, SMS_CONSENT_SIGNUP_ENABLED } from '../../constants/smsConsentFlag';
import { D3B2, D3Switch, FONT_SANS } from '../d3/batch2Tokens';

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
  return current.sms && !usPhoneDigits(current.phone)
    ? 'Enter a 10-digit US mobile number for text updates.'
    : null;
}

async function store(p: PendingSignupMarketing) {
  try {
    if (!p.push && !p.sms) await AsyncStorage.removeItem(PENDING_SIGNUP_MARKETING_KEY);
    else await AsyncStorage.setItem(PENDING_SIGNUP_MARKETING_KEY, JSON.stringify(p));
  } catch { /* storage unavailable */ }
}

export default function SignupMarketingOptIns({ forceShowSms }: { forceShowSms?: boolean } = {}) {
  const [p, setP] = useState<PendingSignupMarketing>({ push: false, sms: false, phone: '' });
  const [touched, setTouched] = useState(false);
  const serverSmsEnabled = useAnnouncementSmsEnabled();
  const smsEnabled = forceShowSms ? true : (SMS_CONSENT_SIGNUP_ENABLED && serverSmsEnabled);

  const update = (n: Partial<PendingSignupMarketing>) => setP((x) => {
    const y = { ...x, ...n };
    if (!smsEnabled) { y.sms = false; y.phone = ''; }
    current = y;
    void store(y);
    return y;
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
    <View style={st.wrap} testID="signup-marketing-optins">
      <View style={st.pushRow}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[st.pushLabel, FONT_SANS]}>Send me Rhome updates and offers as notifications</Text>
          <Text style={[st.sub, FONT_SANS]}>Optional · Off by default</Text>
        </View>
        <D3Switch
          value={p.push}
          onValueChange={(v) => update({ push: v })}
          accessibilityLabel="Send me Rhome updates and offers as notifications"
          testID="signup-push-marketing"
        />
      </View>

      {smsEnabled ? (
        <View style={{ gap: 10 }}>
          <Pressable
            onPress={() => update({ sms: !p.sms })}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: p.sms }}
            aria-checked={p.sms}
            accessibilityLabel="Text me Rhome updates (optional)"
            style={[st.chkRow, p.sms ? st.chkRowOn : null]}
            testID="signup-sms-marketing"
          >
            <View style={[st.chkBox, p.sms ? st.chkBoxOn : null]}>
              {p.sms ? <Feather name="check" size={14} color={D3B2.ink} /> : null}
            </View>
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={[st.chkTitle, FONT_SANS]}>Text me Rhome updates (optional)</Text>
              <View style={st.legalPh} testID="signup-sms-legal-placeholder">
                <Text style={[st.legalPhText, FONT_SANS]}>{SMS_CONSENT_LEGAL_PLACEHOLDER}</Text>
              </View>
            </View>
          </Pressable>

          {p.sms ? (
            <View style={st.phoneBox} testID="signup-sms-phone-field">
              <Text style={[st.phoneLabel, FONT_SANS]} testID="signup-sms-phone-label">
                Mobile number *
              </Text>
              <TextInput
                value={p.phone}
                onChangeText={(v) => update({ phone: v })}
                onBlur={() => setTouched(true)}
                placeholder="(212) 555-0199"
                placeholderTextColor={D3B2.ink2}
                keyboardType="phone-pad"
                autoComplete="tel"
                accessibilityLabel="Mobile number (required)"
                style={[st.input, FONT_SANS, touched && phoneBad ? st.inputBad : null]}
                testID="signup-sms-phone"
              />
              {touched && phoneBad ? (
                <Text style={[st.err, FONT_SANS]} accessibilityRole="alert" testID="signup-sms-phone-error">
                  Enter a 10-digit US mobile number for text updates.
                </Text>
              ) : (
                <Text style={[st.sub, FONT_SANS]}>US 10-digit mobile number required for SMS updates.</Text>
              )}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { borderTopWidth: 1, borderTopColor: D3B2.line, paddingTop: 14, gap: 12 },
  pushRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44 },
  pushLabel: { fontSize: 14, fontWeight: '600', color: D3B2.ink, lineHeight: 20 },
  sub: { fontSize: 14, color: D3B2.ink2, lineHeight: 20 },
  chkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: D3B2.hairline,
    backgroundColor: D3B2.surface,
  },
  chkRowOn: { borderColor: D3B2.ink, backgroundColor: D3B2.checkedTint },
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
  chkTitle: { fontSize: 14, fontWeight: '600', color: D3B2.ink },
  legalPh: {
    backgroundColor: D3B2.placeholderBg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: D3B2.placeholderBorder,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  legalPhText: { fontSize: 14, color: D3B2.ink2, lineHeight: 20 },
  phoneBox: { gap: 6, marginTop: 2 },
  phoneLabel: { fontSize: 14, fontWeight: '600', color: D3B2.ink },
  err: { fontSize: 14, fontWeight: '600', color: D3B2.link },
  inputBad: { borderColor: D3B2.link, borderWidth: 1.5 },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: D3B2.lineInput,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 16,
    color: D3B2.ink,
    backgroundColor: D3B2.surface,
  },
});

/** Applies sign-up choices once the new account is signed in. SMS is only turned on with a saved number and active flag. */
export async function applyPendingSignupMarketingChoices(): Promise<void> {
  let raw: string | null = null;
  try { raw = await AsyncStorage.getItem(PENDING_SIGNUP_MARKETING_KEY); } catch { return; }
  if (!raw) return;
  let p: PendingSignupMarketing;
  try { p = JSON.parse(raw); } catch { try { await AsyncStorage.removeItem(PENDING_SIGNUP_MARKETING_KEY); } catch { /* ignore */ } return; }
  const svc = await import('../../services/marketingPrefsService');
  const { SMS_MARKETING_CONSENT_VERSION } = await import('../../constants/announcementStrings');
  let keep = false;
  if (p.sms && (!SMS_CONSENT_SIGNUP_ENABLED || !(await fetchAnnouncementSmsEnabled()))) {
    p = { ...p, sms: false, phone: '' };
  }
  if (p.push) {
    const r: any = await svc.setMyMarketingPush(true, 'signup');
    if (r && r.ok === false) keep = true;
  }
  if (p.sms) {
    if (!usPhoneDigits(p.phone)) keep = true;
    else {
      const r: any = await svc.setMyMarketingSmsPhone(p.phone.trim());
      if (r?.ok && r.sms_phone) {
        const c: any = await svc.setMyMarketingPreferences({
          smsMarketing: true,
          smsConsentSource: 'signup',
          smsConsentTextVersion: SMS_MARKETING_CONSENT_VERSION,
        });
        if (!c?.ok) keep = true;
      } else keep = true;
    }
  }
  if (!keep) {
    try { await AsyncStorage.removeItem(PENDING_SIGNUP_MARKETING_KEY); } catch { /* ignore */ }
  }
}
