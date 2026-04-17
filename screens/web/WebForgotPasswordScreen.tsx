import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { C, Button, WebPage } from './_shell';

export default function WebForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  return (
    <WebPage>
    <View style={s.page}>
      <View style={s.card}>
        <Text style={{ fontSize: 28, fontWeight: '900', color: C.ink, letterSpacing: -0.5 }}>Rhome<Text style={{ color: C.primary }}>.</Text></Text>
        <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink, marginTop: 24 }}>Forgot password?</Text>
        <Text style={{ fontSize: 14, color: C.ink3, marginTop: 6 }}>Enter your email and we'll send a reset link</Text>

        <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginTop: 24, marginBottom: 6 }}>Email</Text>
        <TextInput value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={C.ink4} style={s.input} keyboardType="email-address" autoCapitalize="none" />

        <Button label="Send reset link" full onPress={() => {}} style={{ marginTop: 20 }} />
        <Text style={{ fontSize: 13, color: C.primary, fontWeight: '600', textAlign: 'center', marginTop: 16 }}>← Back to login</Text>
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
