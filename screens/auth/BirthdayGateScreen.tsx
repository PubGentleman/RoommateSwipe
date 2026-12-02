import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '@/hooks/useTheme';
import { DatePickerModal } from '../../components/DatePickerModal';
import { RhomeLogo } from '../../components/RhomeLogo';
import { birthdayProblem, latestAdultBirthday, MIN_SIGNUP_AGE } from '../../utils/signupValidation';
import { submitMyBirthday } from '../../services/accountSetupService';

const UNDER_18_MESSAGE = `You must be at least ${MIN_SIGNUP_AGE} years old to use Rhome. We could not save this date, and this account cannot be used.`;

/**
 * Shown once to a Google / Apple / Facebook sign-up that has no birthday (utils/onboardingGate.needsBirthday).
 * The client rejects under-18 with a clear message; the server (submit_my_birthday, draft 15) repeats the check and flags the account.
 */
export default function BirthdayGateScreen() {
  const { theme } = useTheme();
  const { updateUser, logout } = useAuth();
  const [birthday, setBirthday] = useState('');
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState(false);

  const submit = async () => {
    const problem = birthdayProblem(birthday);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await submitMyBirthday(birthday);
      if (result === 'ok') await updateUser({ birthday });
      else if (result === 'under_18') setBlocked(true);
      else if (result === 'already_set') setError('A birthday is already on file for this account. Sign out and sign in again.');
      else setError('Enter a valid date of birth');
    } catch (e: any) {
      setError(e?.message || 'Could not save your birthday. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const st = styles(theme);
  return (
    <View style={st.wrap} testID="birthday-gate">
      <View style={st.card}>
        <RhomeLogo size="lg" />
        <Text style={st.title}>{blocked ? 'We can’t open this account' : 'One last step: your date of birth'}</Text>
        {blocked ? (
          <Text style={st.error} testID="birthday-under-18">{UNDER_18_MESSAGE}</Text>
        ) : (
          <>
            <Text style={st.sub}>Rhome is for people {MIN_SIGNUP_AGE} and older. Your birthday stays private; only your age is ever shown.</Text>
            {Platform.OS === 'web' ? (
              React.createElement('input', {
                type: 'date', value: birthday, max: latestAdultBirthday(), min: '1900-01-01', 'aria-label': 'Date of birth', autoComplete: 'bday',
                onChange: (e: any) => { setBirthday(e.target.value); setError(''); },
                style: { padding: '12px 14px', borderRadius: 10, border: `1px solid ${theme.border}`, fontSize: 16, width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' },
              })
            ) : (
              <>
                <Pressable style={st.field} onPress={() => setPicker(true)} accessibilityLabel="Select your birthday">
                  <Text style={{ color: birthday ? theme.text : theme.textFaint, fontSize: 16 }}>{birthday || 'Select your birthday'}</Text>
                </Pressable>
                <DatePickerModal
                  visible={picker}
                  onClose={() => setPicker(false)}
                  onConfirm={(d) => { setBirthday(d); setError(''); setPicker(false); }}
                  mode="birthday"
                  title="Your birthday"
                  initialDate={birthday || undefined}
                  maxDate={latestAdultBirthday()}
                />
              </>
            )}
            {error ? <Text style={st.error} testID="birthday-error">{error}</Text> : null}
            <Pressable style={[st.btn, saving && { opacity: 0.6 }]} onPress={submit} disabled={saving} accessibilityRole="button">
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={st.btnText}>Continue</Text>}
            </Pressable>
          </>
        )}
        <Pressable onPress={() => { logout().catch(() => {}); }} accessibilityRole="button">
          <Text style={st.link}>Sign out</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = (theme: any) => StyleSheet.create({
  wrap: { flex: 1, backgroundColor: theme.background, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 420, gap: 14, alignItems: 'stretch' },
  title: { fontSize: 24, fontWeight: '800', color: theme.text, marginTop: 8 },
  sub: { fontSize: 14, color: theme.textSecondary, lineHeight: 20 },
  field: { borderWidth: 1, borderColor: theme.border, borderRadius: 10, padding: 14, backgroundColor: theme.card },
  error: { color: '#ef4444', fontSize: 14, lineHeight: 20 },
  btn: { backgroundColor: '#FF6B6B', borderRadius: 10, paddingVertical: 14, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  link: { color: theme.textSecondary, textAlign: 'center', marginTop: 6, fontSize: 14 },
});
