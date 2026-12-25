import React from 'react';
import { Pressable } from 'react-native';
import { Feather } from '../components/VectorIcons';

/**
 * Native legal screens (Privacy, Terms, Fair Housing) opened from a cold deep link
 * (rhome://privacy, rhome://terms, rhome://fair-housing) are the only route in their stack,
 * so the default back button is missing and the user is stranded. Show a back chevron that
 * goes back when possible, otherwise returns to the stack's home route (Main when signed in,
 * Login when signed out, ProfileMain inside the Profile stack).
 */
export function legalBackHeaderLeft(navigation: any, tintColor?: string) {
  const onPress = () => {
    try {
      if (navigation?.canGoBack?.()) {
        navigation.goBack();
        return;
      }
      const routeNames: string[] = navigation?.getState?.()?.routeNames ?? [];
      const target = ['Main', 'ProfileMain', 'Login'].find((n) => routeNames.includes(n));
      if (target) navigation.navigate(target);
    } catch {
      /* never crash from the legal header */
    }
  };
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back" testID="legal-header-back">
      <Feather name="chevron-left" size={28} color={tintColor ?? '#FFFFFF'} />
    </Pressable>
  );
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
