import React, { useState, useEffect } from 'react';
import { getAuthUser } from '../../lib/authUser';
import WebVerificationPendingScreen from '../web/WebVerificationPendingScreen';
import { Linking as RNLinking, Platform } from 'react-native';
import { NativeAuthLayout, AuthIcon, AuthTitle, AuthSub, AuthStrong, AuthNotice, AuthButton, AuthHint, AuthLink } from '../../components/auth/AuthD3';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';

interface Props {
  email: string;
  onVerified: () => void;
  onBackToLogin: () => void;
}

export const VerificationPendingScreen: React.FC<Props> = ({ email, onVerified, onBackToLogin }) => {
  if (Platform.OS === 'web') return <WebVerificationPendingScreen />;
  const { logout } = useAuth();
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendMessage, setResendMessage] = useState('');

  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const { data: { session }, error: refreshError } = await supabase.auth.refreshSession();

        if (refreshError) {
          const { data: { user } } = await getAuthUser();
          if (user?.email_confirmed_at) {
            clearInterval(interval);
            onVerified();
          }
          return;
        }

        if (session?.user?.email_confirmed_at) {
          clearInterval(interval);
          onVerified();
        }
      } catch {}
    }, 4000);
    return () => clearInterval(interval);
  }, [onVerified]);

  useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setTimeout(() => setResendCooldown(resendCooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [resendCooldown]);

  const handleResend = async () => {
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email });
      if (error) {
        setResendMessage('Could not resend email. Please try again.');
      } else {
        setResendMessage('Verification email sent!');
        setResendCooldown(60);
      }
    } catch {
      setResendMessage('Could not resend email. Please try again.');
    }
    setTimeout(() => setResendMessage(''), 4000);
  };

  const handleOpenEmail = () => {
    RNLinking.openURL('mailto:');
  };

  const handleBackToLogin = async () => {
    try { await logout(); } catch {}
    onBackToLogin();
  };

  return (
    <NativeAuthLayout onBack={handleBackToLogin}>
      <AuthIcon name="mail" />
      <AuthTitle center>Check Your Email</AuthTitle>
      <AuthSub center>
        We sent a verification link to{'\n'}
        <AuthStrong>{email}</AuthStrong>{'\n'}
        Tap the link in the email to verify your account and get started.
      </AuthSub>

      {resendMessage ? (
        <AuthNotice tone={resendMessage.startsWith('Could not') ? 'error' : 'success'} alert>{resendMessage}</AuthNotice>
      ) : null}

      <AuthButton
        label={resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Verification Email'}
        onPress={handleResend}
        disabled={resendCooldown > 0}
        style={{ marginTop: 24 }}
      />
      <AuthButton label="Open Email App" variant="outline" onPress={handleOpenEmail} style={{ marginTop: 10 }} />

      <AuthHint>{"Didn't get it? Check spam."}</AuthHint>
      <AuthLink label="Try a different email" underline onPress={handleBackToLogin} />
      <AuthLink label="Back to Login" onPress={handleBackToLogin} />
    </NativeAuthLayout>
  );
};
