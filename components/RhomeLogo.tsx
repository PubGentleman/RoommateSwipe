import React from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '../hooks/useTheme';

const logoDark = require('../assets/rhome-logo-dark.png');
const iconImage = require('../assets/rhome-icon.png');

interface RhomeLogoProps {
  variant?: 'horizontal' | 'stacked' | 'icon-only';
  size?: 'sm' | 'md' | 'lg';
  darkBackground?: boolean;
  onPress?: () => void;
}

const ICON_SIZES = { sm: 32, md: 48, lg: 64 };
const LOGO_HEIGHTS = { sm: 32, md: 48, lg: 64 };
const LOGO_ASPECT = 3.2;

export const RhomeLogo: React.FC<RhomeLogoProps> = ({
  variant = 'horizontal',
  size = 'md',
  darkBackground,
  onPress,
}) => {
  const { isDark } = useTheme();
  const iconSize = ICON_SIZES[size] || ICON_SIZES.md;
  const logoHeight = LOGO_HEIGHTS[size] || LOGO_HEIGHTS.md;
  const logoWidth = logoHeight * LOGO_ASPECT;

  if (variant === 'icon-only') {
    const content = (
      <Image
        source={iconImage}
        style={{ width: iconSize, height: iconSize, borderRadius: iconSize * 0.22 }}
        contentFit="contain"
      />
    );
    return onPress ? (
      <Pressable onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        {content}
      </Pressable>
    ) : content;
  }

  const content = (
    <Image
      source={logoDark}
      style={{
        width: logoWidth,
        height: logoHeight,
        borderRadius: logoHeight * 0.18,
      }}
      contentFit="contain"
    />
  );

  const Wrapper = onPress ? Pressable : View;
  const wrapperProps = onPress ? { onPress, hitSlop: { top: 8, bottom: 8, left: 8, right: 8 } } : {};

  if (variant === 'stacked') {
    return (
      <Wrapper {...(wrapperProps as any)} style={styles.stackedContainer}>
        {content}
      </Wrapper>
    );
  }

  return (
    <Wrapper {...(wrapperProps as any)} style={styles.horizontalContainer}>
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
