import React from 'react';
import { View, StyleSheet } from 'react-native';
import { DARK_MUTED_TEXT, MIN_TEXT } from '../../constants/tokens';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { ThemedText } from '../ThemedText';
import { Spacing, Typography } from '../../constants/theme';

import { palette } from '../../constants/tokens';
interface ProgressBarProps {
  currentStep: number;
  totalSteps: number;
  showLabel?: boolean;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({ currentStep, totalSteps, showLabel = true }) => {
  const progress = (currentStep + 1) / totalSteps;

  const animatedWidth = useAnimatedStyle(() => ({
    width: withSpring(`${progress * 100}%`, { damping: 20, stiffness: 120 }),
  }));

  // Designer R5: a single-step flow doesn't need a progress indicator at all.
  if (totalSteps <= 1) return null;

  return (
    <View style={styles.container} accessibilityRole="progressbar" accessibilityLabel={`Step ${currentStep + 1} of ${totalSteps}`}
      accessibilityValue={{ min: 1, max: totalSteps, now: currentStep + 1 }}>
      {showLabel ? (
        <View style={styles.header}>
          <ThemedText style={styles.label}>
            Step {currentStep + 1} of {totalSteps}
          </ThemedText>
        </View>
      ) : null}
      <View style={styles.track}>
        <Animated.View style={[styles.fillWrap, animatedWidth]}>
          <LinearGradient
            colors={[palette.coral, palette.amber, palette.amber]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.gradient}
          />
        </Animated.View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingBottom: Spacing.md,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginBottom: Spacing.xs,
  },
  label: {
    ...Typography.caption,
    color: DARK_MUTED_TEXT, // was rgba(255,255,255,0.45) ≈ 4.0:1 at 11px
    fontSize: MIN_TEXT,
  },
  track: {
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  fillWrap: {
    height: '100%',
    borderRadius: 2,
    overflow: 'hidden',
  },
  gradient: {
    flex: 1,
    borderRadius: 2,
  },
});


