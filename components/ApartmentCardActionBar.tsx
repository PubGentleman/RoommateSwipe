/**
 * 3-action bottom bar for apartment/property cards across mobile web, desktop web, native iOS, and native Android:
 *   - Save (heart toggle)
 *   - Interested (or "Interested ✓" when the signed-in renter has already expressed interest)
 *   - Super (Super message)
 * Roommate cards keep their own action bars untouched.
 */
import React from 'react';
import { SaveHeartIcon } from './ui/SaveHeartIcon';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';

export interface ApartmentCardActionBarProps {
  saved: boolean;
  interested?: boolean;
  onSave: () => void;
  onInterested: () => void;
  onSuper: () => void;
  compact?: boolean;
  isDark?: boolean;
  disabled?: boolean;
  saveTestID?: string;
  interestedTestID?: string;
  superTestID?: string;
}

export function ApartmentCardActionBar({
  saved,
  interested = false,
  onSave,
  onInterested,
  onSuper,
  compact = false,
  isDark = false,
  disabled = false,
  saveTestID,
  interestedTestID,
  superTestID,
}: ApartmentCardActionBarProps) {
  const borderTopColor = isDark ? '#2E2E2E' : '#EAEAE6';
  // Designer 05-drift / SUPER-MESSAGE-SPEC: Save = white outline, Interested = coral with #111111 ink, Super = white with coral star & #111111 label (no amber).
  const neutralBg = isDark ? '#262626' : '#FFFFFF';
  const saveBorder = isDark ? '#3A3A3A' : '#D1D5DB';
  const neutralInk = isDark ? '#F4F4F2' : '#111111';
  const coral = '#FF5A4A';
  const coralTint = isDark ? 'rgba(255,90,74,0.2)' : '#FFF0EE';
  const coralText = isDark ? '#FF8B7F' : '#C93A2B';
  const superBg = isDark ? '#262626' : '#FFFFFF';
  const superBorder = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(17,17,17,0.16)';
  const superInk = isDark ? '#F4F4F2' : '#111111';
  const superStarColor = '#FF5A4A';
  const interestedActiveBg = isDark ? 'rgba(22,163,74,0.22)' : '#ECFDF5';
  const interestedActiveBorder = isDark ? 'rgba(22,163,74,0.45)' : '#A7F3D0';
  const interestedActiveInk = isDark ? '#86EFAC' : '#065F46';

  const stop = (fn: () => void) => (e: any) => {
    e?.stopPropagation?.();
    e?.preventDefault?.();
    fn();
  };

  return (
    <View style={[styles.bar, compact && styles.barCompact, { borderTopColor }]}>
      <Pressable
        onPress={stop(onSave)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={saved ? 'Remove from saved listings' : 'Save listing'}
        accessibilityState={{ selected: saved }}
        testID={saveTestID}
        style={({ pressed }) => [
          styles.btn,
          compact && styles.btnCompact,
          {
            flex: compact ? 0.9 : 1,
            backgroundColor: saved ? coralTint : neutralBg,
            borderColor: saved ? coral : saveBorder,
            borderWidth: 1,
            opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
          },
        ]}
      >
        <SaveHeartIcon saved={saved} size={compact ? 14 : 16} color={neutralInk} />
        <Text
          style={[styles.btnText, compact && styles.btnTextCompact, { color: saved ? coralText : neutralInk }]}
          numberOfLines={1}
        >
          {saved ? 'Saved' : 'Save'}
        </Text>
      </Pressable>

      <Pressable
        onPress={stop(onInterested)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={interested ? 'Interested sent' : 'Express interest in listing'}
        accessibilityState={{ selected: interested }}
        testID={interestedTestID}
        style={({ pressed }) => [
          styles.btn,
          compact && styles.btnCompact,
          {
            flex: compact ? 1.35 : 1.4,
            backgroundColor: interested ? interestedActiveBg : coral,
            borderColor: interested ? interestedActiveBorder : coral,
            borderWidth: 1,
            opacity: disabled ? 0.5 : pressed ? 0.88 : 1,
          },
        ]}
      >
        <Feather
          name={interested ? 'check' : 'heart'}
          size={compact ? 14 : 16}
          color={interested ? interestedActiveInk : '#111111'}
        />
        <Text
          style={[styles.btnText, compact && styles.btnTextCompact, { color: interested ? interestedActiveInk : '#111111' }]}
          numberOfLines={1}
        >
          {interested ? 'Interested ✓' : 'Interested'}
        </Text>
      </Pressable>

      <Pressable
        onPress={stop(onSuper)}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel="Send Super message"
        testID={superTestID}
        style={({ pressed }) => [
          styles.btn,
          compact && styles.btnCompact,
          {
            flex: compact ? 0.9 : 1,
            backgroundColor: superBg,
            borderColor: superBorder,
            borderWidth: 1,
            opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
          },
        ]}
      >
        <Feather name="star" size={compact ? 14 : 16} color={superStarColor} />
        <Text
          style={[styles.btnText, compact && styles.btnTextCompact, { color: superInk, fontSize: 14, fontWeight: '600' }]}
          numberOfLines={1}
        >
          Super
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  barCompact: {
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 7,
  },
  btn: {
    minHeight: 46,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 2,
    minWidth: 0,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  btnCompact: {
    minHeight: 44,
    gap: 3,
    paddingHorizontal: 4,
  },
  btnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  btnTextCompact: {
    fontSize: 14,
  },
});

export default ApartmentCardActionBar;
