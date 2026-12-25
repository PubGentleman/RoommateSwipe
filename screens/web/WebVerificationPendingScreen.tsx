import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { C, Button, WebPage } from './_shell';
import { notify, openUrl } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { WebBrandLogo } from '../../components/WebBrandLogo';
import { supabase } from '../../lib/supabase';
import { AA } from '../../constants/a11yColors';
import { getWebEmailRedirectUrl } from '../../utils/authCallbackUrl';

export default function WebVerificationPendingScreen() {
  const route = useRoute<any>();
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const rawEmail: string | undefined = route.params?.email || user?.email;
  const email = rawEmail || 'your email';
  const [cooldown, setCooldown] = React.useState(0);
  const [sending, setSending] = React.useState(false);
  const [statusMsg, setStatusMsg] = React.useState<{ text: string; isError: boolean } | null>(null);
  React.useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  const onOpen = () => openUrl('mailto:');
  // Really resend (this button used to only show a "resent" toast and send nothing).
  const onResend = async () => {
    if (sending || cooldown > 0) return;
    setStatusMsg(null);
    if (!rawEmail) {
      const msg = 'We do not have an email address for this sign-up. Please sign up again.';
      setStatusMsg({ text: msg, isError: true });
      notify(msg);
      return;
    }
    setSending(true);
    try {
      const emailRedirectTo = getWebEmailRedirectUrl('/');
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: rawEmail,
        ...(emailRedirectTo ? { options: { emailRedirectTo } } : {}),
      });
      if (error) {
        const msg = error.message || 'Could not resend the email. Please try again.';
        setStatusMsg({ text: msg, isError: true });
        notify(msg);
        return;
      }
      const msg = 'Verification email sent.';
      setStatusMsg({ text: msg, isError: false });
      notify('Verification email sent');
      setCooldown(60);
    } catch {
      const msg = 'Could not resend the email. Please try again.';
      setStatusMsg({ text: msg, isError: true });
      notify(msg);
    } finally {
      setSending(false);
    }
  };
  const onChangeEmail = () => { try { navigation.navigate('WebSignUp'); } catch { /* no-op */ } };
  const onBackToLogin = () => { try { navigation.navigate('Login'); } catch { /* no-op */ } };
  return (
    <WebPage>
    <View style={s.page}>
      <View style={s.card} testID="verification-pending-card">
        <WebBrandLogo height={40} />
        <View style={{ alignItems: 'center', marginTop: 24 }}>
          <View style={s.bigCircle}><Text style={{ fontSize: 40 }}>📧</Text></View>
          <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink, marginTop: 16 }}>Check your email</Text>
          <Text style={{ fontSize: 14, color: C.ink3, marginTop: 8, textAlign: 'center' }}>We sent a verification link to{'\n'}<Text style={{ fontWeight: '700', color: C.ink }}>{email}</Text></Text>
        </View>

        {statusMsg ? (
          <View
            accessibilityRole="alert"
            style={{
              marginTop: 16,
              padding: 10,
              borderRadius: 8,
              borderWidth: 1,
              backgroundColor: statusMsg.isError ? 'rgba(239,68,68,0.10)' : '#ECFDF5',
              borderColor: statusMsg.isError ? 'rgba(239,68,68,0.35)' : '#10B981',
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: '600', color: statusMsg.isError ? '#DC2626' : '#065F46', textAlign: 'center' }}>
              {statusMsg.text}
            </Text>
          </View>
        ) : null}

        <Button label="Open email app" full onPress={onOpen} style={{ marginTop: 24 }} />
        <Button label={sending ? 'Sending…' : cooldown > 0 ? `Resend email (${cooldown}s)` : 'Resend email'} variant="outline" full onPress={onResend} style={{ marginTop: 8, opacity: sending || cooldown > 0 ? 0.6 : 1 }} />
        <Button label="Back to sign in" variant="ghost" full onPress={onBackToLogin} style={{ marginTop: 8 }} />
        <Text style={{ fontSize: 13, color: C.ink3, textAlign: 'center', marginTop: 16 }}>Wrong email? <Text accessibilityRole="link" onPress={onChangeEmail} style={{ color: AA.primaryText, fontWeight: '600' }}>Change it</Text></Text>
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
