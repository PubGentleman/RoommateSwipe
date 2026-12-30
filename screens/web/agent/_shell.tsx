import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../../contexts/AuthContext';
import { navKeyEnabled } from '../../../constants/noLicenseFlags';
import { WebBrandLogo } from '../../../components/WebBrandLogo';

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
  line: '#E2E8F0',
  lineLight: '#EDF1F5',
};

export const R = { sm: 6, md: 12, lg: 16, xl: 24, full: 999 };

const NAV: { key: string; icon: IconName; label: string }[] = [
  // Dashboard, Revenue and Settings are hidden in the preview (AgentToolsComingSoonScreen).
  { key: 'WebAgentGroups', icon: 'users', label: 'My Groups' },
  { key: 'WebAgentBuildGroup', icon: 'tool', label: 'Build Group' },
  { key: 'WebAgentShortlists', icon: 'star', label: 'Shortlists' },
  { key: 'WebAgentAIPairing', icon: 'zap', label: 'AI Pairing' },
  { key: 'WebAgentBrowseRenters', icon: 'home', label: 'Browse Renters' },
  { key: 'WebBrowseRenterGroups', icon: 'users', label: 'Browse Groups' },
  { key: 'WebAgentChat', icon: 'message-circle', label: 'Messages' },
];

const GROWTH_NAV: { key: string; icon: IconName; label: string }[] = [
  { key: 'WebAgentTopAgent', icon: 'award', label: 'Top Agent' },
];

// CTO-69: agents reach their account page (Sign out, Delete account) from here.
const ACCOUNT_NAV: { key: string; icon: IconName; label: string }[] = [
  { key: 'WebAgentSettings', icon: 'settings', label: 'Settings' },
];

const SIDEBAR_W = 240;

function SidebarRow({
  icon, label, active, onPress,
}: { icon: IconName; label: string; active?: boolean; onPress?: () => void }) {
  const [hover, setHover] = React.useState(false);
  const bg = active ? A.primaryLight : hover ? 'rgba(15,23,42,0.04)' : 'transparent';
  const color = active ? A.primaryDark : A.ink2;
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

export function AgentSidebar({ activeKey }: { activeKey?: string }) {
  const navigation = useNavigation<any>();
  const route = useRoute();
  const { user, switchMode } = useAuth();
  const active = activeKey || route.name;
  const go = (k: string) => { try { navigation.navigate(k as any); } catch {} };
  const switchToRenter = async () => {
    if (user && switchMode) {
      try { await switchMode('renter'); } catch {}
    }
    try { navigation.navigate('WebExplore' as any); } catch {}
  };
  return (
    <View style={ss.sidebar}>
      <ScrollView contentContainerStyle={ss.inner} showsVerticalScrollIndicator={false}>
        <View style={ss.logoRow}>
          <WebBrandLogo height={34} />
        </View>
        <View style={ss.modeBadge}>
          <View style={ss.modeDot} />
          <Text style={ss.modeText}>Agent Mode</Text>
        </View>
        <View style={{ gap: 2 }}>
          {NAV.filter((it) => navKeyEnabled(it.key)).map((it) => (
            <SidebarRow
              key={it.key}
              icon={it.icon}
              label={it.label}
              active={active === it.key}
              onPress={() => go(it.key)}
            />
          ))}
        </View>
        <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>GROW YOUR BUSINESS</Text></View>
        <View style={{ gap: 2 }}>
          {GROWTH_NAV.map((it) => (
            <SidebarRow
              key={it.key}
              icon={it.icon}
              label={it.label}
              active={active === it.key}
              onPress={() => go(it.key)}
            />
          ))}
        </View>
        <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>ACCOUNT</Text></View>
        <View style={{ gap: 2 }}>
          {ACCOUNT_NAV.map((it) => (
            <SidebarRow
              key={it.key}
              icon={it.icon}
              label={it.label}
              active={active === it.key}
              onPress={() => go(it.key)}
            />
          ))}
          <SidebarRow icon="refresh-cw" label="Switch to Renter" onPress={switchToRenter} />
        </View>
        <View style={{ flex: 1 }} />
      </ScrollView>
    </View>
  );
}


function AgentNarrowNav({ activeKey }: { activeKey?: string }) {
  const navigation = useNavigation<any>();
  const route = useRoute();
  const active = activeKey || route.name;
  const items = [...NAV.filter((it) => navKeyEnabled(it.key)), ...GROWTH_NAV, ...ACCOUNT_NAV];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, borderBottomWidth: 1, borderBottomColor: A.line, backgroundColor: A.bg }} contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 8, gap: 4 }}>
      {items.map((it) => (
        <Pressable key={it.key} onPress={() => { try { navigation.navigate(it.key as any); } catch {} }} accessibilityRole="button" accessibilityLabel={it.label} style={{ minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' }}>
          <Text style={{ fontSize: 14, fontWeight: active === it.key ? '700' : '600', color: '#111111' }}>{it.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function AgentShell({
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
  const { width } = useWindowDimensions();
  const narrow = Platform.OS === 'web' && width < 900;
  const showSidebar = Platform.OS === 'web' && !narrow;
  const offset = showSidebar ? SIDEBAR_W : 0;
  const content = (
    <View style={[{ flex: 1, backgroundColor: bg || A.bg2 }, !noPadding && { padding: 32 }]}>
      {children}
    </View>
  );
  return (
    <View style={{ flex: 1, paddingLeft: offset, backgroundColor: bg || A.bg2 }}>
      {showSidebar ? <AgentSidebar activeKey={activeKey} /> : null}
      {narrow ? <AgentNarrowNav activeKey={activeKey} /> : null}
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
  label, onPress, variant = 'primary', size = 'md', icon, feather, style, full,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'outline' | 'ghost' | 'success';
  size?: 'sm' | 'md';
  icon?: string;
  feather?: any;
  style?: any;
  full?: boolean;
}) {
  const padH = size === 'sm' ? 12 : 16;
  const padV = size === 'sm' ? 6 : 10;
  const fontSize = size === 'sm' ? 12 : 14;
  const variantBg =
    variant === 'primary' ? { backgroundColor: A.primary, borderColor: A.primary } :
    variant === 'success' ? { backgroundColor: A.success, borderColor: A.success } :
    variant === 'outline' ? { backgroundColor: A.bg, borderColor: A.line } :
    { backgroundColor: 'transparent', borderColor: 'transparent' };
  const txt =
    variant === 'primary' || variant === 'success' ? '#fff' :
    variant === 'outline' ? A.ink :
    A.ink2;
  return (
    <Pressable
      onPress={onPress}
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
        },
        variantBg,
        full ? { width: '100%' } : null,
        style,
      ]}
    >
      {feather ? <Feather name={feather} size={fontSize + 2} color={txt} /> : icon ? <Text style={{ fontSize: fontSize + 2, color: txt }}>{icon}</Text> : null}
      <Text style={{ color: txt, fontWeight: '700', fontSize }}>{label}</Text>
    </Pressable>
  );
}

export function Badge({
  children, variant = 'info',
}: { children: React.ReactNode; variant?: 'info' | 'success' | 'warning' | 'neutral' }) {
  const map = {
    info: { bg: A.infoLight, fg: A.info },
    success: { bg: A.successLight, fg: '#1B7B4F' },
    warning: { bg: A.warningLight, fg: '#9C5500' },
    neutral: { bg: A.bg2, fg: A.ink2 },
  } as const;
  const { bg, fg } = map[variant];
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: bg, alignSelf: 'flex-start' }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: fg }}>{children}</Text>
    </View>
  );
}

export function ProgressBar({ pct, color = A.success, h = 8 }: { pct: number; color?: string; h?: number }) {
  return (
    <View style={{ height: h, backgroundColor: A.bg3, borderRadius: h / 2, overflow: 'hidden' }}>
      <View style={{ width: `${Math.min(100, Math.max(0, pct))}%`, height: '100%', backgroundColor: color }} />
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
export const H4 = ({ children, style }: any) => (
  <Text style={[{ fontSize: 15, fontWeight: '700', color: A.ink }, style]}>{children}</Text>
);
export const Sub = ({ children, style }: any) => (
  <Text style={[{ fontSize: 14, color: A.ink3 }, style]}>{children}</Text>
);
export const Small = ({ children, style }: any) => (
  <Text style={[{ fontSize: 12, color: A.ink3 }, style]}>{children}</Text>
);

export function Avatar({ initials, size = 40, color = A.info, style }: { initials: string; size?: number; color?: string; style?: any }) {
  return (
    <View style={[{
      width: size, height: size, borderRadius: size / 2,
      backgroundColor: color, alignItems: 'center', justifyContent: 'center',
    }, style]}>
      <Text style={{ color: '#fff', fontSize: size * 0.4, fontWeight: '700' }}>{initials}</Text>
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
  modeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: A.info },
  modeText: { fontSize: 12, fontWeight: '700', color: A.info },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, gap: 12 },
  rowIcon: { width: 22 },
  rowLabel: { fontSize: 14, flex: 1 },
  sectionLabel: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 6 },
  sectionLabelText: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: A.ink4 },
});
