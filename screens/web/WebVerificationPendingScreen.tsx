import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRoute } from '@react-navigation/native';
import { C, Button, WebPage } from './_shell';
import { notify, openUrl } from './_actions';
import { useAuth } from '../../contexts/AuthContext';

export default function WebVerificationPendingScreen() {
  const route = useRoute<any>();
  const { user } = useAuth();
  const email = route.params?.email || user?.email || 'your email';
  const onOpen = () => openUrl('mailto:');
  const onResend = () => notify('Verification email resent');
  return (
    <WebPage>
    <View style={s.page}>
      <View style={s.card}>
        <Text style={{ fontSize: 28, fontWeight: '900', color: C.ink, letterSpacing: -0.5 }}>Rhome<Text style={{ color: C.primary }}>.</Text></Text>
        <View style={{ alignItems: 'center', marginTop: 24 }}>
          <View style={s.bigCircle}><Text style={{ fontSize: 40 }}>📧</Text></View>
          <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink, marginTop: 16 }}>Check your email</Text>
          <Text style={{ fontSize: 14, color: C.ink3, marginTop: 8, textAlign: 'center' }}>We sent a verification link to{'\n'}<Text style={{ fontWeight: '700', color: C.ink }}>{email}</Text></Text>
        </View>

        <Button label="Open email app" full onPress={onOpen} style={{ marginTop: 24 }} />
        <Button label="Resend email" variant="outline" full onPress={onResend} style={{ marginTop: 8 }} />
        <Text style={{ fontSize: 13, color: C.ink3, textAlign: 'center', marginTop: 16 }}>Wrong email? <Text style={{ color: C.primary, fontWeight: '600' }}>Change it</Text></Text>
      </View>
    </View>
    </WebPage>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 420, backgroundColor: C.bg, padding: 32, borderRadius: 16, borderWidth: 1, borderColor: C.lineLight },
  bigCircle: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', ...(({ backgroundImage: 'linear-gradient(135deg, #FFE5E8, #E6FAF8)' } as any)) },
});
