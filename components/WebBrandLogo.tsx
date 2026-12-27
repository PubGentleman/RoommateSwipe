import React, { useContext } from 'react';
import { View, Pressable, StyleSheet, Platform } from 'react-native';
import { AuthContext } from '../contexts/AuthContext';
import { goBrandHome } from '../utils/brandHomeNav';
import { BRAND_HOME_LABEL } from '../utils/brandHome';
import { RhomeBrandLockup } from './RhomeBrandLockup';

// D3 Marketplace brand lockup (coral badge + white house/R emblem + bold "Rhome" wordmark), drawn as vectors.
// 'onLight' uses a #111827 wordmark (for light backgrounds); 'onDark' uses a white wordmark (for dark backgrounds).

interface WebBrandLogoProps {
  /** Background the logo sits on. */
  tone?: 'onLight' | 'onDark';
  /** Rendered height in px (width follows the lockup). */
  height?: number;
  /** Put the logo on a white rounded plate so it reads on any coloured/gradient background. */
  plate?: boolean;
  onPress?: () => void;
  /**
   * Make the logo a link to home (Errol, Dec 7 2026): signed out -> public landing (WebHome), signed in -> the role's main app home.
   * Defaults to on for web. Pass false for a decorative logo (e.g. a footer) or when a caller supplies its own onPress.
   */
  linkHome?: boolean;
}

export function WebBrandLogo({ tone = 'onLight', height = 36, plate = false, onPress, linkHome }: WebBrandLogoProps) {
  const authCtx = useContext(AuthContext);
  const homeLinked = linkHome ?? (Platform.OS === 'web');
  const img = <RhomeBrandLockup badgeSize={height} tone={plate ? 'onLight' : tone} />;
  const body = plate ? <View style={[styles.plate, { borderRadius: Math.round(height * 0.4) }]}>{img}</View> : img;
  const goHome = () => { goBrandHome(authCtx as any); };
  // A caller-supplied onPress only applies when the home link is switched off (linkHome={false}); otherwise the logo goes home.
  if (onPress && !homeLinked) {
    return (
      <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel="Rhome" style={[styles.row, styles.clickable]}>
        {body}
      </Pressable>
    );
  }
  if (homeLinked) {
    return (
      <Pressable onPress={goHome} accessibilityRole="link" accessibilityLabel={BRAND_HOME_LABEL} testID="brand-home-link"
        style={[styles.row, styles.clickable]}>
        {body}
      </Pressable>
    );
  }
  return <View style={styles.row}>{body}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  plate: { backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 8 },
  clickable: { cursor: 'pointer' } as any,
});

export default WebBrandLogo;
