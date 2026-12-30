import React, { useState, useEffect } from 'react';
import { Linking as RNLinking } from 'react-native';
import { NativeAuthLayout, AuthIcon, AuthTitle, AuthSub, AuthStrong, AuthNotice, AuthButton, AuthHint, AuthLink } from '../../components/auth/AuthD3';
import { supabase } from '../../lib/supabase';

interface Props {
  email: string;
  onBackToLogin: () => void;
}

export const ResetEmailSentScreen: React.FC<Props> = ({ email, onBackToLogin }) => {
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendMessage, setResendMessage] = useState('');

  useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setTimeout(() => setResendCooldown(resendCooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [resendCooldown]);

  const handleResend = async () => {
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: 'rhome://auth/reset-password',
      });
      if (resetError) {
        setResendMessage('Could not resend. Please try again.');
      } else {
        setResendMessage('Reset email sent!');
        setResendCooldown(60);
      }
    } catch {
      setResendMessage('Could not resend. Please try again.');
    }
    setTimeout(() => setResendMessage(''), 4000);
  };

  const handleOpenEmail = () => {
    RNLinking.openURL('mailto:');
  };

  return (
    <NativeAuthLayout onBack={onBackToLogin}>
      <AuthIcon name="mail" />
      <AuthTitle center>Check Your Email</AuthTitle>
      <AuthSub center>
        If an account exists for{'\n'}
        <AuthStrong>{email}</AuthStrong>{'\n'}
        we sent a password reset link.
      </AuthSub>

      {resendMessage ? (
        <AuthNotice tone={resendMessage.startsWith('Could not') ? 'error' : 'success'} alert>{resendMessage}</AuthNotice>
      ) : null}

      <AuthButton label="Open Email App" onPress={handleOpenEmail} style={{ marginTop: 24 }} />
      <AuthButton
        label={resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Reset Email'}
        variant="outline"
        onPress={handleResend}
        disabled={resendCooldown > 0}
        style={{ marginTop: 10 }}
      />

      <AuthHint>{"Didn't get it? Check spam"}</AuthHint>
      <AuthLink label="Back to Login" onPress={onBackToLogin} style={{ marginTop: 4 }} />
    </NativeAuthLayout>
  );
};
