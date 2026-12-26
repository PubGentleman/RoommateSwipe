import React, { useState } from 'react';
import WebForgotPasswordScreen from '../web/WebForgotPasswordScreen';
import { View, Text, TextInput, StyleSheet, Pressable, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenKeyboardAwareScrollView } from '../../components/ScreenKeyboardAwareScrollView';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '../../components/VectorIcons';
import { supabase } from '../../lib/supabase';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../../constants/tokens';
interface Props {
  onResetSent: (email: string) => void;
  onBackToLogin: () => void;
}

export const ForgotPasswordScreen: React.FC<Props> = ({ onResetSent, onBackToLogin }) => {
  if (Platform.OS === 'web') return <WebForgotPasswordScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [emailFocused, setEmailFocused] = useState(false);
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
      await supabase.auth.resetPasswordForEmail(trimmed, {
        redirectTo: 'rhome://auth/reset-password',
      });
    } catch {}
    setIsLoading(false);
    onResetSent(trimmed);
  };

  return (
    <ScreenKeyboardAwareScrollView
      contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top + 12 }]}
      style={{ backgroundColor: theme.background }}
    >
      <View style={styles.header}>
        <Pressable onPress={onBackToLogin} hitSlop={12} style={styles.backRow}>
          <Feather name="arrow-left" size={20} color={theme.text} />
          <Text style={styles.headerTitle}>Reset Password</Text>
        </Pressable>
      </View>

      <View style={styles.content}>
        <Text style={styles.description}>
          Enter the email address you signed up with and we'll send you a link to reset your password.
        </Text>

        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Email address</Text>
          <View style={[styles.inputWrap, emailFocused && styles.inputWrapFocused]}>
            <TextInput
              style={styles.input}
              placeholder="you@example.com"
              placeholderTextColor={theme.textFaint}
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              onFocus={() => setEmailFocused(true)}
              onBlur={() => setEmailFocused(false)}
            />
            <View style={styles.inputIconLeft} pointerEvents="none">
              <Feather name="mail" size={16} color={emailFocused ? theme.textMuted : theme.textFaint} />
            </View>
          </View>
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Feather name="alert-circle" size={14} color={palette.coral} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Pressable onPress={handleSendReset} disabled={isLoading} style={{ opacity: isLoading ? 0.5 : 1 }}>
          <LinearGradient
            colors={[palette.coral, '#e83a2a']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.submitBtn}
          >
            <Text style={styles.submitBtnText}>
              {isLoading ? 'Sending...' : 'Send Reset Link'}
            </Text>
          </LinearGradient>
        </Pressable>

        <Pressable onPress={onBackToLogin} hitSlop={8} style={styles.backLink}>
          <Text style={styles.backLinkText}>Back to Login</Text>
        </Pressable>
      </View>
    </ScreenKeyboardAwareScrollView>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  scrollContent: {
    paddingBottom: 40,
  },
  header: {
    paddingHorizontal: 20,
    marginBottom: 32,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: theme.text,
  },
  content: {
    paddingHorizontal: 24,
  },
  description: {
    fontSize: 14,
    color: theme.textMuted,
    lineHeight: 21,
    marginBottom: 28,
  },
  field: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: theme.textFaint,
    marginBottom: 6,
    marginLeft: 2,
  },
  inputWrap: {
    position: 'relative' as const,
    borderWidth: 1,
    borderColor: theme.surface3,
    borderRadius: 14,
    overflow: 'hidden' as const,
  },
  inputWrapFocused: {
    borderColor: '#F06464',
  },
  input: {
    width: '100%' as const,
    paddingVertical: 14,
    paddingLeft: 40,
    paddingRight: 12,
    fontSize: 15,
    color: theme.text,
    backgroundColor: '#242538',
    borderRadius: 14,
  },
  inputIconLeft: {
    position: 'absolute' as const,
    left: 12,
    top: 0,
    bottom: 0,
    justifyContent: 'center' as const,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,107,91,0.1)',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '500',
    color: palette.coral,
    flex: 1,
  },
  submitBtn: {
    height: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
    letterSpacing: 0.2,
  },
  backLink: {
    alignItems: 'center',
  },
  backLinkText: {
    fontSize: 13,
    color: theme.textMuted,
    fontWeight: '500',
  },
});
