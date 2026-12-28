import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { WebAuthLayout, AuthIcon, AuthTitle, AuthSub, AuthStrong, AuthNotice, AuthButton, AuthHint, AuthLink } from '../../components/auth/AuthD3';
import { WebToastHost } from '../../components/WebToastHost';
import { notify, openUrl } from './_actions';
import { supabase } from '../../lib/supabase';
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
    <WebAuthLayout onLogin={onBack} overlay={<WebToastHost />}>
      <View style={{ alignItems: 'center' }}>
        <AuthIcon name="mail" />
        <AuthTitle center>Check your email</AuthTitle>
        <AuthSub center>
          We sent a password reset link to{'\n'}
          <AuthStrong>{email}</AuthStrong>
        </AuthSub>
      </View>

      <AuthNotice style={{ marginTop: 20 }}>
        Click the link in the email to set a new password. The link expires in 1 hour.
      </AuthNotice>

      <AuthButton label="Open email app" onPress={onOpen} style={{ marginTop: 20 }} />
      <AuthButton
        label={cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend email'}
        variant="outline"
        disabled={cooldown > 0}
        onPress={onResend}
        style={{ marginTop: 10 }}
      />

      <AuthHint>Didn't get it? Check your spam folder.</AuthHint>
      <AuthLink label="Try a different email" underline onPress={() => { try { navigation.navigate('WebForgotPassword'); } catch { onBack(); } }} />
      <AuthLink label="← Back to login" onPress={onBack} />
    </WebAuthLayout>
  );
}
