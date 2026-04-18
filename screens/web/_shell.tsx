import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { WebSidebar } from '../../components/WebSidebar';

export const C = {
  bg: '#FFFFFF',
  bg2: '#F7F8FA',
  bg3: '#EEF0F3',
  ink: '#0F172A',
  ink2: '#334155',
  ink3: '#64748B',
  ink4: '#94A3B8',
  primary: '#FF6B6B',
  primaryDark: '#E8444A',
  primaryLight: '#FFEEEE',
  secondary: '#4ECDC4',
  secondaryLight: '#E6FAF8',
  info: '#5B7FFF',
  success: '#3ECF8E',
  warning: '#FFA500',
  error: '#FF4757',
  line: '#E2E8F0',
  lineLight: '#EDF1F5',
  shadowSm: '0 1px 2px rgba(15, 23, 42, 0.04)',
  shadowMd: '0 4px 12px rgba(15, 23, 42, 0.06)',
  shadowLg: '0 10px 30px rgba(15, 23, 42, 0.08)',
};

export const R = { sm: 6, md: 12, lg: 16, xl: 24, full: 999 };

export function isWeb() {
  return Platform.OS === 'web';
}

interface WebShellProps {
  children: React.ReactNode;
  scroll?: boolean;
  noPadding?: boolean;
  bg?: string;
}

export function WebShell({ children, scroll = true, noPadding, bg }: WebShellProps) {
  const inner = (
    <View style={[s.inner, !noPadding && s.padded, { backgroundColor: bg || C.bg }]}>
      {children}
    </View>
  );
  if (!scroll) return <View style={[s.outer, { backgroundColor: bg || C.bg }]}>{inner}</View>;
  return (
    <ScrollView style={[s.outer, { backgroundColor: bg || C.bg }]} contentContainerStyle={{ flexGrow: 1 }}>
      {inner}
    </ScrollView>
  );
}

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'success' | 'info' | 'warning' | 'error' | 'neutral' | 'primary';
}
export function Badge({ children, variant = 'default' }: BadgeProps) {
  const styles = badgeVariants[variant];
  return (
    <View style={[bs.badge, styles.bg]}>
      <Text style={[bs.text, styles.text]}>{children}</Text>
    </View>
  );
}

const badgeVariants = {
  default: { bg: { backgroundColor: C.primaryLight, borderColor: 'transparent' }, text: { color: C.primaryDark } },
  primary: { bg: { backgroundColor: C.primary, borderColor: 'transparent' }, text: { color: '#fff' } },
  success: { bg: { backgroundColor: '#E6F9F0', borderColor: 'transparent' }, text: { color: '#1B7B4F' } },
  info: { bg: { backgroundColor: '#EAF0FF', borderColor: 'transparent' }, text: { color: '#2D4FCC' } },
  warning: { bg: { backgroundColor: '#FFF4E0', borderColor: 'transparent' }, text: { color: '#9C5500' } },
  error: { bg: { backgroundColor: '#FFE5E8', borderColor: 'transparent' }, text: { color: '#B0142A' } },
  neutral: { bg: { backgroundColor: C.bg2, borderColor: C.line }, text: { color: C.ink2 } },
};

const bs = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: R.full,
    borderWidth: StyleSheet.hairlineWidth,
    alignSelf: 'flex-start' as any,
    flexDirection: 'row',
  },
  text: { fontSize: 12, fontWeight: '600' },
});

interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  full?: boolean;
  icon?: string;
  style?: any;
  disabled?: boolean;
}
export function Button({ label, onPress, variant = 'primary', size = 'md', full, icon, style, disabled }: ButtonProps) {
  const sizeStyle = size === 'sm' ? btn.sm : size === 'lg' ? btn.lg : btn.md;
  const variantBg =
    variant === 'primary' ? { backgroundColor: C.primary, borderColor: C.primary } :
    variant === 'outline' ? { backgroundColor: C.bg, borderColor: C.line } :
    variant === 'danger' ? { backgroundColor: C.error, borderColor: C.error } :
    { backgroundColor: 'transparent', borderColor: 'transparent' };
  const variantTxt =
    variant === 'primary' ? '#FFFFFF' :
    variant === 'outline' ? C.ink :
    variant === 'danger' ? '#FFFFFF' :
    C.ink2;
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      style={[btn.base, sizeStyle, variantBg, full ? { width: '100%' } : null, disabled ? { opacity: 0.5 } : null, style]}
    >
      {icon ? <Text style={{ fontSize: 14 }}>{icon}</Text> : null}
      <Text style={[btn.text, { color: variantTxt, fontSize: size === 'sm' ? 13 : 14 }]}>{label}</Text>
    </Pressable>
  );
}

const btn = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  sm: { paddingHorizontal: 12, paddingVertical: 6 },
  md: { paddingHorizontal: 16, paddingVertical: 10 },
  lg: { paddingHorizontal: 20, paddingVertical: 14 },
  text: { fontWeight: '700' },
});

export const Card = ({ children, style, elevated }: { children: React.ReactNode; style?: any; elevated?: boolean }) => (
  <View style={[
    {
      backgroundColor: C.bg,
      borderRadius: R.lg,
      borderWidth: 1,
      borderColor: C.line,
      padding: 20,
    },
    elevated && (Platform.OS === 'web' ? ({ boxShadow: C.shadowMd } as any) : { shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }),
    style,
  ]}>
    {children}
  </View>
);

export const Avatar = ({ initials, size = 40, gradient, style }: { initials: string; size?: number; gradient?: [string, string]; style?: any }) => (
  <View style={[
    {
      width: size,
      height: size,
      borderRadius: size / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: gradient ? gradient[0] : C.primary,
      ...(Platform.OS === 'web' && gradient ? { background: `linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})` } as any : {}),
    },
    style,
  ]}>
    <Text style={{ color: '#fff', fontSize: size * 0.4, fontWeight: '700' }}>{initials}</Text>
  </View>
);

export const H1 = ({ children, style }: any) => <Text style={[{ fontSize: 28, fontWeight: '800', color: C.ink, letterSpacing: -0.5 }, style]}>{children}</Text>;
export const H2 = ({ children, style }: any) => <Text style={[{ fontSize: 22, fontWeight: '800', color: C.ink, letterSpacing: -0.3 }, style]}>{children}</Text>;
export const H3 = ({ children, style }: any) => <Text style={[{ fontSize: 17, fontWeight: '700', color: C.ink }, style]}>{children}</Text>;
export const Sub = ({ children, style }: any) => <Text style={[{ fontSize: 14, color: C.ink3 }, style]}>{children}</Text>;

const s = StyleSheet.create({
  outer: { flex: 1 },
  inner: { flex: 1 },
  padded: { padding: 32 },
});

export const SIDEBAR_OFFSET = 240;
export function useSidebarOffset() {
  if (Platform.OS !== 'web') return 0;
  if (typeof window === 'undefined') return SIDEBAR_OFFSET;
  return window.innerWidth >= 768 ? SIDEBAR_OFFSET : 0;
}
const UNAUTH_NAV_ITEMS = [
  { key: 'WebExplore', label: 'Explore' },
  { key: 'WebRoommates', label: 'Roommates' },
  { key: 'WebGroups', label: 'Groups' },
  { key: 'WebEvents', label: 'Events' },
  { key: 'WebMessages', label: 'Messages' },
  { key: 'WebProfile', label: 'Profile' },
];

const SIDEBAR_EMOJI: Record<string, string> = {
  WebExplore: '🏠',
  WebRoommates: '👥',
  WebGroups: '👨‍👩‍👧',
  WebEvents: '🎉',
  WebMessages: '💬',
  WebProfile: '👤',
};

function UnauthSidebar() {
  const navigation = useNavigation<any>();
  const route = useRoute();
  const items = UNAUTH_NAV_ITEMS.map((it) => ({ key: it.key, icon: SIDEBAR_EMOJI[it.key] || '•', label: it.label }));
  return (
    <WebSidebar
      items={items}
      activeKey={route.name}
      onSelect={(key) => {
        try { navigation.navigate(key as any); } catch {}
      }}
    />
  );
}

export function WebPage({ children, bg }: { children: React.ReactNode; bg?: string }) {
  const offset = useSidebarOffset();
  const { user } = useAuth();
  const showOwnSidebar = Platform.OS === 'web' && !user;
  return (
    <View style={{ flex: 1, paddingLeft: offset, backgroundColor: bg || C.bg2 }}>
      {showOwnSidebar ? <UnauthSidebar /> : null}
      {children}
    </View>
  );
}
