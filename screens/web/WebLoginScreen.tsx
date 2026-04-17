import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Platform, ScrollView, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { C, R, Avatar, Button, WebPage } from './_shell';

export default function WebLoginScreen({ onSignUp }: { onSignUp?: () => void } = {}) {
  const nav = useNavigation<any>();
  const { login } = useAuth();
  const { width } = useWindowDimensions();
  const showSide = width >= 900;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const onSubmit = async () => {
    setErr(null); setBusy(true);
    try { await login?.(email, password); }
    catch (e: any) { setErr(e?.message || 'Login failed'); }
    finally { setBusy(false); }
  };

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ minHeight: '100vh' as any }}>
      <View style={[s.layout, !showSide && { flexDirection: 'column' }]}>
        <View style={s.formSide}>
          <Text style={s.logo}>Rhome<Text style={{ color: C.primary }}>.</Text></Text>

          <View style={s.formInner}>
            <Text style={s.h1}>Welcome back</Text>
            <Text style={s.sub}>Pick up where you left off.</Text>

            <View style={{ gap: 12, marginBottom: 24 }}>
              <Pressable style={s.oauthBtn}><Text style={{ fontSize: 16 }}>🔵</Text><Text style={s.oauthText}>Continue with Google</Text></Pressable>
              <Pressable style={s.oauthBtn}><Text style={{ fontSize: 16 }}>⬛</Text><Text style={s.oauthText}>Continue with Apple</Text></Pressable>
            </View>

            <View style={s.divider}>
              <View style={s.dividerLine} />
              <Text style={s.dividerText}>OR</Text>
              <View style={s.dividerLine} />
            </View>

            <View style={{ gap: 16 }}>
              <View>
                <Text style={s.label}>Email</Text>
                <TextInput value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={C.ink4} style={s.input} keyboardType="email-address" autoCapitalize="none" />
              </View>
              <View>
                <Text style={s.label}>Password</Text>
                <TextInput value={password} onChangeText={setPassword} placeholder="••••••••" placeholderTextColor={C.ink4} style={s.input} secureTextEntry />
              </View>
              <Pressable onPress={() => { try { nav.navigate('ForgotPassword' as any); } catch {} }} style={{ alignSelf: 'flex-end' }}>
                <Text style={{ fontSize: 14, color: C.primaryDark, fontWeight: '600' }}>Forgot password?</Text>
              </Pressable>
              {err ? <Text style={{ color: C.error, fontSize: 13 }}>{err}</Text> : null}
              <Button label={busy ? 'Logging in...' : 'Log in'} size="lg" full onPress={onSubmit} />
            </View>

            <Text style={s.bottomLink}>
              Don't have an account?{' '}
              <Text style={{ color: C.primaryDark, fontWeight: '700' }} onPress={() => onSignUp ? onSignUp() : (nav as any).navigate?.('SignUp')}>Sign up</Text>
            </Text>
          </View>

          <Text style={s.copyright}>© 2026 Rhome, Inc.</Text>
        </View>

        {showSide ? (
          <View style={s.brandSide}>
            <View style={{ maxWidth: 500, gap: 24 }}>
              <Text style={s.quote}>"I found my roommates and our apartment in a week. Rhome genuinely changed my life."</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar initials="JM" size={48} gradient={['rgba(255,255,255,0.4)', 'rgba(255,255,255,0.2)']} />
                <View>
                  <Text style={{ fontWeight: '700', color: '#fff' }}>Jenna M.</Text>
                  <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 14 }}>Rhome user since 2025</Text>
                </View>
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
  formInner: { maxWidth: 400, width: '100%', alignSelf: 'center', paddingVertical: 40 },
  h1: { fontSize: 28, fontWeight: '800', color: C.ink, marginBottom: 12 },
  sub: { fontSize: 15, color: C.ink3, marginBottom: 32 },
  oauthBtn: {
    flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center',
    paddingVertical: 14, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg,
  },
  oauthText: { fontSize: 14, fontWeight: '600', color: C.ink },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 16, marginVertical: 24 },
  dividerLine: { flex: 1, height: 1, backgroundColor: C.line },
  dividerText: { fontSize: 12, color: C.ink4, fontWeight: '600' },
  label: { fontSize: 13, color: C.ink2, fontWeight: '600', marginBottom: 6 },
  input: {
    paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10,
    borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink,
    ...(({ outlineStyle: 'none' } as any)),
  },
  bottomLink: { textAlign: 'center', marginTop: 32, color: C.ink3, fontSize: 14 },
  copyright: { fontSize: 13, color: C.ink4 },
  brandSide: {
    flex: 1, padding: 60, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.primary,
    ...(Platform.OS === 'web' ? ({ background: 'linear-gradient(135deg, #FF6B6B, #4ECDC4)' } as any) : {}),
  },
  quote: { fontSize: 26, fontWeight: '800', color: '#fff', lineHeight: 34, letterSpacing: -0.5 },
});
