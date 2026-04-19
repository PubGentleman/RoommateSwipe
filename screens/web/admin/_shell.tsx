import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../../contexts/AuthContext';

type IconName = React.ComponentProps<typeof Feather>['name'];

export const A = {
  bg: '#FFFFFF',
  bg2: '#F7F8FA',
  bg3: '#EEF1F5',
  ink: '#0F172A',
  ink2: '#334155',
  ink3: '#64748B',
  ink4: '#94A3B8',
  primary: '#FF6B6B',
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
  purple: '#A855F7',
  purpleLight: '#F3E8FF',
  line: '#E2E8F0',
  lineLight: '#EDF1F5',
};

export const R = { sm: 6, md: 12, lg: 16, xl: 24, full: 999 };

const NAV: { key: string; icon: IconName; label: string }[] = [
  { key: 'WebAdminDashboard', icon: 'grid', label: 'Dashboard' },
  { key: 'WebAdminUsers', icon: 'users', label: 'Users' },
  { key: 'WebAdminModeration', icon: 'shield', label: 'Moderation' },
  { key: 'WebModerationQueue', icon: 'list', label: 'Queue' },
  { key: 'WebAdminPromotions', icon: 'tag', label: 'Promotions' },
  { key: 'WebAdminNotifications', icon: 'bell', label: 'Notifications' },
  { key: 'WebAdminSupport', icon: 'headphones', label: 'Support' },
  { key: 'WebAdminSettings', icon: 'sliders', label: 'Feature Flags' },
];

const SIDEBAR_W = 240;

function SidebarRow({
  icon, label, active, onPress,
}: { icon: IconName; label: string; active?: boolean; onPress?: () => void }) {
  const [hover, setHover] = React.useState(false);
  const bg = active ? A.purpleLight : hover ? 'rgba(15,23,42,0.04)' : 'transparent';
  const color = active ? '#7C3AED' : A.ink2;
  return (
    <Pressable
      onPress={onPress}
      style={[ss.row, { backgroundColor: bg }]}
      {...(Platform.OS === 'web'
        ? ({ onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false) } as any)
        : {})}
    >
      <Feather name={icon} size={16} color={color} style={ss.rowIcon} />
      <Text style={[ss.rowLabel, { color, fontWeight: active ? '700' : '500' }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function AdminSidebar({ activeKey }: { activeKey?: string }) {
  const navigation = useNavigation<any>();
  const route = useRoute();
  const { user } = useAuth();
  const active = activeKey || route.name;
  const go = (k: string) => { try { navigation.navigate(k as any); } catch {} };
  const exitAdmin = () => { try { navigation.navigate('WebExplore' as any); } catch {} };
  return (
    <View style={ss.sidebar}>
      <ScrollView contentContainerStyle={ss.inner} showsVerticalScrollIndicator={false}>
        <View style={ss.logoRow}>
          <Text style={ss.logoText}>Rhome<Text style={{ color: A.primary }}>.</Text></Text>
        </View>
        <View style={ss.modeBadge}>
          <View style={ss.modeDot} />
          <Text style={ss.modeText}>Admin Panel</Text>
        </View>
        <View style={{ gap: 2 }}>
          {NAV.map((it) => (
            <SidebarRow
              key={it.key}
              icon={it.icon}
              label={it.label}
              active={active === it.key}
              onPress={() => go(it.key)}
            />
          ))}
        </View>
        <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>EXIT</Text></View>
        <SidebarRow icon="log-out" label="Back to App" onPress={exitAdmin} />
        {user?.email ? (
          <View style={{ paddingHorizontal: 12, paddingTop: 24 }}>
            <Text style={{ fontSize: 11, color: A.ink4 }}>Signed in as</Text>
            <Text style={{ fontSize: 12, color: A.ink2, fontWeight: '600' }} numberOfLines={1}>{user.email}</Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }} />
      </ScrollView>
    </View>
  );
}

export function AdminShell({
  children,
  scroll = true,
  noPadding,
  bg,
  activeKey,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  noPadding?: boolean;
  bg?: string;
  activeKey?: string;
}) {
  const showSidebar = Platform.OS === 'web';
  const offset = showSidebar ? SIDEBAR_W : 0;
  const { user } = useAuth();
  const isAdmin = (user as any)?.role === 'admin';
  const isLoadingAuth = user === undefined;
  const content = (
    <View style={[{ flex: 1, backgroundColor: bg || A.bg2 }, !noPadding && { padding: 32 }]}>
      {!isLoadingAuth && !isAdmin ? (
        <View style={{ padding: 40, alignItems: 'center', gap: 12 }}>
          <Text style={{ fontSize: 22, fontWeight: '800', color: A.ink }}>Admin access required</Text>
          <Text style={{ fontSize: 14, color: A.ink3, textAlign: 'center' }}>
            You must be signed in with an admin account to view this panel.
          </Text>
        </View>
      ) : children}
    </View>
  );
  return (
    <View style={{ flex: 1, paddingLeft: offset, backgroundColor: bg || A.bg2 }}>
      {showSidebar && isAdmin ? <AdminSidebar activeKey={activeKey} /> : null}
      {scroll ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </View>
  );
}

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
  label, onPress, variant = 'primary', size = 'md', feather, style, full, disabled,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'outline' | 'ghost' | 'danger' | 'success';
  size?: 'sm' | 'md';
  feather?: IconName;
  style?: any;
  full?: boolean;
  disabled?: boolean;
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
        style,
      ]}
    >
      {feather ? <Feather name={feather} size={fontSize + 2} color={txt} /> : null}
      <Text style={{ color: txt, fontWeight: '700', fontSize }}>{label}</Text>
    </Pressable>
  );
}

export function Badge({
  children, variant = 'info',
}: { children: React.ReactNode; variant?: 'info' | 'success' | 'warning' | 'neutral' | 'danger' | 'purple' }) {
  const map = {
    info: { bg: A.infoLight, fg: A.info },
    success: { bg: A.successLight, fg: '#1B7B4F' },
    warning: { bg: A.warningLight, fg: '#9C5500' },
    neutral: { bg: A.bg2, fg: A.ink2 },
    danger: { bg: A.dangerLight, fg: '#B91C1C' },
    purple: { bg: A.purpleLight, fg: '#7C3AED' },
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

const ss = StyleSheet.create({
  sidebar: {
    position: 'fixed' as any,
    top: 0,
    left: 0,
    bottom: 0,
    width: SIDEBAR_W,
    backgroundColor: A.bg,
    borderRightWidth: 1,
    borderRightColor: A.line,
    zIndex: 200,
  },
  inner: { paddingHorizontal: 14, paddingTop: 24, paddingBottom: 24, minHeight: '100%' as any },
  logoRow: { paddingHorizontal: 8, paddingBottom: 16 },
  logoText: { fontSize: 26, fontWeight: '800', color: A.ink, letterSpacing: -0.8 },
  modeBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, marginBottom: 20 },
  modeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: A.purple },
  modeText: { fontSize: 12, fontWeight: '700', color: '#7C3AED' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, gap: 12 },
  rowIcon: { width: 22 },
  rowLabel: { fontSize: 14, flex: 1 },
  sectionLabel: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 6 },
  sectionLabelText: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: A.ink4 },
});
