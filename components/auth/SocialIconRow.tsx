import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import { useConfirm } from '../../contexts/ConfirmContext';
import { useSocialProviders } from '../../hooks/useSocialProviders';
import { signInWithProvider } from '../../services/socialAuthService';
import { clearPendingSocialSignup } from '../../utils/pendingSocialSignup';
import { SOCIAL_LABELS, type SocialProvider } from '../../lib/socialAuthConfig';
import { OAuthProviderIcon } from '../OAuthProviderIcons';


/**
 * Native (iOS + Android) "or" divider + full-width "Continue with …" buttons, each with the
 * provider's official logo. Shows only the providers enabled in Supabase
 * (read from /auth/v1/settings); renders nothing when none are enabled.
 * Apple is never offered on Android (see lib/socialAuthConfig).
 */
export function SocialIconRow({ failTitle, beforeSignIn }: { failTitle: string; beforeSignIn?: () => Promise<void> | void }) {
  const { theme, isDark } = useTheme();
  const { alert: showAlert } = useConfirm();
  const providers = useSocialProviders();
  const [busy, setBusy] = React.useState<SocialProvider | null>(null);
  const lockedRef = React.useRef(false);
  const styles = React.useMemo(() => makeStyles(theme, isDark), [theme, isDark]);

  if (!providers.any) return <View style={{ height: 24 }} />;

  const run = async (p: SocialProvider) => {
    if (lockedRef.current || busy) return;
    lockedRef.current = true;
    setBusy(p);
    try {
      if (beforeSignIn) {
        void Promise.resolve(beforeSignIn()).catch(() => {});
      } else {
        void clearPendingSocialSignup();
      }
      const result = await signInWithProvider(p);
      if (!result.success) await clearPendingSocialSignup();
      if (result.error) await showAlert({ title: failTitle, message: result.error, variant: 'error' });
    } catch {
      await clearPendingSocialSignup();
      await showAlert({ title: failTitle, message: 'Something went wrong. Please try again.', variant: 'error' });
    } finally {
      lockedRef.current = false;
      setBusy(null);
    }
  };

  const verb = failTitle === 'Sign Up Failed' ? 'Sign up' : 'Continue';

  return (
    <View>
      <View style={styles.orRow}>
        <View style={styles.orLine} />
        <Text style={styles.orText}>or</Text>
        <View style={styles.orLine} />
      </View>
      <View style={styles.stack}>
        {(['google', 'apple', 'facebook'] as SocialProvider[]).filter((p) => (p === 'facebook' ? providers.facebook : providers[p])).map((p) => {
          const label = `${verb} with ${SOCIAL_LABELS[p]}`;
          return (
            <Pressable
              key={p}
              accessibilityRole="button"
              accessibilityLabel={label}
              style={({ pressed }) => [styles.btn, pressed ? { opacity: 0.8 } : null, busy === p ? { opacity: 0.5 } : null]}
              onPress={() => run(p)}
              disabled={busy !== null}
            >
              <View style={styles.icon}>
                <OAuthProviderIcon provider={p} size={20} appleColor={isDark ? '#FFFFFF' : '#000000'} />
              </View>
              <Text style={styles.label} numberOfLines={1}>{busy === p ? 'Opening…' : label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const makeStyles = (theme: any, isDark: boolean) => StyleSheet.create({
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 22 },
  orLine: { flex: 1, height: 1, backgroundColor: theme.surface3 },
  orText: { fontSize: 14, color: theme.textFaint },
  stack: { gap: 10, marginBottom: 26 },
  btn: {
    width: '100%', minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14, borderWidth: 1,
    backgroundColor: isDark ? theme.surface2 : '#FFFFFF',
    borderColor: isDark ? theme.surface3 : '#DADCE0',
  },
  icon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  label: { fontSize: 15, fontWeight: '700', color: theme.text, flexShrink: 1 },
});
