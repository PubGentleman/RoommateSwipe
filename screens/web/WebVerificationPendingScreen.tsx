import React from 'react';
import { View, Text } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AUTH, WebAuthLayout, AuthIcon, AuthTitle, AuthSub, AuthStrong, AuthButton, AuthHint, AuthLink } from '../../components/auth/AuthD3';
import { AUTH_FONT_BODY } from '../../theme/authD3';
import { WebToastHost } from '../../components/WebToastHost';
import { notify, openUrl } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { getWebEmailRedirectUrl } from '../../utils/authCallbackUrl';
import { getVerificationPendingEmail, setVerificationPendingEmail } from '../../utils/authRecoveryGuidance';

export default function WebVerificationPendingScreen() {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  // Email comes from this tab's session storage or the signed-in user, never from the URL.
  const rawEmail: string | undefined = getVerificationPendingEmail() || user?.email;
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
  const onChangeEmail = () => { setVerificationPendingEmail(''); try { navigation.navigate('WebSignUp'); } catch { /* no-op */ } };
  const onBackToLogin = () => { try { navigation.navigate('Login'); } catch { /* no-op */ } };
  return (
    <WebAuthLayout onLogin={onBackToLogin} cardTestID="verification-pending-card" overlay={<WebToastHost />}>
      <AuthIcon name="mail" />
      <AuthTitle center>Check your email</AuthTitle>
      <AuthSub center>We sent a verification link to{'\n'}<AuthStrong>{email}</AuthStrong></AuthSub>

      {statusMsg ? (
        <View
          accessibilityRole="alert"
          style={{ marginTop: 16, padding: 12, borderRadius: 12, backgroundColor: statusMsg.isError ? AUTH.errorBg : AUTH.successBg }}
        >
          <Text style={[{ fontSize: 14, lineHeight: 20, fontWeight: '600', color: statusMsg.isError ? AUTH.error : AUTH.success, textAlign: 'center' }, AUTH_FONT_BODY]}>
            {statusMsg.text}
          </Text>
        </View>
      ) : null}

      <AuthButton label="Open email app" onPress={onOpen} style={{ marginTop: 24 }} />
      <AuthButton label={sending ? 'Sending…' : cooldown > 0 ? `Resend email (${cooldown}s)` : 'Resend email'} variant="outline" disabled={sending || cooldown > 0} onPress={onResend} style={{ marginTop: 10 }} />
      <AuthLink label="Back to sign in" onPress={onBackToLogin} style={{ marginTop: 8 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center' }}>
        <AuthHint style={{ marginTop: 0 }}>Wrong email?</AuthHint>
        <AuthLink label="Change it" onPress={onChangeEmail} style={{ alignSelf: 'center', paddingHorizontal: 8 }} />
      </View>
    </WebAuthLayout>
  );
}
