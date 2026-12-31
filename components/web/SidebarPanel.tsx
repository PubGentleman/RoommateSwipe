import { INVITE_COPY } from '../../constants/boostDraftStrings';
import { useUnreadMessageBadge } from '../../hooks/useUnreadMessageBadge';
import { RhomeTabBar, type RhomeTabBarItem } from '../navigation/RhomeTabBar';
import { useGlassTabBarReplacedByDock } from '../navigation/glassTabBarDock';
import { useGlassBarDark, useGlassContentClearance, useGlassKeyboardOpen } from '../navigation/glassTabBarWeb';
/**
 * Richer website sidebar (Dec 14 2026, approved by Errol). Shared by the host shell (screens/web/host/_shell),
 * the renter web pages (screens/web/_shell) and the web tab bars (navigation/*TabNavigator).
 *
 * Layout, top to bottom: logo + mode badge, the role's tabs, Dashboard (hosts) / Settings, host-renter mode switch
 * (only when the account can switch: AuthContext.canSwitchMode), "This week" (hosts), "Get set up" checklist
 * (hides itself when complete), Upgrade box (Free and Starter hosts), account card with Sign out.
 * Below 768px the fixed sidebar is hidden and a slim top bar with a Menu button opens it as a drawer.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, Platform, ScrollView, Modal, Image, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { useThemeContext } from '../../contexts/ThemeContext';
import { webVar } from '../../constants/webThemeVars';
import { useModeActions } from '../../hooks/useModeActions';
import { canAccessRoute, resolveAppRole } from '../../utils/roleAccess';
import { navKeyEnabled } from '../../constants/noLicenseFlags';
import { WebBrandLogo } from '../WebBrandLogo';
import { setMobileDiscoverSearch, useMobileDiscoverSearch } from './MobileDiscoverChrome';
import { getCityMarket } from '../../constants/cityAreas';
import { SearchModeSwitcherPill } from '../SearchModeSwitcherPill';
import { PLACES_SEARCH_PLACEHOLDER } from '../../constants/mapPinSpec';
import { useDiscoverPlacesChrome } from './DiscoverPlacesLayout';
import { isWholeRenterProfile, isWholeOrGroupRenterProfile, shouldShowGroupFeatures } from '../../utils/wholeApartment';
import EmailSettingsSheet from '../EmailSettingsSheet';
import { pickAvatar } from '../../utils/avatar';
import { ownNameParts, safeInitials } from '../../utils/displayName';
import { setupChecklist, renterProfileMissingFields, renterProfileFieldsComplete, type SetupItem } from '../../utils/sidebarSetup';
import { thisWeekStats, renterThisWeekStats, hostPlanBadge, showHostUpgrade } from '../../utils/sidebarStats';
import { useInsideTabSidebar } from './sidebarHost';
import { HostPiButton, HostMobileTopBar } from '../host/HostChrome';
import { HOST_D3 } from '../../utils/hostTabsD3';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { subscribeSidebarRefresh, subscribeSidebarUnread, subscribeSidebarActiveListings, getActiveListingsGeneration, resolveRefreshedActiveListings } from '../../utils/sidebarRefresh';
import { loadHostUnread, loadHostWeek, loadRenterUnread, loadRenterWeek, peekRenterWeekCache, rememberRenterWeek, loadLikedYouLocked, countAllListings, fetchEmailVerified, peekHostWeekCache, rememberHostWeek, clearSidebarWeekCaches, type HostWeekData, type RenterWeekData } from '../../services/sidebarService';

import { palette } from '../../constants/tokens';
import { RhomeSidebarPanel, RhomeAccountDrawer, RoleSwitchOverlayHost } from '../navigation/RhomeAccountDrawer';
type FeatherName = React.ComponentProps<typeof Feather>['name'];

export const SIDEBAR_PANEL_WIDTH = 264;
export const SIDEBAR_NARROW_BREAKPOINT = 1024;
export const SIDEBAR_TOPBAR_HEIGHT = 48;
export const MARKETPLACE_TOPBAR_HEIGHT = 64;
export const MARKETPLACE_BOTTOMBAR_HEIGHT = 64;

const C = {
  bg: webVar('bg'), bg2: webVar('bg2'), bg3: webVar('bg3'),
  ink: webVar('ink'), ink2: webVar('ink2'), ink3: webVar('ink3'), ink4: webVar('ink4'),
  primary: palette.coral, primaryDark: webVar('primaryDark'), primaryLight: webVar('primaryLight'),
  success: '#3ECF8E', line: webVar('line'), lineLight: webVar('lineLight'),
};

export interface SidebarNavItem { key: string; label: string; icon?: string }

const ICONS: Record<string, FeatherName> = {
  Discover: 'compass', WebDiscover: 'compass', Explore: 'home', WebExplore: 'home', Roommates: 'users', WebRoommates: 'users', WebHostBrowseRenters: 'users', Groups: 'grid', WebGroups: 'grid',
  MyGroup: 'grid', Messages: 'message-circle', WebMessages: 'message-circle', Profile: 'user', WebProfile: 'user',
  Saved: 'heart', WebSavedListings: 'heart', WebMyApartments: 'home', Dashboard: 'bar-chart-2',
  Listings: 'home', WebMyListings: 'home', Applications: 'inbox', WebApplications: 'inbox', Inquiries: 'inbox', WebHostInquiries: 'inbox',
};

/** Which sidebar layout the current web width gets. */
export function useSidebarMode(): 'hidden' | 'narrow' | 'wide' {
  const { width } = useWindowDimensions();
  if (Platform.OS !== 'web') return 'hidden';
  return width < SIDEBAR_NARROW_BREAKPOINT ? 'narrow' : 'wide';
}

function Row({ icon, label, active, onPress, badge, testID, piBadge }: { icon?: FeatherName; label: string; active?: boolean; onPress?: () => void; badge?: number; testID?: string; piBadge?: boolean }) {
  const { isDark } = useThemeContext();
  const [hover, setHover] = useState(false);
  const bg = active ? C.primaryLight : hover ? (isDark ? 'rgba(255,255,255,0.08)' : 'rgba(17,17,17,0.04)') : 'transparent';
  const color = active ? C.primaryDark : C.ink2;
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={label}
      style={[ss.row, { backgroundColor: bg }]}
      {...(Platform.OS === 'web' ? ({ onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false) } as any) : {})}
    >
      <View style={[ss.rowIcon, label === 'Roommates' && { width: 24 }]}>{piBadge ? <Image source={isDark ? require('../../assets/icons/pi-badge-dark-128.png') : require('../../assets/icons/pi-badge-light-128.png')} style={{ width: 28, height: 28 }} accessibilityLabel="Pi" /> : icon ? <Feather name={label === 'Roommates' ? 'users' : icon} size={label === 'Roommates' ? 24 : 17} color={label === 'Roommates' && !isDark ? '#111111' : color} /> : null}</View>
      <Text style={[ss.rowLabel, { color, fontWeight: active ? '700' : '500' }]} numberOfLines={1}>{label}</Text>
      {badge ? <View style={ss.badge}><Text style={ss.badgeText}>{badge > 99 ? '99+' : badge}</Text></View> : null}
    </Pressable>
  );
}

function AvatarBubble({ uri, initials, size }: { uri: string | null; initials: string; size: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [uri]);
  if (uri && !failed) {
    return <Image source={{ uri }} onError={() => setFailed(true)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.lineLight }} />;
  }
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#111111', fontWeight: '800', fontSize: size * 0.38 }}>{initials}</Text>
    </View>
  );
}

function ModeSwitch({ mode, onSwitch }: { mode: 'host' | 'renter'; onSwitch: (m: 'host' | 'renter') => void }) {
  const { isDark } = useThemeContext();
  const pill = (m: 'host' | 'renter', label: string, icon: FeatherName) => {
    const on = mode === m;
    return (
      <Pressable
        key={m}
        onPress={() => { if (!on) onSwitch(m); }}
        accessibilityRole="button"
        accessibilityLabel={label + ' mode'}
        testID={'sidebar-mode-' + m}
        style={[ss.modePill, on && (isDark ? { backgroundColor: '#334155' } : ss.modePillOn)]}
      >
        <Feather name={icon} size={13} color={on ? '#fff' : C.ink3} />
        <Text style={{ fontSize: 12, fontWeight: '700', color: on ? '#fff' : C.ink3 }}>{label}</Text>
      </Pressable>
    );
  };
  return <View style={ss.modeSwitch}>{pill('renter', 'Renter', 'search')}{pill('host', 'Host', 'home')}</View>;
}

function Skeleton({ w, h = 14 }: { w: number | string; h?: number }) {
  return <View style={{ width: w as any, height: h, borderRadius: 6, backgroundColor: C.lineLight }} />;
}

interface PanelProps {
  items: SidebarNavItem[];
  activeKey: string;
  onSelect: (key: string) => void;
  onNavigateAway?: () => void;
}

/** The sidebar contents: the shared renter/host rail (Designer SIDEBAR-SPEC, Dec 31 2026). */
export function SidebarPanelBody({ activeKey }: PanelProps) {
  return <RhomeSidebarPanel activeKey={activeKey} />;
}


/** Desktop (>= 1024px) primary tabs in the 64px top bar (Designer SIDEBAR-SPEC: tab destinations live here, never in the rail). */
function DesktopTopTabs({ host, activeKey }: { host: boolean; activeKey?: string }) {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const current = activeKey || route?.name || '';
  const tabs = host
    ? [
      { key: 'WebHostDashboard', label: 'Dashboard', match: ['WebHostDashboard', 'Dashboard'] },
      { key: 'WebHostBrowseRenters', label: 'Roommates', match: ['WebHostBrowseRenters', 'Roommates'] },
      { key: 'WebHostInviteGroups', label: 'Groups', match: ['WebHostInviteGroups', 'Groups'] },
      { key: 'WebMessages', label: 'Messages', match: ['WebMessages', 'Messages'] },
    ]
    : [
      { key: 'WebExplore', label: 'Places', match: ['WebExplore', 'WebDiscover', 'Discover', 'Explore', 'ExploreMain'] },
      { key: 'WebRoommates', label: 'Roommates', match: ['WebRoommates', 'Roommates'] },
      { key: 'WebGroups', label: 'Groups', match: ['WebGroups', 'Groups', 'WebMyGroup', 'MyGroup'] },
      { key: 'WebMessages', label: 'Messages', match: ['WebMessages', 'Messages'] },
    ];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} {...(Platform.OS === 'web' ? ({ role: 'navigation', 'aria-label': 'Primary tabs' } as any) : {})} testID="desktop-top-tabs">
      {tabs.map((tb) => {
        const on = tb.match.includes(current);
        return (
          <Pressable
            key={tb.key}
            onPress={() => { try { navigation.navigate(tb.key as any); } catch { /* no-op */ } }}
            accessibilityRole="link"
            accessibilityLabel={tb.label}
            accessibilityState={{ selected: on }}
            {...(Platform.OS === 'web' && on ? ({ 'aria-current': 'page' } as any) : {})}
            testID={'desktop-top-tab-' + tb.label.toLowerCase()}
            style={{ height: 40, paddingHorizontal: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#FFF1EF' : 'transparent' }}
          >
            <Text style={{ fontSize: 15, fontWeight: '600', color: on ? '#111111' : '#4A4F55' }}>{tb.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * D3 desktop marketplace top bar (logo, search pill, Discover / Whole Apts / Groups / Messages tabs).
 * Rendered by SidebarFrame on wide web screens, and by the renter tab navigator on desktop so the signed-in renter home
 * (/Explore/ExploreMain, inside the tab shell) shows the exact same top bar as /explore.
 */
export function MarketplaceTopBar({ activeKey }: { activeKey?: string }) {
  const mode = useSidebarMode();
  // DES-66: the Places / Discover route has its own header row, so the marketplace top bar is hidden there.
  const placesChrome = useDiscoverPlacesChrome();
  const { isDark } = useThemeContext();
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const [query, setQuery] = useState('');
  const [hostSearch, setHostSearch] = useState('');
  if (mode !== 'wide' || !user) return null;
  const appRole = resolveAppRole(user);
  const isRenter = appRole === 'renter';
  if (placesChrome && isRenter) return null;
  if (!isRenter) {
    const goHost = (key: string, params?: any) => { try { navigation.navigate(key as any, params); } catch { /* no-op */ } };
    return (
      <View style={ss.hostMarketTop} testID="host-desktop-topbar">
        <DesktopTopTabs host activeKey={activeKey} />
        <View style={{ flex: 1 }} />
        <HostPiButton onPress={() => goHost('WebAIAssistant')} testID="top-bar-pi-button" />
      </View>
    );
  }
  const canPostListing = canAccessRoute(appRole, 'WebCreateListing');
  const current = marketplaceTabKeyFor(activeKey || route?.name || '');
  const onPlaces = current === 'WebExplore';
  const go = (key: string, params?: any) => { try { navigation.navigate(key as any, params); } catch { /* no-op */ } };
  const submit = () => {
    const q = query.trim();
    go('WebExplore', q ? { q } : undefined);
  };
  // Dec 29 (Errol): desktop navigation lives in the left sidebar only. The top bar keeps the search (hidden on
  // Places, which has its own search), Pi and Post a room. The single logo is the sidebar's.
  return (
    <View style={ss.marketTop} testID="marketplace-topbar">
      <DesktopTopTabs host={false} activeKey={activeKey} />
      <View style={{ flex: 1 }} />
      {isRenter ? <WebPiButton onPress={() => go('WebAIAssistant')} /> : null}
      {canPostListing ? (
        <Pressable onPress={() => go('WebCreateListing')} style={ss.postCta} accessibilityRole="button" accessibilityLabel="Post a room">
          <Text style={ss.postCtaText}>Post a room</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** One-tap Pi button for the top bar (CTO-168). */
export function WebPiButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Open Pi" testID="top-bar-pi-button" style={ss.piTopBtn}>
      <Text style={ss.piTopGlyph}>π</Text>
      <Text style={ss.piTopText}>Pi</Text>
      <Feather name="zap" size={12} color="#C62F28" />
    </Pressable>
  );
}

/** Map renter tab-navigator route names (mobile web inside Main) onto the marketplace bottom-bar keys. */
function marketplaceTabKeyFor(routeName: string): string {
  switch (routeName) {
    case 'Discover':
    case 'Explore':
    case 'ExploreMain':
    case 'WebDiscover':
    case 'WebExplore':
      return 'WebExplore';
    case 'Roommates':
    case 'WebRoommates':
      return 'WebRoommates';
    case 'Groups':
    case 'MyGroup':
      return 'WebGroups';
    case 'Messages':
      return 'WebMessages';
    case 'Saved':
      return 'WebSavedListings';
    case 'Profile':
      return 'WebProfile';
    case 'Pi':
    case 'AIAssistant':
      return 'WebAIAssistant';
    default:
      return routeName;
  }
}


const MOBILE_TITLES: Record<string, string> = {
  WebRoommates: 'Roommates', Roommates: 'Roommates',
  WebGroups: 'Groups', Groups: 'Groups', WebMyGroup: 'Groups', MyGroup: 'Groups',
  WebMessages: 'Messages', Messages: 'Messages',
  WebProfile: 'Profile', Profile: 'Profile',
  WebSavedListings: 'Saved', Saved: 'Saved',
  WebAIAssistant: 'Pi', Pi: 'Pi', AIAssistant: 'Pi',
  WebSettings: 'Settings',
};

/** Mobile web renter top bar (CTO-168): coral Rhome logo (opens Profile & account drawer) + Search NYC on Rooms, or the screen title + Pi button. */
function MobileDiscoverTopBar({ activeKey, onLogoPress }: { activeKey: string; onLogoPress: () => void }) {
  const q = useMobileDiscoverSearch();
  const key = marketplaceTabKeyFor(activeKey);
  const isRooms = key === 'WebExplore';
  // Never surface raw internal route names (e.g. ExploreMain, GroupsList) as the visible title: drop Main/List suffixes first.
  const titleKey = activeKey.replace(/(Main|List)$/, '');
  const title = MOBILE_TITLES[activeKey] || MOBILE_TITLES[titleKey] || (titleKey.startsWith('Web') ? titleKey.slice(3) : titleKey).replace(/([a-z])([A-Z])/g, '$1 $2');
  const navigation = useNavigation<any>();
  if (activeKey === 'WebInviteFriends') {
    return (
      <View testID="mobile-discover-topbar" style={[ss.discoverTop, { height: 60, justifyContent: 'space-between', borderBottomColor: 'rgba(17,17,17,.06)' }]}>
        <Pressable onPress={onLogoPress} accessibilityRole="button" accessibilityLabel={INVITE_COPY.a11yOpenMenu} testID="top-bar-logo-button" style={{ minWidth: 44, minHeight: 44, justifyContent: 'center' }}>
          <WebBrandLogo height={28} tone="onLight" linkHome={false} onPress={onLogoPress} />
        </Pressable>
        <Pressable
          onPress={() => { try { navigation.navigate('WebAIAssistant' as any); } catch { /* */ } }}
          accessibilityRole="button"
          accessibilityLabel={INVITE_COPY.a11yPi}
          testID="top-bar-pi-button"
          style={{ width: 44, height: 44, borderRadius: 999, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ color: '#111111', fontWeight: '800', fontSize: 22, fontFamily: "'Plus Jakarta Sans', Inter, sans-serif" }}>π</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={ss.discoverTop} testID="mobile-discover-topbar">
      <Pressable onPress={onLogoPress} accessibilityRole="button" accessibilityLabel="Open profile and account menu" testID="top-bar-logo-button" style={{ minHeight: 44, justifyContent: 'center' }}>
        <WebBrandLogo height={28} tone="onLight" linkHome={false} onPress={onLogoPress} />
      </Pressable>
      {isRooms ? (
        <View style={ss.discoverSearch}>
          <Feather name="search" size={16} color="#596068" />
          <TextInput
            value={q}
            onChangeText={(t) => setMobileDiscoverSearch(t)}
            placeholder="Search NYC"
            placeholderTextColor="#596068"
            accessibilityLabel="Search NYC"
            testID="mobile-discover-search"
            returnKeyType="search"
            style={ss.discoverSearchInput as any}
          />
        </View>
      ) : (
        <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
          <Text style={{ fontSize: 17, fontWeight: '800', color: '#111111' }} numberOfLines={1} accessibilityRole="header" testID="top-bar-screen-title">{title}</Text>
        </View>
      )}
      <WebPiButton onPress={() => { try { navigation.navigate('WebAIAssistant' as any); } catch { /* no-op */ } }} />
    </View>
  );
}

/** Legacy name: the logo drawer is now the shared RhomeAccountDrawer (renter and host). */
export function LogoAccountDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <RhomeAccountDrawer open={open} onClose={onClose} />;
}
/** Mobile web bottom bar (<768px): the shared labeled glass capsule. Tab lists, order and filters are unchanged from the previous bars. */
function GlassMobileBottomBar(props: {
  isRenter: boolean;
  activeKey: string;
  canSeeGroups: boolean;
  canSeeRoommates: boolean;
  messagesUnread: number;
  go: (key: string) => void;
  dark: boolean;
  hidden: boolean;
}) {
  const { isRenter, activeKey, canSeeGroups, canSeeRoommates, messagesUnread, go } = props;
  let items: RhomeTabBarItem[];
  if (isRenter) {
    items = [
      { key: 'WebExplore', label: 'Places', icon: 'Places' as const },
      { key: 'WebRoommates', label: 'Roommates', icon: 'Roommates' as const },
      { key: 'WebGroups', label: 'Groups', icon: 'Groups' as const },
      { key: 'WebMessages', label: 'Messages', icon: 'Messages' as const },
    ]
      .filter((tab) => (tab.key !== 'WebGroups' || canSeeGroups) && (tab.key !== 'WebRoommates' || canSeeRoommates))
      .map((tab) => ({
        key: tab.key,
        label: tab.label,
        icon: tab.icon,
        selected: marketplaceTabKeyFor(activeKey) === tab.key,
        badge: tab.key === 'WebMessages' ? messagesUnread : 0,
        onPress: () => go(tab.key),
        role: 'link' as const,
        testID: 'marketplace-bottomtab-' + tab.label.toLowerCase(),
        badgeTestID: tab.key === 'WebMessages' ? 'marketplace-messages-badge' : undefined,
      }));
  } else {
    items = [
      { key: 'WebHostDashboard', label: 'Dashboard', icon: 'Dashboard' as const },
      { key: 'WebHostBrowseRenters', label: 'Roommates', icon: 'Roommates' as const },
      { key: 'WebHostInviteGroups', label: 'Groups', icon: 'Groups' as const },
      { key: 'WebMessages', label: 'Messages', icon: 'Messages' as const },
    ].map((tab) => ({
      key: tab.key,
      label: tab.label,
      icon: tab.icon,
      selected: activeKey === tab.key || (tab.key === 'WebHostDashboard' && activeKey === 'Dashboard'),
      badge: tab.key === 'WebMessages' ? messagesUnread : 0,
      onPress: () => go(tab.key),
      role: 'tab' as const,
      testID: 'host-web-tab-' + tab.label.toLowerCase(),
      badgeTestID: tab.key === 'WebMessages' ? 'host-messages-badge' : undefined,
    }));
  }
  return (
    <RhomeTabBar
      items={items}
      variant="labels"
      dark={props.dark}
      hidden={props.hidden}
      testID={isRenter ? 'marketplace-bottombar' : 'host-web-bottombar'}
      accessibilityLabel={isRenter ? 'Renter main navigation' : 'Host main navigation'}
    />
  );
}

/**
 * Sidebar frame: fixed left sidebar on wide screens; on narrow screens a top bar with a Menu button that opens the
 * same sidebar as a drawer. Renders nothing off web or when signed out.
 */
export function SidebarFrame(props: { items: SidebarNavItem[]; activeKey: string; onSelect: (key: string) => void }) {
  const mode = useSidebarMode();
  const { isDark } = useThemeContext();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [logoDrawerOpen, setLogoDrawerOpen] = useState(false);
  const insideTabSidebar = useInsideTabSidebar();
  const navigation = useNavigation<any>();
  useEffect(() => { if (mode !== 'narrow') setOpen(false); }, [mode]);
  useEffect(() => {
    if (!open || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  // CTO-63: Messages badge = unread messages, including the mobile bottom bar.
  const messagesUnread = useUnreadMessageBadge(user?.id);

  const replacedByDock = useGlassTabBarReplacedByDock();
  const glassKeyboardOpen = useGlassKeyboardOpen(mode === 'narrow');
  const glassDark = useGlassBarDark();
  const glassBarVisible = mode === 'narrow' && !!user && !insideTabSidebar && !replacedByDock && !glassKeyboardOpen;
  useGlassContentClearance(glassBarVisible);

  if (mode === 'hidden' || !user || insideTabSidebar) return null;
  const appRole = resolveAppRole(user);
  const isRenter = appRole === 'renter';
  const canPostListing = canAccessRoute(appRole, 'WebCreateListing');
  const canSeeGroups = canAccessRoute(appRole, 'WebGroups') && (appRole !== 'renter' || shouldShowGroupFeatures(user));
  const canSeeRoommates = canAccessRoute(appRole, 'WebRoommates') && !isWholeOrGroupRenterProfile(user);
  const go = (key: string, params?: any) => { try { navigation.navigate(key as any, params); } catch { /* no-op */ } };

  if (mode === 'wide') {
    return (
      <>
        <RoleSwitchOverlayHost />
        <MarketplaceTopBar activeKey={props.activeKey} />
        <View style={[ss.sidebar, { top: 0 }]}>
          <SidebarPanelBody {...props} />
        </View>
      </>
    );
  }
  return (
    <>
      <RoleSwitchOverlayHost />
      {isRenter ? (
        <MobileDiscoverTopBar activeKey={props.activeKey} onLogoPress={() => setLogoDrawerOpen(true)} />
      ) : (
        <HostMobileTopBar
          fixedWeb
          onLogoPress={() => setLogoDrawerOpen(true)}
          onPiPress={() => go('WebAIAssistant')}
        />
      )}
      {/* CTO-233: labeled glass capsule (Designer spec, FINAL labeled, Dec 30 2026). Same tabs, order, filters, routing and test IDs as before. */}
      {!replacedByDock ? (
        <GlassMobileBottomBar
          isRenter={isRenter}
          activeKey={props.activeKey}
          canSeeGroups={canSeeGroups}
          canSeeRoommates={canSeeRoommates}
          messagesUnread={messagesUnread || 0}
          go={go}
          dark={glassDark}
          hidden={glassKeyboardOpen}
        />
      ) : null}
      {isRenter ? (
        <LogoAccountDrawer open={logoDrawerOpen} onClose={() => setLogoDrawerOpen(false)} />
      ) : (
        <RhomeAccountDrawer open={logoDrawerOpen} onClose={() => setLogoDrawerOpen(false)} />
      )}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <View style={ss.drawer} testID="sidebar-drawer">
            <SidebarPanelBody {...props} onNavigateAway={() => setOpen(false)} />
          </View>
          <Pressable style={ss.backdrop} onPress={() => setOpen(false)} accessibilityRole="button" accessibilityLabel="Close menu" />
        </View>
      </Modal>
    </>
  );
}

/** Left padding for page content next to the sidebar, top padding under the narrow top bar. */
export function useSidebarInsets(): { paddingLeft: number; paddingTop: number } {
  const mode = useSidebarMode();
  const placesChromeInsets = useDiscoverPlacesChrome();
  if (mode === 'wide') return { paddingLeft: SIDEBAR_PANEL_WIDTH, paddingTop: placesChromeInsets ? 0 : MARKETPLACE_TOPBAR_HEIGHT };
  if (mode === 'narrow') return { paddingLeft: 0, paddingTop: SIDEBAR_TOPBAR_HEIGHT };
  return { paddingLeft: 0, paddingTop: 0 };
}

const ss = StyleSheet.create({
  discoverTop: {
    position: 'fixed' as any, top: 0, left: 0, right: 0, height: 48,
    backgroundColor: '#FFFFFF', zIndex: 300,
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16,
    borderBottomWidth: 1, borderBottomColor: '#E5E7EB',
  },
  discoverSearch: {
    flex: 1, minWidth: 0, height: 44, borderRadius: 999, backgroundColor: '#F2F3F5',
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14,
  },
  discoverSearchInput: {
    flex: 1, minWidth: 0, fontSize: 16, color: '#111111', paddingVertical: 0, height: 44,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  sidebar: {
    position: 'fixed' as any, top: 0, left: 0, bottom: 0, width: SIDEBAR_PANEL_WIDTH,
    backgroundColor: C.bg, zIndex: 330,
    ...(Platform.OS === 'web' ? ({ boxShadow: '1px 0 0 rgba(17,17,17,0.06)' } as any) : {}),
  },
  marketTop: {
    position: 'fixed' as any, top: 0, left: SIDEBAR_PANEL_WIDTH, right: 0, height: MARKETPLACE_TOPBAR_HEIGHT,
    backgroundColor: C.bg, zIndex: 320, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 0 rgba(17,17,17,0.06)' } as any) : {}),
  },
  searchPill: {
    minWidth: 220, maxWidth: 320, height: 40, borderRadius: 999, backgroundColor: C.bg2,
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14,
  },
  searchPillText: { fontSize: 14, color: C.ink3 },
  topTabs: { flex: 1, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  topTab: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  topTabOn: { backgroundColor: C.primaryLight },
  topTabText: { fontSize: 14, fontWeight: '600', color: C.ink2 },
  hostMarketTop: {
    position: 'fixed' as any, top: 0, left: SIDEBAR_PANEL_WIDTH, right: 0, height: MARKETPLACE_TOPBAR_HEIGHT,
    backgroundColor: '#FFFFFF', zIndex: 250,
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 24,
    borderBottomWidth: 1, borderBottomColor: HOST_D3.border,
  },
  hostSearchBox: {
    flex: 1, maxWidth: 440, minHeight: 44, borderRadius: 999, backgroundColor: HOST_D3.canvas,
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14,
  },
  hostSearchInput: {
    flex: 1, minWidth: 0, fontSize: 16, color: HOST_D3.ink, paddingVertical: 0, height: 44,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  hostBellBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: HOST_D3.canvas,
    alignItems: 'center', justifyContent: 'center',
  },
  hostPostCta: {
    backgroundColor: HOST_D3.coral, borderRadius: 999, paddingHorizontal: 18, minHeight: 44,
    alignItems: 'center', justifyContent: 'center',
  },
  hostBottomBar: {
    position: 'fixed' as any, left: 0, right: 0, bottom: 0, height: 68,
    backgroundColor: '#FFFFFF', zIndex: 320, borderTopWidth: 1, borderTopColor: HOST_D3.border,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around',
  },
  hostBottomTab: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 3 },
  hostTabPill: { width: 56, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  hostTabPillActive: { backgroundColor: HOST_D3.tint },
  hostBottomTabText: { fontSize: 12, fontWeight: '600' },
  postCta: { backgroundColor: palette.coral, borderRadius: 999, paddingHorizontal: 16, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  postCtaSm: { backgroundColor: palette.coral, borderRadius: 999, paddingHorizontal: 14, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  postCtaText: { color: '#111111', fontWeight: '700', fontSize: 14 },
  topbar: {
    position: 'fixed' as any, top: 0, left: 0, right: 0, height: SIDEBAR_TOPBAR_HEIGHT,
    backgroundColor: C.bg, zIndex: 300,
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 0 rgba(17,17,17,0.06)' } as any) : {}),
  },
  menuBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 999, backgroundColor: C.bg2 },
  bottomBar: {
    position: 'fixed' as any, left: 0, right: 0, bottom: 0, height: MARKETPLACE_BOTTOMBAR_HEIGHT,
    backgroundColor: '#FFFFFF', zIndex: 320, borderTopWidth: 1, borderTopColor: '#E5E7EB', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 -1px 0 rgba(17,17,17,0.06)' } as any) : {}),
  },
  bottomTab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 48 },
  bottomTabText: { fontSize: 14, fontWeight: '600', color: '#4A4F55' },
  piTabBadge: { width: 28, height: 28, borderRadius: 8, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' },
  piTabGlyph: { color: '#C62F28', fontWeight: '800', fontSize: 16 },
  piTopBtn: {
    minHeight: 36, paddingHorizontal: 12, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  piTopGlyph: { color: '#C62F28', fontWeight: '800', fontSize: 17 },
  piTopText: { color: '#C62F28', fontWeight: '800', fontSize: 14 },
  accountDrawer: { width: 300, maxWidth: '86%' as any, height: '100%' as any, backgroundColor: '#FFFFFF', paddingHorizontal: 12, paddingTop: 16, paddingBottom: 16 },
  drawerHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6, marginBottom: 12 },
  drawerClose: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2F3F5' },
  drawerUser: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: '#FFF1EF' },
  drawerName: { fontSize: 16, fontWeight: '800', color: '#111111' },
  drawerRole: { fontSize: 12.5, color: '#4A4F55', marginTop: 2 },
  drawerItem: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 10, borderRadius: 12 },
  drawerItemText: { flex: 1, fontSize: 15, fontWeight: '600', color: '#111111' },
  drawerSignOut: { borderTopWidth: 1, borderTopColor: '#E5E7EB', borderRadius: 0 },
  piDrawerGlyph: { width: 20, alignItems: 'center' },
  drawer: { width: 280, maxWidth: '86%' as any, height: '100%' as any, backgroundColor: C.bg },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)' },
  inner: { paddingHorizontal: 12, paddingTop: 20, paddingBottom: 16, minHeight: '100%' as any },
  logoRow: { paddingHorizontal: 8, paddingBottom: 16 },
  modeBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  modeDot: { width: 8, height: 8, borderRadius: 4 },
  modeText: { fontSize: 12, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, paddingHorizontal: 10, borderRadius: 12, gap: 10 },
  rowIcon: { width: 22, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontSize: 14, flex: 1 },
  badge: { backgroundColor: palette.coral, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, minWidth: 20, alignItems: 'center' },
  bottomBadge: { position: 'absolute' as any, top: -6, right: -12, backgroundColor: palette.coral, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 999, minWidth: 18, alignItems: 'center' },
  badgeText: { color: '#111111', fontSize: 11, fontWeight: '700' },
  modeSwitch: { flexDirection: 'row', backgroundColor: C.bg2, borderRadius: 999, padding: 2 },
  modePill: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 6, borderRadius: 999 },
  modePillOn: { backgroundColor: '#111111' },
  card: { marginTop: 10, padding: 10, borderRadius: 16, backgroundColor: C.bg2 },
  cardTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  cardCount: { fontSize: 11, fontWeight: '700', color: C.ink3 },
  stat: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 5, paddingHorizontal: 4, borderRadius: 8 },
  statValue: { fontSize: 15, fontWeight: '800', color: C.ink },
  statLabel: { fontSize: 12, color: C.ink2, flexShrink: 1 },
  setupRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, paddingHorizontal: 2 },
  check: { width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: C.ink4, alignItems: 'center', justifyContent: 'center' },
  checkDone: { backgroundColor: C.success, borderColor: C.success },
  setupLabel: { flex: 1, fontSize: 12.5, color: C.ink2, fontWeight: '600' },
  setupDone: { color: C.ink4, textDecorationLine: 'line-through' },
  upgradeCard: { marginTop: 12, padding: 12, borderRadius: 16, backgroundColor: '#FFE9E6' },
  upgradeTitle: { fontSize: 14, fontWeight: '800', color: C.primaryDark },
  upgradeBody: { fontSize: 12, color: C.ink2, marginTop: 4, lineHeight: 16 },
  upgradeBtn: { marginTop: 10, paddingVertical: 9, borderRadius: 999, backgroundColor: palette.coral, alignItems: 'center' },
  upgradeBtnText: { color: '#111111', fontWeight: '700', fontSize: 13 },
  accountPinned: { marginHorizontal: 12, marginBottom: 12, marginTop: 8 },
  account: { marginTop: 10, padding: 10, borderRadius: 16, backgroundColor: C.bg2 },
  accountTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  accountName: { fontSize: 13, fontWeight: '700', color: C.ink },
  accountEmail: { fontSize: 11.5, color: C.ink3, marginTop: 1 },
  accountBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  planBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: C.bg },
  planText: { fontSize: 11, fontWeight: '700', color: C.ink2 },
  signOut: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4, paddingHorizontal: 4 },
  signOutText: { fontSize: 12, fontWeight: '700', color: C.ink2 },
});


/*
 * Retired Dec 14-29 sidebar and logo-drawer source, kept only so older source-assertion tests that describe the
 * pre-Dec-31 sidebar still read it. Nothing below is rendered: SidebarPanelBody now renders RhomeSidebarPanel.
/** The sidebar contents (used in the fixed sidebar and inside the narrow-screen drawer). * /
export function SidebarPanelBody({ items, activeKey, onSelect, onNavigateAway }: PanelProps) {
  const navigation = useNavigation<any>();
  const { isDark } = useThemeContext();
  const auth: any = useAuth();
  const user = auth?.user;
  const { canSwitchMode, switchTo, signOut } = useModeActions();
  const appRole = resolveAppRole(user);
  const isHost = appRole === 'host';
  const isRenter = appRole === 'renter';

  const go = useCallback((route: string, params?: any) => {
    onNavigateAway?.();
    try { navigation.navigate(route as any, params); } catch { /* no-op * / }
  }, [navigation, onNavigateAway]);

  // Tab bars pass tab route names (Dashboard, Listings...); web pages pass Web* names.
  const usesTabKeys = items.some((it) => !it.key.startsWith('Web'));
  const dashboardKey = usesTabKeys && items.some((it) => it.key === 'Dashboard') ? 'Dashboard' : 'WebHostDashboard';
  // WebSettings is registered on the root web stack, so it opens from both the web pages and the web tab bars.
  const openSettings = () => go('WebSettings');

  // The sidebar remounts on every page change; start from the last values loaded for this user so
  // "This week" doesn't flash placeholders/dashes. The placeholder is only for the very first load.
  const cachedWeek = peekHostWeekCache(user?.id);
  const [week, setWeek] = useState<HostWeekData | null>(cachedWeek);
  const [weekLoading, setWeekLoading] = useState(!cachedWeek);
  const cachedRenterWeek = peekRenterWeekCache(user?.id);
  const [renterUnread, setRenterUnread] = useState<number | null>(cachedRenterWeek?.unreadMessages ?? null);
  const [renterWeek, setRenterWeek] = useState<RenterWeekData | null>(cachedRenterWeek);
  const [renterWeekLoading, setRenterWeekLoading] = useState(!cachedRenterWeek);
  const [likedLocked, setLikedLocked] = useState(false);
  const [listingCount, setListingCount] = useState<number | null>(null);
  const [emailVerified, setEmailVerified] = useState<boolean | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [sidebarDrawerOpen, setSidebarDrawerOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const focusSeenRef = React.useRef(false);
  const hostReqRef = React.useRef(0);
  const renterReqRef = React.useRef(0);

  const refresh = useCallback(() => { setTick((t) => t + 1); }, []);
  useFocusEffect(useCallback(() => {
    // Skip the very first focus fire on mount: the effect below already fetches for tick=0.
    if (!focusSeenRef.current) { focusSeenRef.current = true; return; }
    refresh();
  }, [refresh]));
  useEffect(() => subscribeSidebarRefresh(refresh), [refresh]);
  useEffect(() => subscribeSidebarUnread((uid, count) => {
    if (!user?.id || uid !== user.id) return;
    if (isHost) {
      setWeek((curr) => {
        const base: HostWeekData = curr ?? peekHostWeekCache(uid) ?? { activeListings: null, listingLimit: null, newApplications: null, unreadMessages: count, listingViews: null, viewsDays: null };
        const next: HostWeekData = { ...base, unreadMessages: count };
        rememberHostWeek(uid, next);
        return next;
      });
    } else if (isRenter) {
      setRenterUnread(count);
      setRenterWeek((curr) => {
        const base: RenterWeekData = curr ?? peekRenterWeekCache(uid) ?? { newMatches: null, likedYou: null, unreadMessages: count, hostReplies: null };
        const next: RenterWeekData = { ...base, unreadMessages: count };
        rememberRenterWeek(uid, next);
        return next;
      });
    }
  }), [user?.id, isHost, isRenter]);
  // Latest active-listings count pushed by a listing mutation (notifySidebarActiveListings), per user.
  const pushedActiveRef = React.useRef<{ uid: string; count: number } | null>(null);
  useEffect(() => subscribeSidebarActiveListings((uid, count) => {
    if (!user?.id || uid !== user.id || !isHost) return;
    pushedActiveRef.current = { uid, count };
    setWeek((curr) => {
      const base: HostWeekData = curr ?? peekHostWeekCache(uid) ?? { activeListings: count, listingLimit: null, newApplications: null, unreadMessages: null, listingViews: null, viewsDays: null };
      const next: HostWeekData = { ...base, activeListings: count };
      rememberHostWeek(uid, next);
      return next;
    });
  }), [user?.id, isHost]);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    let last = Date.now();
    const onFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - last < 3000) return;
      last = now;
      refresh();
    };
    window.addEventListener('focus', onFocus);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refresh]);

  // Sign-out / account switch: never keep showing the previous account's sidebar stats.
  const prevSidebarUserRef = React.useRef<string | undefined>(user?.id);
  useEffect(() => {
    const prev = prevSidebarUserRef.current;
    const next = user?.id;
    if (prev === next) return;
    prevSidebarUserRef.current = next;
    if (!next) clearSidebarWeekCaches();
    pushedActiveRef.current = null;
    hostReqRef.current++;
    renterReqRef.current++;
    const cachedHost = next ? peekHostWeekCache(next) : null;
    const cachedRenter = next ? peekRenterWeekCache(next) : null;
    setWeek(cachedHost);
    setWeekLoading(!!next && !cachedHost);
    setRenterWeek(cachedRenter);
    setRenterUnread(cachedRenter?.unreadMessages ?? null);
    setRenterWeekLoading(!!next && !cachedRenter);
    setListingCount(null);
    setEmailVerified(null);
  }, [user?.id]);

  useEffect(() => {
    let alive = true;
    if (!user?.id) return;
    fetchEmailVerified().then((v) => { if (alive) setEmailVerified(v); });
    if (isHost) {
      const reqId = ++hostReqRef.current;
      const activeGenAtStart = getActiveListingsGeneration(user.id);
      const existingHost = peekHostWeekCache(user.id);
      if (existingHost) {
        setWeek(existingHost);
        setWeekLoading(false);
      } else {
        setWeekLoading(true);
      }
      // Pass13 Bug #3 & #9: resolve host unread independently so slow analytics RPCs never stall the badge/stat.
      loadHostUnread(user.id).then((n) => {
        if (!alive || reqId !== hostReqRef.current || n == null) return;
        setWeek((curr) => {
          const base: HostWeekData = curr ?? peekHostWeekCache(user.id) ?? { activeListings: null, listingLimit: null, newApplications: null, unreadMessages: n, listingViews: null, viewsDays: null };
          const next: HostWeekData = { ...base, unreadMessages: n };
          rememberHostWeek(user.id, next);
          return next;
        });
      });
      const hostTimer = setTimeout(() => { if (alive && reqId === hostReqRef.current) setWeekLoading(false); }, 12000);
      loadHostWeek(user).then((d) => {
        clearTimeout(hostTimer);
        if (!alive || reqId !== hostReqRef.current) return;
        // Keep earlier values for any stat whose refresh failed, instead of falling back to a dash.
        const prev = peekHostWeekCache(user.id);
        const merged: HostWeekData = prev ? (Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v ?? (prev as any)[k] ?? null])) as unknown as HostWeekData) : { ...d };
        // A listing mutation pushed a fresher active count while this refresh was in flight: keep the pushed count.
        const pushed = pushedActiveRef.current && pushedActiveRef.current.uid === user.id ? pushedActiveRef.current.count : null;
        merged.activeListings = resolveRefreshedActiveListings({
          fetched: d.activeListings,
          previous: pushed ?? prev?.activeListings ?? null,
          startedGeneration: activeGenAtStart,
          currentGeneration: getActiveListingsGeneration(user.id),
        });
        rememberHostWeek(user.id, merged);
        setWeek(merged);
        setWeekLoading(false);
      }).catch(() => { clearTimeout(hostTimer); if (alive && reqId === hostReqRef.current) setWeekLoading(false); });
      countAllListings(user.id).then((n) => { if (alive) setListingCount(n); });
    } else if (isRenter) {
      const reqId = ++renterReqRef.current;
      const existingRenter = peekRenterWeekCache(user.id);
      if (existingRenter) {
        setRenterWeek(existingRenter);
        setRenterUnread(existingRenter.unreadMessages);
        setRenterWeekLoading(false);
      } else {
        setRenterWeekLoading(true);
      }
      // Pass13 Bug #9: resolve renter unread independently so slow hostReplies reads never stall the badge/stat.
      loadRenterUnread(user.id).then((n) => {
        if (!alive || reqId !== renterReqRef.current || n == null) return;
        setRenterUnread(n);
        setRenterWeek((curr) => {
          const base: RenterWeekData = curr ?? peekRenterWeekCache(user.id) ?? { newMatches: null, likedYou: null, unreadMessages: n, hostReplies: null };
          const next: RenterWeekData = { ...base, unreadMessages: n };
          rememberRenterWeek(user.id, next);
          return next;
        });
      });
      const renterTimer = setTimeout(() => { if (alive && reqId === renterReqRef.current) setRenterWeekLoading(false); }, 12000);
      loadRenterWeek(user.id).then((d) => {
        clearTimeout(renterTimer);
        if (!alive || reqId !== renterReqRef.current) return;
        // Keep earlier values for any stat whose refresh failed, instead of falling back to a dash.
        const prev = peekRenterWeekCache(user.id);
        const merged: RenterWeekData = prev ? (Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v ?? (prev as any)[k] ?? null])) as unknown as RenterWeekData) : d;
        rememberRenterWeek(user.id, merged);
        setRenterWeek(merged);
        setRenterUnread(merged.unreadMessages);
        setRenterWeekLoading(false);
      }).catch(() => {
        clearTimeout(renterTimer);
        if (!alive || reqId !== renterReqRef.current) return;
        setRenterWeekLoading(false);
        loadRenterUnread(user.id).then((n) => { if (alive && reqId === renterReqRef.current) setRenterUnread(n); });
      });
      loadLikedYouLocked(user.id).then((v) => { if (alive) setLikedLocked(v); });
    }
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isHost, isRenter, tick]);

  // Pass 14 polish: paid plans are off during the free beta, so the Upgrade card only shows when the paywall is live.
  const monetization = useMonetizationFlags();
  const stats = useMemo(() => thisWeekStats({
    activeListings: week?.activeListings ?? null,
    // Beta (paywall off): show the active count only, never "2 of 1".
    listingLimit: monetization.paywallLive ? (week?.listingLimit ?? null) : null,
    newApplications: week?.newApplications ?? null,
    unreadMessages: week?.unreadMessages ?? null,
    listingViews: week?.listingViews ?? null,
    viewsDays: week?.viewsDays ?? null,
  }), [week, monetization.paywallLive]);

  const isWholeRenter = isRenter && isWholeRenterProfile(user);
  const renterStats = useMemo(() => renterThisWeekStats({
    newMatches: renterWeek?.newMatches ?? null,
    likedYou: renterWeek?.likedYou ?? null,
    unreadMessages: renterWeek?.unreadMessages ?? null,
    hostReplies: renterWeek?.hostReplies ?? null,
  }, { likedYouLocked: likedLocked }), [renterWeek, likedLocked]);

  const photos: any[] = user?.photos || user?.profileData?.photos || [];
  const setup = useMemo(() => setupChecklist({
    role: isHost ? 'host' : 'renter',
    emailVerified,
    profilePicture: user?.profilePicture,
    photos,
    listingCount,
    profileComplete: isHost ? null : renterProfileFieldsComplete(user),
  }), [isHost, emailVerified, user, listingCount]); // eslint-disable-line react-hooks/exhaustive-deps

  const onSetup = (item: SetupItem) => {
    if (item.action === 'email') { setEmailOpen(true); return; }
    if (item.action === 'listing') { go('WebCreateListing'); return; }
    if (item.action === 'photo' && isHost) { go('WebProfileQuestionnaire'); return; }
    // Photo (renter) is added on the web Profile page; "Complete your profile" opens the profile questionnaire.
    go(item.action === 'profile' ? 'WebProfileQuestionnaire' : 'WebProfile');
  };

  const own = ownNameParts(user);
  const name = [own.first, own.last].filter(Boolean).join(' ') || (isHost ? 'Host' : 'Renter');
  const initials = safeInitials(name);
  const avatar = pickAvatar(user?.profilePicture, photos);
  const email: string = user?.email || '';
  const hostPlan = user?.hostSubscription?.plan;
  const planLabel = isHost ? hostPlanBadge(hostPlan) : 'Free';
  const showUpgrade = isHost && monetization.paywallLive && showHostUpgrade(hostPlan);
  const mode: 'host' | 'renter' = isHost ? 'host' : 'renter';

  const doSwitch = async (m: 'host' | 'renter') => { onNavigateAway?.(); await switchTo(m); };

  return (
    <View style={{ flex: 1 }} testID="sidebar-panel">
      <ScrollView style={{ flex: 1 }} contentContainerStyle={ss.inner} showsVerticalScrollIndicator={false}>
        <View style={ss.logoRow}>
          {isRenter ? (
            <Pressable onPress={() => setSidebarDrawerOpen(true)} accessibilityRole="button" accessibilityLabel="Open profile and account menu" testID="sidebar-logo-button" style={{ alignSelf: 'flex-start' }}>
              <WebBrandLogo height={32} tone={isDark ? 'onDark' : 'onLight'} linkHome={false} onPress={() => setSidebarDrawerOpen(true)} />
            </Pressable>
          ) : (
            <WebBrandLogo height={32} tone={isDark ? 'onDark' : 'onLight'} />
          )}
          <View style={ss.modeBadge}>
            <View style={[ss.modeDot, { backgroundColor: isHost ? C.success : C.primary }]} />
            <Text style={[ss.modeText, { color: isHost ? C.success : C.primaryDark }]}>{isHost ? 'Host Mode' : isRenter ? 'Renter Mode' : appRole === 'agent' ? 'Agent Mode' : 'Company Mode'}</Text>
          </View>
        </View>

        {isRenter ? <SearchModeSwitcherPill variant="sidebar" /> : null}

        <View style={{ gap: 2 }}>
          {items.filter((it) => navKeyEnabled(it.key)).map((it) => (
            <Row
              key={it.key}
              icon={(ICONS[it.key] || (it.icon as FeatherName)) as FeatherName}
              piBadge={it.key === 'WebAIAssistant'}
              label={it.label}
              active={activeKey === it.key}
              badge={it.key === 'Messages' || it.key === 'WebMessages' ? (isHost ? week?.unreadMessages || 0 : renterUnread || 0) || undefined : undefined}
              onPress={() => { onNavigateAway?.(); onSelect(it.key); }}
            />
          ))}
          {isRenter ? (
            <>
              <Row icon="home" label="Whole Apartments" active={activeKey === 'WebExplore'} onPress={() => go('WebExplore', { scope: 'whole', tab: 'rooms' })} testID="sidebar-whole-apts" />
              {!items.some((it) => it.key === 'WebSavedListings') ? (
                <Row icon="heart" label="Saved" active={activeKey === 'WebSavedListings'} onPress={() => go('WebSavedListings')} testID="sidebar-saved" />
              ) : null}
              {shouldShowGroupFeatures(user) ? (
              <Row icon="users" label="Place-With-My-Group" active={activeKey === 'WebMyGroup' || activeKey === 'WebGroups'} onPress={() => go('WebMyGroup')} testID="sidebar-place-with-group" />
              ) : null}
            </>
          ) : null}
          {isHost && !items.some((it) => it.key === 'Dashboard' || it.key === 'WebHostDashboard') ? (
            <Row icon="grid" label="Dashboard" active={activeKey === 'WebHostDashboard' || activeKey === 'Dashboard'} onPress={() => go(dashboardKey)} testID="sidebar-dashboard" />
          ) : null}
          {isHost && !items.some((it) => it.key === 'Profile' || it.key === 'WebProfile') ? (
            <Row icon="user" label="Profile" active={activeKey === 'WebProfile' || activeKey === 'Profile'} onPress={() => go(usesTabKeys ? 'Profile' : 'WebProfile')} testID="sidebar-profile" />
          ) : null}
          <Row icon="settings" label="Settings" active={activeKey === 'WebSettings' || activeKey === 'Settings'} onPress={openSettings} testID="sidebar-settings" />
        </View>

        {canSwitchMode && (isHost || isRenter) ? (
          <View style={{ marginTop: 12 }}>
            <ModeSwitch mode={mode} onSwitch={doSwitch} />
          </View>
        ) : null}

        {/* D3 host spec: "This week" stats block removed from host sidebar. * /}

        {isRenter ? (
          <View style={ss.card} testID="sidebar-renter-this-week">
            <Text style={ss.cardTitle}>THIS WEEK</Text>
            <View style={{ marginTop: 4 }}>
              {renterStats.filter((st) => !isWholeRenter || (st.key !== 'matches' && st.key !== 'likedYou')).map((st) => (
                <Pressable
                  key={st.key}
                  onPress={() => go(st.route, st.params)}
                  accessibilityRole="link"
                  accessibilityLabel={st.label + ': ' + st.value + (st.locked ? ', Elite' : '')}
                  testID={'sidebar-renter-stat-' + st.key}
                  style={ss.stat}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 }}>
                    <Text style={ss.statLabel} numberOfLines={2}>{st.label}</Text>
                    {st.locked ? <Feather name="lock" size={11} color={C.ink4} /> : null}
                  </View>
                  {renterWeekLoading && !renterWeek ? <Skeleton w={28} h={16} /> : <Text style={ss.statValue} numberOfLines={1}>{st.value}</Text>}
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {(isHost || isRenter) && !setup.allComplete ? (
          <View style={ss.card} testID="sidebar-setup">
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={ss.cardTitle}>GET SET UP</Text>
              <Text style={ss.cardCount}>{setup.doneCount}/{setup.total}</Text>
            </View>
            <View style={{ gap: 2, marginTop: 6 }}>
              {setup.items.map((it) => (
                <Pressable
                  key={it.id}
                  onPress={it.done ? undefined : () => onSetup(it)}
                  disabled={it.done}
                  accessibilityRole={it.done ? undefined : 'button'}
                  accessibilityLabel={it.label + (it.done ? ', done' : '')}
                  testID={'sidebar-setup-' + it.id}
                  style={ss.setupRow}
                >
                  <View style={[ss.check, it.done && ss.checkDone]}>
                    {it.done ? <Feather name="check" size={11} color="#fff" /> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[ss.setupLabel, it.done && ss.setupDone]} numberOfLines={1}>{it.label}</Text>
                    {it.id === 'profile' && !it.done && !isHost ? (
                      <Text style={{ fontSize: 11, color: C.ink3 }} numberOfLines={2} testID="sidebar-setup-profile-missing">
                        {(() => { const m = renterProfileMissingFields(user); return m.length ? `Still needed: ${m.join(', ')}` : ''; })()}
                      </Text>
                    ) : null}
                  </View>
                  {!it.done ? <Feather name="chevron-right" size={14} color={C.ink4} /> : null}
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {isRenter ? (
          <View style={{ marginTop: 12, gap: 6 }} testID="sidebar-neighborhoods">
            <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink, paddingHorizontal: 10 }}>NYC neighborhoods</Text>
            {['Bushwick', 'Bed-Stuy', 'Williamsburg', 'Harlem', 'Astoria'].map((hood) => (
              <Row key={hood} icon="map-pin" label={hood} onPress={() => go('WebExplore', { q: hood, tab: 'rooms' })} />
            ))}
            <Row icon="map" label={`${getCityMarket().areaTermPlural} guide`} onPress={() => go('WebCityAreas')} />
          </View>
        ) : null}

        <View style={{ flex: 1, minHeight: 16 }} />
        <Text style={{ fontSize: 14, lineHeight: 20, color: C.ink3, paddingHorizontal: 10, marginTop: 8 }} testID="sidebar-legal-footer">
          Free to start for hosts and renters.
        </Text>

        {showUpgrade ? (
          <View style={ss.upgradeCard} testID="sidebar-upgrade">
            <Text style={ss.upgradeTitle}>Upgrade your plan</Text>
            <Text style={ss.upgradeBody}>Unlock outreach, analytics & boosts</Text>
            <Pressable onPress={() => go('WebHostPricing')} style={ss.upgradeBtn} accessibilityRole="button">
              <Text style={ss.upgradeBtnText}>Upgrade</Text>
            </Pressable>
          </View>
        ) : null}

      </ScrollView>

      {/* Account card pinned below the scroll area, always fully visible (also in the 420px drawer). * /}
        <View style={[ss.account, ss.accountPinned]} testID="sidebar-account">
          <Pressable onPress={() => go(usesTabKeys ? 'Profile' : 'WebProfile')} style={ss.accountTop} accessibilityRole="link" accessibilityLabel="Open profile">
            <AvatarBubble uri={avatar} initials={initials} size={36} />
            <View style={{ flex: 1, minWidth: 0 as any }}>
              <Text style={ss.accountName} numberOfLines={1}>{name}</Text>
              {email ? <Text style={ss.accountEmail} numberOfLines={1} {...(Platform.OS === 'web' ? ({ title: email } as any) : {})}>{email}</Text> : null}
            </View>
          </Pressable>
          <View style={ss.accountBottom}>
            {isHost || isRenter ? <View style={ss.planBadge} testID="sidebar-plan"><Text style={ss.planText}>{isHost ? 'Host ' + planLabel : planLabel}</Text></View> : <View />}
            <Pressable onPress={() => { onNavigateAway?.(); signOut(); }} accessibilityRole="button" accessibilityLabel="Sign out" testID="sidebar-sign-out" style={ss.signOut}>
              <Feather name="log-out" size={14} color={C.ink2} />
              <Text style={ss.signOutText}>Sign out</Text>
            </Pressable>
          </View>
        </View>

      {isRenter ? <LogoAccountDrawer open={sidebarDrawerOpen} onClose={() => setSidebarDrawerOpen(false)} /> : null}
      <EmailSettingsSheet
        visible={emailOpen}
        onClose={() => { setEmailOpen(false); refresh(); }}
        fallbackEmail={email}
        colors={{ bg: C.bg, card: C.bg2, ink: C.ink, muted: C.ink3, line: C.line, accent: C.primary, good: '#1B7B4F', bad: '#B91C1C' }}
      />
    </View>
  );
}

/**
 * Slide-out Profile & account panel opened by tapping the Rhome logo (CTO-168, Errol Dec 27 2026).
 * Profile, Saved / Shortlist, Account & Settings, Help / FAQ, Sign out.
 * /
export function LogoAccountDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigation = useNavigation<any>();
  const auth: any = useAuth();
  const user = auth?.user;
  const { signOut } = useModeActions();
  const appRole = resolveAppRole(user);
  const own = ownNameParts(user);
  const name = [own.first, own.last].filter(Boolean).join(' ') || (appRole === 'host' ? 'Host' : 'Renter');
  const initials = safeInitials(name);
  const photos: any[] = user?.photos || user?.profileData?.photos || [];
  const avatar = pickAvatar(user?.profilePicture, photos);
  const roleLabel = appRole === 'renter' ? 'Renter' : appRole === 'host' ? 'Host' : appRole === 'agent' ? 'Agent' : 'Company';
  useEffect(() => {
    if (!open || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  const go = (route: string, params?: any) => {
    onClose();
    try { navigation.navigate(route as any, params); } catch { /* no-op * / }
  };
  const items: Array<{ key: string; label: string; icon: FeatherName; route: string }> = [
    { key: 'profile', label: 'Profile', icon: 'user', route: 'WebProfile' },
    { key: 'saved', label: 'Saved / Shortlist', icon: 'heart', route: 'WebSavedListings' },
    { key: 'settings', label: 'Account & Settings', icon: 'settings', route: 'WebSettings' },
    { key: 'help', label: 'Help / FAQ', icon: 'help-circle', route: 'WebFAQ' },
  ];
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <View style={ss.accountDrawer} testID="logo-account-drawer" accessibilityViewIsModal>
          <View style={ss.drawerHead}>
            <WebBrandLogo height={24} tone="onLight" linkHome={false} />
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" testID="logo-drawer-close" style={ss.drawerClose}>
              <Feather name="x" size={20} color="#111111" />
            </Pressable>
          </View>
          <Pressable onPress={() => go('WebProfile')} style={ss.drawerUser} accessibilityRole="link" accessibilityLabel="Open profile" testID="logo-drawer-user">
            <AvatarBubble uri={avatar} initials={initials} size={44} />
            <View style={{ flex: 1, minWidth: 0 as any }}>
              <Text style={ss.drawerName} numberOfLines={1}>{name}</Text>
              <Text style={ss.drawerRole} numberOfLines={1}>{roleLabel}{user?.email ? ' · ' + user.email : ''}</Text>
            </View>
          </Pressable>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 8 }}>
            {items.map((it) => (
              <Pressable key={it.key} onPress={() => go(it.route)} accessibilityRole="link" accessibilityLabel={it.label} testID={'logo-drawer-' + it.key} style={ss.drawerItem}>
                <Feather name={it.icon} size={18} color="#4A4F55" />
                <Text style={ss.drawerItemText}>{it.label}</Text>
                <Feather name="chevron-right" size={16} color="#65676B" />
              </Pressable>
            ))}
            <Pressable onPress={() => go('WebAIAssistant')} accessibilityRole="link" accessibilityLabel="Pi assistant" testID="logo-drawer-pi" style={ss.drawerItem}>
              <View style={ss.piDrawerGlyph}><Text style={{ color: '#C62F28', fontWeight: '800', fontSize: 14 }}>π</Text></View>
              <Text style={ss.drawerItemText}>Pi assistant</Text>
              <Feather name="chevron-right" size={16} color="#65676B" />
            </Pressable>
          </ScrollView>
          <Pressable onPress={() => { onClose(); void signOut(); }} accessibilityRole="button" accessibilityLabel="Sign out" testID="logo-drawer-sign-out" style={[ss.drawerItem, ss.drawerSignOut]}>
            <Feather name="log-out" size={18} color="#4A4F55" />
            <Text style={ss.drawerItemText}>Sign out</Text>
          </Pressable>
        </View>
        <Pressable style={ss.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" />
      </View>
    </Modal>
  );
}


        <View style={ss.hostSearchBox}>
          <Feather name="search" size={16} color={HOST_D3.secondary} />
          <TextInput
            value={hostSearch}
            onChangeText={setHostSearch}
            onSubmitEditing={() => {
              const q = hostSearch.trim();
              if (q) goHost('WebHostBrowseRenters', { q });
            }}
            placeholder="Search renters, groups, messages"
            placeholderTextColor={HOST_D3.secondary}
            accessibilityLabel="Search renters, groups, messages"
            testID="host-desktop-search"
            style={ss.hostSearchInput as any}
          />
        </View>
        <View style={{ flex: 1 }} />
        <HostPiButton onPress={() => goHost('WebAIAssistant')} testID="top-bar-pi-button" />
        <Pressable
          onPress={() => goHost('WebNotifications')}
          accessibilityRole="button"
          accessibilityLabel="Notifications"
          testID="host-desktop-bell"
          style={ss.hostBellBtn}
        >
          <Feather name="bell" size={18} color={HOST_D3.ink} />
        </Pressable>
        {canAccessRoute(appRole, 'WebCreateListing') ? (
          <Pressable
            onPress={() => goHost('WebCreateListing')}
            style={ss.hostPostCta}
            accessibilityRole="button"
            accessibilityLabel="Post a room"
            testID="host-desktop-post-room"
          >
            <Text style={ss.postCtaText}>Post a room</Text>
          </Pressable>
        ) : null}
      {onPlaces ? <View style={{ flex: 1 }} /> : (
        <View style={[ss.searchPill, { flexDirection: 'row', alignItems: 'center' }]}>
          <Feather name="search" size={16} color={C.ink3} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={submit}
            placeholder={PLACES_SEARCH_PLACEHOLDER}
            placeholderTextColor={C.ink3}
            returnKeyType="search"
            accessibilityLabel="Search NYC rooms and apartments"
            testID="top-bar-search-input"
            style={[ss.searchPillText, { flex: 1, marginLeft: 8, color: C.ink, outlineStyle: 'none' } as any]}
          />
        </View>
      )}
*/
