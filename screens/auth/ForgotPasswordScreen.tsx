import React, { useState } from 'react';
import WebForgotPasswordScreen from '../web/WebForgotPasswordScreen';
import { Platform } from 'react-native';
import { ScreenKeyboardAwareScrollView } from '../../components/ScreenKeyboardAwareScrollView';
import { NativeAuthLayout, AuthTitle, AuthSub, AuthLabel, AuthInput, AuthNotice, AuthButton, AuthLink } from '../../components/auth/AuthD3';
import { supabase } from '../../lib/supabase';
import { formatAuthErrorMessage } from '../../utils/authErrorMessage';

interface Props {
  onResetSent: (email: string) => void;
  initialEmail?: string;
  onBackToLogin: () => void;
}

export const ForgotPasswordScreen: React.FC<Props> = ({ onResetSent, onBackToLogin, initialEmail }) => {
  if (Platform.OS === 'web') return <WebForgotPasswordScreen />;
  const [email, setEmail] = useState(initialEmail || '');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSendReset = async () => {
    setError('');
    const trimmed = email.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Please enter a valid email address.');
      return;
    }
    setIsLoading(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: 'rhome://auth/reset-password',
      });
      if (resetError) {
        setError(formatAuthErrorMessage(resetError, 'Could not send a reset link. Please try again.'));
        return;
      }
      onResetSent(trimmed);
    } catch {
      setError('Could not send a reset link. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <NativeAuthLayout onBack={onBackToLogin} ScrollComponent={ScreenKeyboardAwareScrollView}>
      <AuthTitle>Reset Password</AuthTitle>
      <AuthSub>
        Enter the email address you signed up with and we'll send you a link to reset your password.
      </AuthSub>

      <AuthLabel>Email address</AuthLabel>
      <AuthInput
        placeholder="you@example.com"
        accessibilityLabel="Email address"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={handleSendReset}
      />

      {error ? <AuthNotice tone="error" alert>{error}</AuthNotice> : null}

      <AuthButton label={isLoading ? 'Sending...' : 'Send Reset Link'} onPress={handleSendReset} disabled={isLoading} style={{ marginTop: 20 }} />
      <AuthLink label="Back to Login" onPress={onBackToLogin} style={{ marginTop: 8 }} />
    </NativeAuthLayout>
  );
};
