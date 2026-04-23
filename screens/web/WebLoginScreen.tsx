import React from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Platform, ScrollView, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { Btn } from './host/_shell';
import { notify } from './_actions';
import { supabase } from '../../lib/supabase';
import { signInWithGoogle, signInWithApple } from '../../services/socialAuthService';

const C = {
  bg: '#FFFFFF', ink: '#0F172A', ink2: '#334155', ink3: '#64748B',
  primary: '#FF6B6B', secondary: '#4ECDC4', line: '#E2E8F0',
};

export default function WebLoginScreen() {
  const navigation = useNavigation<any>();
  const { login } = useAuth();
  const { width } = useWindowDimensions();
  const isNarrow = width < 768;
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const onLogin = async () => {
    if (!email.trim() || !password.trim()) { notify('Enter your email and password'); return; }
    setBusy(true);
    try {
      await login(email.trim(), password);
    } catch (e: any) {
      notify(e?.message || 'Could not sign in');
    } finally {
      setBusy(false);
    }
  };
  const goSignup = () => { try { navigation.navigate('WebSignUp' as any); } catch { /* no-op */ } };

  const onGoogle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await signInWithGoogle();
      if (!res.success && res.error) notify(res.error);
    } catch (e: any) {
      notify(e?.message || 'Google sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const onApple = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await signInWithApple();
      if (!res.success && res.error) notify(res.error);
    } catch (e: any) {
      notify(e?.message || 'Apple sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#fff' }} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={[s.split, isNarrow && { flexDirection: 'column' }]}>
        <View style={s.left}>
          <View style={s.form}>
            <Text style={s.logo}>Rhome<Text style={{ color: C.primary }}>.</Text></Text>
            <Text style={s.h1}>Welcome back</Text>
            <Text style={s.lead}>Log in to your roommate finder account</Text>

            <View style={{ gap: 14, marginBottom: 16 }}>
              <View>
                <Text style={s.lbl}>Email</Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={C.ink3}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={s.input}
                />
              </View>
              <View>
                <Text style={s.lbl}>Password</Text>
                <View style={s.pwWrap}>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="••••••••"
                    placeholderTextColor={C.ink3}
                    secureTextEntry={!showPassword}
                    style={[s.input, { paddingRight: 44, flex: 1 }]}
                  />
                  <Pressable
                    onPress={() => setShowPassword((v) => !v)}
                    style={s.pwToggle}
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <Feather name={showPassword ? 'eye' : 'eye-off'} size={18} color={C.ink2} />
                  </Pressable>
                </View>
              </View>
              <Pressable
                onPress={async () => {
                  const e = email.trim().toLowerCase();
                  if (!e) { notify('Enter your email above first'); return; }
                  try {
                    const redirectTo = Platform.OS === 'web' && typeof window !== 'undefined'
                      ? `${window.location.origin}/auth/new-password`
                      : undefined;
                    const { error } = await supabase.auth.resetPasswordForEmail(
                      e,
                      redirectTo ? { redirectTo } : undefined,
                    );
                    if (error) throw error;
                    notify('Reset link sent — check your email');
                  } catch (err: any) { notify(err?.message || 'Could not send reset link'); }
                }}
                style={{ alignSelf: 'flex-end' }}
              >
                <Text style={{ color: C.primary, fontSize: 13, fontWeight: '600' }}>Forgot password?</Text>
              </Pressable>
              <Btn label={busy ? 'Logging in…' : 'Log in'} full onPress={onLogin} />
            </View>

            <View style={s.orRow}>
              <View style={s.orLine} />
              <Text style={s.orText}>or continue with</Text>
              <View style={s.orLine} />
            </View>

            <View style={{ flexDirection: 'row', gap: 12, marginBottom: 24 }}>
              <Btn label="Continue with Google" variant="outline" full onPress={onGoogle} style={{ flex: 1 }} />
              <Btn label="Continue with Apple" variant="outline" full onPress={onApple} style={{ flex: 1 }} />
            </View>

            <Text style={{ textAlign: 'center', fontSize: 13, color: C.ink2 }}>
              Don't have an account? <Text onPress={goSignup} style={{ color: C.primary, fontWeight: '700' }}>Sign up</Text>
            </Text>
          </View>
        </View>

        {isNarrow ? null : <View style={s.right}>
          <View style={{ alignItems: 'center', maxWidth: 360 }}>
            <Feather name="message-circle" size={56} color="#fff" style={{ marginBottom: 24 }} />
            <Text style={s.quote}>"Finding the right roommate changed my life. Rhome made it so easy!"</Text>
            <View style={s.quoteRow}>
              <View style={s.qAvatar}><Text style={{ color: '#fff', fontWeight: '700' }}>JM</Text></View>
              <View>
                <Text style={{ color: '#fff', fontWeight: '700' }}>Jessica Martinez</Text>
                <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 13 }}>Brooklyn, NY</Text>
              </View>
            </View>
            <Feather name="home" size={56} color="#fff" style={{ marginTop: 24 }} />
          </View>
        </View>}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  split: { flexDirection: 'row', minHeight: '100vh' as any, backgroundColor: '#fff' },
  left: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, backgroundColor: '#fff' },
  form: { width: '100%' as any, maxWidth: 400 },
  logo: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 28 },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 8 },
  lead: { fontSize: 16, color: C.ink2, marginBottom: 28 },
  lbl: { fontSize: 13, fontWeight: '700', color: C.ink, marginBottom: 8 },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  pwWrap: { position: 'relative', justifyContent: 'center' },
  pwToggle: { position: 'absolute', right: 6, top: 0, bottom: 0, width: 38, alignItems: 'center', justifyContent: 'center' },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 22 },
  orLine: { flex: 1, height: 1, backgroundColor: C.line },
  orText: { fontSize: 12, color: C.ink3, fontWeight: '600' },
  right: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, ...(Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #FF6B6B 0%, #4ECDC4 100%)' } as any) : { backgroundColor: '#FF6B6B' }) },
  quote: { color: '#fff', fontSize: 18, fontStyle: 'italic', lineHeight: 28, marginBottom: 24, textAlign: 'center' },
  quoteRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  qAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.3)', alignItems: 'center', justifyContent: 'center' },
});
