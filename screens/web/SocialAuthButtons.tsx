import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { notify } from './_actions';
import { useSocialProviders } from '../../hooks/useSocialProviders';
import { clearPendingSocialSignup } from '../../utils/pendingSocialSignup';
import { signInWithProvider, takeOAuthError } from '../../services/socialAuthService';
import { SOCIAL_LABELS, type SocialProvider } from '../../lib/socialAuthConfig';
import { OAuthProviderIcon } from '../../components/OAuthProviderIcons';
import { D3B2, FONT_SANS } from '../../components/d3/batch2Palette';

const ORDER: SocialProvider[] = ['apple', 'google', 'facebook'];

/**
 * Web "Continue with …" buttons following Apple HIG (#000000 fill, #FFFFFF glyph/text)
 * and Google Sign-In branding (#FFFFFF fill, 1px #747775 border, 4-color G, #1F1F1F text).
 * Only providers enabled in Supabase are shown; nothing renders when none are.
 */
export function SocialAuthButtons({
  mode,
  onBusyChange,
  dividerPosition = 'bottom',
  beforeSignIn,
}: {
  mode: 'login' | 'signup';
  beforeSignIn?: () => Promise<void> | void;
  onBusyChange?: (b: boolean) => void;
  dividerPosition?: 'top' | 'bottom';
}) {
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
        redirecting = true;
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

  const divider = (
    <View style={s.orRow}>
      <View style={s.orLine} />
      <Text style={[s.orText, FONT_SANS]}>
        {mode === 'signup' ? 'or sign up with email' : 'or log in with email'}
      </Text>
      <View style={s.orLine} />
    </View>
  );

  return (
    <View style={s.wrap}>
      {dividerPosition === 'top' ? divider : null}
      <View style={{ gap: 10 }}>
        {ORDER.filter((p) => providers[p]).map((p) => {
          const isApple = p === 'apple';
          const label = busyProvider === p ? 'Opening…' : `Continue with ${SOCIAL_LABELS[p]}`;
          return (
            <Pressable
              key={p}
              testID={`social-auth-${p}`}
              accessibilityRole="button"
              accessibilityLabel={`Continue with ${SOCIAL_LABELS[p]}`}
              accessibilityState={{ disabled: busyProvider !== null, busy: busyProvider === p }}
              disabled={busyProvider !== null}
              onPress={() => run(p)}
              style={({ pressed }: any) => [
                s.btn,
                isApple ? s.btnApple : s.btnGoogle,
                pressed ? (isApple ? s.btnApplePressed : s.btnGooglePressed) : null,
                busyProvider !== null && busyProvider !== p ? { opacity: 0.6 } : null,
              ]}
            >
              <View style={s.icon}>
                <OAuthProviderIcon provider={p} size={18} appleColor={D3B2.appleInk} />
              </View>
              <Text style={[s.label, FONT_SANS, isApple ? s.labelApple : s.labelGoogle]} numberOfLines={1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {error ? <Text accessibilityRole="alert" style={[s.error, FONT_SANS]}>{error}</Text> : null}
      {dividerPosition === 'bottom' ? divider : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 14 },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  orLine: { flex: 1, height: 1, backgroundColor: D3B2.line },
  orText: { fontSize: 14, color: D3B2.ink2, fontWeight: '500' },
  btn: {
    width: '100%',
    height: 48,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  btnApple: { backgroundColor: D3B2.appleBg, borderWidth: 0 },
  btnApplePressed: { opacity: 0.88 },
  btnGoogle: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: D3B2.googleBorder },
  btnGooglePressed: { backgroundColor: '#F8F9FA' },
  icon: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  label: { fontSize: 16, fontWeight: '600', flexShrink: 1 },
  labelApple: { color: D3B2.appleInk },
  labelGoogle: { color: D3B2.googleInk },
  error: { fontSize: 14, color: D3B2.link, textAlign: 'center', fontWeight: '600' },
});
