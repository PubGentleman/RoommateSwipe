import React, { useContext } from 'react';
import { View, StyleSheet, Pressable, Platform } from 'react-native';
import { AuthContext } from '../contexts/AuthContext';
import { goBrandHome } from '../utils/brandHomeNav';
import { BRAND_HOME_LABEL } from '../utils/brandHome';
import { useTheme } from '@/hooks/useTheme';
import { RhomeBrandLockup } from './RhomeBrandLockup';

// D3 Marketplace brand lockup (Errol, Dec 27 2026): coral rounded-square badge with a white house/R emblem,
// plus the bold "Rhome" wordmark. Vector-drawn, so no blurry PNGs and no opaque white plate on light backgrounds.

interface RhomeLogoProps {
  variant?: 'horizontal' | 'stacked' | 'icon-only';
  size?: 'sm' | 'md' | 'lg';
  darkBackground?: boolean;
  onPress?: () => void;
  /** Web only: make the logo a link to home (signed out -> public landing, signed in -> role's app home). Defaults to on for web. */
  linkHome?: boolean;
}

const ICON_SIZES = { sm: 32, md: 48, lg: 64 };
const LOGO_HEIGHTS = { sm: 32, md: 48, lg: 64 };

export const RhomeLogo: React.FC<RhomeLogoProps> = ({
  variant = 'horizontal',
  size = 'md',
  darkBackground,
  onPress,
  linkHome,
}) => {
  const { isDark } = useTheme();
  const authCtx = useContext(AuthContext);
  const homeLinked = Platform.OS === 'web' && (linkHome ?? true) && !onPress;
  const homeProps = homeLinked
    ? { onPress: () => { goBrandHome(authCtx as any); }, accessibilityRole: 'link' as const, accessibilityLabel: BRAND_HOME_LABEL, testID: 'brand-home-link', style: { cursor: 'pointer' } }
    : null;
  const useDark = darkBackground !== undefined ? darkBackground : isDark;
  const iconSize = ICON_SIZES[size] || ICON_SIZES.md;
  const logoHeight = LOGO_HEIGHTS[size] || LOGO_HEIGHTS.md;
  const tone = useDark ? 'onDark' : 'onLight';

  if (variant === 'icon-only') {
    const content = <RhomeBrandLockup badgeSize={iconSize} wordmark={false} tone={tone} />;
    if (homeProps) {
      return (
        <Pressable onPress={homeProps.onPress} accessibilityRole="link" accessibilityLabel={BRAND_HOME_LABEL} testID="brand-home-link" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ cursor: 'pointer' } as any}>
          {content}
        </Pressable>
      );
    }
    return onPress ? (
      <Pressable onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        {content}
      </Pressable>
    ) : content;
  }

  const content = <RhomeBrandLockup badgeSize={logoHeight} tone={tone} stacked={variant === 'stacked'} />;

  const Wrapper = onPress || homeProps ? Pressable : View;
  const wrapperProps = homeProps
    ? { onPress: homeProps.onPress, accessibilityRole: 'link', accessibilityLabel: BRAND_HOME_LABEL, testID: 'brand-home-link', hitSlop: { top: 8, bottom: 8, left: 8, right: 8 } }
    : onPress ? { onPress, hitSlop: { top: 8, bottom: 8, left: 8, right: 8 } } : {};

  if (variant === 'stacked') {
    return (
      <Wrapper {...(wrapperProps as any)} style={[styles.stackedContainer, homeProps ? ({ cursor: 'pointer' } as any) : null]}>
        {content}
      </Wrapper>
    );
  }

  return (
    <Wrapper {...(wrapperProps as any)} style={[styles.horizontalContainer, homeProps ? ({ cursor: 'pointer' } as any) : null]}>
      {content}
    </Wrapper>
  );
};

const styles = StyleSheet.create({
  horizontalContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stackedContainer: {
    flexDirection: 'column',
    alignItems: 'center',
  },
});

export default RhomeLogo;
