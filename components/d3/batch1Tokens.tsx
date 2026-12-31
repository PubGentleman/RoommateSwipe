import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle, type TextStyle } from 'react-native';

/**
 * Rhome D3 Redesign Sweep — Batch 1 Design Tokens & Primitives.
 * Strict rules from BATCH-1-SPEC.md:
 * - Canvas #F2F3F5, white #FFFFFF cards with 16px radius and hairline border rgba(17,17,17,0.08)
 * - Coral #FF5A4A ALWAYS carries #111111 ink (never white text)
 * - Text links & destructive actions: #C62F28
 * - Pale coral tint: #FFF1EF
 * - Primary ink #111111, secondary ink #4A4F55
 * - Minimum 14px text everywhere; 16px+ for web inputs
 * - Zero banned legacy colors (legacy pinks, navy, violet, gradients, or retired amber)
 */
export const B1 = {
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  ink: '#111111',
  inkSecondary: '#4A4F55',
  coral: '#FF5A4A',
  coralInk: '#111111',
  coralTint: '#FFF1EF',
  coralTintBorder: 'rgba(255, 90, 74, 0.24)',
  link: '#C62F28',
  destructiveTint: '#FFF1EF',
  destructiveBorder: 'rgba(198, 47, 40, 0.25)',
  border: 'rgba(17, 17, 17, 0.08)',
  hairline: 'rgba(17, 17, 17, 0.06)',
  outlineBorder: '#111111',
  mutedBorder: 'rgba(17, 17, 17, 0.14)',
  switchOff: '#D4D7DD',
  switchOn: '#FF5A4A',
  progressUpcoming: '#E5E7EB',
  activePillBg: '#E8F5E9',
  activePillText: '#166534',
  fontHeading: Platform.OS === 'web' ? '"Plus Jakarta Sans", Inter, system-ui, sans-serif' : undefined,
  fontBody: Platform.OS === 'web' ? 'Inter, system-ui, sans-serif' : undefined,
} as const;

export const focusRingWeb: ViewStyle = Platform.OS === 'web'
  ? ({ outlineStyle: 'solid', outlineWidth: 3, outlineColor: B1.ink, outlineOffset: 2 } as any)
  : {};

export function D3Card({
  children,
  style,
  tint = false,
  testID,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  tint?: boolean;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      style={[
        s.card,
        tint && { backgroundColor: B1.coralTint, borderColor: B1.coralTintBorder },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function D3Button({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  busy = false,
  testID,
  style,
  textStyle,
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'outline' | 'secondary' | 'destructive' | 'ghost';
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
  style?: ViewStyle;
  textStyle?: TextStyle;
  accessibilityLabel?: string;
}) {
  const isDisabled = disabled || busy;
  return (
    <Pressable
      onPress={isDisabled ? undefined : onPress}
      disabled={isDisabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled: isDisabled, busy }}
      style={({ pressed, focused }: any) => [
        s.btnBase,
        variant === 'primary' && s.btnPrimary,
        variant === 'outline' && s.btnOutline,
        variant === 'secondary' && s.btnSecondary,
        variant === 'destructive' && s.btnDestructive,
        variant === 'ghost' && s.btnGhost,
        pressed && !isDisabled && { opacity: 0.86 },
        isDisabled && { opacity: 0.5 },
        focused && focusRingWeb,
        style,
      ]}
    >
      <Text
        style={[
          s.btnTextBase,
          variant === 'primary' && { color: B1.coralInk },
          variant === 'outline' && { color: B1.ink },
          variant === 'secondary' && { color: B1.ink },
          variant === 'destructive' && { color: B1.link },
          variant === 'ghost' && { color: B1.link },
          textStyle,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function D3Switch({
  label,
  checked,
  onToggle,
  disabled = false,
  testID,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={disabled ? undefined : onToggle}
      disabled={disabled}
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      hitSlop={8}
      style={({ focused }: any) => [
        s.switchHit,
        disabled && { opacity: 0.55 },
        focused && focusRingWeb,
      ]}
    >
      <View style={[s.switchTrack, { backgroundColor: checked ? B1.switchOn : B1.switchOff }]}>
        <View style={[s.switchThumb, checked && s.switchThumbOn]} />
      </View>
    </Pressable>
  );
}

export function D3ErrorBanner({
  message,
  onRetry,
  testID,
}: {
  message: string;
  onRetry?: () => void;
  testID?: string;
}) {
  return (
    <View testID={testID} accessibilityRole="alert" style={s.errorBanner}>
      <Text style={s.errorText}>{message}</Text>
      {onRetry ? (
        <Pressable onPress={onRetry} accessibilityRole="button" style={s.retryBtn}>
          <Text style={s.retryText}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function D3SkeletonCard({ height = 160 }: { height?: number }) {
  return (
    <View style={[s.card, { minHeight: height, gap: 12 }]} accessibilityLabel="Loading">
      <View style={{ width: '40%', height: 18, borderRadius: 8, backgroundColor: '#EAECEF' }} />
      <View style={{ width: '85%', height: 14, borderRadius: 7, backgroundColor: '#F0F1F4' }} />
      <View style={{ width: '68%', height: 14, borderRadius: 7, backgroundColor: '#F0F1F4' }} />
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: B1.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: B1.border,
    padding: 20,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 1px 3px rgba(17,17,17,0.04)' } as any
      : { shadowColor: '#111111', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 3, elevation: 1 }),
  },
  btnBase: {
    minHeight: 44,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  btnPrimary: {
    backgroundColor: B1.coral,
  },
  btnOutline: {
    backgroundColor: B1.card,
    borderWidth: 1,
    borderColor: B1.mutedBorder,
  },
  btnSecondary: {
    backgroundColor: B1.card,
    borderWidth: 1.5,
    borderColor: B1.outlineBorder,
    borderRadius: 12,
  },
  btnDestructive: {
    backgroundColor: B1.destructiveTint,
    borderWidth: 1,
    borderColor: B1.destructiveBorder,
  },
  btnGhost: {
    backgroundColor: 'transparent',
    paddingHorizontal: 8,
    minHeight: 44,
  },
  btnTextBase: {
    fontSize: 15,
    fontWeight: '700',
    fontFamily: B1.fontBody,
  },
  switchHit: {
    minWidth: 48,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  switchTrack: {
    width: 48,
    height: 28,
    borderRadius: 14,
    padding: 3,
    justifyContent: 'center',
  },
  switchThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
  },
  switchThumbOn: {
    alignSelf: 'flex-end',
  },
  errorBanner: {
    backgroundColor: B1.coralTint,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: B1.destructiveBorder,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: B1.link,
    fontFamily: B1.fontBody,
  },
  retryBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: B1.link,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    fontSize: 14,
    fontWeight: '700',
    color: B1.link,
    fontFamily: B1.fontBody,
  },
});
