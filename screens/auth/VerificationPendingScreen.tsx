import React, { useState, useEffect } from 'react';
import { getAuthUser } from '../../lib/authUser';
import WebVerificationPendingScreen from '../web/WebVerificationPendingScreen';
import { View, Text, StyleSheet, Pressable, Linking as RNLinking, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '../../components/VectorIcons';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../../constants/tokens';
interface Props {
  email: string;
  onVerified: () => void;
  onBackToLogin: () => void;
}

export const VerificationPendingScreen: React.FC<Props> = ({ email, onVerified, onBackToLogin }) => {
  if (Platform.OS === 'web') return <WebVerificationPendingScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { logout } = useAuth();
  const insets = useSafeAreaInsets();
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendMessage, setResendMessage] = useState('');

  useEffect(() => {
    const interval = setInterval(async () => {
      try {
        const { data: { session }, error: refreshError } = await supabase.auth.refreshSession();

        if (refreshError) {
          const { data: { user } } = await getAuthUser();
          if (user?.email_confirmed_at) {
            clearInterval(interval);
            onVerified();
          }
          return;
        }

        if (session?.user?.email_confirmed_at) {
          clearInterval(interval);
          onVerified();
        }
      } catch {}
    }, 4000);
    return () => clearInterval(interval);
  }, [onVerified]);

  useEffect(() => {
    if (resendCooldown > 0) {
      const timer = setTimeout(() => setResendCooldown(resendCooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [resendCooldown]);

  const handleResend = async () => {
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email });
      if (error) {
        setResendMessage('Could not resend email. Please try again.');
      } else {
        setResendMessage('Verification email sent!');
        setResendCooldown(60);
      }
    } catch {
      setResendMessage('Could not resend email. Please try again.');
    }
    setTimeout(() => setResendMessage(''), 4000);
  };

  const handleOpenEmail = () => {
    RNLinking.openURL('mailto:');
  };

  const handleBackToLogin = async () => {
    try { await logout(); } catch {}
    onBackToLogin();
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 20 }]}>
      <View style={styles.iconWrap}>
        <View style={styles.iconCircle}>
          <Feather name="mail" size={40} color={palette.coral} />
        </View>
      </View>

      <Text style={styles.title}>Check Your Email</Text>
      <Text style={styles.subtitle}>
        We sent a verification link to
      </Text>
      <Text style={styles.emailText}>{email}</Text>
      <Text style={styles.subtitle}>
        Tap the link in the email to verify your account and get started.
      </Text>

      {resendMessage ? (
        <View style={styles.messageBox}>
          <Text style={styles.messageText}>{resendMessage}</Text>
        </View>
      ) : null}

      <Pressable
        onPress={handleResend}
        disabled={resendCooldown > 0}
        style={{ opacity: resendCooldown > 0 ? 0.5 : 1, width: '100%' }}
      >
        <LinearGradient
          colors={[palette.coral, '#e83a2a']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.primaryBtn}
        >
          <Feather name="send" size={16} color={theme.text} />
          <Text style={styles.primaryBtnText}>
            {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Verification Email'}
          </Text>
        </LinearGradient>
      </Pressable>

      <Pressable onPress={handleOpenEmail} style={styles.secondaryBtn}>
        <Feather name="external-link" size={16} color={palette.coral} />
        <Text style={styles.secondaryBtnText}>Open Email App</Text>
      </Pressable>

      <Text style={styles.hintText}>
        {"Didn't get it? Check spam or "}
        <Text style={styles.linkText} onPress={handleBackToLogin}>try a different email</Text>
      </Text>

      <Pressable onPress={handleBackToLogin} style={styles.backBtn} hitSlop={8}>
        <Feather name="arrow-left" size={14} color={theme.textFaint} />
        <Text style={styles.backBtnText}>Back to Login</Text>
      </Pressable>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
    paddingHorizontal: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrap: {
    marginBottom: 28,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: 'rgba(240,100,100,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -0.5,
    marginBottom: 12,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    color: theme.textMuted,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 4,
  },
  emailText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 8,
    textAlign: 'center',
  },
  messageBox: {
    backgroundColor: 'rgba(255,107,91,0.1)',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
  },
  messageText: {
    fontSize: 13,
    color: palette.coral,
    fontWeight: '500',
    textAlign: 'center',
  },
  primaryBtn: {
    height: 54,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 28,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
    letterSpacing: 0.2,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 54,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.3)',
    marginTop: 12,
    width: '100%',
  },
  secondaryBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: palette.coral,
  },
  hintText: {
    fontSize: 12,
    color: theme.textFaint,
    textAlign: 'center',
    marginTop: 24,
    lineHeight: 18,
  },
  linkText: {
    color: palette.coral,
    fontWeight: '600',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 20,
  },
  backBtnText: {
    fontSize: 13,
    color: theme.textFaint,
    fontWeight: '500',
  },
});
