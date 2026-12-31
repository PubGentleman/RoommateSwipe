import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { unsubscribeByToken, unsubscribeTokenFromSearch } from '../../services/marketingPrefsService';
import { B1, D3Button, D3Card, focusRingWeb } from '../../components/d3/batch1Tokens';
import { RhomeLogo } from '../../components/RhomeLogo';

type UnsubState = 'loading' | 'done' | 'error' | 'invalid';

/**
 * Screen 6 — Public email unsubscribe (/unsubscribe?t=<48-hex-token>).
 * Preserves existing one-click List-Unsubscribe and token logic in marketingPrefsService.ts.
 */
export default function WebUnsubscribeScreen() {
  const navigation = useNavigation<any>();
  const [state, setState] = useState<UnsubState>('loading');
  const [token, setToken] = useState<string | null>(null);
  const headingRef = useRef<any>(null);

  const runUnsubscribe = useCallback(async (tok: string) => {
    setState('loading');
    try {
      const res = await unsubscribeByToken(tok);
      setState(res.ok ? 'done' : 'error');
    } catch {
      setState('error');
    }
  }, []);

  useEffect(() => {
    const search = typeof window !== 'undefined' ? window.location.search : '';
    const parsed = unsubscribeTokenFromSearch(search);
    setToken(parsed);
    if (!parsed) {
      setState('invalid');
      return;
    }
    void runUnsubscribe(parsed);
  }, [runUnsubscribe]);

  // Move focus to heading when state settles (a11y).
  useEffect(() => {
    if (state !== 'loading' && Platform.OS === 'web') {
      try {
        headingRef.current?.focus?.();
      } catch { /* no-op */ }
    }
  }, [state]);

  const goHome = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try { navigation.navigate('WebHome' as any); return; } catch { /* fallback */ }
      window.location.href = '/';
      return;
    }
    try { navigation.navigate('Main' as any); } catch { /* no-op */ }
  };

  const goNotificationSettings = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        navigation.navigate('WebSettings' as any, { section: 'notifications' });
        if (window.history?.replaceState) {
          window.history.replaceState(null, '', '/settings?section=notifications');
        }
        return;
      } catch {
        window.location.href = '/settings?section=notifications';
        return;
      }
    }
    try { navigation.navigate('Settings' as any, { section: 'notifications' }); } catch { /* no-op */ }
  };

  const goInviteOptOut = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      try { navigation.navigate('WebInviteOptOut' as any); return; } catch { /* fallback */ }
      window.location.href = '/invite-optout';
      return;
    }
    try { Linking.openURL('https://rhomeapp.io/invite-optout'); } catch { /* no-op */ }
  };

  const openSupportMail = () => {
    try { Linking.openURL('mailto:support@rhomeapp.io'); } catch { /* no-op */ }
  };

  const reducedMotion = Platform.OS === 'web'
    && typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return (
    <ScrollView
      style={s.page}
      contentContainerStyle={s.pageContent}
      accessibilityRole={Platform.OS === 'web' ? ('main' as any) : undefined}
    >
      <View style={s.column}>
        {/* Brand row */}
        <View style={s.brandRow}>
          <Pressable onPress={goHome} accessibilityRole="link" accessibilityLabel="Rhome home" style={({ focused }: any) => [s.brandBtn, focused && focusRingWeb]}>
            <RhomeLogo variant="icon-only" size="sm" />
            <Text style={s.brandWord}>
              <Text style={{ color: B1.ink }}>r</Text>
              <Text style={{ color: B1.coral }}>home</Text>
            </Text>
          </Pressable>
        </View>

        {/* Main D3 card */}
        <D3Card style={s.card} testID={`unsubscribe-card-${state}`}>
          <View accessibilityLiveRegion="polite" style={s.cardBody}>
            {state === 'loading' ? (
              <>
                <View style={s.iconCircle} testID="unsubscribe-spinner">
                  {reducedMotion ? (
                    <Feather name="loader" size={22} color={B1.coral} />
                  ) : (
                    <ActivityIndicator size="small" color={B1.coral} />
                  )}
                </View>
                <Text
                  ref={headingRef}
                  accessibilityRole="header"
                  {...(Platform.OS === 'web' ? { tabIndex: -1 } as any : {})}
                  style={s.h1}
                >
                  Updating your preferences…
                </Text>
                <Text style={s.body}>
                  Hang tight — we&apos;re unsubscribing this email from Rhome marketing announcements.
                </Text>
              </>
            ) : null}

            {state === 'done' ? (
              <>
                <View style={s.iconCircle} testID="unsubscribe-done-icon">
                  <Feather name="check" size={22} color={B1.ink} />
                </View>
                <Text
                  ref={headingRef}
                  accessibilityRole="header"
                  {...(Platform.OS === 'web' ? { tabIndex: -1 } as any : {})}
                  style={s.h1}
                >
                  You&apos;re unsubscribed from Rhome marketing emails
                </Text>
                <Text style={s.body}>
                  We&apos;ve updated your email preferences. You&apos;ll still receive account and security emails, such as password resets and messages about your account.
                </Text>
                <D3Button
                  label="Back to Rhome"
                  onPress={goHome}
                  testID="unsubscribe-back-home"
                  style={s.primaryCta}
                />
                <Pressable
                  onPress={goNotificationSettings}
                  accessibilityRole="link"
                  testID="unsubscribe-manage-settings"
                  style={({ focused }: any) => [s.secondaryLinkBtn, focused && focusRingWeb]}
                >
                  <Text style={s.secondaryLink}>Manage notification settings</Text>
                </Pressable>
                <View style={s.divider} />
                <Text style={s.footerNote}>
                  Want to stop friend invites to a different email?{' '}
                  <Text onPress={goInviteOptOut} accessibilityRole="link" style={s.inlineLink}>
                    Use the invite opt-out page
                  </Text>
                  .
                </Text>
              </>
            ) : null}

            {state === 'error' ? (
              <>
                <View style={s.iconCircle} testID="unsubscribe-error-icon">
                  <Feather name="alert-circle" size={22} color={B1.link} />
                </View>
                <Text
                  ref={headingRef}
                  accessibilityRole="header"
                  {...(Platform.OS === 'web' ? { tabIndex: -1 } as any : {})}
                  style={s.h1}
                >
                  We couldn&apos;t update your preferences right now
                </Text>
                <Text style={s.body}>
                  Something went wrong on our end. Try again, or email{' '}
                  <Text onPress={openSupportMail} accessibilityRole="link" style={s.inlineLink}>
                    support@rhomeapp.io
                  </Text>{' '}
                  and we&apos;ll remove you right away.
                </Text>
                <D3Button
                  label="Try again"
                  onPress={() => { if (token) void runUnsubscribe(token); }}
                  testID="unsubscribe-retry"
                  style={s.primaryCta}
                />
              </>
            ) : null}

            {state === 'invalid' ? (
              <>
                <View style={s.iconCircle} testID="unsubscribe-invalid-icon">
                  <Feather name="link-2" size={22} color={B1.ink} />
                </View>
                <Text
                  ref={headingRef}
                  accessibilityRole="header"
                  {...(Platform.OS === 'web' ? { tabIndex: -1 } as any : {})}
                  style={s.h1}
                >
                  This unsubscribe link is invalid or expired
                </Text>
                <Text style={s.body}>
                  Sign in to manage your email preferences in Settings, or email{' '}
                  <Text onPress={openSupportMail} accessibilityRole="link" style={s.inlineLink}>
                    support@rhomeapp.io
                  </Text>{' '}
                  and we&apos;ll unsubscribe you.
                </Text>
                <D3Button
                  label="Go to Settings"
                  onPress={goNotificationSettings}
                  testID="unsubscribe-go-settings"
                  style={s.primaryCta}
                />
              </>
            ) : null}
          </View>
        </D3Card>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: B1.canvas,
  },
  pageContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingVertical: 32,
    alignItems: 'center',
  },
  column: {
    width: '100%',
    maxWidth: 480,
    gap: 20,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: 4,
  },
  brandWord: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
    fontFamily: B1.fontHeading,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as any : null),
  },
  card: {
    padding: 28,
  },
  cardBody: {
    gap: 16,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: B1.coralTint,
    borderWidth: 1,
    borderColor: B1.coralTintBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  h1: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    color: B1.ink,
    letterSpacing: -0.4,
    fontFamily: B1.fontHeading,
    // Programmatic focus target for screen readers; no visible focus box on the heading.
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } as any : null),
  },
  body: {
    fontSize: 16,
    lineHeight: 24,
    color: B1.inkSecondary,
    fontFamily: B1.fontBody,
  },
  primaryCta: {
    width: '100%',
    minHeight: 48,
    marginTop: 4,
  },
  secondaryLinkBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  secondaryLink: {
    fontSize: 16,
    fontWeight: '600',
    color: B1.link,
    fontFamily: B1.fontBody,
  },
  divider: {
    height: 1,
    backgroundColor: B1.hairline,
    marginVertical: 4,
  },
  footerNote: {
    fontSize: 14,
    lineHeight: 20,
    color: B1.inkSecondary,
    fontFamily: B1.fontBody,
  },
  inlineLink: {
    color: B1.link,
    fontWeight: '600',
  },
});
