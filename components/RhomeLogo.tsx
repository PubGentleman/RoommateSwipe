import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Image } from 'expo-image';
import { useTheme } from '../hooks/useTheme';

const iconImage = require('../assets/rhome-icon.png');

interface RhomeLogoProps {
  variant?: 'horizontal' | 'stacked' | 'icon-only';
  size?: 'sm' | 'md' | 'lg';
  darkBackground?: boolean;
  onPress?: () => void;
}

const SIZES = {
  sm: { icon: 32, fontSize: 18, spacing: 8 },
  md: { icon: 48, fontSize: 26, spacing: 12 },
  lg: { icon: 64, fontSize: 34, spacing: 16 },
};

const ACCENT = '#FF6B6B';

export const RhomeLogo: React.FC<RhomeLogoProps> = ({
  variant = 'horizontal',
  size = 'md',
  darkBackground,
  onPress,
}) => {
  const { isDark } = useTheme();
  const useDark = darkBackground !== undefined ? darkBackground : isDark;
  const sizeConfig = SIZES[size] || SIZES.md;
  const { icon: iconSize, fontSize, spacing } = sizeConfig;
  const rColor = useDark ? '#FFFFFF' : '#1A1A2E';

  const borderCrop = iconSize * 0.12;
  const PinIcon = () => (
    <View style={{
      width: iconSize,
      height: iconSize,
      borderRadius: iconSize * 0.22,
      overflow: 'hidden',
    }}>
      <Image
        source={iconImage}
        style={{
          width: iconSize + borderCrop * 2,
          height: iconSize + borderCrop * 2,
          marginLeft: -borderCrop,
          marginTop: -borderCrop,
        }}
        contentFit="cover"
      />
    </View>
  );

  const Wordmark = () => (
    <Text style={[styles.wordmark, { fontSize }]}>
      <Text style={{ color: rColor }}>r</Text>
      <Text style={{ color: ACCENT }}>home</Text>
    </Text>
  );

  if (variant === 'icon-only') {
    const content = <PinIcon />;
    return onPress ? (
      <Pressable onPress={onPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
        {content}
      </Pressable>
    ) : content;
  }

  const Wrapper = onPress ? Pressable : View;
  const wrapperProps = onPress ? { onPress, hitSlop: { top: 8, bottom: 8, left: 8, right: 8 } } : {};

  if (variant === 'stacked') {
    return (
      <Wrapper {...(wrapperProps as any)} style={[styles.stackedContainer, { gap: spacing * 0.6 }]}>
        <PinIcon />
        <Wordmark />
      </Wrapper>
    );
  }

  return (
    <Wrapper {...(wrapperProps as any)} style={[styles.horizontalContainer, { gap: spacing }]}>
      <PinIcon />
      <Wordmark />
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
  wordmark: {
    fontWeight: '700',
    letterSpacing: -0.5,
  },
});

export default RhomeLogo;
