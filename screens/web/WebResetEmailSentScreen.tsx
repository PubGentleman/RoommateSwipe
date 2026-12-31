import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { WebAuthLayout, AuthIcon, AuthTitle, AuthSub, AuthStrong, AuthNotice, AuthButton, AuthHint, AuthLink } from '../../components/auth/AuthD3';
import { WebToastHost } from '../../components/WebToastHost';
import { notify, openUrl } from './_actions';
import { supabase } from '../../lib/supabase';
import { requestWebPasswordReset, isAuthRateLimitError, RESET_RATE_LIMIT_MESSAGE } from '../../utils/webPasswordReset';
import { clearPasswordResetDone } from '../../utils/webPasswordResetDone';
import { formatAuthErrorMessage } from '../../utils/authErrorMessage';
import { getWebEmailRedirectUrl } from '../../utils/authCallbackUrl';
import { getResetSentEmail, setResetSentEmail } from '../../utils/authRecoveryGuidance';

export default function WebResetEmailSentScreen() {
  const navigation = useNavigation<any>();
  // Email comes from this tab's session storage (set by the forgot-password screen), never from the URL.
  const sentEmail = getResetSentEmail();
  const email: string = sentEmail || 'your email';
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const onResend = async () => {
    if (cooldown > 0) return;
    if (!sentEmail) {
      notify('Open the forgot-password page to request another link');
      return;
    }
    const redirectTo = getWebEmailRedirectUrl('/auth/new-password');
    try {
      const { error } = await requestWebPasswordReset(supabase.auth, email, redirectTo ? { redirectTo } : undefined);
      if (error) { notify(isAuthRateLimitError(error) ? RESET_RATE_LIMIT_MESSAGE : formatAuthErrorMessage(error, 'Could not resend. Please try again.')); return; }
      clearPasswordResetDone();
      notify('If an account exists, a new reset link has been sent.');
      setCooldown(30);
    } catch {
      notify('Could not resend. Please try again.');
    }
  };

  const onOpen = () => openUrl('mailto:');
  const onBack = () => { try { navigation.navigate('Login'); } catch { /* no-op */ } };

  return (
    <WebAuthLayout onLogin={onBack} overlay={<WebToastHost />}>
      <View style={{ alignItems: 'center' }}>
        <AuthIcon name="mail" />
        <AuthTitle center>Check your email</AuthTitle>
        <AuthSub center>
          If an account exists for{'\n'}
          <AuthStrong>{email}</AuthStrong>{'\n'}
          we sent a password reset link.
        </AuthSub>
      </View>

      <AuthNotice style={{ marginTop: 20 }}>
        Click the link in the email to set a new password. The link expires in 1 hour. Open it in the same browser where you requested it. If you are using private browsing, keep that window open.
      </AuthNotice>

      <AuthButton label="Open email app" onPress={onOpen} style={{ marginTop: 20 }} />
      <AuthButton
        label={cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend email'}
        variant="outline"
        disabled={cooldown > 0}
        onPress={onResend}
        style={{ marginTop: 10 }}
      />

      <AuthHint>Didn't get it? Check your spam folder.</AuthHint>
      <AuthLink label="Try a different email" underline onPress={() => { setResetSentEmail(''); try { navigation.navigate('WebForgotPassword'); } catch { onBack(); } }} />
      <AuthLink label="← Back to login" onPress={onBack} />
    </WebAuthLayout>
  );
}
