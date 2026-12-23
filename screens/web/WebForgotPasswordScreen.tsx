import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, Platform } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { C, Button, WebPage } from './_shell';
import { supabase } from '../../lib/supabase';
import { WebBrandLogo } from '../../components/WebBrandLogo';
import { isValidEmailFormat } from '../../utils/signupValidation';

export default function WebForgotPasswordScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const [email, setEmail] = useState<string>(() => (typeof route?.params?.email === 'string' ? route.params.email : ''));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const trimmed = email.trim();
  const validEmail = isValidEmailFormat(trimmed);

  const onSend = async () => {
    setErrorMsg(null);
    if (!trimmed) { setErrorMsg('Please enter your email address.'); return; }
    if (!validEmail) { setErrorMsg('Enter a valid email address.'); return; }
    setBusy(true);
    try {
      const redirectTo = Platform.OS === 'web' && typeof window !== 'undefined'
        ? `${window.location.origin}/auth/new-password`
        : undefined;
      const { error } = await supabase.auth.resetPasswordForEmail(
        trimmed,
        redirectTo ? { redirectTo } : undefined,
      );
      if (error) { setErrorMsg(error.message); return; }
      try { navigation.navigate('WebResetEmailSent', { email: trimmed }); } catch { /* no-op */ }
    } finally {
      setBusy(false);
    }
  };
  const onBack = () => { try { navigation.navigate('Login'); } catch { /* no-op */ } };
  return (
    <WebPage>
    <View style={s.page}>
      <View style={s.card}>
        <WebBrandLogo height={40} />
        <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink, marginTop: 24 }}>Forgot password?</Text>
        <Text style={{ fontSize: 14, color: C.ink3, marginTop: 6 }}>Enter your email and we'll send a reset link</Text>

        <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginTop: 24, marginBottom: 6 }}>Email</Text>
        <TextInput
          value={email}
          onChangeText={(v) => { setEmail(v); if (errorMsg) setErrorMsg(null); }}
          placeholder="you@example.com"
          placeholderTextColor={C.ink4}
          style={s.input}
          keyboardType="email-address"
          autoCapitalize="none"
          accessibilityLabel="Email address"
        />
        {trimmed.length > 0 && !validEmail ? (
          <Text accessibilityRole="alert" style={{ fontSize: 12, color: C.error, marginTop: 6, fontWeight: '600' }}>Enter a valid email address.</Text>
        ) : errorMsg ? (
          <Text accessibilityRole="alert" style={{ fontSize: 12, color: C.error, marginTop: 6, fontWeight: '600' }}>{errorMsg}</Text>
        ) : null}

        <Button label={busy ? 'Sending…' : 'Send reset link'} full disabled={!validEmail || busy} onPress={onSend} style={{ marginTop: 20 }} />
        <Text accessibilityRole="link" onPress={onBack} style={{ fontSize: 13, color: C.primary, fontWeight: '600', textAlign: 'center', marginTop: 16 }}>← Back to login</Text>
      </View>
    </View>
    </WebPage>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 420, backgroundColor: C.bg, padding: 32, borderRadius: 16, borderWidth: 1, borderColor: C.lineLight },
  input: { height: 48, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
});
