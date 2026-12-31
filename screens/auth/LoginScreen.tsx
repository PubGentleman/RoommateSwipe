import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  Platform,
  ScrollView,
  KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { Feather } from '../../components/VectorIcons';
import { RhomeLogo } from '../../components/RhomeLogo';
import { SignUpFlow } from './SignUpFlow';
import { ForgotPasswordScreen } from './ForgotPasswordScreen';
import { ResetEmailSentScreen } from './ResetEmailSentScreen';
import { VerificationPendingScreen } from './VerificationPendingScreen';
import { SocialIconRow } from '../../components/auth/SocialIconRow';
import { useNavigation, useRoute } from '@react-navigation/native';
import { INVALID_LOGIN_MESSAGE, isInvalidLoginError } from '../../utils/authRecoveryGuidance';
import { D3B2, D3PrimaryButton, FONT_DISPLAY, FONT_SANS } from '../../components/d3/batch2Tokens';
import WebLoginScreen from '../web/WebLoginScreen';
import WebSignUpScreen from '../web/WebSignUpScreen';

type AuthView = 'login' | 'signup' | 'forgot' | 'resetSent' | 'verification';

export const LoginScreen = () => {
  const [webView, setWebView] = React.useState<'login' | 'signup'>('login');
  if (Platform.OS === 'web') {
    return webView === 'signup'
      ? <WebSignUpScreen onBackToLogin={() => setWebView('login')} />
      : <WebLoginScreen onSignUp={() => setWebView('signup')} />;
  }

  const { login } = useAuth();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const route = useRoute<any>();
  const [authView, setAuthView] = useState<AuthView>(route?.params?.mode === 'signup' ? 'signup' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');

  if (authView === 'signup') {
    return (
      <SignUpFlow
        onBackToLogin={() => setAuthView('login')}
        onExistingAccount={(existingEmail, destination) => {
          setEmail(existingEmail);
          setPassword('');
          setError('');
          setAuthView(destination);
        }}
      />
    );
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
      if (!email.trim()) { setError('Enter your email and password.'); setIsLoading(false); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid email address.'); setIsLoading(false); return; }
      if (!password || password.length < 6) { setError('Password must be at least 6 characters.'); setIsLoading(false); return; }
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
      style={st.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={st.screen}
        contentContainerStyle={[
          st.scrollContent,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 28 },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        testID="native-login-screen"
      >
        <View style={st.wrap}>
          <View style={st.brandTop}>
            <View style={st.logoWrap}>
              <View style={{ transform: [{ scale: 28 / 48 }] }}>
                <RhomeLogo size="md" darkBackground={false} />
              </View>
            </View>
            <Text style={[st.topBadge, FONT_SANS]}>NYC only · 18+</Text>
          </View>

          <View style={st.card}>
            <View style={st.headGroup}>
              <Text style={[st.h1, FONT_DISPLAY]} accessibilityRole="header">Log in to Rhome</Text>
              <Text style={[st.lead, FONT_SANS]}>Welcome back. Pick up where you left off in NYC.</Text>
            </View>

            <SocialIconRow failTitle="Sign In Failed" mode="login" dividerPosition="bottom" />

            <View style={st.field}>
              <Text style={[st.lbl, FONT_SANS]}>Email address</Text>
              <TextInput
                style={[st.input, FONT_SANS]}
                placeholder="you@example.com"
                placeholderTextColor={D3B2.ink2}
                value={email}
                onChangeText={(t) => { setEmail(t); if (error) setError(''); }}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                autoComplete="email"
                textContentType="emailAddress"
                editable={!isLoading}
                accessibilityLabel="Email address"
                testID="native-login-email"
              />
            </View>

            <View style={st.field}>
              <View style={st.pwLabelRow}>
                <Text style={[st.lbl, FONT_SANS]}>Password</Text>
                <Pressable onPress={() => setAuthView('forgot')} accessibilityRole="link" hitSlop={8}>
                  <Text style={[st.link, FONT_SANS]}>Forgot password?</Text>
                </Pressable>
              </View>
              <View style={st.pwWrap}>
                <TextInput
                  style={[st.input, FONT_SANS, { paddingRight: 48, flex: 1 }]}
                  placeholder="Enter your password"
                  placeholderTextColor={D3B2.ink2}
                  value={password}
                  onChangeText={(t) => { setPassword(t); if (error) setError(''); }}
                  secureTextEntry={!showPassword}
                  textContentType="password"
                  autoComplete="password"
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                  editable={!isLoading}
                  accessibilityLabel="Password"
                  testID="native-login-password"
                />
                <Pressable
                  onPress={() => setShowPassword((v) => !v)}
                  style={st.pwToggle}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  hitSlop={6}
                >
                  <Feather name={showPassword ? 'eye' : 'eye-off'} size={18} color={D3B2.ink2} />
                </Pressable>
              </View>
            </View>

            {error ? (
              <View style={st.errBanner} accessibilityRole="alert" testID="native-login-error">
                <Text style={[st.errText, FONT_SANS]}>{error}</Text>
              </View>
            ) : null}

            <D3PrimaryButton
              title="Log in"
              loadingTitle="Logging in…"
              loading={isLoading}
              disabled={isLoading}
              onPress={handleSubmit}
              testID="native-login-submit"
            />

            <View style={st.footerRow}>
              <Text style={[st.sub, FONT_SANS]}>Don&apos;t have an account? </Text>
              <Pressable onPress={() => setAuthView('signup')} accessibilityRole="link" hitSlop={8}>
                <Text style={[st.link, FONT_SANS]}>Sign up</Text>
              </Pressable>
            </View>
            <View style={[st.footerRow, { gap: 12, marginTop: 4 }]}>
              <Pressable onPress={() => navigation.navigate('TermsOfService')} accessibilityRole="link" hitSlop={6}>
                <Text style={[st.sub, FONT_SANS]}>Terms</Text>
              </Pressable>
              <Pressable onPress={() => navigation.navigate('PrivacyPolicy')} accessibilityRole="link" hitSlop={6}>
                <Text style={[st.sub, FONT_SANS]}>Privacy</Text>
              </Pressable>
              <Pressable onPress={() => navigation.navigate('FairHousing')} accessibilityRole="link" hitSlop={6}>
                <Text style={[st.sub, FONT_SANS]}>Fair Housing</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default LoginScreen;

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: D3B2.canvas },
  scrollContent: { flexGrow: 1, paddingHorizontal: 16, alignItems: 'center' },
  wrap: { width: '100%', maxWidth: 520, gap: 16 },
  brandTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  logoWrap: { height: 28, justifyContent: 'center', alignItems: 'flex-start' },
  topBadge: { fontSize: 14, fontWeight: '700', color: D3B2.ink },
  card: {
    backgroundColor: D3B2.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: D3B2.line,
    paddingVertical: 22,
    paddingHorizontal: 20,
    gap: 16,
  },
  headGroup: { gap: 6 },
  h1: { fontSize: 26, fontWeight: '800', color: D3B2.ink, letterSpacing: -0.5, lineHeight: 31 },
  lead: { fontSize: 15, color: D3B2.ink2, lineHeight: 22 },
  field: { gap: 6 },
  lbl: { fontSize: 14, fontWeight: '600', color: D3B2.ink },
  pwLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  sub: { fontSize: 14, color: D3B2.ink2 },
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
  footerRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' },
  link: { fontSize: 14, fontWeight: '600', color: D3B2.link },
});
