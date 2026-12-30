import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, Pressable, Platform, Image, ScrollView, KeyboardAvoidingView } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { Feather } from '../../components/VectorIcons';
import { LinearGradient } from 'expo-linear-gradient';
import { RhomeLogo } from '../../components/RhomeLogo';
import { SignUpFlow } from './SignUpFlow';
import { ForgotPasswordScreen } from './ForgotPasswordScreen';
import { ResetEmailSentScreen } from './ResetEmailSentScreen';
import { VerificationPendingScreen } from './VerificationPendingScreen';
import { SocialIconRow } from '../../components/auth/SocialIconRow';
import { useTheme } from '@/hooks/useTheme';
import { useNavigation, useRoute } from '@react-navigation/native';

import { palette } from '../../constants/tokens';
import { INVALID_LOGIN_MESSAGE, isInvalidLoginError } from '../../utils/authRecoveryGuidance';
type AuthView = 'login' | 'signup' | 'forgot' | 'resetSent' | 'verification';

import WebLoginScreen from '../web/WebLoginScreen';
import WebSignUpScreen from '../web/WebSignUpScreen';
export const LoginScreen = () => {
  const [webView, setWebView] = React.useState<'login' | 'signup'>('login');
  if (Platform.OS === 'web') {
    return webView === 'signup'
      ? <WebSignUpScreen onBackToLogin={() => setWebView('login')} />
      : <WebLoginScreen onSignUp={() => setWebView('signup')} />;
  }
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { login } = useAuth();
  const navigation = useNavigation<any>();
  const { alert: showAlert } = useConfirm();
  const insets = useSafeAreaInsets();
  // Option H1: the native welcome hero's "List a room" opens Login straight into sign-up (mode=signup).
  const route = useRoute<any>();
  const [authView, setAuthView] = useState<AuthView>(route?.params?.mode === 'signup' ? 'signup' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');

  if (authView === 'signup') {
    return <SignUpFlow
        onBackToLogin={() => setAuthView('login')}
        onExistingAccount={(existingEmail, destination) => {
          setEmail(existingEmail);
          setPassword('');
          setError('');
          setAuthView(destination);
        }}
      />;
  }

  if (authView === 'verification') {
    return (
      <VerificationPendingScreen
        email={pendingEmail}
        onVerified={() => setAuthView('login')}
        onBackToLogin={() => setAuthView('login')}
      />
    );
  }

  if (authView === 'forgot') {
    return (
      <ForgotPasswordScreen
        initialEmail={email}
        onResetSent={(sentEmail) => { setPendingEmail(sentEmail); setAuthView('resetSent'); }}
        onBackToLogin={() => setAuthView('login')}
      />
    );
  }

  if (authView === 'resetSent') {
    return (
      <ResetEmailSentScreen
        email={pendingEmail}
        onBackToLogin={() => setAuthView('login')}
      />
    );
  }

  const handleSubmit = async () => {
    setError('');
    setIsLoading(true);
    try {
      if (!email.trim()) { setError('Please enter your email address'); setIsLoading(false); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Please enter a valid email address'); setIsLoading(false); return; }
      if (!password || password.length < 6) { setError('Password must be at least 6 characters'); setIsLoading(false); return; }
      await login(email.trim().toLowerCase(), password);
    } catch (err: any) {
      const msg = (err?.message || '').toLowerCase();
      if (isInvalidLoginError(err)) {
        setError(INVALID_LOGIN_MESSAGE);
      } else if (msg.includes('email not confirmed')) {
        setPendingEmail(email.trim().toLowerCase());
        setAuthView('verification');
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
    <ScrollView
      contentContainerStyle={[styles.scrollContent, { paddingTop: insets.top }]}
      style={{ backgroundColor: theme.background }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      <View style={styles.header}>
        <View style={styles.logoWrap}>
          <RhomeLogo variant="horizontal" size="md" />
        </View>
        <View style={styles.heading}>
          <Text style={styles.headingTitle}>Welcome back</Text>
          <Text style={styles.headingSub}>
            Sign in to continue
          </Text>
        </View>
      </View>

      <View style={styles.content}>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Email</Text>
          <View style={[styles.inputWrap, emailFocused && styles.inputWrapFocused]}>
            <TextInput
              style={styles.input}
              placeholder="you@example.com"
              placeholderTextColor={theme.textFaint}
              value={email}
              onChangeText={(t) => { setEmail(t); if (error) setError(''); }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              autoComplete="off"
              textContentType="none"
              onFocus={() => setEmailFocused(true)}
              onBlur={() => setEmailFocused(false)}
            />
            <View style={styles.inputIconLeft} pointerEvents="none">
              <Feather name="mail" size={16} color={emailFocused ? theme.textMuted : theme.textFaint} />
            </View>
          </View>
        </View>

        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Password</Text>
          <View style={[styles.inputWrap, passwordFocused && styles.inputWrapFocused]}>
            <TextInput
              style={[styles.input, { paddingRight: 44 }]}
              placeholder="Enter your password"
              placeholderTextColor={theme.textFaint}
              value={password}
              onChangeText={(t) => { setPassword(t); if (error) setError(''); }}
              secureTextEntry={!showPassword}
              textContentType="none"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              onFocus={() => setPasswordFocused(true)}
              onBlur={() => setPasswordFocused(false)}
            />
            <View style={styles.inputIconLeft} pointerEvents="none">
              <Feather name="lock" size={16} color={passwordFocused ? theme.textMuted : theme.textFaint} />
            </View>
            <Pressable onPress={() => setShowPassword(!showPassword)} style={styles.inputIconRight} hitSlop={12}>
              <Feather name={showPassword ? 'eye' : 'eye-off'} size={20} color={theme.textMuted} />
            </Pressable>
          </View>
        </View>

        <View style={styles.forgotRow}>
          <Pressable hitSlop={8} onPress={() => setAuthView('forgot')}>
            <Text style={styles.forgotText}>Forgot password?</Text>
          </Pressable>
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Feather name="alert-circle" size={14} color={palette.coral} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <Pressable onPress={handleSubmit} disabled={isLoading} style={{ opacity: isLoading ? 0.5 : 1 }}>
          <LinearGradient
            colors={[palette.coral, '#e83a2a']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.submitBtn}
          >
            <Text style={styles.submitBtnText}>
              {isLoading ? 'Signing In...' : 'Sign In'}
            </Text>
            {!isLoading ? (
              <Feather name="arrow-right" size={16} color={theme.buttonText} />
            ) : null}
          </LinearGradient>
        </Pressable>

        <SocialIconRow failTitle="Sign In Failed" />

        <View style={styles.switchRow}>
          <Text style={styles.switchText}>Don't have an account? </Text>
          <Pressable onPress={() => setAuthView('signup')} hitSlop={8}>
            <Text style={styles.switchLink}>Sign Up</Text>
          </Pressable>
        </View>

        <View style={styles.legalLinksRow}>
          <Pressable onPress={() => navigation.navigate('PrivacyPolicy')} hitSlop={8} accessibilityRole="link">
            <Text style={styles.legalLink}>Privacy Policy</Text>
          </Pressable>
          <Text style={styles.legalDot}>·</Text>
          <Pressable onPress={() => navigation.navigate('TermsOfService')} hitSlop={8} accessibilityRole="link">
            <Text style={styles.legalLink}>Terms</Text>
          </Pressable>
          <Text style={styles.legalDot}>·</Text>
          <Pressable onPress={() => navigation.navigate('FairHousing')} hitSlop={8} accessibilityRole="link">
            <Text style={styles.legalLink}>Fair Housing</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  scrollContent: {
    paddingBottom: 40,
  },
  header: {
    paddingHorizontal: 28,
    paddingTop: 24,
    alignItems: 'center',
  },
  logoWrap: {
    marginBottom: 32,
  },
  heading: {
    alignItems: 'center',
    marginBottom: 28,
  },
  headingTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -0.5,
    lineHeight: 30,
    marginBottom: 6,
    textAlign: 'center',
  },
  headingSub: {
    fontSize: 14,
    fontWeight: '400',
    color: theme.textMuted,
    lineHeight: 21,
    textAlign: 'center',
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
  },
  field: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 14,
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
    fontWeight: '400' as const,
    color: theme.text,
    backgroundColor: theme.inputBackground,
    borderRadius: 14,
  },
  inputIconLeft: {
    position: 'absolute' as const,
    left: 12,
    top: 0,
    bottom: 0,
    justifyContent: 'center' as const,
  },
  inputIconRight: {
    position: 'absolute' as const,
    right: 12,
    top: 0,
    bottom: 0,
    justifyContent: 'center' as const,
    padding: 4,
  },
  legalLinksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 18,
  },
  legalLink: {
    fontSize: 14,
    color: theme.textFaint,
    textDecorationLine: 'underline',
  },
  legalDot: {
    fontSize: 14,
    color: theme.textFaint,
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginTop: 2,
    marginBottom: 20,
  },
  forgotText: {
    fontSize: 14,
    fontWeight: '600',
    color: palette.coral,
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
    fontSize: 14,
    fontWeight: '500',
    color: palette.coral,
    flex: 1,
  },
  submitBtn: {
    height: 54,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 20,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 20,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: theme.surface2,
  },
  orText: {
    fontSize: 14,
    color: theme.textFaint,
  },
  socialRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    marginBottom: 26,
  },
  socialIconBtn: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  googleIcon: {
    width: 24,
    height: 24,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  switchText: {
    fontSize: 14,
    color: theme.textMuted,
  },
  switchLink: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.coral,
  },
});
