import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Feather } from '../components/VectorIcons';
import { useTheme } from '@/hooks/useTheme';

/**
 * Native legal screens (Privacy, Terms, Fair Housing) opened from a cold deep link
 * (rhome://privacy, rhome://terms, rhome://fair-housing) are the only route in their stack,
 * so the default back button is missing and the user is stranded. Show a back chevron that
 * goes back when possible, otherwise returns to the stack's home route (Main when signed in,
 * Login when signed out, ProfileMain inside the Profile stack, or the gate/onboarding screen
 * that owns the stack: ConsentGate, OnboardingIntent, OnboardingProfile, OnboardingHostType,
 * OnboardingPlan, ...).
 */

/** Legal routes are never a "home" to fall back to. */
export const LEGAL_ROUTE_NAMES: readonly string[] = [
  'PrivacyPolicy',
  'TermsOfService',
  'FairHousing',
  'WebPrivacyPolicy',
  'WebTermsOfService',
];

/** Known stack homes, in priority order. */
export const LEGAL_BACK_HOME_ROUTES: readonly string[] = ['Main', 'ProfileMain', 'Login'];

/**
 * Pick the screen a cold-opened legal screen should return to.
 * Prefers Main / ProfileMain / Login when registered in this navigator, otherwise the first
 * registered route that is not a legal screen. Returns undefined when there is nowhere to go.
 */
export function resolveLegalBackTarget(routeNames: unknown): string | undefined {
  const names = Array.isArray(routeNames) ? routeNames.filter((n): n is string => typeof n === 'string') : [];
  const preferred = LEGAL_BACK_HOME_ROUTES.find((n) => names.includes(n));
  if (preferred) return preferred;
  return names.find((n) => !LEGAL_ROUTE_NAMES.includes(n));
}

/**
 * Back behaviour shared by every native legal header.
 * - canGoBack(): pop normally.
 * - otherwise reset the stack to its home route, so the legal screen is removed from history
 *   (navigate() would push the home on top of the legal screen, leaving it reachable by back).
 */
export function handleLegalBack(navigation: any): void {
  try {
    if (navigation?.canGoBack?.()) {
      navigation.goBack();
      return;
    }
    const state = navigation?.getState?.();
    const target = resolveLegalBackTarget(state?.routeNames);
    if (!target) return;
    if (typeof navigation?.reset === 'function') {
      navigation.reset({ index: 0, routes: [{ name: target }] });
    } else if (typeof navigation?.replace === 'function') {
      navigation.replace(target);
    } else if (typeof navigation?.navigate === 'function') {
      navigation.navigate(target);
    }
  } catch {
    /* never crash from the legal header */
  }
}

/**
 * Header back button. Reads the active theme so the chevron is dark ink on a light header and
 * light ink on a dark header (the old hardcoded white default was invisible inside the iOS 26/27
 * Liquid Glass white circle on light headers). Also pins the header background/title to the
 * theme so the header always matches the screen.
 */
export function LegalBackButton({ navigation, tintColor }: { navigation: any; tintColor?: string }) {
  const { theme } = useTheme();
  const color = tintColor ?? theme.text;

  React.useLayoutEffect(() => {
    try {
      navigation?.setOptions?.({
        headerStyle: { backgroundColor: theme.headerBackground },
        headerTintColor: color,
        headerTitleStyle: { color: theme.text },
        headerShadowVisible: false,
        headerTransparent: false,
      });
    } catch {
      /* header styling is best-effort */
    }
  }, [navigation, theme, color]);

  return (
    <Pressable
      onPress={() => handleLegalBack(navigation)}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Back"
      testID="legal-header-back"
      style={({ pressed }) => [
        styles.backButton,
        {
          backgroundColor: theme.backgroundSecondary,
          borderColor: theme.borderSubtle,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <Feather name="chevron-left" size={26} color={color} />
    </Pressable>
  );
}

export function legalBackHeaderLeft(navigation: any, tintColor?: string) {
  return <LegalBackButton navigation={navigation} tintColor={tintColor} />;
}

/** Root-stack options for a native legal screen. */
export function nativeLegalScreenOptions(title: string) {
  return ({ navigation }: { navigation: any }) => ({
    headerShown: true,
    title,
    headerBackVisible: false,
    headerLeft: () => legalBackHeaderLeft(navigation),
  });
}

const styles = StyleSheet.create({
  backButton: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
