import React from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { INVALID_LOGIN_MESSAGE, isInvalidLoginError, takeAuthEmailPrefill, setAuthEmailPrefill } from '../../utils/authRecoveryGuidance';
import { useAuth } from '../../contexts/AuthContext';
import { isValidEmailFormat } from '../../utils/signupValidation';
import { SocialAuthButtons } from './SocialAuthButtons';
import { consumeAccountDeletedNotice } from '../../utils/postDeleteNotice';
import { captureExpiredAuthLinkNotice, consumeAuthLoginNotice, type AuthLoginNotice } from '../../utils/authCallbackUrl';
import { savePendingRedirect } from '../../utils/pendingRedirect';
import { PENDING_REFERRAL_KEY } from '../../utils/referralLink';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  D3B2,
  D3AuthShell,
  D3PrimaryButton,
  D3_PHOTOS,
  FONT_DISPLAY,
  FONT_SANS,
} from '../../components/d3/batch2Tokens';

function WebLoginForm({ onSubmit, children }: { onSubmit: () => void; children: React.ReactNode }) {
  if (Platform.OS === 'web') {
    return React.createElement('form', {
      onSubmit: (e: any) => { e.preventDefault(); onSubmit(); },
      noValidate: true,
      style: { display: 'flex', flexDirection: 'column', gap: 14 },
    }, children);
  }
  return <View style={{ gap: 14 }}>{children}</View>;
}

export default function WebLoginScreen({ onSignUp }: { onSignUp?: () => void } = {}) {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { login } = useAuth();

  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [rateWait, setRateWait] = React.useState(0);
  React.useEffect(() => {
    if (rateWait <= 0) return;
    const t = setTimeout(() => setRateWait((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(t);
  }, [rateWait]);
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
      const message = isInvalidLoginError(e) ? INVALID_LOGIN_MESSAGE : (e?.message || 'Invalid email or password.');
      setErrorMsg(message);
      const retry = typeof e?.retryAfter === 'number' ? e.retryAfter : typeof e?.retry_after === 'number' ? e.retry_after : null;
      const fromText = /(?:after|in)\s+(\d+)\s*(seconds?|secs?)/i.exec(String(e?.message || ''));
      const seconds = retry && retry > 0 ? Math.ceil(retry) : fromText ? Number(fromText[1]) : 0;
      if (seconds > 0 && /rate|too many/i.test(String(e?.message || message))) setRateWait(seconds);
      else setRateWait(0);
    } finally {
      setBusy(false);
    }
  };

  const goSignup = () => {
    if (onSignUp) { onSignUp(); return; }
    try {
      navigation.navigate('WebSignUp' as any, { redirect: route?.params?.redirect, ref: route?.params?.ref });
    } catch { /* no-op */ }
  };

  const goForgot = () => {
    try {
      setAuthEmailPrefill(email);
      navigation.navigate('WebForgotPassword' as any);
    } catch { /* no-op */ }
  };

  return (
    <D3AuthShell
      heroImage={D3_PHOTOS.sunlitApartment}
      heroHeading="Find your NYC home & roommates."
      heroSubheading="Free to start for hosts and renters. Direct host messaging and no broker fees."
      testID="web-login-screen"
    >
      <View style={s.headGroup}>
        <Text role="heading" aria-level={1} style={[s.h1, FONT_DISPLAY]}>Log in to Rhome</Text>
        <Text style={[s.lead, FONT_SANS]}>Welcome back. Pick up where you left off in NYC.</Text>
      </View>

      {authNotice ? (
        <View
          accessibilityRole="alert"
          testID="login-auth-notice"
          style={{
            backgroundColor: authNotice.tone === 'success' ? '#ECFDF5' : authNotice.tone === 'error' ? '#FEF2F2' : D3B2.tint,
            borderColor: authNotice.tone === 'success' ? 'rgba(4,120,87,0.28)' : 'rgba(198,47,40,0.22)',
            borderWidth: 1,
            borderRadius: 12,
            paddingLeft: 14,
            paddingRight: 4,
            paddingVertical: 6,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <Text style={[s.noticeText, FONT_SANS]}>{authNotice.message}</Text>
          <Pressable
            onPress={() => setAuthNotice(null)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss notice"
            style={s.noticeDismiss}
            hitSlop={6}
          >
            <Feather name="x" size={16} color={D3B2.ink} />
          </Pressable>
        </View>
      ) : null}

      {deletedNotice ? (
        <View
          accessibilityRole="alert"
          testID="login-deleted-notice"
          style={{
            backgroundColor: D3B2.canvas,
            borderColor: D3B2.line,
            borderWidth: 1,
            borderRadius: 12,
            paddingLeft: 14,
            paddingRight: 4,
            paddingVertical: 6,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <Text style={[s.noticeText, FONT_SANS]}>{deletedNotice}</Text>
          <Pressable
            onPress={() => setDeletedNotice(null)}
            accessibilityRole="button"
            accessibilityLabel="Dismiss notice"
            style={s.noticeDismiss}
            hitSlop={6}
          >
            <Feather name="x" size={16} color={D3B2.ink} />
          </Pressable>
        </View>
      ) : null}

      <SocialAuthButtons mode="login" onBusyChange={setBusy} dividerPosition="bottom" />

      <WebLoginForm onSubmit={onLogin}>
        <View style={s.field}>
          <Text style={[s.lbl, FONT_SANS]}>Email address</Text>
          <TextInput
            value={email}
            onChangeText={(v) => { setEmail(v); if (errorMsg) setErrorMsg(null); }}
            placeholder="you@example.com"
            placeholderTextColor={D3B2.ink2}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            accessibilityLabel="Email address"
            editable={!busy}
            style={[s.input, FONT_SANS, busy ? { opacity: 0.6 } : null]}
            testID="login-email"
          />
        </View>

        <View style={s.field}>
          <View style={s.pwLabelRow}>
            <Text style={[s.lbl, FONT_SANS]}>Password</Text>
            <Pressable onPress={goForgot} accessibilityRole="link" hitSlop={8} testID="login-forgot-password">
              <Text style={[s.link, FONT_SANS]}>Forgot password?</Text>
            </Pressable>
          </View>
          <View style={s.pwWrap}>
            <TextInput
              value={password}
              onChangeText={(v) => { setPassword(v); if (errorMsg) setErrorMsg(null); }}
              placeholder="Enter your password"
              placeholderTextColor={D3B2.ink2}
              secureTextEntry={!showPassword}
              autoComplete="current-password"
              accessibilityLabel="Password"
              editable={!busy}
              style={[s.input, FONT_SANS, { paddingRight: 48, flex: 1 }, busy ? { opacity: 0.6 } : null]}
              testID="login-password"
            />
            <Pressable
              onPress={() => setShowPassword((v) => !v)}
              style={s.pwToggle}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              hitSlop={6}
            >
              <Feather name={showPassword ? 'eye' : 'eye-off'} size={18} color={D3B2.ink2} />
            </Pressable>
          </View>
        </View>

        {errorMsg ? (
          <View style={s.errBanner} accessibilityRole="alert" testID="login-error">
            <Text style={[s.errText, FONT_SANS]}>{errorMsg}{rateWait > 0 ? ` Try again in ${rateWait}s.` : ''}</Text>
          </View>
        ) : null}

        <D3PrimaryButton
          title="Log in"
          loadingTitle="Logging in…"
          loading={busy}
          disabled={busy || rateWait > 0}
          onPress={onLogin}
          testID="login-submit"
        />
      </WebLoginForm>

      <View style={s.footerRow}>
        <Text style={[s.sub, FONT_SANS]}>Don&apos;t have an account? </Text>
        <Pressable onPress={goSignup} accessibilityRole="link" hitSlop={8} testID="login-go-signup">
          <Text style={[s.link, FONT_SANS]}>Sign up</Text>
        </Pressable>
      </View>
    </D3AuthShell>
  );
}

const s = StyleSheet.create({
  headGroup: { gap: 6 },
  h1: { fontSize: 26, fontWeight: '800', color: D3B2.ink, letterSpacing: -0.5, lineHeight: 31 },
  lead: { fontSize: 15, color: D3B2.ink2, lineHeight: 22 },
  field: { gap: 6 },
  lbl: { fontSize: 14, fontWeight: '600', color: D3B2.ink },
  pwLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  sub: { fontSize: 14, color: D3B2.ink2, lineHeight: 20 },
  input: {
    width: '100%',
    minHeight: 48,
    backgroundColor: D3B2.surface,
    borderWidth: 1,
    borderColor: D3B2.lineInput,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 16,
    color: D3B2.ink,
  },
  pwWrap: { flexDirection: 'row', alignItems: 'center', position: 'relative' },
  pwToggle: { position: 'absolute', right: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  errBanner: {
    backgroundColor: D3B2.tint,
    borderWidth: 1,
    borderColor: 'rgba(198,47,40,0.3)',
    borderRadius: 12,
    padding: 12,
  },
  errText: { fontSize: 14, fontWeight: '600', color: D3B2.link, lineHeight: 20 },
  footerRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', paddingTop: 2 },
  noticeText: { flex: 1, fontSize: 14, lineHeight: 20, color: D3B2.ink, paddingVertical: 6 },
  noticeDismiss: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  link: { fontSize: 14, fontWeight: '600', color: D3B2.link },
});
