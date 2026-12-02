import { RENTER_PAID_PLANS_ENABLED } from '../utils/planPrice';
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ScrollView } from 'react-native';
import { webVar } from '../constants/webThemeVars';
import { Feather } from '@expo/vector-icons';
import { useNotificationContext } from '../contexts/NotificationContext';
import { useAuth } from '../contexts/AuthContext';
import { useNavigation } from '@react-navigation/native';
import { useAdminRole } from '../hooks/useAdminRole';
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
  BrowseRenters: 'search',
  AgentGroups: 'users',
  Team: 'users',
  Settings: 'settings',
  Billing: 'file-text',
  Boosts: 'zap',
  Liked: 'heart',
  Invite: 'share-2',
};

export function WebSidebar({ items, activeKey, onSelect }: WebSidebarProps) {
  const { unreadCount } = useNotificationContext();
  const { user, canSwitchMode, switchMode, updateUser, logout } = useAuth();
  const navigation = useNavigation<any>();
  const { whoami: adminWhoami } = useAdminRole(); // only admins ever see the Admin link

  if (Platform.OS !== 'web') return null;

  const goSettings = () => {
    try {
      navigation.navigate('WebSettings' as any);
    } catch { /* no-op */ }
  };
  const switchToHost = async () => {
    if (user && switchMode) {
      try { await switchMode('host'); } catch { /* no-op */ }
    }
    try { navigation.navigate('WebHostDashboard' as any); } catch { /* no-op */ }
  };
  const becomeHost = async () => {
    if (!user) return;
    const ok = typeof window !== 'undefined' && typeof window.confirm === 'function'
      ? window.confirm('Switch to Host mode? You can list rooms and find renters. You can switch back anytime.')
      : true;
    if (!ok) return;
    try {
      const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
      await AsyncStorage.setItem(`@rhome/active_mode:${user.id}`, 'host');
      await updateUser({
        role: 'host',
        hostType: 'individual',
        hostTypeLockedAt: new Date().toISOString(),
        hasCompletedHostOnboarding: true,
        activeMode: 'host',
        hostSubscription: { plan: 'free', status: 'active' },
      } as any);
    } catch { /* no-op */ }
    try { navigation.navigate('WebHostDashboard' as any); } catch { /* no-op */ }
  };
  const goPricing = () => {
    try {
      navigation.navigate('WebPlans' as any);
    } catch {}
  };
  const goSaved = () => {
    try {
      onSelect('Saved');
    } catch {}
  };
  const goLiked = () => {
    try {
      navigation.navigate('WebMyInterests' as any);
    } catch { /* no-op */ }
  };
  const goRoute = (route: string) => {
    try {
      navigation.navigate(route as any);
    } catch {}
  };

  const activeMode = (user as any)?.activeMode;
  const hostType = (user as any)?.hostType;
  const isAgentOrCompany = hostType === 'agent' || hostType === 'company'
    || (user as any)?.role === 'agent' || (user as any)?.role === 'company';
  const currentMode: 'host' | 'renter' = isAgentOrCompany
    ? 'host'
    : (activeMode || (user?.role === 'host' ? 'host' : 'renter'));
  const isHost = currentMode === 'host';
  const isRenter = currentMode === 'renter';
  const switchToRenter = async () => {
    if (user && switchMode) {
      try { await switchMode('renter'); } catch { /* no-op */ }
    }
    try { navigation.navigate('WebExplore' as any); } catch { /* no-op */ }
  };

  return (
    <View style={[ss.sidebar, { width: SIDEBAR_WIDTH }]}>
      <ScrollView contentContainerStyle={ss.scrollInner} showsVerticalScrollIndicator={false}>
        <View style={ss.logoRow}>
          <WebBrandLogo height={34} />
          {(() => {
            const role = (user as any)?.role;
            const ht = (user as any)?.hostType;
            let label = 'Renter Mode';
            let dot = '#3ECF8E';
            if (ht === 'company' || role === 'company') { label = 'Company Mode'; dot = '#F97316'; }
            else if (ht === 'agent' || role === 'agent') { label = 'Agent Mode'; dot = '#3B82F6'; }
            else if (currentMode === 'host') { label = 'Host Mode'; dot = '#3ECF8E'; }
            else { label = 'Renter Mode'; dot = '#FF6B6B'; }
            return (
              <View style={ss.modeBadge}>
                <View style={[ss.modeDot, { backgroundColor: dot }]} />
                <Text style={[ss.modeText, { color: dot }]}>{label}</Text>
              </View>
            );
          })()}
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

        {isRenter ? (
          <>
            <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>DISCOVER</Text></View>
            <View style={ss.navSection}>
              <SidebarRow icon="calendar" label="Events" onPress={() => goRoute('WebEvents')} />
              <SidebarRow icon="activity" label="Activity feed" onPress={() => goRoute('WebActivityFeed')} />
              <SidebarRow icon="users" label="Open groups" onPress={() => goRoute('WebOpenGroups')} />
              <SidebarRow icon="home" label="Apartment groups" onPress={() => goRoute('WebApartmentGroup')} />
              <SidebarRow icon="share-2" label="Invite roommates" onPress={() => goRoute('WebInviteRoommates')} />
            </View>

            <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>MATCHING</Text></View>
            <View style={ss.navSection}>
              <SidebarRow icon="user-check" label="My matches" onPress={() => goRoute('WebMatchesList')} />
              <SidebarRow icon="sliders" label="Match priorities" onPress={() => goRoute('WebMatchPriorities')} />
              <SidebarRow icon="cpu" label="Pi auto-match" onPress={() => goRoute('WebPiAutoMatchSettings')} />
              <SidebarRow icon="heart" label="Who liked me" onPress={() => goRoute('WebWhoLikedMe')} />
              <SidebarRow icon="help-circle" label="Lifestyle quiz" onPress={() => goRoute('WebLifestyleQuestions')} />
              <SidebarRow icon="message-square" label="Testimonials" onPress={() => goRoute('WebTestimonials')} />
            </View>

            <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>VERIFY</Text></View>
            <View style={ss.navSection}>
              <SidebarRow icon="check-circle" label="Verification" onPress={() => goRoute('WebVerification')} />
            </View>

            <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>EARN</Text></View>
            <View style={ss.navSection}>
              <SidebarRow icon="gift" label="Invite friends" onPress={() => goRoute('WebInviteFriends')} />
            </View>
          </>
        ) : null}

        {isHost ? (
          <>
            <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>HOST TOOLS</Text></View>
            <View style={ss.navSection}>
              <SidebarRow icon="file-text" label="Renter reviews" onPress={() => goRoute('WebHostReviews')} />
              <SidebarRow icon="user" label="Public profile" onPress={() => goRoute('WebHostPublicProfile')} />
            </View>
          </>
        ) : null}

        <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>SAVED</Text></View>
        <View style={ss.navSection}>
          <SidebarRow icon="bookmark" label="Saved listings" onPress={goSaved} />
          <SidebarRow icon="heart" label="Liked roommates" onPress={goLiked} />
          {isRenter ? (
            <>
              <SidebarRow icon="search" label="Saved searches" onPress={() => goRoute('WebSavedSearches')} />
              <SidebarRow icon="eye" label="Profile views" onPress={() => goRoute('WebProfileViews')} />
            </>
          ) : null}
        </View>

        {adminWhoami?.role ? (
          <>
            <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>ADMIN</Text></View>
            <View style={ss.navSection}>
              <SidebarRow icon="shield" label="Admin dashboard" onPress={() => goRoute('WebAdmin')} />
            </View>
          </>
        ) : null}

        <View style={ss.sectionLabel}><Text style={ss.sectionLabelText}>ACCOUNT</Text></View>
        <View style={ss.navSection}>
          <SidebarRow icon="settings" label="Settings" onPress={goSettings} />
          <SidebarRow icon="bell" label="Notifications" onPress={() => goRoute('WebNotificationPreferences')} />
          <SidebarRow icon="lock" label="Privacy & security" onPress={() => goRoute('WebPrivacySecurity')} />
          <SidebarRow icon="user-x" label="Blocked users" onPress={() => goRoute('WebBlockedUsers')} />
          <SidebarRow icon="flag" label="My reports" onPress={() => goRoute('WebMyReports')} />
          <SidebarRow icon="file-text" label="Billing history" onPress={() => goRoute('WebBillingHistory')} />
          <SidebarRow icon="zap" label="Boosts" onPress={goPricing} pillRight="2 left" />
          {isHost ? (
            <SidebarRow icon="refresh-cw" label="Switch to Renter" onPress={switchToRenter} />
          ) : canSwitchMode ? (
            <SidebarRow icon="refresh-cw" label="Switch to Host" onPress={switchToHost} />
          ) : isRenter ? (
            <SidebarRow icon="home" label="Become a Host" onPress={becomeHost} />
          ) : null}
          <SidebarRow
            icon="log-out"
            label="Sign out"
            onPress={() => {
              try {
                if (typeof window !== 'undefined' && !window.confirm('Sign out of Rhome?')) return;
              } catch { /* no-op */ }
              try { logout(); } catch { /* no-op */ }
            }}
          />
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

interface RowProps { icon?: FeatherName; label: string; active?: boolean; onPress?: () => void; badge?: number; pillRight?: string }
function SidebarRow({ icon, label, active, onPress, badge, pillRight }: RowProps) {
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
      ) : pillRight ? (
        <View style={ss.pillRight}><Text style={ss.pillRightText}>{pillRight}</Text></View>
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
  pillRight: {
    backgroundColor: C.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  pillRightText: { color: C.primaryDark, fontSize: 11, fontWeight: '700' },
  sectionLabel: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 6 },
  sectionLabelText: { fontSize: 11, fontWeight: '700', letterSpacing: 1, color: C.ink4 },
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
