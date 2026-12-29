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
        colors={['#FFE9E6', '#FFE9E6']} // Dec 29 2026: same coral pill as the top-right Pi button.
        style={styles.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        <Feather name="cpu" size={iconSize} color="#C62F28" />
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
    borderRadius: 999,
    overflow: 'hidden',
  },
  inlineContainer: {
    borderRadius: 999,
    overflow: 'hidden',
    flexShrink: 0,
  },
  gradient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    minHeight: 36,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#FF5A4A',
  },
  label: {
    fontSize: MIN_TEXT,
    fontWeight: '800',
    color: '#C62F28',
    letterSpacing: 0.5,
  },
});


