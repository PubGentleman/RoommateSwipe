import React from 'react';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';
import { Feather } from '@expo/vector-icons';

/** Shared mobile Pi pill for host and renter deck headers. */
export function MobileHeaderPi({ onPress, testID = 'top-bar-pi-button', accessibilityLabel = 'Open Pi' }: {
  onPress: () => void;
  testID?: string;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      testID={testID} hitSlop={4} style={s.button}>
      <Text style={s.glyph}>π</Text>
      <Text style={s.text}>Pi</Text>
      <Feather name="zap" size={12} color="#C62F28" />
    </Pressable>
  );
}

const s = StyleSheet.create({
  button: {
    minHeight: 36, paddingHorizontal: 12, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  glyph: { color: '#C62F28', fontWeight: '800', fontSize: 17 },
  text: { color: '#C62F28', fontWeight: '800', fontSize: 14 },
});
