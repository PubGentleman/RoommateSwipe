import type { RhomeIconName } from './RhomeGlassTabIcons';
import { RhomeTabBar } from './RhomeTabBar';
import { useGlassBarDark, useGlassKeyboardOpen } from './glassTabBarWeb';
import { Keyboard } from 'react-native';
import { SharedPiPill, SharedPiContent, SharedPiMark, sharedPiPillStyle } from '../ui/SharedPiPill';
/** Designer Batch 4 shell: desktop sidebar + top tabs; mobile logo header and, on Pi, bottom tabs. */
import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Image, Modal, Platform, useWindowDimensions } from 'react-native';
import Svg, { Path, Circle, Line, Rect } from 'react-native-svg';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useModeActions } from '../../hooks/useModeActions';
import { isHostSide, resolveAppRole, renterTabsFor } from '../../utils/roleAccess';
import { navKeyEnabled } from '../../constants/noLicenseFlags';
import { pickAvatar } from '../../utils/avatar';
import { ownNameParts, safeInitials } from '../../utils/displayName';
import { getUnreadCount } from '../../services/notificationService';
import { loadHostWeek } from '../../services/sidebarService';
import { useUnreadMessageBadge } from '../../hooks/useUnreadMessageBadge';
import { PrivateRNImage } from '../PrivateImage';
import SidebarFeatherIcon, { type SidebarIconName } from './Batch4SidebarIcon';

const logo = require('../../assets/web/rhome-logo-onlight-coral-FF5A4A.png');
const web = Platform.OS === 'web';
const body = { fontFamily: web ? 'Inter, system-ui, sans-serif' : 'Inter-Regular' };
const semi = { fontFamily: web ? 'Inter, system-ui, sans-serif' : 'Inter-SemiBold', fontWeight: '600' as const };
const display = { fontFamily: web ? "'Plus Jakarta Sans', Inter, sans-serif" : 'PlusJakartaSans-Bold', fontWeight: '700' as const };
const line = 'rgba(17,17,17,0.08)';

const activeShells = new Set<symbol>();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const emit = () => listeners.forEach((l) => l());
export function useBatch4ShellActive(): boolean {
  return useSyncExternalStore(subscribe, () => activeShells.size > 0, () => false);
}

type Destination = { web: string; tab?: string; screen?: string; root?: string; label: string; icon?: SidebarIconName; badge?: number };

export const Batch4ShellContext = React.createContext(false);

function PiGlassTabs({ active, host, tabs, unreadMessages, go }: {
  active?: string;
  host: boolean;
  tabs: (Destination & { key: string; index: number })[];
  unreadMessages: number;
  go: (d: Destination) => void;
}) {
  const insets = useSafeAreaInsets();
  const dark = useGlassBarDark();
  const webKeyboard = useGlassKeyboardOpen(web);
  const [nativeKeyboard, setNativeKeyboard] = React.useState(false);
  React.useEffect(() => {
    if (web) return;
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setNativeKeyboard(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setNativeKeyboard(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  if (webKeyboard || nativeKeyboard) return null;
  const icons: RhomeIconName[] = [host ? 'Dashboard' : 'Places', 'Roommates', 'Groups', 'Messages'];
  return (
    <RhomeTabBar
      inline
      variant="labels"
      bottomInset={insets.bottom}
      dark={dark}
      testID="batch4-bottom-tabs"
      accessibilityLabel={host ? 'Host main navigation' : 'Renter main navigation'}
      items={tabs.map((t) => ({
        key: t.key,
        label: t.label,
        icon: icons[t.index],
        selected: active === t.key,
        badge: t.key === 'Messages' ? unreadMessages : 0,
        onPress: () => go(t),
        role: 'tab' as const,
        testID: 'batch4-tab-' + t.key,
      }))}
    />
  );
}

export default function Batch4Shell({ children, screen, customMobileHeader }: { children: React.ReactNode; screen: 'pi' | 'media'; customMobileHeader?: boolean }) {
  const navigation = useNavigation<any>();
  const { user } = useAuth() as any;
  const actions = useModeActions();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const desktop = web && width >= 1024;
  const host = isHostSide(resolveAppRole(user));
  const [drawer, setDrawer] = useState(false);
  const [notifications, setNotifications] = useState(0);
  const [inquiries, setInquiries] = useState(0);
  const unreadMessages = useUnreadMessageBadge(user?.id);

  useFocusEffect(useCallback(() => {
    const token = Symbol('batch4-shell');
    activeShells.add(token);
    emit();
    return () => { activeShells.delete(token); emit(); };
  }, []));

  useEffect(() => {
    let alive = true;
    setNotifications(0);
    setInquiries(0);
    if (user?.id) {
      getUnreadCount(user.id).then((n: any) => { if (alive) setNotifications(Number(n) || 0); }).catch(() => {});
      if (host) loadHostWeek(user).then((d) => { if (alive) setInquiries(d?.newApplications || 0); }).catch(() => {});
    }
    return () => { alive = false; };
  }, [user?.id, host]);

  const navigate = (name: string, params?: any) => {
    let root = navigation;
    while (root?.getParent?.()) root = root.getParent();
    const target = root?.getState?.()?.routeNames?.includes(name) ? root : navigation;
    setDrawer(false);
    try { target.navigate(name, params); } catch { /* unavailable route */ }
  };
  const go = (d: Destination) => {
    if (web) return navigate(d.web);
    if (d.root) return navigate(d.root);
    if (d.screen) return navigate('Main', { screen: d.tab, params: { screen: d.screen } });
    return navigate('Main', { screen: d.tab });
  };

  const help: Destination = { label: 'Help', icon: 'help-circle', web: 'WebFAQ', ...((() => {
    let root = navigation;
    while (root?.getParent?.()) root = root.getParent();
    return root?.getState?.()?.routeNames?.includes('HelpFaq') ? { root: 'HelpFaq' } : { tab: 'Profile', screen: 'SupportChat' };
  })()) };
  const primary: Destination[] = [
    host ? { label: 'My listings', icon: 'home', web: 'WebMyListings', tab: 'Listings' }
      : { label: 'Saved places', icon: 'home', web: 'WebSavedListings', tab: 'Saved' },
    host ? { label: 'Inquiries', icon: 'inbox', web: 'WebHostInquiries', tab: 'Inquiries', badge: inquiries }
      : { label: 'Applications', icon: 'inbox', web: 'WebApplications', tab: 'Messages', screen: 'MyApartments' },
    { label: 'Notifications', icon: 'bell', web: 'WebNotifications', root: 'Notifications', badge: notifications },
    { label: 'NYC boroughs', icon: 'map', web: 'WebCityAreas', root: 'CityAreas' },
  ];
  const secondary: Destination[] = [
    { label: 'Plans', icon: 'credit-card', web: host ? 'WebHostPricing' : 'WebPricing', root: 'Plans' },
    { label: 'Invite friends', icon: 'gift', web: 'WebInviteFriends', tab: 'Profile', screen: 'InviteFriends' },
    { label: 'Settings', icon: 'settings', web: 'WebSettings', tab: 'Profile', screen: 'ProfileMain' },
    help,
  ];
  const allTabs: (Destination & { key: string })[] = host ? [
    { key: 'Discover', label: 'Dashboard', web: 'WebHostDashboard', tab: 'Dashboard' },
    { key: 'Roommates', label: 'Roommates', web: 'WebHostBrowseRenters', tab: 'Roommates' },
    { key: 'Groups', label: 'Groups', web: 'WebHostInviteGroups', tab: 'Groups' },
    { key: 'Messages', label: 'Messages', web: 'WebMessages', tab: 'Messages', screen: 'MessagesList' },
  ] : [
    { key: 'Discover', label: 'Places', web: 'WebExplore', tab: 'Discover' },
    { key: 'Roommates', label: 'Roommates', web: 'WebRoommates', tab: 'Roommates' },
    { key: 'Groups', label: 'Groups', web: 'WebGroups', tab: 'Groups' },
    { key: 'Messages', label: 'Messages', web: 'WebMessages', tab: 'Messages', screen: 'MessagesList' },
  ];
  const allowed = host ? [] : renterTabsFor(user?.profileData?.apartment_search_type, user?.profileData?.listing_type_preference);
  const tabs = allTabs.map((t, index) => ({ ...t, index })).filter((t) => host ? navKeyEnabled(t.web) : allowed.includes(t.key));

  const own = ownNameParts(user);
  const name = [own.first, own.last].filter(Boolean).join(' ') || (host ? 'Host' : 'Renter');
  const avatar = pickAvatar(user?.profilePicture, user?.photos || user?.profileData?.photos || []);
  const openPi = () => web || host ? navigate('WebAIAssistant') : navigate('Main', { screen: 'Pi' });

  const row = (d: Destination) => (
    <Pressable key={d.label} onPress={() => go(d)} accessibilityRole="link" accessibilityLabel={d.label} style={s.row} testID={'batch4-sidebar-' + d.web}>
      {d.icon ? <SidebarFeatherIcon name={d.icon} size={22} /> : null}
      <Text style={[s.rowText, { flex: 1 }]} numberOfLines={1}>{d.label}</Text>
      {d.badge ? <View style={s.badge}><Text style={s.badgeText}>{d.badge > 99 ? '99+' : String(d.badge)}</Text></View> : null}
    </Pressable>
  );

  const account = (isDrawer: boolean) => (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingVertical: 14 }} testID={isDrawer ? 'batch4-drawer' : 'batch4-sidebar'}>
      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: 8, paddingTop: 4, paddingBottom: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Image source={logo} style={s.logo} resizeMode="contain" accessibilityLabel="Rhome" />
          {isDrawer ? <Pressable onPress={() => setDrawer(false)} accessibilityRole="button" accessibilityLabel="Close menu" style={s.close}><SidebarFeatherIcon name="x" size={22} /></Pressable> : null}
        </View>
        <Pressable onPress={() => go({ label: 'Profile', web: 'WebProfile', tab: 'Profile', screen: 'ProfileMain' })} accessibilityRole="link" accessibilityLabel="View profile" style={s.profile}>
          {avatar ? <PrivateRNImage source={{ uri: avatar }} style={s.avatar} /> : <View style={[s.avatar, { backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' }]}><Text style={[display, { fontSize: 16, color: '#111111', fontWeight: '800' }]}>{safeInitials(name)}</Text></View>}
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[display, { fontSize: 15, color: '#111111' }]} numberOfLines={1}>{name}</Text>
            <Text style={[semi, { fontSize: 14, color: '#C62F28' }]}>View profile</Text>
          </View>
        </Pressable>
        {primary.map(row)}
        <View style={{ height: 1, backgroundColor: line, marginVertical: 10, marginHorizontal: 4 }} />
        {secondary.map(row)}
      </ScrollView>
      <View style={{ borderTopWidth: 1, borderTopColor: line, paddingTop: 10, gap: 6, paddingBottom: isDrawer && !web ? insets.bottom : 0 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={host ? 'Switch to renting' : 'Switch to hosting'} style={s.switch} onPress={() => {
          setDrawer(false);
          const target = host ? 'renter' : 'host';
          if (!host && !actions.canSwitchMode) { void actions.becomeHost(); return; }
          if (web) { void actions.switchTo(target); return; }
          void actions.switchTo(target).then(() => navigate('Main', { screen: target === 'host' ? 'Dashboard' : 'Discover' }));
        }}>
          <SidebarFeatherIcon name="repeat" size={18} />
          <Text style={[semi, { fontSize: 15, color: '#111111' }]}>{host ? 'Switch to renting' : 'Switch to hosting'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Sign out" style={s.row} onPress={() => { setDrawer(false); void actions.signOut(); }}>
          <SidebarFeatherIcon name="log-out" size={22} />
          <Text style={[s.rowText, { color: '#C62F28' }]}>Sign out</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <Batch4ShellContext.Provider value={true}>
      <View style={{ flex: 1, minHeight: 0, flexDirection: desktop ? 'row' : 'column', backgroundColor: '#F2F3F5' }} testID="batch4-shell">
        {desktop ? <View style={s.rail}>{account(false)}</View> : customMobileHeader ? null : (
          <View style={{ backgroundColor: '#FFFFFF', paddingTop: web ? 0 : insets.top }}>
            <View style={s.mobileHeader}>
              <Pressable onPress={() => setDrawer(true)} accessibilityRole="button" accessibilityLabel="Open account menu" style={{ minHeight: 44, justifyContent: 'center' }} testID="batch4-logo">
                <Image source={logo} style={s.logo} resizeMode="contain" accessibilityLabel="Rhome" />
              </Pressable>
              <SharedPiPill onPress={openPi} label="Open Pi" />
            </View>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
          {desktop ? (
            <View style={s.desktopHeader}>
              <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="tablist">
                {tabs.map((t) => {
                  const on = screen === 'media' && t.key === 'Messages';
                  return (
                    <Pressable key={t.key} onPress={() => go(t)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label} style={[s.desktopTab, on ? { backgroundColor: '#FFF1EF' } : null]}>
                      <Text style={[semi, { fontSize: 15, color: on ? '#111111' : '#4A4F55' }]}>{t.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <SharedPiPill onPress={openPi} label="Ask Pi" />
            </View>
          ) : null}
          <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
          {!desktop && (screen === 'pi' || screen === 'media') ? (
            <PiGlassTabs active={screen === 'media' ? 'Messages' : undefined} host={host} tabs={tabs} unreadMessages={unreadMessages} go={go} />
          ) : null}
          
        </View>
        {!desktop ? (
          <Modal visible={drawer} transparent animationType="fade" onRequestClose={() => setDrawer(false)}>
            <View style={{ flex: 1, flexDirection: 'row', backgroundColor: 'rgba(17,17,17,0.44)' }}>
              <View style={{ width: width <= 320 ? Math.min(280, width - 40) : Math.min(312, width - 44), backgroundColor: '#FFFFFF', paddingTop: web ? 0 : insets.top }}>{account(true)}</View>
              <Pressable style={{ flex: 1 }} onPress={() => setDrawer(false)} accessibilityRole="button" accessibilityLabel="Close menu" />
            </View>
          </Modal>
        ) : null}
      </View>
    </Batch4ShellContext.Provider>
  );
}

const s = StyleSheet.create({
  logo: { height: 26, width: 26 * 960 / 308 },
  rail: { width: 264, flexShrink: 0, backgroundColor: '#FFFFFF', borderRightWidth: 1, borderRightColor: line },
  mobileHeader: { height: 60, paddingHorizontal: 16, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  desktopHeader: { height: 64, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: line, paddingHorizontal: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  desktopTab: { height: 40, paddingHorizontal: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  piPill: { height: 36, paddingHorizontal: 14, borderRadius: 999, backgroundColor: '#FF5A4A', flexDirection: 'row', alignItems: 'center', gap: 6 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 8, marginBottom: 6 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 46, paddingHorizontal: 10, borderRadius: 12 },
  rowText: { ...semi, fontSize: 15, color: '#111111' },
  badge: { minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 999, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...semi, fontSize: 14, fontWeight: '700', color: '#111111' },
  switch: { height: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1.5, borderColor: '#111111', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#FFFFFF' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  bottom: { marginTop: 10, marginHorizontal: 12, marginBottom: 12, height: 64, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.9)', borderWidth: 1, borderColor: line, flexDirection: 'row', alignItems: 'center', ...(web ? { boxShadow: '0 6px 20px rgba(17,17,17,0.08)' } as any : { shadowColor: '#111111', shadowOpacity: 0.08, shadowRadius: 20, shadowOffset: { width: 0, height: 6 }, elevation: 4 }) },
});
