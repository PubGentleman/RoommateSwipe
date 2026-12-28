import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ActivityIndicator, ScrollView, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { Feather } from '../../components/VectorIcons';
import { AUTH_D3 as D, AUTH_TAP, AUTH_INPUT_H, AUTH_BTN_H, AUTH_FONT_DISPLAY, AUTH_FONT_BODY, AUTH_CARD_SHADOW } from '../../theme/authD3';
import { DatePickerModal } from '../../components/DatePickerModal';
import { RhomeLogo } from '../../components/RhomeLogo';
import { BIRTHDAY_GATE_COPY as COPY } from '../../constants/birthdayGateCopy';
import { palette, tokens, readableOn } from '../../constants/tokens';
import { isAccountPaused, isUnderAgeRestricted } from '../../utils/onboardingGate';
import { ageOn, birthdayProblem, latestAdultBirthday, MIN_SIGNUP_AGE } from '../../utils/signupValidation';
import { formatDate } from '../../utils/dateUtils';
import { submitMyBirthday } from '../../services/accountSetupService';
import { birthdayForLocalState } from '../../utils/birthdayGateResult';
import { fetchMyUserRow } from '../../lib/publicColumns';

/**
 * Shown once to any signed-in account with no birthday (utils/onboardingGate.needsBirthday), instead of the app.
 * Under 18 ends in the paused state only: the server (submit_my_birthday, draft 15) flags the account (account_restricted,
 * reason under_18) and stores no date. Nothing is deleted. There is no retry after an under-18 result: the paused screen has no
 * date field, and the server answers 'under_18' to every later attempt. Copy: constants/birthdayGateCopy.ts. Colors: constants/tokens.ts.
 */
export default function BirthdayGateScreen() {
  const insets = useSafeAreaInsets();
  const { user, applyServerBirthday, logout } = useAuth();
  const [birthday, setBirthday] = useState('');
  const [error, setError] = useState('');
  // Paused comes from the server flags on the user's own row (so it survives reload); the age wording is only for under_18.
  const [paused, setPaused] = useState(isAccountPaused(user));
  const ageReason = !user || isUnderAgeRestricted(user) || !isAccountPaused(user);
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const onSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await logout();
    } catch { /* logout clears the local session itself; nothing else to do here */ }
    // Signed-out visitors land on the public homepage: make sure the address is '/' so a reload or revisit opens it.
    if (Platform.OS === 'web') {
      try {
        if (typeof window !== 'undefined' && window.location?.pathname && window.location.pathname !== '/') {
          window.history.replaceState(window.history.state, '', '/');
        }
      } catch { /* ignore */ }
    }
    setSigningOut(false);
  };

  const submit = async () => {
    // Under 18 is not an input error: send it to the server so the account is flagged, then show the paused screen. No retry.
    const age = ageOn(birthday);
    const underAge = age !== null && age >= 0 && age < MIN_SIGNUP_AGE;
    if (!underAge && birthdayProblem(birthday)) { setError(COPY.errors.invalidDate); return; }
    setSaving(true);
    setError('');
    try {
      const result = await submitMyBirthday(birthday);
      if (result === 'under_18') setPaused(true);
      else if (underAge) setPaused(true);
      else if (result === 'ok' || result === 'already_set') {
        // The server saved (or already had) the birthday. Mirror it into local state only, so the gate lifts right away.
        // Never sent back through updateUser: the client must not write users.birthday (set once on the server).
        let stored: string | null = null;
        if (result === 'already_set') {
          try {
            const { data } = await fetchMyUserRow();
            stored = data?.birthday ?? null;
          } catch { /* fall back to the submitted date */ }
        }
        const local = birthdayForLocalState(result, birthday, stored);
        if (local) await applyServerBirthday(local);
      }
      else setError(COPY.errors.invalidDate);
    } catch (e: any) {
      if (underAge) setPaused(true);
      else setError(e?.message || COPY.errors.saveFailed);
    } finally {
      setSaving(false);
    }
  };

  const errorColor = readableOn(D.card, [palette.red, '#FCA5A5']);
  const web = Platform.OS === 'web';
  const ripple = Platform.OS === 'android' ? { color: 'rgba(17,17,17,0.12)' } : undefined;
  return (
    <View style={st.wrap} testID="birthday-gate">
      {web ? null : <StatusBar barStyle="dark-content" backgroundColor={D.canvas} />}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={[st.scroll, { paddingTop: insets.top + (web ? 40 : 24), paddingBottom: insets.bottom + 32 }]}>
      <View style={st.card}>
        <View style={st.logo}><RhomeLogo size="sm" darkBackground={false} /></View>
        {paused && <View style={st.lock}><Feather name="lock" size={28} color={D.ink} /></View>}
        <Text style={[st.title, paused && st.center]} accessibilityRole="header">{paused ? (ageReason ? COPY.underAge.title : COPY.restricted.title) : COPY.confirm.title}</Text>
        {paused ? (
          <Text style={[st.sub, st.center]} testID="birthday-under-18">{ageReason ? COPY.underAge.body : COPY.restricted.body}</Text>
        ) : (
          <>
            <Text style={st.sub}>{COPY.confirm.body}</Text>
            <Text style={st.label}>{COPY.confirm.fieldLabel}</Text>
            {Platform.OS === 'web' ? (
              React.createElement('input', {
                type: 'date', value: birthday, max: latestAdultBirthday(), min: '1900-01-01', 'aria-label': COPY.confirm.fieldLabel, autoComplete: 'bday',
                onChange: (e: any) => { setBirthday(e.target.value); setError(''); },
                style: { padding: '12px 14px', minHeight: AUTH_INPUT_H, borderRadius: 12, border: `1.5px solid ${D.inputBorder}`, backgroundColor: D.card, color: D.ink, fontSize: 16, width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' },
              })
            ) : (
              <>
                <Pressable style={st.field} onPress={() => setPicker(true)} accessibilityRole="button" accessibilityLabel={COPY.confirm.fieldLabel}>
                  <Text style={{ color: birthday ? D.ink : D.muted, fontSize: 16 }}>{birthday ? formatDate(birthday) : COPY.picker.placeholder}</Text>
                </Pressable>
                <DatePickerModal
                  visible={picker}
                  onClose={() => setPicker(false)}
                  onConfirm={(d) => { setBirthday(d); setError(''); setPicker(false); }}
                  mode="birthday"
                  title={COPY.picker.title}
                  initialDate={birthday || undefined}
                  maxDate={latestAdultBirthday()}
                />
              </>
            )}
            {error ? <Text style={[st.error, { color: errorColor }]} testID="birthday-error" accessibilityRole="alert">{error}</Text> : null}
            <Pressable style={[st.btn, saving && { opacity: 0.6 }]} onPress={submit} disabled={saving} accessibilityRole="button" android_ripple={ripple}>
              {saving ? <ActivityIndicator color={tokens.onPrimary} /> : <Text style={st.btnText}>{COPY.confirm.button}</Text>}
            </Pressable>
          </>
        )}
        <Pressable onPress={onSignOut} disabled={signingOut} accessibilityRole="button" accessibilityState={{ disabled: signingOut, busy: signingOut }} testID="birthday-sign-out" android_ripple={ripple} style={[st.signOut, signingOut ? { opacity: 0.6 } : undefined]}>
          <Text style={st.link}>{COPY.signOut}</Text>
        </Pressable>
      </View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: D.canvas },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: Platform.OS === 'web' ? 'center' : 'flex-start', paddingHorizontal: Platform.OS === 'web' ? 16 : 20 },
  card: { width: '100%', maxWidth: 440, gap: 14, alignItems: 'stretch', backgroundColor: D.card, borderRadius: D.radius, borderWidth: 1, borderColor: D.hairline, paddingVertical: 24, paddingHorizontal: 20, ...AUTH_CARD_SHADOW },
  logo: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  lock: { width: 72, height: 72, borderRadius: 999, backgroundColor: D.amberTint, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800', color: D.ink, ...AUTH_FONT_DISPLAY },
  center: { textAlign: 'center' },
  sub: { fontSize: 15, color: D.muted, lineHeight: 22, ...AUTH_FONT_BODY },
  label: { fontSize: 14, fontWeight: '600', color: D.ink, marginTop: 4, marginBottom: -6, ...AUTH_FONT_BODY },
  field: { minHeight: AUTH_INPUT_H, justifyContent: 'center', borderWidth: 1.5, borderColor: D.inputBorder, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: D.card },
  error: { fontSize: 14, lineHeight: 20, fontWeight: '600', ...AUTH_FONT_BODY },
  // Brand coral fill with dark ink text (6.43:1), same as the in-app Button; white on coral would be 2.78:1.
  btn: { backgroundColor: tokens.primary, borderRadius: 999, overflow: 'hidden', paddingVertical: 12, alignItems: 'center', justifyContent: 'center', minHeight: AUTH_BTN_H, marginTop: 4 },
  btnText: { color: tokens.onPrimary, fontWeight: '700', fontSize: 16, ...AUTH_FONT_BODY },
  signOut: { minHeight: AUTH_TAP, minWidth: AUTH_TAP, paddingHorizontal: 16, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', borderRadius: 999, overflow: 'hidden' },
  link: { color: D.muted, textAlign: 'center', fontSize: 15, fontWeight: '600', ...AUTH_FONT_BODY },
});
