import React from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions, type TextInputProps, type StyleProp, type ViewStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';

/**
 * Rhome D3 Redesign Batch 5 (renter groups) primitives.
 * Every value here is taken from Designer's batch-5 render HTML
 * (/home/box/shared/roommateswipe/redesign-sweep-1231/batch-5/html/*.html). No new styling.
 */
export const B5 = {
  bg: '#F2F3F5',
  card: '#FFFFFF',
  ink: '#111111',
  muted: '#5F6368',
  secondary: '#4B5563',
  coral: '#FF5A4A',
  coralTint: '#FFF1EF',
  link: '#C62F28',
  line: 'rgba(17,17,17,0.08)',
  lineStrong: 'rgba(17,17,17,0.16)',
  okBg: '#E8F6EE',
  okInk: '#146C3C',
  switchOff: '#C9CDD3',
  dangerLine: 'rgba(198,47,40,0.35)',
  bannerLine: 'rgba(255,90,74,0.35)',
};

export const B5_FONT = Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter';
export const B5_HEADING = Platform.OS === 'web' ? "'Plus Jakarta Sans', 'Inter', sans-serif" : undefined;

export function useB5Desktop() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= 1024;
}

export function B5Card({ children, style, tight, testID }: { children?: React.ReactNode; style?: StyleProp<ViewStyle>; tight?: boolean; testID?: string }) {
  return <View testID={testID} style={[u.card, tight && u.cardTight, style]}>{children}</View>;
}

export function B5H1({ children, style, testID }: any) { return <Text testID={testID} style={[u.h1, style]}>{children}</Text>; }
export function B5H2({ children, style, testID }: any) { return <Text testID={testID} style={[u.h2, style]}>{children}</Text>; }
export function B5H3({ children, style, testID }: any) { return <Text testID={testID} style={[u.h3, style]}>{children}</Text>; }
export function B5Muted({ children, style, numberOfLines, testID }: any) { return <Text testID={testID} numberOfLines={numberOfLines} style={[u.muted, style]}>{children}</Text>; }
export function B5SectionLabel({ children, style }: any) { return <Text style={[u.sectionLabel, style]}>{children}</Text>; }
export function B5Strong({ children, style, numberOfLines }: any) { return <Text numberOfLines={numberOfLines} style={[u.strong, style]}>{children}</Text>; }

export function B5Divider() { return <View style={u.divider} />; }

export type B5ButtonVariant = 'coral' | 'outline' | 'danger' | 'ink';
export function B5Button({ label, onPress, variant = 'coral', full, disabled, style, testID, accessibilityLabel }: {
  label: string; onPress?: () => void; variant?: B5ButtonVariant; full?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>; testID?: string; accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      style={({ pressed }: any) => [
        u.btn,
        variant === 'coral' && u.btnCoral,
        variant === 'outline' && u.btnOutline,
        variant === 'danger' && u.btnDanger,
        variant === 'ink' && u.btnInk,
        full && { width: '100%' },
        disabled && { opacity: 0.55 },
        pressed && { opacity: 0.85 },
        Platform.OS === 'web' ? ({ cursor: disabled ? 'default' : 'pointer' } as any) : null,
        style,
      ]}
    >
      <Text style={[u.btnText, variant === 'danger' && { color: B5.link }, variant === 'ink' && { color: '#FFFFFF' }]}>{label}</Text>
    </Pressable>
  );
}

export function B5ButtonRow({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[u.btnRow, style]}>{children}</View>;
}
/** Wrap a button so it shares a B5ButtonRow equally (flex:1; min-width:110). */
export function B5Flex({ children }: { children: React.ReactNode }) {
  return <View style={{ flex: 1, minWidth: 110 }}>{children}</View>;
}

export type B5BadgeTone = 'coral' | 'tint' | 'ok' | 'neutral';
export function B5Badge({ label, tone = 'neutral', style, textStyle, testID }: { label: React.ReactNode; tone?: B5BadgeTone; style?: StyleProp<ViewStyle>; textStyle?: any; testID?: string }) {
  return (
    <View testID={testID} style={[u.badge, tone === 'coral' && u.badgeCoral, tone === 'tint' && u.badgeTint, tone === 'ok' && u.badgeOk, tone === 'neutral' && u.badgeNeutral, style]}>
      <Text style={[u.badgeText, tone === 'ok' && { color: B5.okInk }, textStyle]}>{label}</Text>
    </View>
  );
}

export function B5Chip({ label, active, coral, onPress, testID }: { label: string; active?: boolean; coral?: boolean; onPress?: () => void; testID?: string }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={onPress ? { selected: !!active } : undefined}
      testID={testID}
      style={[u.chip, active && u.chipActive, coral && u.chipCoral, Platform.OS === 'web' && onPress ? ({ cursor: 'pointer' } as any) : null]}
    >
      <Text style={[u.chipText, active && { color: '#FFFFFF' }]}>{label}</Text>
    </Pressable>
  );
}

export function B5Chips({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[u.chips, style]}>{children}</View>;
}

export type B5AvatarTone = 0 | 1 | 2;
const AV_TONES = [
  { backgroundColor: '#FFF1EF', borderColor: 'rgba(255,90,74,0.3)' },
  { backgroundColor: '#E9EDF5', borderColor: 'rgba(17,17,17,0.12)' },
  { backgroundColor: '#E8F6EE', borderColor: 'rgba(20,108,60,0.2)' },
];
export function B5Avatar({ initials, tone = 0, size = 44, style }: { initials: string; tone?: B5AvatarTone; size?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[u.avatar, AV_TONES[tone % 3], { width: size, height: size }, style]}>
      <Text style={[u.avatarText, size >= 52 ? { fontSize: 17 } : null]}>{initials}</Text>
    </View>
  );
}

export function B5Field({ label, children, style }: { label?: string; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[u.field, style]}>
      {label ? <Text style={u.label}>{label}</Text> : null}
      {children}
    </View>
  );
}

export function B5Input({ style, multiline, ...rest }: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor={B5.muted}
      multiline={multiline}
      {...rest}
      style={[u.input, multiline && u.textarea, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null, style]}
    />
  );
}

export function B5Link({ label, onPress, style, testID }: { label: string; onPress?: () => void; style?: any; testID?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={testID} hitSlop={8} style={[{ minHeight: 44, justifyContent: 'center' }, Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null]}>
      <Text style={[u.link, style]}>{label}</Text>
    </Pressable>
  );
}

export function B5Switch({ value, onValueChange, disabled, accessibilityLabel, testID }: { value: boolean; onValueChange?: (v: boolean) => void; disabled?: boolean; accessibilityLabel?: string; testID?: string }) {
  return (
    <Pressable
      onPress={disabled ? undefined : () => onValueChange?.(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={u.switchHit}
    >
      <View style={[u.switch, value && u.switchOn, disabled && { opacity: 0.6 }]}>
        <View style={[u.knob, value && { left: 23 }]} />
      </View>
    </Pressable>
  );
}

/** Mobile / native sub-header: ← title (56px white, hairline bottom). */
export function B5SubHeader({ title, onBack, right }: { title: string; onBack?: () => void; right?: React.ReactNode }) {
  return (
    <View style={u.subHeader}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={u.iconBtn} testID="batch5-back">
        <Feather name="arrow-left" size={20} color={B5.ink} />
      </Pressable>
      <Text style={u.subTitle} numberOfLines={1}>{title}</Text>
      <View style={{ width: 44, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}

export function B5RowBetween({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[u.rowBetween, style]}>{children}</View>;
}
export function B5RowStart({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[u.rowStart, style]}>{children}</View>;
}

export function B5MemberRow({ children, last, style, testID }: { children: React.ReactNode; last?: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  return <View testID={testID} style={[u.memberRow, last && { borderBottomWidth: 0, paddingBottom: 0 }, style]}>{children}</View>;
}

const u = StyleSheet.create({
  card: { backgroundColor: B5.card, borderWidth: 1, borderColor: B5.line, borderRadius: 16, padding: 16, gap: 12 },
  cardTight: { padding: 0, overflow: 'hidden', gap: 0 },
  h1: { fontFamily: B5_HEADING, fontSize: 24, fontWeight: '800', lineHeight: 29, letterSpacing: -0.48, color: B5.ink },
  h2: { fontFamily: B5_HEADING, fontSize: 18, fontWeight: '700', lineHeight: 23, letterSpacing: -0.36, color: B5.ink },
  h3: { fontFamily: B5_HEADING, fontSize: 16, fontWeight: '700', lineHeight: 21, letterSpacing: -0.32, color: B5.ink },
  muted: { fontFamily: B5_FONT, fontSize: 14, lineHeight: 20, color: B5.muted },
  strong: { fontFamily: B5_FONT, fontSize: 14, lineHeight: 20, fontWeight: '600', color: B5.ink },
  sectionLabel: { fontFamily: B5_HEADING, fontSize: 14, fontWeight: '700', color: B5.muted, textTransform: 'uppercase', letterSpacing: 0.56 },
  divider: { height: 1, backgroundColor: B5.line, width: '100%' },
  btn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnCoral: { backgroundColor: B5.coral },
  btnOutline: { backgroundColor: B5.card, borderWidth: 1.5, borderColor: B5.lineStrong },
  btnDanger: { backgroundColor: B5.card, borderWidth: 1.5, borderColor: B5.dangerLine },
  btnInk: { backgroundColor: B5.ink },
  btnText: { fontFamily: B5_FONT, fontSize: 15, fontWeight: '600', color: B5.ink },
  btnRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 28, paddingHorizontal: 10, borderRadius: 999, flexShrink: 0 },
  badgeCoral: { backgroundColor: B5.coral },
  badgeTint: { backgroundColor: B5.coralTint },
  badgeOk: { backgroundColor: B5.okBg },
  badgeNeutral: { backgroundColor: B5.bg, borderWidth: 1, borderColor: B5.line },
  badgeText: { fontFamily: B5_FONT, fontSize: 14, fontWeight: '600', color: B5.ink },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: B5.card, borderWidth: 1, borderColor: B5.lineStrong },
  chipActive: { backgroundColor: B5.ink, borderColor: B5.ink },
  chipCoral: { backgroundColor: B5.coralTint, borderColor: B5.coral },
  chipText: { fontFamily: B5_FONT, fontSize: 14, fontWeight: '600', color: B5.ink },
  avatar: { borderRadius: 999, alignItems: 'center', justifyContent: 'center', borderWidth: 1, flexShrink: 0 },
  avatarText: { fontFamily: B5_HEADING, fontWeight: '700', fontSize: 15, color: B5.ink },
  field: { gap: 6 },
  label: { fontFamily: B5_FONT, fontSize: 14, fontWeight: '600', color: B5.ink },
  input: { width: '100%', minHeight: 48, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5, borderColor: B5.lineStrong, backgroundColor: B5.card, color: B5.ink, fontFamily: B5_FONT, fontSize: 16 },
  textarea: { minHeight: 88, textAlignVertical: 'top' },
  link: { fontFamily: B5_FONT, color: B5.link, fontWeight: '600', fontSize: 14 },
  switchHit: { minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  switch: { width: 48, height: 28, borderRadius: 999, backgroundColor: B5.switchOff },
  switchOn: { backgroundColor: B5.ink },
  knob: { width: 22, height: 22, borderRadius: 999, backgroundColor: '#FFFFFF', position: 'absolute', top: 3, left: 3 },
  subHeader: { height: 56, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: B5.card, borderBottomWidth: 1, borderBottomColor: B5.line },
  iconBtn: { width: 44, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  subTitle: { fontFamily: B5_HEADING, fontWeight: '700', fontSize: 17, color: B5.ink, flex: 1 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rowStart: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  memberRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: B5.line },
});
