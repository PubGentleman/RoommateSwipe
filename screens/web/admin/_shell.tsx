import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Feather } from '@expo/vector-icons';

import { palette } from '../../../constants/tokens';
type IconName = React.ComponentProps<typeof Feather>['name'];

export const A = {
  bg: '#FFFFFF',
  bg2: '#F7F8FA',
  bg3: '#EEF1F5',
  ink: '#0F172A',
  ink2: '#334155',
  ink3: '#64748B',
  ink4: '#94A3B8',
  primary: palette.coral,
  primaryDark: '#E8444A',
  primaryLight: '#FFEEEE',
  secondary: '#4ECDC4',
  info: '#5B7FFF',
  infoLight: '#EAF0FF',
  success: '#3ECF8E',
  successLight: '#E6F9F0',
  warning: '#FFA500',
  warningLight: '#FFF4E0',
  danger: '#EF4444',
  dangerLight: '#FEE2E2',
  amber: palette.amber,
  amberTint: palette.amber,
  line: '#E2E8F0',
  lineLight: '#EDF1F5',
};

export const R = { sm: 6, md: 12, lg: 16, xl: 24, full: 999 };

export const Card = ({ children, style }: { children: React.ReactNode; style?: any }) => (
  <View
    style={[
      {
        backgroundColor: A.bg,
        borderRadius: R.lg,
        borderWidth: 1,
        borderColor: A.line,
        padding: 24,
      },
      style,
    ]}
  >
    {children}
  </View>
);

export function Btn({
  label, onPress, variant = 'primary', size = 'md', feather, style, full, disabled, mutedWhenDisabled = false,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'outline' | 'ghost' | 'danger' | 'success';
  size?: 'sm' | 'md';
  feather?: IconName;
  style?: any;
  full?: boolean;
  disabled?: boolean;
  mutedWhenDisabled?: boolean;
}) {
  const padH = size === 'sm' ? 12 : 16;
  const padV = size === 'sm' ? 6 : 10;
  const fontSize = size === 'sm' ? 12 : 14;
  const variantBg =
    variant === 'primary' ? { backgroundColor: A.primary, borderColor: A.primary } :
    variant === 'success' ? { backgroundColor: A.success, borderColor: A.success } :
    variant === 'danger' ? { backgroundColor: A.danger, borderColor: A.danger } :
    variant === 'outline' ? { backgroundColor: A.bg, borderColor: A.line } :
    { backgroundColor: 'transparent', borderColor: 'transparent' };
  const txt =
    variant === 'primary' || variant === 'success' || variant === 'danger' ? '#fff' :
    variant === 'outline' ? A.ink :
    A.ink2;
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      {...(mutedWhenDisabled ? { disabled, accessibilityRole: 'button' as const, 'aria-disabled': !!disabled } as any : {})}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          paddingHorizontal: padH,
          paddingVertical: padV,
          borderRadius: 10,
          borderWidth: 1,
          opacity: disabled ? 0.5 : 1,
        },
        variantBg,
        full ? { width: '100%' } : null,
        disabled && mutedWhenDisabled ? { backgroundColor: '#F2F3F5', borderColor: '#F2F3F5', opacity: 1 } : null,
        style,
      ]}
    >
      {feather ? <Feather name={feather} size={fontSize + 2} color={txt} /> : null}
      <Text style={{ color: disabled && mutedWhenDisabled ? '#9AA0A6' : txt, fontWeight: '700', fontSize }}>{label}</Text>
    </Pressable>
  );
}

export function Badge({
  children, variant = 'info',
}: { children: React.ReactNode; variant?: 'info' | 'success' | 'warning' | 'neutral' | 'danger' | 'amber' }) {
  const map = {
    info: { bg: A.infoLight, fg: A.info },
    success: { bg: A.successLight, fg: '#1B7B4F' },
    warning: { bg: A.warningLight, fg: '#9C5500' },
    neutral: { bg: A.bg2, fg: A.ink2 },
    danger: { bg: A.dangerLight, fg: '#B91C1C' },
    amber: { bg: A.amberTint, fg: palette.amber },
  } as const;
  const { bg, fg } = map[variant];
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: bg, alignSelf: 'flex-start' }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: fg }}>{children}</Text>
    </View>
  );
}

export function StatBox({ value, label, color }: { value: string; label: string; color?: string }) {
  return (
    <View style={{
      flex: 1,
      padding: 20,
      backgroundColor: A.bg,
      borderRadius: R.lg,
      borderWidth: 1,
      borderColor: A.line,
    }}>
      <Text style={{ fontSize: 32, fontWeight: '800', color: color || A.ink, letterSpacing: -0.5 }}>{value}</Text>
      <Text style={{ fontSize: 12, color: A.ink3, marginTop: 6, fontWeight: '600', letterSpacing: 0.4 }}>{label}</Text>
    </View>
  );
}

export const H1 = ({ children, style }: any) => (
  <Text style={[{ fontSize: 26, fontWeight: '800', color: A.ink, letterSpacing: -0.5 }, style]}>{children}</Text>
);
export const H3 = ({ children, style }: any) => (
  <Text style={[{ fontSize: 16, fontWeight: '700', color: A.ink }, style]}>{children}</Text>
);
export const Sub = ({ children, style }: any) => (
  <Text style={[{ fontSize: 14, color: A.ink3 }, style]}>{children}</Text>
);
export const Small = ({ children, style }: any) => (
  <Text style={[{ fontSize: 12, color: A.ink3 }, style]}>{children}</Text>
);

export function Avatar({ initials, size = 36, color = A.info }: { initials: string; size?: number; color?: string }) {
  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2,
      backgroundColor: color, alignItems: 'center', justifyContent: 'center',
    }}>
      <Text style={{ color: '#fff', fontSize: size * 0.4, fontWeight: '700' }}>{initials}</Text>
    </View>
  );
}

export function Input({ value, onChangeText, placeholder, multiline, numberOfLines, style }: any) {
  return (
    <View style={[{
      borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12,
      paddingVertical: multiline ? 10 : 8, backgroundColor: A.bg,
    }, style]}>
      {/* eslint-disable-next-line */}
      {React.createElement(require('react-native').TextInput, {
        value, onChangeText, placeholder, multiline, numberOfLines,
        placeholderTextColor: A.ink4,
        style: {
          fontSize: 14, color: A.ink, outlineStyle: 'none' as any,
          minHeight: multiline ? (numberOfLines || 3) * 18 : undefined,
          textAlignVertical: multiline ? 'top' : 'center',
        },
      })}
    </View>
  );
}
