import React from 'react';
import { AA } from '../../constants/a11yColors';
import { readPendingRedirect, isPendingGroupInviteRedirect, extractGroupInviteCode } from '../../utils/pendingRedirect';
import { View, Text, Pressable, StyleSheet, TextInput, Platform, ScrollView, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { INVALID_LOGIN_MESSAGE, isInvalidLoginError, takeAuthEmailPrefill, setAuthEmailPrefill } from '../../utils/authRecoveryGuidance';
import { useAuth } from '../../contexts/AuthContext';
import { Btn } from './host/_shell';
import { notify } from './_actions';
import { isValidEmailFormat } from '../../utils/signupValidation';
import { SocialAuthButtons } from './SocialAuthButtons';
import { WebBrandLogo } from '../../components/WebBrandLogo';
import { consumeAccountDeletedNotice } from '../../utils/postDeleteNotice';
import { captureExpiredAuthLinkNotice, consumeAuthLoginNotice, type AuthLoginNotice } from '../../utils/authCallbackUrl';
import { savePendingRedirect } from '../../utils/pendingRedirect';
import { PENDING_REFERRAL_KEY } from '../../utils/referralLink';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SELFIE_CHECK_ACTIVE } from '../../constants/verificationFlags';

import { palette } from '../../constants/tokens';
const C = {
  bg: '#F2F3F5', card: '#FFFFFF', ink: '#111111', ink2: '#4A4F55', ink3: '#4A4F55',
  primary: palette.coral, secondary: '#FFB000', line: '#E4E6EB',
};

// Plain statements about how Rhome works. No people, quotes, ratings or numbers.
const VALUE_POINTS = [
  SELFIE_CHECK_ACTIVE
    ? { icon: 'shield', title: 'Verified renters', body: 'Renters can verify with an ID and a selfie check. It confirms identity only, and you decide who you meet.' }
    : { icon: 'shield', title: 'You decide who you meet', body: 'Review profiles, chat first, and choose who you connect with.' },
  { icon: 'tag', title: 'Flat subscriptions', body: 'No placement fees and no per-match fees.' },
  { icon: 'users', title: 'Roommates and groups', body: 'Match with compatible roommates, form a group, and search for apartments together.' },
];

export default function WebLoginScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { login } = useAuth();
  const { width } = useWindowDimensions();
  const isNarrow = width < 768;
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [deletedNotice, setDeletedNotice] = React.useState<string | null>(() => {
    const fromParam = route?.params?.deletedNotice;
    if (typeof fromParam === 'string' && fromParam.trim()) return fromParam;
    return consumeAccountDeletedNotice();
  });
  const [authNotice, setAuthNotice] = React.useState<AuthLoginNotice | null>(() => {
    captureExpiredAuthLinkNotice();
    return consumeAuthLoginNotice();
  });
  React.useEffect(() => {
    const r = route?.params?.redirect;
    if (typeof r === 'string' && r.trim()) savePendingRedirect(r);
    const ref = route?.params?.ref;
    if (typeof ref === 'string' && ref.trim()) {
      AsyncStorage.setItem(PENDING_REFERRAL_KEY, ref.trim().toUpperCase()).catch(() => {});
    }
  }, [route?.params?.redirect, route?.params?.ref]);

  useFocusEffect(React.useCallback(() => {
    const prefilled = takeAuthEmailPrefill();
    if (prefilled) {
      setEmail(prefilled);
      setPassword('');
      setErrorMsg(null);
    }
  }, []));

  const onLogin = async () => {
    setErrorMsg(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password.trim()) { setErrorMsg('Enter your email and password.'); return; }
    if (!isValidEmailFormat(trimmedEmail)) { setErrorMsg('Enter a valid email address.'); return; }
    setBusy(true);
    try {
      await login(trimmedEmail, password);
    } catch (e: any) {
      setErrorMsg(isInvalidLoginError(e) ? INVALID_LOGIN_MESSAGE : (e?.message || 'Invalid email or password.'));
    } finally {
      setBusy(false);
    }
  };
  const goSignup = () => { try { navigation.navigate('WebSignUp' as any, { redirect: route?.params?.redirect, ref: route?.params?.ref }); } catch { /* no-op */ } };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#F2F3F5' }} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={[s.split, isNarrow && { flexDirection: 'column' }]}>
        <View style={s.left}>
          <View style={s.form}>
            <View style={{ marginBottom: 28 }}><WebBrandLogo height={40} /></View>
            <Text role="heading" aria-level={1} style={s.h1}>Welcome back</Text>
            <Text style={s.lead}>Log in to your roommate finder account</Text>
            {authNotice ? (
              <View
                accessibilityRole="alert"
                testID="login-auth-notice"
                style={{
                  backgroundColor: authNotice.tone === 'success' ? '#ECFDF5' : authNotice.tone === 'error' ? '#FEF2F2' : '#EFF6FF',
                  borderColor: authNotice.tone === 'success' ? '#10B981' : authNotice.tone === 'error' ? '#EF4444' : '#1D4ED8',
                  borderWidth: 1,
                  borderRadius: 10,
                  padding: 12,
                  marginBottom: 16,
                  flexDirection: 'row',
                  gap: 10,
                  alignItems: 'flex-start',
                }}
              >
                <Feather
                  name={authNotice.tone === 'success' ? 'check-circle' : authNotice.tone === 'error' ? 'alert-circle' : 'info'}
                  size={16}
                  color={authNotice.tone === 'success' ? '#047857' : authNotice.tone === 'error' ? '#B91C1C' : '#1D4ED8'}
                  style={{ marginTop: 2 }}
                />
                <Text
                  style={{
                    flex: 1,
                    color: authNotice.tone === 'success' ? '#065F46' : authNotice.tone === 'error' ? '#991B1B' : '#1E40AF',
                    fontSize: 14,
                    lineHeight: 19,
                  }}
                >
                  {authNotice.message}
                </Text>
                <Pressable onPress={() => setAuthNotice(null)} accessibilityLabel="Dismiss notice" hitSlop={8}>
                  <Feather name="x" size={14} color={authNotice.tone === 'success' ? '#047857' : authNotice.tone === 'error' ? '#B91C1C' : '#1D4ED8'} />
                </Pressable>
              </View>
            ) : null}
            {deletedNotice ? (
              <View
                accessibilityRole="alert"
                testID="login-deleted-notice"
                style={{ backgroundColor: '#FEF3C7', borderColor: '#F59E0B', borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 16, flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}
              >
                <Feather name="info" size={16} color="#92400E" style={{ marginTop: 2 }} />
                <Text style={{ flex: 1, color: '#78350F', fontSize: 14, lineHeight: 19 }}>{deletedNotice}</Text>
                <Pressable onPress={() => setDeletedNotice(null)} accessibilityLabel="Dismiss notice" hitSlop={8}>
                  <Feather name="x" size={14} color="#92400E" />
                </Pressable>
              </View>
            ) : null}

            <View style={{ gap: 14, marginBottom: 16 }}>
              <View>
                <Text style={s.lbl}>Email</Text>
                <TextInput
                  value={email}
                  onChangeText={(v) => { setEmail(v); if (errorMsg) setErrorMsg(null); }}
                  placeholder="you@example.com"
                  placeholderTextColor={C.ink3}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={s.input}
                />
              </View>
              <View>
                <Text style={s.lbl}>Password</Text>
                <View style={s.pwWrap}>
                  <TextInput
                    value={password}
                    onChangeText={(v) => { setPassword(v); if (errorMsg) setErrorMsg(null); }}
                    placeholder="••••••••"
                    placeholderTextColor={C.ink3}
                    secureTextEntry={!showPassword}
                    style={[s.input, { paddingRight: 44, flex: 1 }]}
                  />
                  <Pressable
                    onPress={() => setShowPassword((v) => !v)}
                    style={s.pwToggle}
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <Feather name={showPassword ? 'eye' : 'eye-off'} size={18} color={C.ink2} />
                  </Pressable>
                </View>
              </View>
              {isPendingGroupInviteRedirect(readPendingRedirect()) ? (
                <View testID="login-group-invite-banner" style={{ padding: 12, borderRadius: 12, backgroundColor: '#FFF1D6' }}>
                  <Text style={{ color: '#111111', fontSize: 14, fontWeight: '700' }}>
                    Sign in or create an account to join your friend's group
                    {extractGroupInviteCode(readPendingRedirect()) ? ` (code ${extractGroupInviteCode(readPendingRedirect())})` : ''}.
                  </Text>
                </View>
              ) : null}
              {errorMsg ? (
                <Text accessibilityRole="alert" testID="login-error" style={{ color: '#DC2626', fontSize: 14, fontWeight: '600' }}>{errorMsg}</Text>
              ) : null}
              <Pressable
                onPress={() => {
                  try { if (email.trim()) setAuthEmailPrefill(email);
                  navigation.navigate('WebForgotPassword' as any); }
                  catch { notify('Could not open password reset page'); }
                }}
                style={{ alignSelf: 'flex-end' }}
                accessibilityRole="link"
              >
                <Text accessibilityRole="link" style={{ color: AA.primaryText, fontSize: 14, fontWeight: '600' }}>Forgot password?</Text>
              </Pressable>
              <Btn label={busy ? 'Logging in…' : 'Log in'} full onPress={onLogin} />
            </View>

            <SocialAuthButtons mode="login" />
            <View style={{ height: 24 }} />

            <Text style={{ textAlign: 'center', fontSize: 14, color: C.ink2 }}>
              Don't have an account? <Text accessibilityRole="link" onPress={goSignup} style={{ color: AA.primaryText, fontWeight: '700' }}>Sign up</Text>
            </Text>
          </View>
        </View>

        {isNarrow ? null : <View style={s.right}>
          <View style={{ alignItems: 'center', maxWidth: 360 }}>
            <View style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4E6EB', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, marginBottom: 20 }}><Text style={{ color: '#111111', fontSize: 14, fontWeight: '700' }}>NYC only · 18+ · Beta</Text></View>
            <Text style={s.panelTitle}>Find your people, then your home</Text>
            <View style={{ gap: 18, alignSelf: 'stretch' }}>
              {VALUE_POINTS.map((v) => (
                <View key={v.title} style={s.pointRow}>
                  <View style={s.pointIcon}><Feather name={v.icon as any} size={18} color="#C62F28" /></View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.pointTitle}>{v.title}</Text>
                    <Text style={s.pointBody}>{v.body}</Text>
                  </View>
                </View>
              ))}
            </View>
            <Text style={s.panelNote}>Rhome is in early preview.</Text>
          </View>
        </View>}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  split: { flexDirection: 'row', minHeight: '100vh' as any, backgroundColor: '#F2F3F5' },
  left: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, backgroundColor: '#F2F3F5' },
  form: { width: '100%' as any, maxWidth: 464, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 32, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', ...(Platform.OS === 'web' ? ({ boxShadow: '0 4px 16px rgba(17,17,17,0.06)' } as any) : { shadowColor: '#111111', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 16, elevation: 2 }) },
  logo: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 28 },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 8 },
  lead: { fontSize: 16, color: C.ink2, marginBottom: 28 },
  lbl: { fontSize: 14, fontWeight: '700', color: C.ink, marginBottom: 8 },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: '#E4E6EB', backgroundColor: '#FFFFFF', fontSize: 16, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  pwWrap: { position: 'relative', justifyContent: 'center' },
  pwToggle: { position: 'absolute', right: 6, top: 0, bottom: 0, width: 38, alignItems: 'center', justifyContent: 'center' },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 22 },
  orLine: { flex: 1, height: 1, backgroundColor: '#E4E6EB' },
  orText: { fontSize: 14, color: C.ink3, fontWeight: '600' },
  right: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 48, backgroundColor: '#FFFFFF', borderLeftWidth: 1, borderLeftColor: '#E4E6EB' },
  panelTitle: { color: '#111111', fontSize: 28, fontWeight: '800', lineHeight: 34, marginBottom: 28, textAlign: 'center', letterSpacing: -0.5 },
  pointRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  pointIcon: { width: 38, height: 38, borderRadius: 999, backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  pointTitle: { color: '#111111', fontWeight: '700', fontSize: 15, marginBottom: 2 },
  pointBody: { color: '#4A4F55', fontSize: 14, lineHeight: 20 },
  panelNote: { color: '#4A4F55', fontSize: 14, marginTop: 28 },
});
