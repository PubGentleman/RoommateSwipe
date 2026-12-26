/**
 * Tiny shared UI kit for the whole-apartment flow (web and phone). Colors come in as a palette so each app passes its
 * own theme (web: screens/web/_shell C; phone: useTheme()).
 */
import React from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';

import { palette } from '../../constants/tokens';
export interface Palette {
  bg: string; card: string; ink: string; ink2: string; muted: string; line: string;
  primary: string; onPrimary: string; primaryLight: string; danger: string; success: string; warning: string;
}
export const LIGHT: Palette = {
  bg: '#F6F6F8', card: '#FFFFFF', ink: '#1A1A2E', ink2: '#4A4A5A', muted: '#6B6B7B', line: '#E5E5EA',
  primary: palette.coral, onPrimary: '#1A1A2E', primaryLight: '#FFF0EE', danger: '#C0392B', success: '#1E8E5A', warning: '#B26A00',
};
export const DARK: Palette = {
  bg: '#0F0F12', card: '#1A1A1F', ink: '#F2F2F5', ink2: '#C9C9D1', muted: '#9AA0A6', line: '#2C2C33',
  primary: palette.coral, onPrimary: '#1A1A2E', primaryLight: 'rgba(255,107,91,0.15)', danger: '#FF7A6B', success: '#3ECF8E', warning: '#F5A623',
};

export function Chip({ label, on, onPress, p, testID, disabled }: { label: string; on: boolean; onPress: () => void; p: Palette; testID?: string; disabled?: boolean }) {
  return (
    <Pressable onPress={disabled ? undefined : onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: on, disabled: !!disabled }}
      accessibilityLabel={label} testID={testID}
      style={{ paddingHorizontal: 14, paddingVertical: 9, minHeight: 40, justifyContent: 'center', borderRadius: 999, borderWidth: 1,
        borderColor: on ? p.primary : p.line, backgroundColor: on ? p.primaryLight : p.card, opacity: disabled ? 0.45 : 1 }}>
      <Text style={{ color: on ? p.ink : p.ink2, fontWeight: '700', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

export function Btn({ label, onPress, p, kind = 'primary', busy, disabled, testID, small }: {
  label: string; onPress: () => void; p: Palette; kind?: 'primary' | 'outline' | 'ghost' | 'danger'; busy?: boolean; disabled?: boolean; testID?: string; small?: boolean;
}) {
  const bg = kind === 'primary' ? p.primary : kind === 'danger' ? p.danger : kind === 'outline' ? p.card : 'transparent';
  const fg = kind === 'primary' ? p.onPrimary : kind === 'danger' ? '#FFFFFF' : kind === 'outline' ? p.ink : p.ink2;
  const off = disabled || busy;
  return (
    <Pressable onPress={off ? undefined : onPress} disabled={off} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!off, busy: !!busy }}
      testID={testID ?? `btn-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
      style={{ minHeight: small ? 36 : 44, paddingHorizontal: small ? 12 : 16, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6,
        backgroundColor: bg, borderWidth: 1, borderColor: kind === 'outline' ? p.line : kind === 'ghost' ? 'transparent' : bg, opacity: off ? 0.5 : 1 }}>
      {busy ? <ActivityIndicator size="small" color={fg} /> : null}
      <Text style={{ color: fg, fontWeight: '700', fontSize: small ? 13 : 14 }}>{label}</Text>
    </Pressable>
  );
}

export function Pill({ label, tone, p }: { label: string; tone: 'neutral' | 'info' | 'success' | 'warning' | 'error'; p: Palette }) {
  const c = tone === 'success' ? p.success : tone === 'warning' ? p.warning : tone === 'error' ? p.danger : tone === 'info' ? '#3B6FE0' : p.muted;
  return (
    <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: c, backgroundColor: 'transparent' }}>
      <Text style={{ color: c, fontSize: 12, fontWeight: '700' }}>{label}</Text>
    </View>
  );
}

export function Label({ children, p }: { children: React.ReactNode; p: Palette }) {
  return <Text style={{ color: p.ink, fontWeight: '700', fontSize: 14 }}>{children}</Text>;
}
export function Hint({ children, p, style }: { children: React.ReactNode; p: Palette; style?: any }) {
  return <Text style={[{ color: p.muted, fontSize: 12, lineHeight: 17 }, style]}>{children}</Text>;
}
