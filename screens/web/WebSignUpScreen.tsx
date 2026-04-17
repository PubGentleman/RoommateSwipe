import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Platform, ScrollView, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { C, R, Button, WebPage } from './_shell';

export default function WebSignUpScreen({ onBackToLogin }: { onBackToLogin?: () => void } = {}) {
  const nav = useNavigation<any>();
  const { signup } = useAuth() as any;
  const { width } = useWindowDimensions();
  const showSide = width >= 900;
  const [role, setRole] = useState<'renter' | 'host'>('renter');
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async () => {
    if (!agree) { setErr('Please accept the Terms and Privacy Policy.'); return; }
    setErr(null); setBusy(true);
    try {
      await signup?.({ email, password, firstName: first, lastName: last, role });
    } catch (e: any) {
      setErr(e?.message || 'Sign up failed');
    } finally { setBusy(false); }
  };

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ minHeight: '100vh' as any }}>
      <View style={[s.layout, !showSide && { flexDirection: 'column' }]}>
        <View style={s.formSide}>
          <Text style={s.logo}>Rhome<Text style={{ color: C.primary }}>.</Text></Text>

          <View style={s.formInner}>
            <Text style={s.h1}>Create your account</Text>
            <Text style={s.sub}>Your next home is 3 minutes away.</Text>

            <View style={s.roleTabs}>
              <Pressable style={[s.roleTab, role === 'renter' && s.roleTabActive]} onPress={() => setRole('renter')}>
                <Text style={[s.roleTabText, role === 'renter' && s.roleTabTextActive]}>I'm looking for a place</Text>
              </Pressable>
              <Pressable style={[s.roleTab, role === 'host' && s.roleTabActive]} onPress={() => setRole('host')}>
                <Text style={[s.roleTabText, role === 'host' && s.roleTabTextActive]}>I'm a host</Text>
              </Pressable>
            </View>

            <View style={{ gap: 12, marginBottom: 24 }}>
              <Pressable style={s.oauthBtn}><Text style={s.oauthText}>Continue with Google</Text></Pressable>
              <Pressable style={s.oauthBtn}><Text style={s.oauthText}>Continue with Apple</Text></Pressable>
            </View>

            <View style={s.divider}>
              <View style={s.dividerLine} /><Text style={s.dividerText}>OR</Text><View style={s.dividerLine} />
            </View>

            <View style={{ gap: 14 }}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>First name</Text>
                  <TextInput value={first} onChangeText={setFirst} placeholder="Alex" placeholderTextColor={C.ink4} style={s.input} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>Last name</Text>
                  <TextInput value={last} onChangeText={setLast} placeholder="Chen" placeholderTextColor={C.ink4} style={s.input} />
                </View>
              </View>
              <View>
                <Text style={s.label}>Email</Text>
                <TextInput value={email} onChangeText={setEmail} placeholder="alex@example.com" placeholderTextColor={C.ink4} style={s.input} autoCapitalize="none" keyboardType="email-address" />
              </View>
              <View>
                <Text style={s.label}>Password</Text>
                <TextInput value={password} onChangeText={setPassword} placeholder="At least 8 characters" placeholderTextColor={C.ink4} style={s.input} secureTextEntry />
              </View>

              <Pressable onPress={() => setAgree(!agree)} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 4 }}>
                <View style={[s.checkbox, agree && { backgroundColor: C.primary, borderColor: C.primary }]}>
                  {agree ? <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>✓</Text> : null}
                </View>
                <Text style={{ fontSize: 13, color: C.ink3, flex: 1, lineHeight: 18 }}>
                  I agree to the <Text style={{ color: C.primaryDark, fontWeight: '600' }}>Terms</Text> and{' '}
                  <Text style={{ color: C.primaryDark, fontWeight: '600' }}>Privacy Policy</Text>
                </Text>
              </Pressable>

              {err ? <Text style={{ color: C.error, fontSize: 13 }}>{err}</Text> : null}
              <Button label={busy ? 'Creating...' : 'Create account'} size="lg" full onPress={onSubmit} />
            </View>

            <Text style={s.bottomLink}>
              Already have an account?{' '}
              <Text style={{ color: C.primaryDark, fontWeight: '700' }} onPress={() => onBackToLogin ? onBackToLogin() : (nav as any).navigate?.('Login')}>Log in</Text>
            </Text>
          </View>

          <Text style={s.copyright}>© 2026 Rhome, Inc.</Text>
        </View>

        {showSide ? (
          <View style={s.brandSide}>
            <View style={{ maxWidth: 500, gap: 24 }}>
              <Text style={s.h2white}>Join 10,000+ New Yorkers finding home.</Text>
              <View style={{ gap: 16 }}>
                {['100% free core features', 'Every listing verified', 'AI-powered roommate matching', 'Private encrypted messages'].map((t) => (
                  <View key={t} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <Text style={{ color: '#fff', fontSize: 18 }}>✓</Text>
                    <Text style={{ color: '#fff', fontSize: 17 }}>{t}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        ) : null}
      </View>
    </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  layout: { flex: 1, flexDirection: 'row', minHeight: '100vh' as any },
  formSide: { flex: 1, padding: 40, justifyContent: 'space-between', backgroundColor: C.bg2 },
  logo: { fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.8 },
  formInner: { maxWidth: 440, width: '100%', alignSelf: 'center', paddingVertical: 24 },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 8 },
  sub: { fontSize: 15, color: C.ink3, marginBottom: 24 },
  roleTabs: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: 999, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, marginBottom: 24 },
  roleTab: { flex: 1, paddingVertical: 10, borderRadius: 999, alignItems: 'center' },
  roleTabActive: { backgroundColor: C.primary },
  roleTabText: { fontSize: 13, color: C.ink3, fontWeight: '600' },
  roleTabTextActive: { color: '#fff', fontWeight: '700' },
  oauthBtn: { paddingVertical: 14, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, alignItems: 'center' },
  oauthText: { fontSize: 14, fontWeight: '600', color: C.ink },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 16, marginVertical: 20 },
  dividerLine: { flex: 1, height: 1, backgroundColor: C.line },
  dividerText: { fontSize: 12, color: C.ink4, fontWeight: '600' },
  label: { fontSize: 13, color: C.ink2, fontWeight: '600', marginBottom: 6 },
  input: {
    paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10,
    borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink,
    ...(({ outlineStyle: 'none' } as any)),
  },
  checkbox: {
    width: 18, height: 18, borderRadius: 4, borderWidth: 2, borderColor: C.line,
    alignItems: 'center', justifyContent: 'center', marginTop: 1,
  },
  bottomLink: { textAlign: 'center', marginTop: 24, color: C.ink3, fontSize: 14 },
  copyright: { fontSize: 13, color: C.ink4 },
  brandSide: {
    flex: 1, padding: 60, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.secondary,
    ...(Platform.OS === 'web' ? ({ background: 'linear-gradient(135deg, #4ECDC4, #5B7FFF)' } as any) : {}),
  },
  h2white: { fontSize: 28, fontWeight: '800', color: '#fff', lineHeight: 36, letterSpacing: -0.5 },
});
