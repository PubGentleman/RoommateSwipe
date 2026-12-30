import React, { useMemo, useState } from 'react';
import { View, ActivityIndicator, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AUTH, WebAuthLayout, AuthIcon, AuthTitle, AuthSub, AuthLabel, AuthInput, EyeToggle, AuthRule, AuthError, AuthButton, AuthLink } from '../../components/auth/AuthD3';
import { WebToastHost } from '../../components/WebToastHost';
import { notify } from './_actions';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { setResetSentEmail } from '../../utils/authRecoveryGuidance';
import { forceLocalSignOut } from '../../utils/authSignOut';
import {
  isRecoveryPath,
  setPasswordRecoveryActive,
  storeAuthLoginNotice,
  stripAuthCallbackParams,
} from '../../utils/authCallbackUrl';

type Rule = { key: string; label: string; ok: boolean };

interface WebNewPasswordScreenProps {
  onComplete?: () => void | Promise<void>;
}

export default function WebNewPasswordScreen({ onComplete }: WebNewPasswordScreenProps = {}) {
  const navigation = useNavigation<any>();
  const { clearPasswordRecovery, passwordRecoveryMode, logout } = useAuth();
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [hasRecoverySession, setHasRecoverySession] = useState<boolean | null>(() => {
    if (passwordRecoveryMode) return true;
    return null;
  });

  React.useEffect(() => {
    if (passwordRecoveryMode) {
      setHasRecoverySession(true);
      return;
    }
    let live = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!live) return;
      const ok = !error && !!data?.session;
      setHasRecoverySession(ok);
      if (!ok && Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
        try {
          const clean = stripAuthCallbackParams(window.location.href);
          if (clean !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
            window.history.replaceState(null, '', clean);
          }
        } catch { /* ignore */ }
      }
    }).catch(() => {
      if (live) setHasRecoverySession(false);
    });
    return () => { live = false; };
  }, [passwordRecoveryMode]);

  React.useEffect(() => {
    // Opening the reset link uses the stored reset address.
    if (Platform.OS === 'web' && (passwordRecoveryMode || isRecoveryPath(typeof window !== 'undefined' ? window.location?.pathname : undefined) && hasRecoverySession)) {
      setResetSentEmail('');
    }
  }, [passwordRecoveryMode, hasRecoverySession]);

  const rules: Rule[] = useMemo(() => ([
    { key: 'len', label: 'At least 8 characters', ok: pw.length >= 8 },
    { key: 'upper', label: 'One uppercase letter', ok: /[A-Z]/.test(pw) },
    { key: 'num', label: 'One number', ok: /\d/.test(pw) },
    { key: 'sym', label: 'One symbol (!@#$…)', ok: /[^A-Za-z0-9]/.test(pw) },
  ]), [pw]);

  const allOk = rules.every((r) => r.ok);
  const matches = pw.length > 0 && pw === confirm;
  const canSubmit = allOk && matches && !submitting && hasRecoverySession === true;

  const goToLogin = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.history) {
      try { window.history.replaceState(null, '', '/login'); } catch { /* ignore */ }
    }
    try { navigation.navigate('Login' as any); } catch { /* no-op */ }
  };

  const goToForgot = () => {
    try {
      navigation.navigate('WebForgotPassword' as any);
      return;
    } catch { /* fall back */ }
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try { window.location.assign('/forgot-password'); } catch { /* ignore */ }
    }
  };

  const onBackToLogin = async () => {
    setPasswordRecoveryActive(false);
    clearPasswordRecovery();
    if (hasRecoverySession) {
      try { await logout(); } catch { /* ignore */ }
    }
    goToLogin();
  };

  const onSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) { notify(`Error: ${error.message}`); return; }
      setPasswordRecoveryActive(false);
      clearPasswordRecovery();
      storeAuthLoginNotice({ message: 'Password updated. You can now log in.', tone: 'success' });
      notify('Password updated. You can now log in.');
      if (onComplete) {
        await onComplete();
      } else {
        try { await forceLocalSignOut(supabase.auth); } catch { /* ignore */ }
      }
      goToLogin();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    // P0 Dec 24 2026: RootNavigator renders this screen directly (outside any <Stack.Screen>) while
    // passwordRecoveryMode is on. <WebPage> draws the account sidebar / role shells, which call useRoute() and
    // throw "Couldn't find a route object" there, so the reset link crashed into the ErrorBoundary.
    // Use standalone chrome with no sidebar and no route hooks; it renders the same inside or outside a screen.
    <WebAuthLayout testID="new-password-standalone" maxWidth={420} onLogin={onBackToLogin} overlay={<WebToastHost />}>
      {hasRecoverySession === null ? (
        <View style={{ alignItems: 'center', paddingVertical: 40 }} testID="checking-reset-link">
          <ActivityIndicator size="large" color={AUTH.coral} />
          <AuthSub center style={{ marginTop: 12 }}>Verifying your reset link…</AuthSub>
        </View>
      ) : hasRecoverySession === false ? (
        <View testID="invalid-reset-link">
          <AuthIcon name="alert-circle" size={64} />
          <AuthTitle center>Reset link invalid or expired</AuthTitle>
          <AuthSub center>Request a new password reset email to choose a new password. Open the new link in the same browser and window where you request it.</AuthSub>
          <AuthButton label="Request a new reset link" onPress={goToForgot} style={{ marginTop: 20 }} />
          <AuthButton label="Back to login" variant="outline" onPress={goToLogin} style={{ marginTop: 10 }} />
        </View>
      ) : (
      <>
      <AuthIcon name="lock" size={64} />
      <AuthTitle center>Set a new password</AuthTitle>
      <AuthSub center>Choose a strong password you haven't used before.</AuthSub>

      <AuthLabel>New password</AuthLabel>
      <AuthInput
        value={pw}
        onChangeText={setPw}
        placeholder="••••••••"
        secureTextEntry={!show}
        autoCapitalize="none"
        autoComplete="new-password"
        accessibilityLabel="New password"
        right={<EyeToggle shown={show} onPress={() => setShow((v) => !v)} label={show ? 'Hide new password' : 'Show new password'} />}
      />

      <View style={{ marginTop: 12, gap: 4 }}>
        {rules.map((r) => <AuthRule key={r.key} ok={r.ok} label={r.label} />)}
      </View>

      <AuthLabel style={{ marginTop: 16 }}>Confirm password</AuthLabel>
      <AuthInput
        value={confirm}
        onChangeText={setConfirm}
        placeholder="••••••••"
        secureTextEntry={!showConfirm}
        autoCapitalize="none"
        autoComplete="new-password"
        accessibilityLabel="Confirm password"
        right={<EyeToggle shown={showConfirm} onPress={() => setShowConfirm((v) => !v)} label={showConfirm ? 'Hide confirm password' : 'Show confirm password'} />}
      />
      {confirm.length > 0 && !matches ? (
        <AuthError>Passwords don't match</AuthError>
      ) : null}

      <AuthButton
        label={submitting ? 'Updating…' : 'Update password'}
        disabled={!canSubmit}
        onPress={onSubmit}
        style={{ marginTop: 20 }}
      />
      <AuthLink label="← Back to login" onPress={onBackToLogin} style={{ marginTop: 8 }} />
      </>
      )}
    </WebAuthLayout>
  );
}
