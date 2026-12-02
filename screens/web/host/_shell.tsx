import React from 'react';
import { AA } from '../../../constants/a11yColors';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../../contexts/AuthContext';
import { navKeyEnabled } from '../../../constants/noLicenseFlags';
import { WebBrandLogo } from '../../../components/WebBrandLogo';

type IconName = React.ComponentProps<typeof Feather>['name'];

export const H = {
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
  line: '#E2E8F0',
  lineLight: '#EDF1F5',
};

export const R = { sm: 6, md: 12, lg: 16, xl: 24, full: 999 };

const NAV: { key: string; icon: IconName; label: string }[] = [
  { key: 'WebHostDashboard', icon: 'grid', label: 'Dashboard' },
  { key: 'WebMyListings', icon: 'home', label: 'My Listings' },
  { key: 'WebBoostManagement', icon: 'zap', label: 'Boosts' },
  { key: 'WebHostInquiries', icon: 'inbox', label: 'Inquiries' },
  { key: 'WebInterestedUsers', icon: 'user-check', label: 'Interested Renters' },
  { key: 'WebMessages', icon: 'message-circle', label: 'Messages' },
  { key: 'WebHostReviews', icon: 'edit-3', label: 'Renter Reviews' },
];
const ROOMMATES: { key: string; icon: IconName; label: string }[] = [
  { key: 'WebHostBrowseRenters', icon: 'user', label: 'Browse Renters' },
];
const GROUPS: { key: string; icon: IconName; label: string }[] = [
  { key: 'WebGroupMatches', icon: 'users', label: 'Group Matches' },
  { key: 'WebGroupOutreach', icon: 'send', label: 'Group Outreach' },
];
const INSIGHTS: { key: string; icon: IconName; label: string }[] = [
  { key: 'WebHostAnalytics', icon: 'trending-up', label: 'Analytics' },
  { key: 'WebListingPerformance', icon: 'bar-chart-2', label: 'Listing Performance' },
  { key: 'WebComparativeInsights', icon: 'pie-chart', label: 'Comparative Insights' },
  { key: 'WebInquiryTrends', icon: 'activity', label: 'Inquiry Trends' },
  { key: 'WebRevenueOverview', icon: 'dollar-sign', label: 'Revenue' },
];
const ACCOUNT: { key: string; icon: IconName; label: string }[] = [
  { key: 'WebHostPricing', icon: 'credit-card', label: 'Pricing' },
  { key: 'WebBillingHistory', icon: 'file-text', label: 'Billing History' },
  { key: 'WebSettings', icon: 'settings', label: 'Settings' },
];

const SIDEBAR_W = 240;

function Row({ icon, label, active, onPress }: { icon: IconName; label: string; active?: boolean; onPress?: () => void }) {
  const [hover, setHover] = React.useState(false);
  const bg = active ? H.primaryLight : hover ? 'rgba(15,23,42,0.04)' : 'transparent';
  const color = active ? H.primaryDark : H.ink2;
  return (
    <Pressable
      onPress={onPress}
      style={[ss.row, { backgroundColor: bg }]}
      {...(Platform.OS === 'web'
        ? ({ onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false) } as any)
        : {})}
    >
      <Feather name={icon} size={16} color={color} style={ss.rowIcon} />
      <Text style={[ss.rowLabel, { color, fontWeight: active ? '700' : '500' }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function HostSidebar({ activeKey }: { activeKey?: string }) {
  const navigation = useNavigation<any>();
  const route = useRoute();
  const { user, switchMode, logout } = useAuth();
  const active = activeKey || route.name;
  const go = (k: string) => { try { navigation.navigate(k as any); } catch { /* no-op */ } };
  const switchToRenter = async () => {
    if (user && switchMode) {
      try { await switchMode('renter'); } catch { /* no-op */ }
    }
    try { navigation.navigate('WebExplore' as any); } catch { /* no-op */ }
  };
  const onSignOut = async () => {
    try { await logout(); } catch { /* no-op */ }
    try { navigation.navigate('WebLanding' as any); } catch { /* no-op */ }
  };
  const hostPlan = String((user as any)?.hostPlan || (user as any)?.host_plan || 'free').toLowerCase();
  const showUpgrade = hostPlan === 'free' || hostPlan === 'none' || hostPlan === 'starter';
  return (
    <View style={ss.sidebar}>
      <ScrollView contentContainerStyle={ss.inner} showsVerticalScrollIndicator={false}>
        <View style={ss.logoRow}>
          <WebBrandLogo height={34} />
        </View>
        <View style={ss.modeBadge}>
          <View style={ss.modeDot} />
          <Text style={ss.modeText}>Host Mode</Text>
        </View>
        <View style={{ gap: 2 }}>
          {NAV.filter((it) => navKeyEnabled(it.key)).map((it) => (
            <Row key={it.key} icon={it.icon} label={it.label} active={active === it.key} onPress={() => go(it.key)} />
          ))}
        </View>
        <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>ROOMMATES</Text></View>
        <View style={{ gap: 2 }}>
          {ROOMMATES.map((it) => (
            <Row key={it.key} icon={it.icon} label={it.label} active={active === it.key} onPress={() => go(it.key)} />
          ))}
        </View>
        <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>GROUPS</Text></View>
        <View style={{ gap: 2 }}>
          {GROUPS.map((it) => (
            <Row key={it.key} icon={it.icon} label={it.label} active={active === it.key} onPress={() => go(it.key)} />
          ))}
        </View>
        <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>INSIGHTS</Text></View>
        <View style={{ gap: 2 }}>
          {INSIGHTS.map((it) => (
            <Row key={it.key} icon={it.icon} label={it.label} active={active === it.key} onPress={() => go(it.key)} />
          ))}
        </View>
        <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>ACCOUNT</Text></View>
        <View style={{ gap: 2 }}>
          {ACCOUNT.map((it) => (
            <Row key={it.key} icon={it.icon} label={it.label} active={active === it.key} onPress={() => go(it.key)} />
          ))}
          <Row icon="refresh-cw" label="Switch to Renter" onPress={switchToRenter} />
          <Row icon="log-out" label="Sign out" onPress={onSignOut} />
        </View>
        <View style={{ flex: 1 }} />
        {showUpgrade ? (
          <View style={ss.upgradeCard}>
            <Text style={ss.upgradeTitle}>Upgrade your plan</Text>
            <Text style={ss.upgradeBody}>Unlock outreach, analytics & boosts</Text>
            <Pressable onPress={() => go('WebHostPricing')} style={ss.upgradeBtn}>
              <Text style={ss.upgradeBtnText}>Upgrade</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

export function HostShell({
  children, scroll = true, noPadding, bg, activeKey,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  noPadding?: boolean;
  bg?: string;
  activeKey?: string;
}) {
  const showSidebar = Platform.OS === 'web';
  const offset = showSidebar ? SIDEBAR_W : 0;
  const content = (
    <View style={[{ flex: 1, backgroundColor: bg || H.bg2 }, !noPadding && { padding: 32 }]}>
      {children}
    </View>
  );
  return (
    <View style={{ flex: 1, paddingLeft: offset, backgroundColor: bg || H.bg2 }}>
      {showSidebar ? <HostSidebar activeKey={activeKey} /> : null}
      {scroll ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>{content}</ScrollView>
      ) : content}
    </View>
  );
}

export const Card = ({ children, style }: { children: React.ReactNode; style?: any }) => (
  <View style={[{ backgroundColor: H.bg, borderRadius: R.lg, borderWidth: 1, borderColor: H.line, padding: 24 }, style]}>
    {children}
  </View>
);

export function Btn({
  label, onPress, variant = 'primary', size = 'md', icon, feather, style, full, disabled,
}: {
  label: string;
  onPress?: () => void;
  variant?: 'primary' | 'outline' | 'ghost';
  size?: 'sm' | 'md';
  icon?: string;
  feather?: any;
  style?: any;
  full?: boolean;
  disabled?: boolean;
}) {
  const padH = size === 'sm' ? 12 : 16;
  const padV = size === 'sm' ? 6 : 10;
  const fontSize = size === 'sm' ? 12 : 14;
  const variantBg =
    variant === 'primary' ? { backgroundColor: H.primary, borderColor: H.primary } :
    variant === 'outline' ? { backgroundColor: H.bg, borderColor: H.line } :
    { backgroundColor: 'transparent', borderColor: 'transparent' };
  const txt = variant === 'primary' ? AA.onBrand : // AA: white on coral was 2.78:1, dark ink is 6.43:1
    variant === 'outline' ? H.ink : H.ink2;
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[{
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
        paddingHorizontal: padH, paddingVertical: padV, borderRadius: 10, borderWidth: 1,
      }, variantBg, full ? { width: '100%' } : null, disabled ? { opacity: 0.5 } : null, style]}
    >
      {feather ? <Feather name={feather} size={fontSize + 2} color={txt} /> : icon ? <Text style={{ fontSize: fontSize + 2, color: txt }}>{icon}</Text> : null}
      <Text style={{ color: txt, fontWeight: '700', fontSize }}>{label}</Text>
    </Pressable>
  );
}

export function Badge({
  children, variant = 'success',
}: { children: React.ReactNode; variant?: 'success' | 'info' | 'warning' | 'neutral' | 'primary' }) {
  const map = {
    success: { bg: H.successLight, fg: '#1B7B4F' },
    info: { bg: H.infoLight, fg: H.info },
    warning: { bg: H.warningLight, fg: '#9C5500' },
    neutral: { bg: H.bg2, fg: H.ink2 },
    primary: { bg: H.primaryLight, fg: H.primaryDark },
  } as const;
  const { bg, fg } = map[variant];
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: bg, alignSelf: 'flex-start' }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: fg }}>{children}</Text>
    </View>
  );
}

export function StatBox({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, padding: 20, backgroundColor: H.bg, borderRadius: R.lg, borderWidth: 1, borderColor: H.line }}>
      <Text style={{ fontSize: 32, fontWeight: '800', color: H.ink, letterSpacing: -0.5 }}>{value}</Text>
      <Text style={{ fontSize: 12, color: H.ink3, marginTop: 6, fontWeight: '600', letterSpacing: 0.4 }}>{label}</Text>
    </View>
  );
}

export const H1 = ({ children, style }: any) => <Text style={[{ fontSize: 26, fontWeight: '800', color: H.ink, letterSpacing: -0.5 }, style]}>{children}</Text>;
export const H3 = ({ children, style }: any) => <Text style={[{ fontSize: 16, fontWeight: '700', color: H.ink }, style]}>{children}</Text>;
export const H4 = ({ children, style }: any) => <Text style={[{ fontSize: 15, fontWeight: '700', color: H.ink }, style]}>{children}</Text>;
export const Sub = ({ children, style }: any) => <Text style={[{ fontSize: 14, color: H.ink3 }, style]}>{children}</Text>;
export const Small = ({ children, style }: any) => <Text style={[{ fontSize: 12, color: H.ink3 }, style]}>{children}</Text>;

const ss = StyleSheet.create({
  sidebar: {
    position: 'fixed' as any, top: 0, left: 0, bottom: 0, width: SIDEBAR_W,
    backgroundColor: H.bg, borderRightWidth: 1, borderRightColor: H.line, zIndex: 200,
  },
  inner: { paddingHorizontal: 14, paddingTop: 24, paddingBottom: 24, minHeight: '100%' as any },
  logoRow: { paddingHorizontal: 8, paddingBottom: 16 },
  logoText: { fontSize: 26, fontWeight: '800', color: H.ink, letterSpacing: -0.8 },
  modeBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, marginBottom: 20 },
  modeDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: H.success },
  modeText: { fontSize: 12, fontWeight: '700', color: H.success },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, gap: 12 },
  rowIcon: { width: 22 },
  rowLabel: { fontSize: 14, flex: 1 },
  sectionLabel: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 6 },
  sectionLabelText: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: H.ink4 },
  upgradeCard: {
    marginTop: 16, padding: 16, borderRadius: 14, backgroundColor: H.primaryLight,
  },
  upgradeTitle: { fontSize: 14, fontWeight: '800', color: H.primaryDark },
  upgradeBody: { fontSize: 12, color: H.ink2, marginTop: 4, lineHeight: 16 },
  upgradeBtn: {
    marginTop: 12, paddingVertical: 10, borderRadius: 10,
    backgroundColor: H.primary, alignItems: 'center', justifyContent: 'center',
  },
  upgradeBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
});
