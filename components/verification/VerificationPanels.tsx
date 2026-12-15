/**
 * Presentational blocks for the phone check and the ID / ID + selfie check (plain react-native, so the same code renders on web and phone).
 * No data fetching here: screens pass state and handlers (see hooks/usePhoneVerification.ts).
 * Nothing renders unless the screen decides the feature is active (constants/verificationFlags.ts).
 */
import React from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { palette, tokens, MIN_TAP } from '../../constants/tokens';
import { PENDING_LEGAL_BANNER, consentIsApproved, type ConsentCopy, type ConsentCopyStatus } from '../../constants/verificationConsent';
import { identityStatusText, type IdentityCheckStatus, type PhoneState } from '../../utils/verificationFlow';
import type { VerificationBadge } from '../../utils/verificationBadges';
import { BADGE_DISCLAIMER } from '../../constants/verification';

const Btn = ({ label, onPress, disabled, kind = 'primary' }: { label: string; onPress: () => void; disabled?: boolean; kind?: 'primary' | 'ghost' }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
    style={[s.btn, kind === 'primary' ? s.btnPrimary : s.btnGhost, disabled ? { opacity: 0.5 } : null]}>
    <Text style={kind === 'primary' ? s.btnPrimaryText : s.btnGhostText}>{label}</Text>
  </Pressable>
);

export function ConsentBlock(p: { copy: ConsentCopy; status: ConsentCopyStatus; accepted: boolean; busy?: boolean; onToggle: () => void; onAgree: () => void; onDecline: () => void }) {
  return (
    <View accessibilityRole="summary" style={s.box}>
      {!consentIsApproved(p.status) ? <Text style={s.pending}>{PENDING_LEGAL_BANNER}</Text> : null}
      <Text style={s.h}>{p.copy.title}</Text>
      {p.copy.bullets.map((b) => (<Text key={b} style={s.p}>{'\u2022 '}{b}</Text>))}
      <Pressable accessibilityRole="checkbox" aria-checked={p.accepted} accessibilityState={{ checked: p.accepted }} accessibilityLabel={p.copy.checkbox} onPress={p.onToggle} style={s.checkRow}>
        <View style={[s.check, p.accepted ? s.checkOn : null]}>{p.accepted ? <Text style={s.checkMark}>{'\u2713'}</Text> : null}</View>
        <Text style={[s.p, { flex: 1, marginTop: 0 }]}>{p.copy.checkbox}</Text>
      </Pressable>
      <View style={s.row}>
        <Btn label={p.copy.decline} kind="ghost" onPress={p.onDecline} />
        <Btn label={p.copy.agree} onPress={p.onAgree} disabled={!p.accepted || !!p.busy} />
      </View>
    </View>
  );
}

export function PhonePanel(p: {
  state: PhoneState; consent: React.ReactNode;
  onPhone: (v: string) => void; onCode: (v: string) => void; onSend: () => void; onCheck: () => void; onEdit: () => void; onRemove: () => void;
}) {
  const { state: st } = p;
  return (
    <View>
      {st.step === 'consent' ? p.consent : null}
      {st.step === 'enter' ? (
        <View>
          <Text style={s.label}>US mobile number</Text>
          <TextInput accessibilityLabel="Phone number" value={st.phone} onChangeText={p.onPhone} placeholder="(212) 555-0123" placeholderTextColor={tokens.textMuted}
            keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" style={s.input} />
          <Btn label={st.busy ? 'Sending\u2026' : 'Send code'} onPress={p.onSend} disabled={st.busy || st.phone.replace(/\D/g, '').length < 10} />
        </View>
      ) : null}
      {st.step === 'code' ? (
        <View>
          <Text style={s.label}>Enter the code we texted you</Text>
          <TextInput accessibilityLabel="Verification code" value={st.code} onChangeText={p.onCode} placeholder="123456" placeholderTextColor={tokens.textMuted}
            keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="sms-otp" style={s.input} />
          <View style={s.row}>
            <Btn label="Use a different number" kind="ghost" onPress={p.onEdit} />
            <Btn label={st.busy ? 'Checking\u2026' : 'Verify'} onPress={p.onCheck} disabled={st.busy || st.code.length < 4} />
          </View>
        </View>
      ) : null}
      {st.step === 'verified' ? (
        <View>
          <Text style={s.ok}>{'\u2713'} Phone verified{st.last4 ? ` (ending ${st.last4})` : ''}</Text>
          <Btn label="Remove this check" kind="ghost" onPress={p.onRemove} />
        </View>
      ) : null}
      {st.message ? <Text accessibilityLiveRegion="polite" style={s.msg}>{st.message}</Text> : null}
    </View>
  );
}

export function IdentityPanel(p: {
  status: IdentityCheckStatus; selfieAvailable: boolean; verified: boolean; selfieMatched: boolean; busy?: boolean; message?: string | null;
  consent?: React.ReactNode; onStartIdOnly: () => void; onStartWithSelfie: () => void;
}) {
  return (
    <View>
      <Text style={s.p}>{p.verified ? (p.selfieMatched ? 'ID verified and selfie matched to your ID.' : 'ID verified.') : identityStatusText(p.status)}</Text>
      {p.consent}
      {!p.verified && !p.consent ? (
        <View style={s.row}>
          <Btn label={p.busy ? 'Opening\u2026' : 'Check my ID'} kind={p.selfieAvailable ? 'ghost' : 'primary'} onPress={p.onStartIdOnly} disabled={!!p.busy} />
          {p.selfieAvailable ? <Btn label="Check my ID and selfie" onPress={p.onStartWithSelfie} disabled={!!p.busy} /> : null}
        </View>
      ) : null}
      {p.verified && p.selfieAvailable && !p.selfieMatched && !p.consent ? <Btn label="Add a selfie match" kind="ghost" onPress={p.onStartWithSelfie} disabled={!!p.busy} /> : null}
      {p.message ? <Text accessibilityLiveRegion="polite" style={s.msg}>{p.message}</Text> : null}
      <Text style={s.small}>{BADGE_DISCLAIMER}</Text>
    </View>
  );
}

export function VerificationChips({ badges }: { badges: VerificationBadge[] }) {
  if (!badges.length) return null;
  return (
    <View style={s.chips}>
      {badges.map((b) => (<View key={b.key} accessible accessibilityLabel={b.a11y} style={s.chip}><Text style={s.chipText}>{b.label}</Text></View>))}
    </View>
  );
}

const s = StyleSheet.create({
  box: { borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, padding: 14, backgroundColor: palette.white },
  pending: { backgroundColor: '#FEF3C7', color: palette.amberText, fontWeight: '700', padding: 8, borderRadius: 8, marginBottom: 10, fontSize: 14 },
  h: { fontSize: 18, fontWeight: '800', color: palette.ink, marginBottom: 6 },
  p: { fontSize: 14, lineHeight: 20, color: palette.ink2, marginTop: 6 },
  small: { fontSize: 14, lineHeight: 20, color: tokens.textMuted, marginTop: 10 },
  label: { fontSize: 14, fontWeight: '700', color: palette.ink2, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: palette.ink, marginBottom: 10, minHeight: MIN_TAP },
  row: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  btn: { minHeight: MIN_TAP, paddingHorizontal: 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: tokens.primaryStrong },
  btnPrimaryText: { color: tokens.onPrimaryStrong, fontWeight: '700', fontSize: 15 },
  btnGhost: { borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: palette.white },
  btnGhostText: { color: palette.ink, fontWeight: '700', fontSize: 15 },
  checkRow: { flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 12, minHeight: MIN_TAP },
  check: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: palette.ink2, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: tokens.primaryStrong, borderColor: tokens.primaryStrong },
  checkMark: { color: palette.white, fontWeight: '800' },
  ok: { color: tokens.successText, fontWeight: '800', fontSize: 15, marginBottom: 6 },
  msg: { color: palette.ink2, fontSize: 14, marginTop: 10 },
  chips: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  chip: { backgroundColor: '#E2E8F0', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  chipText: { color: palette.ink, fontSize: 14, fontWeight: '600' },
});
