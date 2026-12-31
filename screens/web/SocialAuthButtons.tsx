import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { notify } from './_actions';
import { useSocialProviders } from '../../hooks/useSocialProviders';
import { signInWithProvider, takeOAuthError } from '../../services/socialAuthService';
import { clearPendingSocialSignup } from '../../utils/pendingSocialSignup';
import { SOCIAL_LABELS, type SocialProvider } from '../../lib/socialAuthConfig';
import { OAuthProviderIcon } from '../../components/OAuthProviderIcons';

const ORDER: SocialProvider[] = ['google', 'apple', 'facebook'];

/**
 * Web "Continue with …" buttons. Only providers that are enabled in Supabase are shown
 * (read from /auth/v1/settings); nothing renders, not even the divider, when none are.
 * Each button carries the provider's official logo (Google G, Apple mark, Facebook f).
 */
export function SocialAuthButtons({ mode, onBusyChange, beforeSignIn }: { mode: 'login' | 'signup'; onBusyChange?: (b: boolean) => void; beforeSignIn?: () => Promise<void> | void }) {
  const providers = useSocialProviders();
  const [busyProvider, setBusyProvider] = React.useState<SocialProvider | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const lockedRef = React.useRef(false);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const busyChangeRef = React.useRef(onBusyChange);
  busyChangeRef.current = onBusyChange;

  const release = React.useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    lockedRef.current = false;
    setBusyProvider(null);
    busyChangeRef.current?.(false);
  }, []);

  React.useEffect(() => {
    const e = takeOAuthError();
    if (e) setError(e);
  }, []);

  React.useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    // Safari restores this page from its back/forward cache when the user returns from a provider.
    let leftPage = false;
    const onPageHide = () => { leftPage = true; };
    const onPageShow = (event: PageTransitionEvent) => {
      if ((event.persisted || leftPage) && lockedRef.current) release();
      leftPage = false;
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [release]);

  if (!providers.any) return null;

  const run = async (p: SocialProvider) => {
    if (lockedRef.current || busyProvider) return;
    lockedRef.current = true;
    let redirecting = false;
    setError(null);
    setBusyProvider(p);
    onBusyChange?.(true);
    try {
      if (mode === 'signup' && beforeSignIn) {
        void Promise.resolve(beforeSignIn()).catch(() => {});
      } else {
        void clearPendingSocialSignup();
      }
      const res = await signInWithProvider(p);
      if (!res.success) await clearPendingSocialSignup();
      if (!res.success && res.error) { setError(res.error); notify(res.error); }
      if (res.success && Platform.OS === 'web') {
        // Keep every provider button locked while the browser navigates away.
        redirecting = true;
        // Allow another attempt if the user stops loading or navigation never completes.
        timerRef.current = setTimeout(release, 15000);
      }
    } catch (e: any) {
      await clearPendingSocialSignup();
      const msg = e?.message || `${SOCIAL_LABELS[p]} sign-in failed`;
      setError(msg); notify(msg);
    } finally {
      if (!redirecting) release();
    }
  };

  const verb = mode === 'signup' ? 'Sign up' : 'Continue';
  return (
    <View>
      <View style={s.orRow}>
        <View style={s.orLine} />
        <Text style={[s.orText, mode === 'signup' ? s.signupSpecText : null]}>{mode === 'signup' ? 'or sign up with' : 'or continue with'}</Text>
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
        <Text style={[s.note, s.signupSpecText]}>Signing up with a social account creates a renter account.</Text>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 22 },
  orLine: { flex: 1, height: 1, backgroundColor: '#E2E8F0' },
  orText: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  // Designer spec Dec 30 2026: sign-up social helper text.
  signupSpecText: { fontSize: 14, color: '#5F6368', fontFamily: "'Inter', system-ui, sans-serif" } as any,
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
