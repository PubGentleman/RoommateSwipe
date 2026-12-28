import React from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { WAVE2_D3 } from '../theme/wave2D3';

/**
 * D3 card shell that keeps Android elevation on an unclipped outer wrapper
 * and clips the content inside an inner 16px-radius view.
 */
export function Wave2D3Shadow({ children, style, clipStyle }: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  clipStyle?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.shadow, style]}>
      <View style={[styles.clip, clipStyle]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: {
    overflow: 'visible',
    borderRadius: WAVE2_D3.radius,
    backgroundColor: WAVE2_D3.card,
    ...Platform.select({
      android: { elevation: 2 },
      ios: { shadowColor: '#111111', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
      default: { boxShadow: '0 1px 4px rgba(17,17,17,0.05)' } as any,
    }),
  },
  clip: { borderRadius: WAVE2_D3.radius, overflow: 'hidden' },
});

export default Wave2D3Shadow;
