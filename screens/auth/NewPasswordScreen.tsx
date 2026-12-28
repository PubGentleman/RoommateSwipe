import React, { useState } from 'react';
import { View } from 'react-native';
import { ScreenKeyboardAwareScrollView } from '../../components/ScreenKeyboardAwareScrollView';
import { NativeAuthLayout, AuthTitle, AuthLabel, AuthInput, EyeToggle, AuthRule, AuthNotice, AuthButton } from '../../components/auth/AuthD3';
import { useConfirm } from '../../contexts/ConfirmContext';
import { supabase } from '../../lib/supabase';
import { forceLocalSignOut } from '../../utils/authSignOut';

interface Props {
  onComplete: () => void;
}

export const NewPasswordScreen: React.FC<Props> = ({ onComplete }) => {
  const { alert: showAlert } = useConfirm();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const hasMinLength = password.length >= 8;
  const passwordsMatch = password.length > 0 && password === confirmPassword;
  const canSubmit = hasMinLength && passwordsMatch && !isLoading;

  const handleReset = async () => {
    setError('');
    setIsLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message || 'Could not update password. The reset link may have expired.');
        setIsLoading(false);
        return;
      }
      // qa17: always clear the stored session locally, even if the server logout fails.
      await forceLocalSignOut(supabase.auth);
      await showAlert({ title: 'Password Updated', message: 'Your password has been reset. You can now log in with your new password.' });
      onComplete();
    } catch {
      setError('Something went wrong. Please try again.');
    }
    setIsLoading(false);
  };

  return (
    // Recovery mode has no separate exit handler, so the top bar shows the logo only.
    <NativeAuthLayout ScrollComponent={ScreenKeyboardAwareScrollView}>
      <AuthTitle>Create New Password</AuthTitle>

      <AuthLabel>New password</AuthLabel>
      <AuthInput
        placeholder="Enter new password"
        accessibilityLabel="New password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry={!showPassword}
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="newPassword"
        right={<EyeToggle shown={showPassword} onPress={() => setShowPassword(!showPassword)} label={showPassword ? 'Hide new password' : 'Show new password'} />}
      />

      <AuthLabel style={{ marginTop: 16 }}>Confirm password</AuthLabel>
      <AuthInput
        placeholder="Confirm new password"
        accessibilityLabel="Confirm password"
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        secureTextEntry={!showConfirm}
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="newPassword"
        right={<EyeToggle shown={showConfirm} onPress={() => setShowConfirm(!showConfirm)} label={showConfirm ? 'Hide confirm password' : 'Show confirm password'} />}
      />

      <View style={{ marginTop: 14, gap: 4 }}>
        <AuthRule ok={hasMinLength} label="At least 8 characters" />
        <AuthRule ok={passwordsMatch} label="Passwords match" />
      </View>

      {error ? <AuthNotice tone="error" alert>{error}</AuthNotice> : null}

      <AuthButton label={isLoading ? 'Updating...' : 'Reset Password'} onPress={handleReset} disabled={!canSubmit} style={{ marginTop: 20 }} />
    </NativeAuthLayout>
  );
};
