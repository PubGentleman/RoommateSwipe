import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../../contexts/AuthContext';
import { navKeyEnabled } from '../../../constants/noLicenseFlags';
import { WebBrandLogo } from '../../../components/WebBrandLogo';

import { palette } from '../../../constants/tokens';
export const C = {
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
  successDark: '#1E9B5F',
  successLight: '#E6F9F0',
  warning: '#FFA500',
  warningDark: '#9C5500',
  warningLight: '#FFF4E0',
  danger: '#FF4757',
  dangerLight: '#FFE5E5',
  line: '#E2E8F0',
  lineLight: '#EDF1F5',
  amber: palette.amber,
  amberTint: '#F0E5FF',
  amberText: palette.amber,
};

export const R = { sm: 6, md: 12, lg: 16, xl: 24, full: 999 };

type IconName = React.ComponentProps<typeof Feather>['name'];

const NAV_TOP: { key: string; icon: IconName; label: string }[] = [
  { key: 'WebCompanyDashboard', icon: 'grid', label: 'Dashboard' },
  { key: 'WebCompanyBrowseRenters', icon: 'user', label: 'Browse Renters' },
  { key: 'WebCompanyGroups', icon: 'users', label: 'My Groups' },
  { key: 'WebBrowseRenterGroups', icon: 'search', label: 'Browse Groups' },
  { key: 'WebCompanyMessages', icon: 'message-circle', label: 'Messages' },
  { key: 'WebCompanyProfile', icon: 'briefcase', label: 'Profile' },
];

const NAV_MANAGE: { key: string; icon: IconName; label: string }[] = [
  { key: 'WebCompanyListings', icon: 'home', label: 'My Listings' },
  { key: 'WebAssignListings', icon: 'share', label: 'Assign Listings' },
  // AI Pair hidden in the preview (hardcoded sample groups) — the route shows the coming-soon page.
  { key: 'WebCompanyPipeline', icon: 'activity', label: 'Fill Pipeline' },
  { key: 'WebCompanyTeam', icon: 'user-plus', label: 'Team' },
  { key: 'WebCompanyAnalytics', icon: 'bar-chart-2', label: 'Analytics' },
  // Revenue hidden in the preview (mock numbers) — the route shows the coming-soon page.
];

const NAV_ACCOUNT: { key: string; icon: IconName; label: string }[] = [
  { key: 'WebCompanySettings', icon: 'settings', label: 'Settings' },
];

const SIDEBAR_W = 240;

function SidebarRow({
  icon, label, active, onPress,
}: { icon: IconName; label: string; active?: boolean; onPress?: () => void }) {
  const [hover, setHover] = React.useState(false);
  const bg = active ? C.successLight : hover ? 'rgba(15,23,42,0.04)' : 'transparent';
  const color = active ? C.successDark : C.ink2;
  return (
    <Pressable
      onPress={onPress}
      style={[ss.row, { backgroundColor: bg }]}
      {...(Platform.OS === 'web'
        ? ({ onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false) } as any)
        : {})}
    >
      <Feather name={icon} size={16} color={color} style={{ width: 22 }} />
      <Text style={[ss.rowLabel, { color, fontWeight: active ? '700' : '500' }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function NavSection({ label }: { label: string }) {
  return (
    <View style={ss.sectionLabel}>
      <Text style={ss.sectionLabelText}>{label}</Text>
    </View>
  );
}

export function CompanySidebar({ activeKey }: { activeKey?: string }) {
  const navigation = useNavigation<any>();
  const route = useRoute();
  const { user, switchMode } = useAuth();
  const active = activeKey || route.name;
  const go = (k: string) => { try { navigation.navigate(k as any); } catch { /* no-op */ } };
  const switchToRenter = async () => {
    if (user && switchMode) {
      try { await switchMode('renter'); } catch { /* no-op */ }
    }
    try { navigation.navigate('WebExplore' as any); } catch { /* no-op */ }
  };
  return (
    <View style={ss.sidebar}>
      <ScrollView contentContainerStyle={ss.inner} showsVerticalScrollIndicator={false}>
        <View style={ss.logoRow}>
          <WebBrandLogo height={34} />
        </View>
        <View style={ss.modeBadge}>
          <View style={ss.modeDot} />
          <Text style={ss.modeText}>Company Mode</Text>
          <View style={ss.proPill}>
            <Text style={ss.proText}>PRO</Text>
          </View>
        </View>
        <View style={{ gap: 2 }}>
          {NAV_TOP.filter((it) => navKeyEnabled(it.key)).map((it) => (
            <SidebarRow key={it.key} icon={it.icon} label={it.label} active={active === it.key} onPress={() => go(it.key)} />
          ))}
        </View>
        <NavSection label="MANAGE" />
        <View style={{ gap: 2 }}>
          {NAV_MANAGE.map((it) => (
            <SidebarRow key={it.key} icon={it.icon} label={it.label} active={active === it.key} onPress={() => go(it.key)} />
          ))}
        </View>
        <NavSection label="ACCOUNT" />
        <View style={{ gap: 2 }}>
          {NAV_ACCOUNT.map((it) => (
            <SidebarRow key={it.key} icon={it.icon} label={it.label} active={active === it.key} onPress={() => go(it.key)} />
          ))}
          <SidebarRow icon="refresh-cw" label="Switch to Renter" onPress={switchToRenter} />
        </View>
        <View style={{ flex: 1 }} />
      </ScrollView>
    </View>
  );
}


function CompanyNarrowNav({ activeKey }: { activeKey?: string }) {
  const navigation = useNavigation<any>();
  const route = useRoute();
  const active = activeKey || route.name;
  const items = [...NAV_TOP.filter((it) => navKeyEnabled(it.key)), ...NAV_MANAGE, ...NAV_ACCOUNT];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: C.bg }} contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 8, gap: 4 }}>
      {items.map((it) => (
        <Pressable key={it.key} onPress={() => { try { navigation.navigate(it.key as any); } catch {} }} accessibilityRole="button" accessibilityLabel={it.label} style={{ minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' }}>
          <Text style={{ fontSize: 14, fontWeight: active === it.key ? '700' : '600', color: '#111111' }}>{it.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function CompanyShell({
  children, scroll = true, noPadding, bg, activeKey, hideSidebar,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  noPadding?: boolean;
  bg?: string;
  activeKey?: string;
  hideSidebar?: boolean;
}) {
  const { width } = useWindowDimensions();
  const narrow = Platform.OS === 'web' && width < 900 && !hideSidebar;
  const showSidebar = Platform.OS === 'web' && !hideSidebar && !narrow;
  const offset = showSidebar ? SIDEBAR_W : 0;
  const content = (
    <View style={[{ flex: 1, backgroundColor: bg || C.bg2 }, !noPadding && { padding: 32 }]}>
      {children}
    </View>
  );
  return (
    <View style={{ flex: 1, paddingLeft: offset, backgroundColor: bg || C.bg2 }}>
      {showSidebar ? <CompanySidebar activeKey={activeKey} /> : null}
      {narrow ? <CompanyNarrowNav activeKey={activeKey} /> : null}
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
  <View style={[{ backgroundColor: C.bg, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, padding: 24 }, style]}>
    {children}
  </View>
);

export function Btn({
  label, onPress, variant = 'primary', size = 'md', icon, feather, style, full,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'outline' | 'ghost' | 'success' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: string;
  feather?: any;
  style?: any;
  full?: boolean;
}) {
  const padH = size === 'sm' ? 12 : size === 'lg' ? 20 : 16;
  const padV = size === 'sm' ? 6 : size === 'lg' ? 14 : 10;
  const fontSize = size === 'sm' ? 12 : size === 'lg' ? 16 : 14;
  const variantBg =
    variant === 'primary' ? { backgroundColor: C.primary, borderColor: C.primary } :
    variant === 'success' ? { backgroundColor: C.success, borderColor: C.success } :
    variant === 'danger' ? { backgroundColor: C.danger, borderColor: C.danger } :
    variant === 'outline' ? { backgroundColor: C.bg, borderColor: C.line } :
    { backgroundColor: 'transparent', borderColor: 'transparent' };
  const txt =
    variant === 'primary' || variant === 'success' || variant === 'danger' ? '#fff' :
    variant === 'outline' ? C.ink :
    C.ink2;
  return (
    <Pressable
      onPress={onPress}
      style={[
        { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: padH, paddingVertical: padV, borderRadius: 10, borderWidth: 1 },
        variantBg, full ? { width: '100%' } : null, style,
      ]}
    >
      {feather ? <Feather name={feather} size={fontSize + 2} color={txt} /> : icon ? <Text style={{ fontSize: fontSize + 2, color: txt }}>{icon}</Text> : null}
      <Text style={{ color: txt, fontWeight: '700', fontSize }}>{label}</Text>
    </Pressable>
  );
}

export function Badge({
  children, variant = 'info', bg, fg, style,
}: { children: React.ReactNode; variant?: 'info' | 'success' | 'warning' | 'neutral' | 'primary' | 'danger'; bg?: string; fg?: string; style?: any }) {
  const map = {
    info: { bg: C.infoLight, fg: C.info },
    success: { bg: C.successLight, fg: C.successDark },
    warning: { bg: C.warningLight, fg: C.warningDark },
    neutral: { bg: C.bg2, fg: C.ink2 },
    primary: { bg: C.primaryLight, fg: C.primaryDark },
    danger: { bg: C.dangerLight, fg: C.danger },
  } as const;
  const m = map[variant];
  return (
    <View style={[{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: bg || m.bg, alignSelf: 'flex-start' }, style]}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: fg || m.fg }}>{children}</Text>
    </View>
  );
}

export function ProgressBar({ pct, color = C.primary, h = 6 }: { pct: number; color?: string; h?: number }) {
  return (
    <View style={{ height: h, backgroundColor: C.bg3, borderRadius: h / 2, overflow: 'hidden' }}>
      <View style={{ width: `${Math.min(100, Math.max(0, pct))}%` as any, height: '100%' as any, backgroundColor: color }} />
    </View>
  );
}

export function StatBox({ value, label, color, dot }: { value: string; label: string; color?: string; dot?: string }) {
  return (
    <View style={{ flex: 1, padding: 20, backgroundColor: C.bg, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, position: 'relative' }}>
      {dot ? <View style={{ position: 'absolute', top: 12, right: 12, width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} /> : null}
      <Text style={{ fontSize: 32, fontWeight: '800', color: color || C.ink, letterSpacing: -0.5 }}>{value}</Text>
      <Text style={{ fontSize: 12, color: C.ink3, marginTop: 6, fontWeight: '600', letterSpacing: 0.4 }}>{label}</Text>
    </View>
  );
}

export const H1 = ({ children, style }: any) => (
  <Text style={[{ fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.5 }, style]}>{children}</Text>
);
export const H2 = ({ children, style }: any) => (
  <Text style={[{ fontSize: 22, fontWeight: '800', color: C.ink, letterSpacing: -0.4 }, style]}>{children}</Text>
);
export const H3 = ({ children, style }: any) => (
  <Text style={[{ fontSize: 16, fontWeight: '700', color: C.ink }, style]}>{children}</Text>
);
export const H4 = ({ children, style }: any) => (
  <Text style={[{ fontSize: 15, fontWeight: '700', color: C.ink }, style]}>{children}</Text>
);
export const Sub = ({ children, style }: any) => (
  <Text style={[{ fontSize: 14, color: C.ink3 }, style]}>{children}</Text>
);
export const Small = ({ children, style }: any) => (
  <Text style={[{ fontSize: 12, color: C.ink3 }, style]}>{children}</Text>
);

export function Avatar({ initials, size = 36, color = C.info }: { initials: string; size?: number; color?: string }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontSize: size * 0.38, fontWeight: '700' }}>{initials}</Text>
    </View>
  );
}

export function Chip({ label, icon, style }: { label: string; icon?: string; style?: any }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line }, style]}>
      {icon ? <Text style={{ fontSize: 12 }}>{icon}</Text> : null}
      <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2 }}>{label}</Text>
    </View>
  );
}

export function PageHeader({ title, subtitle, right, back }: { title: string; subtitle?: string; right?: React.ReactNode; back?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: subtitle ? 24 : 24 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {back ? (
          <Pressable onPress={back} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line }}>
            <Text style={{ fontSize: 18 }}>←</Text>
          </Pressable>
        ) : null}
        <View>
          <H1>{title}</H1>
          {subtitle ? <Sub style={{ marginTop: 4 }}>{subtitle}</Sub> : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        {right}
        <Pressable style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 18 }}>🔔</Text>
        </Pressable>
        <Avatar initials="EB" color={C.primary} />
      </View>
    </View>
  );
}

const ss = StyleSheet.create({
  sidebar: { position: 'fixed' as any, top: 0, left: 0, bottom: 0, width: SIDEBAR_W, backgroundColor: C.bg, borderRightWidth: 1, borderRightColor: C.line, zIndex: 200 },
  inner: { paddingHorizontal: 14, paddingTop: 24, paddingBottom: 24, minHeight: '100%' as any },
  logoRow: { paddingHorizontal: 8, paddingBottom: 16 },
  logoText: { fontSize: 26, fontWeight: '800', color: C.ink, letterSpacing: -0.8 },
  modeBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 20, backgroundColor: 'rgba(62,207,142,0.1)', borderRadius: 6 },
  modeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.success },
  modeText: { fontSize: 12, fontWeight: '600', color: C.successDark, flex: 1 },
  proPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: C.successLight },
  proText: { fontSize: 10, fontWeight: '700', color: C.successDark, letterSpacing: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, gap: 12 },
  rowIcon: { fontSize: 16, width: 22 },
  rowLabel: { fontSize: 14, flex: 1 },
  sectionLabel: { paddingHorizontal: 12, paddingTop: 20, paddingBottom: 6 },
  sectionLabelText: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: C.ink4 },
});
