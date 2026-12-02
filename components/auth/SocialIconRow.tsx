import React from 'react';
import { View, Text, Pressable, Image, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Feather } from '../VectorIcons';
import { useTheme } from '@/hooks/useTheme';
import { useConfirm } from '../../contexts/ConfirmContext';
import { useSocialProviders } from '../../hooks/useSocialProviders';
import { signInWithProvider } from '../../services/socialAuthService';
import type { SocialProvider } from '../../lib/socialAuthConfig';

const APPLE_PATH = 'M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.32 2.32-2.11 4.45-3.74 4.25z';

/**
 * Native "or" divider + icon buttons. Shows only the providers enabled in Supabase
 * (read from /auth/v1/settings); renders nothing when none are enabled.
 */
export function SocialIconRow({ failTitle }: { failTitle: string }) {
  const { theme } = useTheme();
  const { alert: showAlert } = useConfirm();
  const providers = useSocialProviders();
  const [busy, setBusy] = React.useState<SocialProvider | null>(null);
  const styles = React.useMemo(() => makeStyles(theme), [theme]);

  if (!providers.any) return <View style={{ height: 24 }} />;

  const run = async (p: SocialProvider) => {
    if (busy) return;
    setBusy(p);
    try {
      const result = await signInWithProvider(p);
      if (result.error) await showAlert({ title: failTitle, message: result.error, variant: 'error' });
    } catch {
      await showAlert({ title: failTitle, message: 'Something went wrong. Please try again.', variant: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const btn = (p: SocialProvider, label: string, child: React.ReactNode) => (
    <Pressable
      key={p}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.btn, busy === p ? { opacity: 0.5 } : null]}
      onPress={() => run(p)}
      disabled={busy !== null}
    >
      {child}
    </Pressable>
  );

  return (
    <View>
      <View style={styles.orRow}>
        <View style={styles.orLine} />
        <Text style={styles.orText}>or</Text>
        <View style={styles.orLine} />
      </View>
      <View style={styles.row}>
        {providers.google ? btn('google', 'Continue with Google',
          <Image source={require('../../assets/icons/google.png')} style={styles.icon} resizeMode="contain" />) : null}
        {providers.apple ? btn('apple', 'Continue with Apple',
          <Svg width={24} height={24} viewBox="0 0 24 24" fill={theme.text}><Path d={APPLE_PATH} /></Svg>) : null}
        {providers.facebook ? btn('facebook', 'Continue with Facebook',
          <Feather name="facebook" size={22} color="#1877F2" />) : null}
      </View>
    </View>
  );
}

const makeStyles = (theme: any) => StyleSheet.create({
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 22 },
  orLine: { flex: 1, height: 1, backgroundColor: theme.surface3 },
  orText: { fontSize: 12, color: theme.textFaint },
  row: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginBottom: 26 },
  btn: {
    width: 56, height: 56, borderRadius: 14,
    backgroundColor: theme.surface2, borderWidth: 1, borderColor: theme.surface3,
    alignItems: 'center', justifyContent: 'center',
  },
  icon: { width: 24, height: 24 },
});
