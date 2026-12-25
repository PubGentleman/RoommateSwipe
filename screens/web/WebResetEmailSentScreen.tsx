import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Platform } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { Feather } from '../../components/VectorIcons';
import { C, Button, WebPage } from './_shell';
import { notify, openUrl } from './_actions';
import { supabase } from '../../lib/supabase';
import { WebBrandLogo } from '../../components/WebBrandLogo';
import { getWebEmailRedirectUrl } from '../../utils/authCallbackUrl';

export default function WebResetEmailSentScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<Record<string, { email?: string }>, string>>();
  const email: string = route.params?.email || 'your email';
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const onResend = async () => {
    if (cooldown > 0) return;
    if (!route.params?.email) {
      notify('Open the forgot-password page to request another link');
      return;
    }
    const redirectTo = getWebEmailRedirectUrl('/auth/new-password');
    const { error } = await supabase.auth.resetPasswordForEmail(email, redirectTo ? { redirectTo } : undefined);
    if (error) { notify(`Error: ${error.message}`); return; }
    notify('Reset link sent again');
    setCooldown(30);
  };

  const onOpen = () => openUrl('mailto:');
  const onBack = () => { try { navigation.navigate('Login'); } catch { /* no-op */ } };

  return (
    <WebPage>
      <View style={s.page}>
        <View style={s.card}>
          <WebBrandLogo height={40} />
          <View style={{ alignItems: 'center', marginTop: 24 }}>
            <View style={s.envCircle}>
              <Feather name="mail" size={36} color={C.primary} />
            </View>
            <Text style={s.title}>Check your email</Text>
            <Text style={s.sub}>
              We sent a password reset link to{'\n'}
              <Text style={{ fontWeight: '700', color: C.ink }}>{email}</Text>
            </Text>
          </View>

          <View style={s.tipBox}>
            <Feather name="info" size={14} color={C.info} />
            <Text style={s.tipText}>
              Click the link in the email to set a new password. The link expires in 1 hour.
            </Text>
          </View>

          <Button label="Open email app" full onPress={onOpen} icon="📧" style={{ marginTop: 20 }} />
          <Button
            label={cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend email'}
            variant="outline"
            full
            disabled={cooldown > 0}
            onPress={onResend}
            style={{ marginTop: 8 }}
          />

          <Text style={s.helpRow}>
            Didn't get it? Check your spam folder or{' '}
            <Text
              accessibilityRole="link"
              style={{ color: C.primary, fontWeight: '600', textDecorationLine: 'underline' }}
              onPress={() => { try { navigation.navigate('WebForgotPassword'); } catch { onBack(); } }}
            >
              try a different email
            </Text>
          </Text>
          <Pressable onPress={onBack}>
            <Text style={s.backLink}>← Back to login</Text>
          </Pressable>
        </View>
      </View>
    </WebPage>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 440, backgroundColor: C.bg, padding: 32, borderRadius: 16, borderWidth: 1, borderColor: C.lineLight },
  logo: { fontSize: 28, fontWeight: '900', color: C.ink, letterSpacing: -0.5 },
  envCircle: {
    width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.primaryLight, marginBottom: 12,
    ...(Platform.OS === 'web'
      ? ({ backgroundImage: 'linear-gradient(135deg, #FFE5E8, #FFD6D6)' } as any)
      : null),
  },
  title: { fontSize: 22, fontWeight: '800', color: C.ink, marginTop: 4 },
  sub: { fontSize: 14, color: C.ink3, marginTop: 8, textAlign: 'center', lineHeight: 22 },
  tipBox: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    padding: 12, borderRadius: 10, backgroundColor: 'rgba(91,127,255,0.08)',
    marginTop: 24,
  },
  tipText: { flex: 1, fontSize: 12, color: C.ink2, lineHeight: 18 },
  helpRow: { fontSize: 13, color: C.ink3, marginTop: 16, textAlign: 'center', lineHeight: 20 },
  backLink: { fontSize: 13, color: C.primary, fontWeight: '600', textAlign: 'center', marginTop: 12 },
});
