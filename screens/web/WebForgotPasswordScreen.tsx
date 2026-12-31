import React, { useState } from 'react';
import { Platform } from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { takeAuthEmailPrefill, setResetSentEmail } from '../../utils/authRecoveryGuidance';
import { formatAuthErrorMessage } from '../../utils/authErrorMessage';
import { WebAuthLayout, AuthTitle, AuthSub, AuthLabel, AuthInput, AuthError, AuthButton, AuthLink } from '../../components/auth/AuthD3';
import { supabase } from '../../lib/supabase';
import { requestWebPasswordReset } from '../../utils/webPasswordReset';
import { clearPasswordResetDone } from '../../utils/webPasswordResetDone';
import { isValidEmailFormat } from '../../utils/signupValidation';

const NETWORK_ERROR_MESSAGE = "We couldn't reach the server. Check your connection and try again.";
const NETWORK_ERROR_RE = /failed to fetch|fetch failed|network\s*error|network request failed|load failed|internet connection|offline/i;

function isNetworkFailure(err: unknown): boolean {
  const e = err as { name?: unknown; status?: unknown; message?: unknown } | null;
  const raw = typeof err === 'string' ? err : typeof e?.message === 'string' ? e.message : '';
  if (NETWORK_ERROR_RE.test(raw)) {
    // A server response is not a connection failure.
    return typeof e?.status !== 'number' || e.status === 0;
  }
  return !!e && typeof e === 'object' && e.name === 'AuthRetryableFetchError' && e.status === 0;
}

export default function WebForgotPasswordScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  // Email is carried in memory only (never in the URL).
  const [email, setEmail] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useFocusEffect(React.useCallback(() => {
    const prefilled = takeAuthEmailPrefill();
    if (prefilled) {
      setEmail(prefilled);
      setErrorMsg(null);
    }
  }, []));

  const trimmed = email.trim();
  const validEmail = isValidEmailFormat(trimmed);

  const onSend = async () => {
    setErrorMsg(null);
    if (!trimmed) { setErrorMsg('Please enter your email address.'); return; }
    if (!validEmail) { setErrorMsg('Enter a valid email address.'); return; }
    setBusy(true);
    try {
      const redirectTo = Platform.OS === 'web' && typeof window !== 'undefined'
        ? `${window.location.origin}/auth/new-password`
        : undefined;
      const { error } = await requestWebPasswordReset(supabase.auth,
        trimmed,
        redirectTo ? { redirectTo } : undefined,
      );
      if (error) { setErrorMsg(isNetworkFailure(error) ? NETWORK_ERROR_MESSAGE : error.message); return; }
      clearPasswordResetDone();
      try { setResetSentEmail(trimmed);
      navigation.navigate('WebResetEmailSent'); } catch { /* no-op */ }
    } catch (e) {
      setErrorMsg(isNetworkFailure(e) ? NETWORK_ERROR_MESSAGE : formatAuthErrorMessage(e, 'Could not send a reset link. Please try again.'));
    } finally {
      setBusy(false);
    }
  };
  const onBack = () => { try { navigation.navigate('Login'); } catch { /* no-op */ } };
  return (
    <WebAuthLayout onLogin={onBack} maxWidth={420}>
      <AuthTitle>Forgot password?</AuthTitle>
      <AuthSub>Enter your email and we'll send a reset link</AuthSub>

      <AuthLabel>Email</AuthLabel>
      <AuthInput
        value={email}
        onChangeText={(v) => { setEmail(v); if (errorMsg) setErrorMsg(null); }}
        placeholder="you@example.com"
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        accessibilityLabel="Email address"
        onSubmitEditing={onSend}
      />
      {trimmed.length > 0 && !validEmail ? (
        <AuthError>Enter a valid email address.</AuthError>
      ) : errorMsg ? (
        <AuthError>{errorMsg}</AuthError>
      ) : null}

      <AuthButton label={busy ? 'Sending…' : 'Send reset link'} disabled={!validEmail || busy} onPress={onSend} style={{ marginTop: 20 }} />
      <AuthLink label="← Back to login" onPress={onBack} style={{ marginTop: 8 }} />
    </WebAuthLayout>
  );
}
