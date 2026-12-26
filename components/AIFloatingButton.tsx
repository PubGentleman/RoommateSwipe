import React from 'react';
import { Pressable, Text, StyleSheet, ViewStyle } from 'react-native';
import { palette, MIN_TEXT } from '../constants/tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from './VectorIcons';
import * as Haptics from 'expo-haptics';

interface AIFloatingButtonProps {
  onPress: () => void;
  top?: number;
  position?: 'floating' | 'inline';
  size?: 'sm' | 'md';
  style?: ViewStyle;
}

export const AIFloatingButton = ({ onPress, top = 16, position = 'floating', size = 'md', style }: AIFloatingButtonProps) => {
  const iconSize = size === 'sm' ? 14 : 16;

  const containerStyle = position === 'floating'
    ? [styles.floatingContainer, { top }, style]
    : [styles.inlineContainer, style];

  return (
    <Pressable
      style={containerStyle}
      accessibilityRole="button"
      accessibilityLabel="Pi, your assistant"
      hitSlop={6}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onPress();
      }}
    >
      <LinearGradient
        colors={['#FFB000', '#FFB000']} // Dec 25 2026: Pi is flat amber #FFB000 everywhere (PI_ACCENT and coral retired)
        style={styles.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        <Feather name="cpu" size={iconSize} color="#111111" />
        <Text style={styles.label}>Pi</Text>
      </LinearGradient>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  floatingContainer: {
    position: 'absolute',
    left: 16,
    zIndex: 100,
    borderRadius: 20,
    overflow: 'hidden',
  },
  inlineContainer: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  gradient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 9,
    minHeight: 38,
    borderRadius: 20,
  },
  label: {
    fontSize: MIN_TEXT,
    fontWeight: '800',
    color: '#111111',
    letterSpacing: 0.5,
  },
});


