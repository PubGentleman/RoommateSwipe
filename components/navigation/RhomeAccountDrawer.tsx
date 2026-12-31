/**
 * RhomeAccountDrawer / RhomeSidebarPanel — the ONE shared account sidebar & drawer for renters and hosts
 * (Designer SIDEBAR-SPEC, redesign-sweep-1231/batch-1, Dec 31 2026).
 *
 * - Desktop web (>= 1024px): RhomeSidebarPanel, a fixed 264px left rail (replaces the old SidebarPanelBody contents).
 * - Mobile web (< 1024px), native iOS and Android: RhomeAccountDrawer, a left sheet 312px wide (280px at <= 320px),
 *   opened by the coral Rhome logo. Replaces LogoAccountDrawer, HostLogoDrawer and NativeAccountDrawer.
 *
 * Structure, spacing, icons, colors and type are identical for both roles; only role labels and routes differ.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, Pressable, StyleSheet, Platform, ScrollView, Modal, Image, Animated, Easing,
  useWindowDimensions, AccessibilityInfo,
} from 'react-native';
import SidebarFeatherIcon, { type SidebarIconName } from './SidebarFeatherIcon';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useModeActions } from '../../hooks/useModeActions';
import { pickAvatar } from '../../utils/avatar';
import { ownNameParts, safeInitials } from '../../utils/displayName';
import { hasRole, persistRoleSwitch, type SwitchRole } from '../../services/roleSwitchService';
import { resolveAppRole } from '../../utils/roleAccess';
import { getUnreadCount } from '../../services/notificationService';
import { countApartmentUpdates, subscribeApartmentUpdates } from '../../services/apartmentUpdatesService';
import { loadHostWeek } from '../../services/sidebarService';
import { hasRenterQuickProfile } from '../../utils/batch1Helpers';
import { HostToRenterQuickSetupModal } from '../roleSwitch/HostToRenterQuickSetupModal';

type FeatherName = SidebarIconName;

// assets/images/editorial/nyc-roommates-living-room.jpg (marker: lets the vitest image-require transform handle the PNG below)
const coralLogo = require('../../assets/web/rhome-logo-onlight-coral-FF5A4A.png');
const LOGO_ASPECT = 960 / 308;

export const RHOME_SIDEBAR_RAIL_WIDTH = 264;
export const RHOME_SIDEBAR_DESKTOP_BREAKPOINT = 1024;

const T = {
  surface: '#FFFFFF',
  ink: '#111111',
  ink2: '#4A4F55',
  coral: '#FF5A4A',
  link: '#C62F28',
  tint: '#FFF1EF',
  line: 'rgba(17,17,17,0.08)',
  scrim: 'rgba(17,17,17,0.44)',
  hover: 'rgba(17,17,17,0.04)',
};

const isWeb = Platform.OS === 'web';
let createPortal: ((children: React.ReactNode, container: Element) => React.ReactPortal) | null = null;
if (isWeb) { try { createPortal = require('react-dom').createPortal; } catch { createPortal = null; } }
const INTER = isWeb ? 'Inter, system-ui, sans-serif' : undefined;
const INTER_600 = isWeb ? INTER : 'Inter-SemiBold';
const INTER_700 = isWeb ? INTER : 'Inter-Bold';
const DISPLAY_700 = isWeb ? "'Plus Jakarta Sans', Inter, sans-serif" : 'PlusJakartaSans-Bold';

type Surface = 'web' | 'native';

interface RowDef {
  key: string;
  label: string;
  icon: FeatherName;
  route: string;
  params?: any;
  badge?: number;
  badgeNoun?: string;
}

/** Role-specific destinations. Web routes are web-stack names; native routes go through the root stack / Main tabs. */
export function sidebarRows(role: SwitchRole, surface: Surface): { primary: RowDef[]; secondary: RowDef[] } {
  const web = surface === 'web';
  const host = role === 'host';
  const primary: RowDef[] = [
    host
      ? { key: 'listings', label: 'My listings', icon: 'home', route: web ? 'WebMyListings' : 'Listings' }
      : { key: 'saved', label: 'Saved places', icon: 'home', route: web ? 'WebSavedListings' : 'Saved' },
    host
      ? { key: 'inquiries', label: 'Inquiries', icon: 'inbox', route: web ? 'WebHostInquiries' : 'Inquiries', badgeNoun: 'unread' }
      : { key: 'applications', label: 'My apartments', icon: 'inbox', route: web ? 'WebMyApartments' : 'MyApartments', badgeNoun: 'unread' },
    { key: 'notifications', label: 'Notifications', icon: 'bell', route: web ? 'WebNotifications' : 'Notifications', badgeNoun: 'unread' },
    { key: 'boroughs', label: 'NYC boroughs', icon: 'map', route: web ? 'WebCityAreas' : 'CityAreas' },
  ];
  const secondary: RowDef[] = [
    { key: 'plans', label: 'Plans', icon: 'credit-card', route: web ? (host ? 'WebHostPricing' : 'Plans') : (host ? 'HostPricing' : 'Plans') },
    { key: 'invite', label: 'Invite friends', icon: 'gift', route: web ? 'WebInviteFriends' : 'InviteFriends' },
    { key: 'settings', label: 'Settings', icon: 'settings', route: web ? 'WebSettings' : 'Settings' },
    { key: 'help', label: 'Help', icon: 'help-circle', route: web ? 'WebFAQ' : 'HelpFaq' },
  ];
  return { primary, secondary };
}

const ACTIVE_ALIASES: Record<string, string[]> = {
  saved: ['WebSavedListings', 'Saved'],
  listings: ['WebMyListings', 'Listings', 'MyListings'],
  applications: ['WebMyApartments', 'MyApartments'],
  inquiries: ['WebHostInquiries', 'Inquiries'],
  notifications: ['WebNotifications', 'Notifications'],
  boroughs: ['WebCityAreas', 'CityAreas'],
  plans: ['WebPricing', 'WebHostPricing', 'Plans', 'HostPricing'],
  invite: ['WebInviteFriends', 'InviteFriends'],
  settings: ['WebSettings', 'Settings'],
  help: ['WebFAQ', 'HelpFaq', 'SupportChat'],
  profile: ['WebProfile', 'Profile', 'ProfileMain'],
};

function useSurface(): Surface {
  return isWeb ? 'web' : 'native';
}

/** Current route name, including a nested tab/stack screen when present. */
function useCurrentNames(activeKey?: string): string[] {
  const route = useRoute<any>();
  const names: string[] = [];
  if (activeKey) names.push(activeKey);
  if (route?.name) names.push(route.name);
  const nested = route?.params?.screen;
  if (typeof nested === 'string') names.push(nested);
  return names;
}

function useSidebarData(role: SwitchRole) {
  const auth: any = useAuth();
  const user = auth?.user;
  const [notif, setNotif] = useState(0);
  const [inquiries, setInquiries] = useState(0);
  const [apartmentData, setApartmentData] = useState<{ userId: string; count: number }>({ userId: '', count: 0 });
  const apartmentLoad = useRef(0);
  const notifLoad = useRef(0);
  const load = useCallback(() => {
    if (!user?.id) return;
    const nn = ++notifLoad.current;
    getUnreadCount(user.id).then((n) => { if (nn === notifLoad.current) setNotif(n || 0); }).catch(() => {});
    if (role === 'host') {
      loadHostWeek(user).then((d) => setInquiries(d?.newApplications || 0)).catch(() => {});
    } else {
      const an = ++apartmentLoad.current;
      const userId = user.id;
      countApartmentUpdates(userId)
        .then((count) => { if (an === apartmentLoad.current) setApartmentData({ userId, count }); })
        .catch(() => { if (an === apartmentLoad.current) setApartmentData({ userId, count: 0 }); });
    }
  }, [user?.id, role]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => subscribeApartmentUpdates(load), [load]);
  const apartments = role !== 'host' && apartmentData.userId === user?.id ? apartmentData.count : 0;
  return { notif, inquiries, apartments };
}

function navigateRow(navigation: any, surface: Surface, role: SwitchRole, row: RowDef) {
  if (surface === 'web') {
    navigation.navigate(row.route as any, row.params);
    return;
  }
  // Native: root-stack screens are reached directly; tab screens and Profile-stack screens go through Main.
  if (row.route === 'HelpFaq' || row.route === 'CityAreas' || row.route === 'Notifications') {
    navigation.navigate(row.route as any);
    return;
  }
  if (row.route === 'Saved') {
    navigation.navigate('Main' as any, { screen: 'Saved' } as any);
    return;
  }
  if (row.route === 'Listings' || row.route === 'Inquiries') {
    navigation.navigate('Main' as any, { screen: row.route } as any);
    return;
  }
  if (row.route === 'MyApartments') {
    navigation.navigate('Main' as any, { screen: 'Messages', params: { screen: 'MyApartments' } } as any);
    return;
  }
  // Profile stack screens: Settings, Plans, HostPricing, InviteFriends.
  navigation.navigate('Main' as any, { screen: 'Profile', params: { screen: row.route } } as any);
}

function openProfile(navigation: any, surface: Surface) {
  if (surface === 'web') navigation.navigate('WebProfile' as any);
  else navigation.navigate('Main' as any, { screen: 'Profile', params: { screen: 'ProfileMain' } } as any);
}

// ---------------------------------------------------------------------------------------------------------------
// Role switch transition overlay (module store so it survives the drawer closing / the screen changing).
// ---------------------------------------------------------------------------------------------------------------
type OverlayState = { visible: boolean; target: SwitchRole };
let overlayState: OverlayState = { visible: false, target: 'host' };
const overlayListeners = new Set<(s: OverlayState) => void>();
function setOverlay(next: OverlayState) {
  overlayState = next;
  overlayListeners.forEach((l) => l(next));
}

// Batch 1 (Designer ruling, Dec 31 2026): a host switching to renting without a renter profile gets the
// 2-step quick setup instead of the full renter onboarding. The request lives in a module store so the
// modal survives the drawer closing; only the primary RoleSwitchOverlayHost in App renders it.
type QuickSetupRequest = {
  userId: string;
  surface: Surface;
  navigation: any;
  applyLocal: () => Promise<void>;
} | null;
let quickSetupRequest: QuickSetupRequest = null;
const quickSetupListeners = new Set<(r: QuickSetupRequest) => void>();
function setQuickSetupRequest(next: QuickSetupRequest) {
  quickSetupRequest = next;
  quickSetupListeners.forEach((l) => l(next));
}

function HostToRenterQuickSetupHost() {
  const [req, setReq] = useState<QuickSetupRequest>(quickSetupRequest);
  useEffect(() => {
    const l = (n: QuickSetupRequest) => setReq(n);
    quickSetupListeners.add(l);
    return () => { quickSetupListeners.delete(l); };
  }, []);
  if (!req) return null;
  return (
    <HostToRenterQuickSetupModal
      visible
      userId={req.userId}
      onClose={() => setQuickSetupRequest(null)}
      onCompleted={async () => {
        // The modal already saved the renter profile and set the renter role on the server.
        // Persist active_mode the same way the sidebar switch does; only then change the role locally and land on Places.
        await persistRoleSwitch(req.userId, 'renter');
        await req.applyLocal();
        setQuickSetupRequest(null);
        try {
          if (req.surface === 'web') req.navigation.navigate('WebDiscover' as any);
          else req.navigation.navigate('Main' as any, { screen: 'Discover' } as any);
        } catch { /* no-op */ }
      }}
    />
  );
}

export function RoleSwitchOverlayHost({ primary = false }: { primary?: boolean }) {
  const [s, setS] = useState(overlayState);
  const spin = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const l = (n: OverlayState) => setS(n);
    overlayListeners.add(l);
    return () => { overlayListeners.delete(l); };
  }, []);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { if (alive) setReduced(!!v); }).catch(() => {});
    if (isWeb && typeof window !== 'undefined' && window.matchMedia) {
      setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
    return () => { alive = false; };
  }, [s.visible]);
  useEffect(() => {
    if (!s.visible) return;
    if (reduced) {
      fade.setValue(0);
      Animated.timing(fade, { toValue: 1, duration: 150, useNativeDriver: !isWeb }).start();
      return;
    }
    spin.setValue(0);
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 800, easing: Easing.linear, useNativeDriver: !isWeb }));
    loop.start();
    return () => loop.stop();
  }, [s.visible, reduced, spin, fade]);
  if (!s.visible) return primary ? <HostToRenterQuickSetupHost /> : null;
  const hosting = s.target === 'host';
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const node = (
    <View
      style={ov.screen}
      testID="role-switch-overlay"
      accessibilityRole={'alert' as any}
      accessibilityLiveRegion="polite"
      {...(isWeb ? ({ role: 'status', 'aria-live': 'polite' } as any) : {})}
    >
      <Animated.View style={[ov.inner, { opacity: fade }]}>
        <Image source={coralLogo} style={{ height: 34, width: Math.round(34 * LOGO_ASPECT) }} resizeMode="contain" accessibilityLabel="Rhome" />
        <Animated.View style={[ov.ring, reduced ? null : { transform: [{ rotate }] }]} />
        <Text style={ov.title} accessibilityRole="header">{hosting ? 'Switching to hosting…' : 'Switching to renting…'}</Text>
        <Text style={ov.sub}>{hosting ? 'Taking you to your Host Dashboard.' : 'Taking you to Places in NYC.'}</Text>
      </Animated.View>
    </View>
  );
  if (isWeb && createPortal && typeof document !== 'undefined' && document.body) return createPortal(node, document.body) as any;
  return node;
}

// ---------------------------------------------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------------------------------------------
function webFocusProps(focused: boolean) {
  return isWeb && focused ? ({ outlineStyle: 'solid', outlineWidth: 3, outlineColor: T.ink, outlineOffset: 2 } as any) : null;
}

function useFocusVisible() {
  const [focused, setFocused] = useState(false);
  const keyboard = useRef(false);
  useEffect(() => {
    if (!isWeb || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Tab') keyboard.current = true; };
    const onPointer = () => { keyboard.current = false; };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('pointerdown', onPointer, true);
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('pointerdown', onPointer, true); };
  }, []);
  return {
    focused,
    handlers: {
      onFocus: () => { if (!isWeb || keyboard.current) setFocused(true); },
      onBlur: () => setFocused(false),
    },
  };
}

function NavRow({ row, active, onPress }: { row: RowDef; active: boolean; onPress: () => void }) {
  const [hover, setHover] = useState(false);
  const fv = useFocusVisible();
  const badge = row.badge && row.badge > 0 ? row.badge : 0;
  const badgeCap = row.key === 'applications' ? 9 : 99;
  const badgeText = badge > badgeCap ? String(badgeCap) + '+' : String(badge);
  const a11y = badge ? `${row.label}, ${badgeText} ${row.badgeNoun || 'unread'}` : row.label;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={a11y}
      accessibilityState={{ selected: active }}
      testID={'sidebar-row-' + row.key}
      {...(isWeb ? ({
        onMouseEnter: () => setHover(true),
        onMouseLeave: () => setHover(false),
        ...(active ? { 'aria-current': 'page' } : {}),
      } as any) : {})}
      {...(fv.handlers as any)}
      style={[
        st.row,
        active ? { backgroundColor: T.tint } : hover ? { backgroundColor: T.hover } : null,
        webFocusProps(fv.focused),
      ]}
    >
      <SidebarFeatherIcon name={row.icon} size={22} />
      <Text style={st.rowLabel} numberOfLines={1}>{row.label}</Text>
      {badge ? (
        <View style={[st.badge, row.key === 'applications' && { backgroundColor: '#FF5A4A' }]} testID={'sidebar-badge-' + row.key} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text style={[st.badgeText, row.key === 'applications' && { color: '#111111' }]}>{badgeText}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function Avatar({ uri, initials }: { uri: string | null; initials: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [uri]);
  if (uri && !failed) {
    return <Image source={{ uri }} onError={() => setFailed(true)} style={st.avatar} resizeMode="cover" />;
  }
  return (
    <View style={[st.avatar, st.avatarFallback]}>
      <Text style={st.avatarInitials}>{initials}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Shared inner column
// ---------------------------------------------------------------------------------------------------------------
export function RhomeSidebarContent({
  variant,
  activeKey,
  onClose,
  onNavigateAway,
}: {
  variant: 'rail' | 'drawer';
  activeKey?: string;
  onClose?: () => void;
  onNavigateAway?: () => void;
}) {
  const navigation = useNavigation<any>();
  const surface = useSurface();
  const insets = useSafeAreaInsets();
  const auth: any = useAuth();
  const user = auth?.user;
  const { signOut, updateUser } = { ...useModeActions(), updateUser: auth?.updateUser } as any;
  const appRole = resolveAppRole(user);
  const role: SwitchRole = appRole === 'renter' ? 'renter' : 'host';
  const names = useCurrentNames(activeKey);
  const { notif, inquiries, apartments } = useSidebarData(role);
  const switching = useRef(false);
  const closeFocus = useFocusVisible();
  const profileFocus = useFocusVisible();
  const switchFocus = useFocusVisible();
  const signOutFocus = useFocusVisible();

  const own = ownNameParts(user);
  const name = [own.first, own.last].filter(Boolean).join(' ') || (role === 'host' ? 'Host' : 'Renter');
  const initials = safeInitials(name);
  const photos: any[] = user?.photos || user?.profileData?.photos || [];
  const avatar = pickAvatar(user?.profilePicture, photos);

  const rows = useMemo(() => {
    const r = sidebarRows(role, surface);
    r.primary = r.primary.map((row) => ({
      ...row,
      badge: row.key === 'notifications' ? notif : row.key === 'inquiries' ? inquiries : row.key === 'applications' ? apartments : 0,
    }));
    return r;
  }, [role, surface, notif, inquiries, apartments]);

  const isActive = (key: string) => (ACTIVE_ALIASES[key] || []).some((n) => names.includes(n));

  const go = (fn: () => void) => {
    onNavigateAway?.();
    try { fn(); } catch { /* no-op */ }
  };

  const land = (target: SwitchRole) => {
    if (surface === 'web') {
      navigation.navigate((target === 'host' ? 'WebHostDashboard' : 'WebDiscover') as any);
    } else {
      navigation.navigate('Main' as any, { screen: target === 'host' ? 'Dashboard' : 'Discover' } as any);
    }
  };

  const openOnboarding = (target: SwitchRole) => {
    if (surface === 'web') {
      // Host role selection is step 1 of WebHostOnboarding; renter onboarding starts at the renter intent screen.
      navigation.navigate((target === 'host' ? 'WebHostOnboarding' : 'WebPlaceSeekerOnboarding') as any);
    } else if (target === 'host') {
      navigation.navigate('Main' as any, { screen: 'Profile', params: { screen: 'HostTypeSelect' } } as any);
    } else {
      navigation.navigate('Main' as any, { screen: 'Profile', params: { screen: 'SearchIntent' } } as any);
    }
  };

  const onSwitch = async () => {
    if (switching.current) return;
    const target: SwitchRole = role === 'host' ? 'renter' : 'host';
    if (!user?.id) return;
    if (role === 'host' && target === 'renter') {
      let profile: any = null;
      let loaded = false;
      try {
        // Loaded on demand: a static import pulls errorLogger -> Sentry -> real react-native into web test suites.
        const { getMyProfile } = await import('../../services/profileService');
        const me = await getMyProfile(user.id);
        profile = me?.profile ?? null;
        loaded = true;
      } catch { loaded = false; }
      if (loaded && !hasRenterQuickProfile(profile)) {
        go(() => setQuickSetupRequest({
          userId: user.id,
          surface,
          navigation,
          applyLocal: async () => {
            try {
              if (updateUser) await updateUser({ activeMode: 'renter', ...(user.role === 'renter' || user.role === 'host' ? { role: 'renter' } : {}) });
            } catch { /* local state falls back to the stored mode on reload */ }
          },
        }));
        return;
      }
    }
    if (!hasRole(user, target)) {
      go(() => openOnboarding(target));
      return;
    }
    switching.current = true;
    onNavigateAway?.();
    const started = Date.now();
    setOverlay({ visible: true, target });
    try {
      await persistRoleSwitch(user.id, target);
    } catch (e: any) {
      setOverlay({ visible: false, target });
      switching.current = false;
      const msg = e?.message || 'Could not switch. Please try again.';
      if (isWeb && typeof window !== 'undefined' && typeof window.alert === 'function') window.alert(msg);
      return;
    }
    // Server confirmed: only now change the role locally.
    try {
      if (updateUser) await updateUser({ activeMode: target, ...(user.role === 'renter' || user.role === 'host' ? { role: target } : {}) });
    } catch { /* local state falls back to the stored mode on reload */ }
    const elapsed = Date.now() - started;
    const wait = Math.max(0, Math.min(600 - elapsed, 520 - elapsed));
    await new Promise((r) => setTimeout(r, Math.max(wait, 0)));
    try { land(target); } catch { /* no-op */ }
    const left = Math.max(0, Math.min(600 - (Date.now() - started), 120));
    setTimeout(() => { setOverlay({ visible: false, target }); switching.current = false; }, left);
  };

  const topPad = variant === 'drawer' && !isWeb ? insets.top : 0;
  const bottomPad = variant === 'drawer' && !isWeb ? insets.bottom : 0;

  return (
    <View
      style={[st.column, { paddingTop: topPad }]}
      testID={variant === 'rail' ? 'sidebar-panel' : 'rhome-account-drawer'}
      accessibilityLabel="Account navigation"
      {...(variant === 'drawer' ? (isWeb ? ({ role: 'dialog', 'aria-modal': true, 'aria-label': 'Account navigation' } as any) : { accessibilityViewIsModal: true }) : (isWeb ? ({ role: 'navigation' } as any) : {}))}
    >
      <View style={st.brand}>
        <Image source={coralLogo} style={{ height: 26, width: Math.round(26 * LOGO_ASPECT) }} resizeMode="contain" accessibilityLabel="Rhome" />
        {variant === 'drawer' ? (
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close menu"
            testID="logo-drawer-close"
            {...(closeFocus.handlers as any)}
            style={[st.close, webFocusProps(closeFocus.focused)]}
          >
            <SidebarFeatherIcon name="x" size={22} />
          </Pressable>
        ) : null}
      </View>

      <Pressable
        onPress={() => go(() => openProfile(navigation, surface))}
        accessibilityRole="link"
        accessibilityLabel={`${name}, View profile`}
        testID="sidebar-profile-header"
        {...(profileFocus.handlers as any)}
        style={[st.profile, webFocusProps(profileFocus.focused)]}
      >
        <Avatar uri={avatar} initials={initials} />
        <View style={{ flex: 1, minWidth: 0 as any }}>
          <Text style={st.profileName} numberOfLines={1}>{name}</Text>
          <Text style={st.profileLink}>View profile</Text>
        </View>
      </Pressable>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={st.scroll} showsVerticalScrollIndicator={false}>
        {rows.primary.map((row) => (
          <NavRow key={row.key} row={row} active={isActive(row.key)} onPress={() => go(() => navigateRow(navigation, surface, role, row))} />
        ))}
        <View style={st.divider} {...(isWeb ? ({ role: 'separator' } as any) : {})} />
        {rows.secondary.map((row) => (
          <NavRow key={row.key} row={row} active={isActive(row.key)} onPress={() => go(() => navigateRow(navigation, surface, role, row))} />
        ))}
      </ScrollView>

      <View style={[st.footer, { paddingBottom: 16 + bottomPad }]}>
        <Pressable
          onPress={() => { void onSwitch(); }}
          accessibilityRole="button"
          accessibilityLabel={role === 'host' ? 'Switch to renting' : 'Switch to hosting'}
          testID="sidebar-role-switch"
          {...(switchFocus.handlers as any)}
          style={[st.switchBtn, webFocusProps(switchFocus.focused)]}
        >
          <SidebarFeatherIcon name="repeat" size={22} />
          <Text style={st.switchText}>{role === 'host' ? 'Switch to renting' : 'Switch to hosting'}</Text>
        </Pressable>
        <Pressable
          onPress={() => go(() => { void signOut(); })}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          testID="sidebar-sign-out"
          {...(signOutFocus.handlers as any)}
          style={[st.signOut, webFocusProps(signOutFocus.focused)]}
        >
          <SidebarFeatherIcon name="log-out" size={22} />
          <Text style={st.signOutText}>Sign out</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Desktop rail content (>= 1024px web). */
export function RhomeSidebarPanel(props: { activeKey?: string; onNavigateAway?: () => void }) {
  return <RhomeSidebarContent variant="rail" activeKey={props.activeKey} onNavigateAway={props.onNavigateAway} />;
}

/** Left sheet drawer for mobile web, iOS and Android. */
export function RhomeAccountDrawer({ open, onClose }: { open: boolean; onClose: () => void; useWebRoutes?: boolean }) {
  const { width } = useWindowDimensions();
  const slide = useRef(new Animated.Value(0)).current;
  const [reduced, setReduced] = useState(false);
  const narrow = width <= 320;
  const sheetWidth = narrow ? Math.min(280, width - 40) : Math.min(312, width - 44);
  const restoreFocus = useRef<any>(null);

  useEffect(() => {
    if (isWeb && typeof window !== 'undefined' && window.matchMedia) setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    slide.setValue(reduced ? 1 : 0);
    Animated.timing(slide, { toValue: 1, duration: reduced ? 0 : 220, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: !isWeb }).start();
  }, [open, reduced, slide]);

  useEffect(() => {
    if (!open || !isWeb || typeof document === 'undefined') return;
    restoreFocus.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusables = () => {
      const root = document.querySelector('[data-testid="rhome-account-drawer"]');
      if (!root) return [] as HTMLElement[];
      return Array.from(root.querySelectorAll<HTMLElement>('[tabindex="0"],button,a[href],[role="button"],[role="link"]'))
        .filter((el) => el.tabIndex >= 0 || el.getAttribute('role'));
    };
    const t = setTimeout(() => {
      const root = document.querySelector('[data-testid="rhome-account-drawer"]');
      const close = root?.querySelector<HTMLElement>('[data-testid="logo-drawer-close"]');
      (close || focusables()[0])?.focus?.();
    }, 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'Tab') return;
      const list = focusables();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey && (active === first || !list.includes(active as HTMLElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (active === last || !list.includes(active as HTMLElement))) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey, true);
    // Background content is hidden from assistive tech while the drawer is open.
    const rootEl = document.getElementById('root');
    rootEl?.setAttribute('aria-hidden', 'true');
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
      rootEl?.removeAttribute('aria-hidden');
      const logo = document.querySelector<HTMLElement>('[data-testid="top-bar-logo-button"],[data-testid="host-top-bar-logo"]');
      (logo || restoreFocus.current)?.focus?.();
    };
  }, [open, onClose]);

  const translateX = slide.interpolate({ inputRange: [0, 1], outputRange: [-sheetWidth, 0] });

  return (
    <Modal visible={open} transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={onClose}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <Animated.View style={[st.sheet, { width: sheetWidth, transform: [{ translateX }] }, reduced ? { opacity: slide } : null]}>
          <RhomeSidebarContent variant="drawer" onClose={onClose} onNavigateAway={onClose} />
        </Animated.View>
        <Pressable style={st.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" testID="logo-drawer-scrim" />
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  column: { flex: 1, backgroundColor: T.surface },
  brand: { minHeight: 60, paddingTop: 16, paddingRight: 16, paddingBottom: 12, paddingLeft: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 10, paddingHorizontal: 16, paddingBottom: 14, marginHorizontal: 8, marginBottom: 4, borderRadius: 14 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarFallback: { backgroundColor: T.coral, alignItems: 'center', justifyContent: 'center' },
  avatarInitials: { color: T.ink, fontFamily: DISPLAY_700, fontWeight: '800', fontSize: 16 },
  profileName: { fontFamily: DISPLAY_700, fontWeight: '700', fontSize: 16, lineHeight: 20, color: T.ink },
  profileLink: { fontFamily: INTER_600, fontWeight: '600', fontSize: 14, lineHeight: 18, color: T.link, marginTop: 2 },
  scroll: { paddingTop: 4, paddingHorizontal: 12, paddingBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 48, paddingHorizontal: 12, borderRadius: 12, marginTop: 2 },
  rowLabel: { flex: 1, minWidth: 0 as any, fontFamily: INTER_600, fontWeight: '600', fontSize: 16, color: T.ink },
  badge: { minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 999, backgroundColor: T.coral, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: INTER_700, fontWeight: '700', fontSize: 14, lineHeight: 16, color: T.ink },
  divider: { height: 1, backgroundColor: T.line, marginVertical: 12, marginHorizontal: 4 },
  footer: { borderTopWidth: 1, borderTopColor: T.line, paddingTop: 12, paddingHorizontal: 16, paddingBottom: 16, backgroundColor: T.surface },
  switchBtn: { width: '100%', height: 48, borderRadius: 12, borderWidth: 1.5, borderColor: T.ink, backgroundColor: T.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 14 },
  switchText: { fontFamily: INTER_600, fontWeight: '600', fontSize: 16, color: T.ink },
  signOut: { width: '100%', height: 48, marginTop: 6, borderRadius: 12, backgroundColor: 'transparent', flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 12 },
  signOutText: { fontFamily: INTER_600, fontWeight: '600', fontSize: 16, color: T.link },
  sheet: {
    height: '100%', backgroundColor: T.surface,
    ...(isWeb ? ({ boxShadow: '12px 0 36px rgba(17,17,17,0.18)' } as any) : { elevation: 16 }),
  },
  scrim: { flex: 1, backgroundColor: T.scrim },
});

const ov = StyleSheet.create({
  screen: {
    ...(isWeb ? ({ position: 'fixed' } as any) : StyleSheet.absoluteFillObject),
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: T.surface, zIndex: 10000, alignItems: 'center', justifyContent: 'center',
  },
  inner: { alignItems: 'center', gap: 20, padding: 32 },
  ring: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: T.tint, borderTopColor: T.coral },
  title: { fontFamily: DISPLAY_700, fontWeight: '800', fontSize: 22, color: T.ink, textAlign: 'center' },
  sub: { fontFamily: INTER, fontSize: 15, color: T.ink2, textAlign: 'center', maxWidth: 260 },
});
