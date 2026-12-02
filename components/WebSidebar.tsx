import { RENTER_PAID_PLANS_ENABLED } from '../utils/planPrice';
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ScrollView } from 'react-native';
import { webVar } from '../constants/webThemeVars';
import { Feather } from '@expo/vector-icons';
import { useNotificationContext } from '../contexts/NotificationContext';
import { useAuth } from '../contexts/AuthContext';
import { useNavigation } from '@react-navigation/native';
import { resolveAppRole, type AppRole } from '../utils/roleAccess';
import { WebBrandLogo } from './WebBrandLogo';

export const SIDEBAR_WIDTH = 240;
export const SIDEBAR_COLLAPSED_WIDTH = 240;

const C = {
  bg: webVar('bg'),
  bg2: webVar('bg2'),
  ink: webVar('ink'),
  ink2: webVar('ink2'),
  ink3: webVar('ink3'),
  ink4: 'var(--rh-ink4, #94A3B8)',
  primary: '#FF6B6B',
  primaryDark: webVar('primaryDark'),
  primaryLight: webVar('primaryLight'),
  line: webVar('line'),
};

interface NavItem { key: string; icon: string; label: string }

interface WebSidebarProps {
  items: NavItem[];
  activeKey: string;
  onSelect: (key: string) => void;
}

type FeatherName = React.ComponentProps<typeof Feather>['name'];

const ICONS: Record<string, FeatherName> = {
  Explore: 'home',
  WebExplore: 'home',
  Roommates: 'users',
  WebRoommates: 'users',
  Groups: 'grid',
  WebGroups: 'grid',
  MyGroup: 'grid',
  Events: 'calendar',
  WebEvents: 'calendar',
  Messages: 'message-circle',
  WebMessages: 'message-circle',
  Profile: 'user',
  WebProfile: 'user',
  Saved: 'bookmark',
  Admin: 'shield',
  Dashboard: 'bar-chart-2',
  Listings: 'home',
  WebMyListings: 'home',
  Applications: 'inbox',
  WebApplications: 'inbox',
  BrowseRenters: 'search',
  AgentGroups: 'users',
  Team: 'users',
  Settings: 'settings',
  Billing: 'file-text',
  Boosts: 'zap',
  Liked: 'heart',
  Invite: 'share-2',
};

const MODE_BADGE: Record<AppRole, { label: string; dot: string }> = {
  renter: { label: 'Renter Mode', dot: '#FF6B6B' },
  host: { label: 'Host Mode', dot: '#3ECF8E' },
  agent: { label: 'Agent Mode', dot: '#3B82F6' },
  company: { label: 'Company Mode', dot: '#F97316' },
};

export function WebSidebar({ items, activeKey, onSelect }: WebSidebarProps) {
  const { unreadCount } = useNotificationContext();
  const { user } = useAuth();
  const navigation = useNavigation<any>();

  if (Platform.OS !== 'web') return null;

  const goPricing = () => {
    try {
      navigation.navigate('WebPlans' as any);
    } catch {}
  };
  const appRole = resolveAppRole(user);

  // The menu is ONLY the role's tabs (utils/roleAccess). Everything else is reached from the Profile page (ProfileMenu).
  return (
    <View style={[ss.sidebar, { width: SIDEBAR_WIDTH }]}>
      <ScrollView contentContainerStyle={ss.scrollInner} showsVerticalScrollIndicator={false}>
        <View style={ss.logoRow}>
          <WebBrandLogo height={34} />
          <View style={ss.modeBadge}>
            <View style={[ss.modeDot, { backgroundColor: MODE_BADGE[appRole].dot }]} />
            <Text style={[ss.modeText, { color: MODE_BADGE[appRole].dot }]}>{MODE_BADGE[appRole].label}</Text>
          </View>
        </View>

        <View style={ss.navSection}>
          {items.map((item) => (
            <SidebarRow
              key={item.key}
              icon={ICONS[item.key]}
              label={item.label}
              active={activeKey === item.key}
              onPress={() => onSelect(item.key)}
              badge={item.key === 'Messages' && unreadCount > 0 ? unreadCount : undefined}
            />
          ))}
        </View>

        <View style={{ flex: 1 }} />

        {/* Renters are always free (pricing.ts RENTER_PAID_PLANS_ENABLED=false): no "Upgrade to Premium" upsell. */}
        {RENTER_PAID_PLANS_ENABLED ? (
          <View style={ss.upgradeCard}>
            <Text style={ss.upgradeTitle}>Upgrade to Premium</Text>
            <Text style={ss.upgradeSub}>Unlimited swipes + see who liked you</Text>
            <Pressable style={ss.upgradeBtn} onPress={goPricing}>
              <Text style={ss.upgradeBtnText}>Upgrade</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

interface RowProps { icon?: FeatherName; label: string; active?: boolean; onPress?: () => void; badge?: number }
function SidebarRow({ icon, label, active, onPress, badge }: RowProps) {
  const [hover, setHover] = useState(false);
  const bg = active ? 'rgba(255, 107, 107, 0.10)' : hover ? 'rgba(15,23,42,0.04)' : 'transparent';
  const color = active ? C.primaryDark : hover ? C.ink : C.ink2;

  return (
    <Pressable
      onPress={onPress}
      style={[ss.row, { backgroundColor: bg }]}
      {...(Platform.OS === 'web' ? { onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false) } as any : {})}
    >
      <View style={ss.rowIcon}>
        {icon ? <Feather name={icon} size={18} color={color} /> : <Text style={{ fontSize: 14, color }}>•</Text>}
      </View>
      <Text style={[ss.rowLabel, { color, fontWeight: active ? '700' : '500' }]} numberOfLines={1}>{label}</Text>
      {badge ? (
        <View style={ss.badge}><Text style={ss.badgeText}>{badge > 99 ? '99+' : badge}</Text></View>
      ) : null}
    </Pressable>
  );
}

export function WebSidebarLayout({ children }: { children: React.ReactNode }) {
  if (Platform.OS !== 'web') return <>{children}</>;
  return <View style={{ flex: 1, marginLeft: SIDEBAR_WIDTH }}>{children}</View>;
}

const ss = StyleSheet.create({
  sidebar: {
    position: 'fixed' as any,
    top: 0,
    left: 0,
    bottom: 0,
    backgroundColor: C.bg,
    borderRightWidth: 1,
    borderRightColor: C.line,
    zIndex: 200,
  },
  scrollInner: {
    paddingHorizontal: 14,
    paddingTop: 24,
    paddingBottom: 24,
    minHeight: '100%' as any,
  },
  logoRow: {
    paddingHorizontal: 8,
    paddingBottom: 20,
  },
  modeBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  modeDot: { width: 8, height: 8, borderRadius: 4 },
  modeText: { fontSize: 12, fontWeight: '700' },
  logoText: {
    fontSize: 26,
    fontWeight: '800',
    color: C.ink,
    letterSpacing: -0.8,
  },
  logoDot: {
    color: C.primary,
  },
  navSection: {
    gap: 2,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    gap: 12,
  },
  rowIcon: { width: 22, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: 14, flex: 1 },
  badge: {
    backgroundColor: C.primary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    minWidth: 22,
    alignItems: 'center',
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  upgradeCard: {
    marginTop: 16,
    padding: 16,
    backgroundColor: C.primaryLight,
    borderRadius: 14,
  },
  upgradeTitle: { fontWeight: '800', color: C.primaryDark, fontSize: 14, marginBottom: 4 },
  upgradeSub: { fontSize: 12, color: C.ink2, marginBottom: 12, lineHeight: 16 },
  upgradeBtn: {
    backgroundColor: C.primary,
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
  },
  upgradeBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
});
