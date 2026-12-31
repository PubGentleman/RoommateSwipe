import React from 'react';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';

/** The single Pi navigation pill used on web, iOS and Android. */
export function SharedPiPill({ onPress, label = 'Open Pi', testID = 'shared-pi-pill' }: {
  onPress: () => void;
  label?: string;
  testID?: string;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={testID}
      hitSlop={4} style={s.pill}>
      <SharedPiContent />
    </Pressable>
  );
}

export function SharedPiMark({ size = 16 }: { size?: number }) {
  return <Text style={[s.text, { fontSize: size, fontWeight: '800', lineHeight: size + 3 }]}>π</Text>;
}

export function SharedPiContent() {
  return (
    <>
      <SharedPiMark size={16} />
      <Text numberOfLines={1} style={s.text}>Pi</Text>
    </>
  );
}

export const sharedPiPillStyle = {
  height: 36,
  paddingHorizontal: 14,
  borderRadius: 999,
  backgroundColor: '#FF5A4A',
  flexDirection: 'row' as const,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  gap: 4,
  flexShrink: 0 as const,
};

const s = StyleSheet.create({
  pill: sharedPiPillStyle,
  text: {
    color: '#111111',
    fontSize: 14,
    fontWeight: '700',
    fontFamily: Platform.OS === 'web' ? 'Inter, system-ui, sans-serif' : undefined,
  },
});
