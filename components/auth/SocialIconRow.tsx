import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useConfirm } from '../../contexts/ConfirmContext';
import { useSocialProviders } from '../../hooks/useSocialProviders';
import { clearPendingSocialSignup } from '../../utils/pendingSocialSignup';
import { signInWithProvider } from '../../services/socialAuthService';
import { SOCIAL_LABELS, type SocialProvider } from '../../lib/socialAuthConfig';
import { OAuthProviderIcon } from '../OAuthProviderIcons';
import { D3B2, FONT_SANS } from '../d3/batch2Palette';

/**
 * Native (iOS + Android) brand-compliant Apple (#000000 fill, #FFFFFF glyph/text) and
 * Google (#FFFFFF fill, 1px #747775 border, 4-color G, #1F1F1F text) OAuth buttons.
 * Apple is never offered on Android (see lib/socialAuthConfig).
 */
export function SocialIconRow({
  failTitle,
  mode = 'login',
  dividerPosition = 'bottom',
  beforeSignIn,
}: {
  failTitle: string;
  mode?: 'login' | 'signup';
  dividerPosition?: 'top' | 'bottom';
  beforeSignIn?: () => Promise<void> | void;
}) {
  const { alert: showAlert } = useConfirm();
  const providers = useSocialProviders();
  const [busy, setBusy] = React.useState<SocialProvider | null>(null);
  const lockedRef = React.useRef(false);

  if (!providers.any) return <View style={{ height: 8 }} />;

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

  const isSignup = mode === 'signup' || failTitle === 'Sign Up Failed';
  const divider = (
    <View style={styles.orRow}>
      <View style={styles.orLine} />
      <Text style={[styles.orText, FONT_SANS]}>
        {isSignup ? 'or sign up with email' : 'or log in with email'}
      </Text>
      <View style={styles.orLine} />
    </View>
  );

  return (
    <View style={styles.wrap}>
      {dividerPosition === 'top' ? divider : null}
      <View style={styles.stack}>
        {(['apple', 'google', 'facebook'] as SocialProvider[])
          .filter((p) => (p === 'facebook' ? providers.facebook : providers[p]))
          .map((p) => {
            const isApple = p === 'apple';
            const label = `Continue with ${SOCIAL_LABELS[p]}`;
            return (
              <Pressable
                key={p}
                testID={`native-social-auth-${p}`}
                accessibilityRole="button"
                accessibilityLabel={label}
                style={({ pressed }) => [
                  styles.btn,
                  isApple ? styles.btnApple : styles.btnGoogle,
                  pressed ? { opacity: 0.85 } : null,
                  busy === p ? { opacity: 0.6 } : null,
                ]}
                onPress={() => run(p)}
                disabled={busy !== null}
              >
                <View style={styles.icon}>
                  <OAuthProviderIcon provider={p} size={18} appleColor={D3B2.appleInk} />
                </View>
                <Text
                  style={[styles.label, FONT_SANS, isApple ? styles.labelApple : styles.labelGoogle]}
                  numberOfLines={1}
                >
                  {busy === p ? 'Opening…' : label}
                </Text>
              </Pressable>
            );
          })}
      </View>
      {dividerPosition === 'bottom' ? divider : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  orLine: { flex: 1, height: 1, backgroundColor: D3B2.line },
  orText: { fontSize: 14, color: D3B2.ink2, fontWeight: '500' },
  stack: { gap: 10 },
  btn: {
    width: '100%',
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  btnApple: { backgroundColor: D3B2.appleBg, borderWidth: 0 },
  btnGoogle: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: D3B2.googleBorder },
  icon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  label: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
  labelApple: { color: D3B2.appleInk },
  labelGoogle: { color: D3B2.googleInk },
});
