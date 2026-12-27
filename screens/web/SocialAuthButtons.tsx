import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { notify } from './_actions';
import { useSocialProviders } from '../../hooks/useSocialProviders';
import { signInWithProvider, takeOAuthError } from '../../services/socialAuthService';
import { SOCIAL_LABELS, type SocialProvider } from '../../lib/socialAuthConfig';
import { OAuthProviderIcon } from '../../components/OAuthProviderIcons';

const ORDER: SocialProvider[] = ['google', 'apple', 'facebook'];

/**
 * Web "Continue with …" buttons. Only providers that are enabled in Supabase are shown
 * (read from /auth/v1/settings); nothing renders, not even the divider, when none are.
 * Each button carries the provider's official logo (Google G, Apple mark, Facebook f).
 */
export function SocialAuthButtons({ mode, onBusyChange }: { mode: 'login' | 'signup'; onBusyChange?: (b: boolean) => void }) {
  const providers = useSocialProviders();
  const [busyProvider, setBusyProvider] = React.useState<SocialProvider | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const e = takeOAuthError();
    if (e) setError(e);
  }, []);

  if (!providers.any) return null;

  const run = async (p: SocialProvider) => {
    if (busyProvider) return;
    setError(null);
    setBusyProvider(p);
    onBusyChange?.(true);
    try {
      const res = await signInWithProvider(p);
      if (!res.success && res.error) { setError(res.error); notify(res.error); }
    } catch (e: any) {
      const msg = e?.message || `${SOCIAL_LABELS[p]} sign-in failed`;
      setError(msg); notify(msg);
    } finally {
      // On success the browser navigates away to the provider, so this only matters for failures/cancel.
      setBusyProvider(null);
      onBusyChange?.(false);
    }
  };

  const verb = mode === 'signup' ? 'Sign up' : 'Continue';
  return (
    <View>
      <View style={s.orRow}>
        <View style={s.orLine} />
        <Text style={s.orText}>{mode === 'signup' ? 'or sign up with' : 'or continue with'}</Text>
        <View style={s.orLine} />
      </View>
      <View style={{ gap: 10 }}>
        {ORDER.filter((p) => providers[p]).map((p) => {
          const label = busyProvider === p ? 'Opening…' : `${verb} with ${SOCIAL_LABELS[p]}`;
          return (
            <Pressable
              key={p}
              accessibilityRole="button"
              accessibilityLabel={`${verb} with ${SOCIAL_LABELS[p]}`}
              accessibilityState={{ disabled: busyProvider !== null, busy: busyProvider === p }}
              disabled={busyProvider !== null}
              onPress={() => run(p)}
              style={({ pressed }: any) => [s.btn, pressed ? s.btnPressed : null, busyProvider !== null && busyProvider !== p ? { opacity: 0.6 } : null]}
            >
              <View style={s.icon}><OAuthProviderIcon provider={p} size={20} appleColor="#000000" /></View>
              <Text style={s.label} numberOfLines={1}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      {mode === 'signup' ? (
        <Text style={s.note}>Signing up with a social account creates a renter account.</Text>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 22 },
  orLine: { flex: 1, height: 1, backgroundColor: '#E2E8F0' },
  orText: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  // White button with Google's hairline grey border, used for all three providers for a consistent stack.
  btn: {
    width: '100%', minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    paddingHorizontal: 16, paddingVertical: 11, borderRadius: 999, borderWidth: 1,
    backgroundColor: '#FFFFFF', borderColor: '#DADCE0',
  },
  btnPressed: { backgroundColor: '#F8F9FA' },
  icon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  label: { color: '#1F1F1F', fontWeight: '700', fontSize: 14, flexShrink: 1 },
  note: { marginTop: 10, fontSize: 12, color: '#64748B', textAlign: 'center' },
  error: { marginTop: 10, fontSize: 13, color: '#B42318', textAlign: 'center' },
});
