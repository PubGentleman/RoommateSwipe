import { useNativeDeckTabBar } from '../components/deck/DeckFit';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Pressable, StyleSheet, Platform, Text, useWindowDimensions } from 'react-native';
import { createBottomTabNavigator, BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Feather } from '../components/VectorIcons';
import { BlurView } from 'expo-blur';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabBarVisibilityProvider, useTabBarVisibility } from '../contexts/TabBarVisibilityContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import { ExploreStackNavigator } from './ExploreStackNavigator';
import { DiscoverScreen } from '../screens/renter/DiscoverScreen';
import { AIAssistantScreen } from '../screens/renter/AIAssistantScreen';
import { EventsStackNavigator } from './EventsStackNavigator';
import { RoommatesStackNavigator } from './RoommatesStackNavigator';
import { GroupsStackNavigator } from './GroupsStackNavigator';
import { MyGroupStackNavigator } from './MyGroupStackNavigator';
import { ApartmentGroupStackNavigator } from './ApartmentGroupStackNavigator';
import { MessagesStackNavigator } from './MessagesStackNavigator';
import { ProfileStackNavigator } from './ProfileStackNavigator';
import { AdminStackNavigator } from './AdminStackNavigator';
import SavedListingsScreen from '../screens/renter/SavedListingsScreen';
import { useTheme } from '../hooks/useTheme';
import { useAuth } from '../contexts/AuthContext';
import { useNotificationContext } from '../contexts/NotificationContext';
import { needsRoommates, isPreformedGroup, isFastLane } from '../utils/renterIntentUtils';
import { RENTER_TABS, RENTER_TAB_LABELS, visibleTabs, renterTabsFor } from '../utils/roleAccess';
import { VerificationBanner } from '../components/VerificationBanner';
import { FeatureErrorBoundary } from '../components/FeatureErrorBoundary';
import { WebNavBar } from '../components/WebNavBar';
import { WebSidebar, SIDEBAR_WIDTH, SIDEBAR_COLLAPSED_WIDTH } from '../components/WebSidebar';
import { MarketplaceTopBar, MARKETPLACE_TOPBAR_HEIGHT } from '../components/web/SidebarPanel';
import { useDiscoverPlacesChrome } from '../components/web/DiscoverPlacesLayout';
import { TabSidebarProvider } from '../components/web/sidebarHost';
import { useIsDesktop, useIsWideDesktop } from '../components/WebLayout';

import { palette } from '../constants/tokens';
import { NativeRenterShellProvider } from '../components/NativeRenterChrome';
import { isChatTabRoute, useChatFocused } from '../utils/chatLayout';
import { DiscoverEmbedProvider } from '../contexts/DiscoverEmbedContext';
export type RenterTabParamList = {
  Pi: undefined;
  Discover: { tab?: 'rooms' | 'explore' | 'roommates'; viewListingId?: string } | undefined;
  Explore: { viewListingId?: string } | undefined;
  Roommates: undefined;
  Groups: undefined;
  MyGroup: undefined;
  Events: undefined;
  Messages: undefined;
  Profile: undefined;
  Saved: undefined;
  Admin: undefined;
};

const Tab = createBottomTabNavigator<RenterTabParamList>();

const TAB_CONFIG: Record<string, { icon: string; label: string }> = {
  Discover: { icon: 'home', label: RENTER_TAB_LABELS.Discover },
  Pi: { icon: 'cpu', label: 'Pi' },
  Explore: { icon: 'search', label: 'Explore' },
  Roommates: { icon: 'users', label: RENTER_TAB_LABELS.Roommates },
  Groups: { icon: 'grid', label: 'Groups' },
  Events: { icon: 'calendar', label: 'Events' },
  Messages: { icon: 'message-circle', label: RENTER_TAB_LABELS.Messages },
  Profile: { icon: 'user', label: 'Profile' },
  Saved: { icon: 'heart', label: 'Saved' },
  MyGroup: { icon: 'users', label: 'My Group' },
  Admin: { icon: 'shield', label: 'Admin' },
};

function CustomTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { theme, isDark } = useTheme();
  const tabStyles = createTabStyles(theme);
  const nudgeStyles = createNudgeStyles(theme);
  const insets = useSafeAreaInsets();
  const onDeckTabLayout = useNativeDeckTabBar('renter', insets.bottom);
  const { unreadMessageCount } = useNotificationContext();
  const visibility = useTabBarVisibility();
  const { user: tabUser } = useAuth();
  const tabOrder = renterTabsFor(tabUser?.profileData?.apartment_search_type, tabUser?.profileData?.listing_type_preference);

  // CTO-159: if the renter switches to solo whole apartment while on Groups, drop them onto Discover (listings).
  const groupsHidden = !tabOrder.includes('Groups');
  const roommatesHidden = !tabOrder.includes('Roommates');
  const focusedTab = state.routes[state.index]?.name;
  const chatFocused = useChatFocused();
  const inChat = chatFocused || isChatTabRoute(state.routes[state.index]);
  useEffect(() => {
    if (roommatesHidden && focusedTab === 'Roommates') {
      try { navigation.navigate('Discover' as any); } catch { /* ignore */ }
    }
    if (groupsHidden && (focusedTab === 'Groups' || focusedTab === 'MyGroup')) {
      try { navigation.navigate('Discover' as any); } catch { /* ignore */ }
    }
  }, [groupsHidden, roommatesHidden, focusedTab, navigation]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: visibility ? visibility.offset.value : 0 }],
  }));

  if (inChat) return null;

  return (
    <Animated.View onLayout={onDeckTabLayout} style={[tabStyles.wrapper, { paddingBottom: insets.bottom }, animatedStyle]}>
      {Platform.OS === 'ios' ? (
        <BlurView intensity={90} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.tabBar }]} />
      )}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: isDark ? 'rgba(26,26,26,0.6)' : 'rgba(242,242,247,0.85)' }]} />
      <View style={tabStyles.container}>
        {visibleTabs(state.routes, tabOrder).map((route) => {
          const index = state.routes.indexOf(route);
          const isFocused = state.index === index;
          const config = TAB_CONFIG[route.name] || { icon: 'circle', label: route.name };
          const color = isFocused ? '#FF5A4A' : '#65676B';
          // Wave 1 D3 P0: active tab icon matches the #C62F28 active label (5.81:1 on white).
          const iconColor = isFocused ? '#C62F28' : '#65676B';
          // CTO-63: the Messages badge is real unread messages, not notifications.
          const messageBadge = route.name === 'Messages' && unreadMessageCount > 0;
          const showBadge = messageBadge;
          const badgeValue = messageBadge ? unreadMessageCount : 0;

          const onPress = () => {
            if (visibility) visibility.offset.value = 0;
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!event.defaultPrevented) {
              if (route.name === 'Messages') {
                navigation.navigate('Messages' as any, { screen: 'MessagesList' } as any);
              } else if (route.name === 'Profile') {
                navigation.navigate('Profile' as any, { screen: 'ProfileMain' } as any);
              } else if (route.name === 'Groups') {
                navigation.navigate('Groups' as any, { screen: 'GroupsList' } as any);
              } else if (route.name === 'Discover' && isFocused) {
                navigation.navigate('Discover' as any);
              } else if (route.name === 'Explore' && isFocused) {
                navigation.navigate('Explore' as any, { screen: 'ExploreMain' } as any);
              } else if (!isFocused) {
                navigation.navigate(route.name);
              }
            }
          };

          return (
            <Pressable key={route.key} onPress={onPress} style={tabStyles.tab}>
              <View>
                {route.name === 'Pi' ? (
                  <View style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#C62F28', fontWeight: '800', fontSize: 15 }}>π</Text>
                  </View>
                ) : (
                <Feather name={config.icon as any} size={route.name === 'Roommates' ? 24 : 22} color={route.name === 'Roommates' ? '#111111' : iconColor} />
                )}
                {showBadge ? (
                  <View style={tabStyles.badge}>
                    <Text style={tabStyles.badgeText}>
                      {badgeValue > 99 ? '99+' : badgeValue}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[tabStyles.label, { color: isFocused ? '#C62F28' : color, fontSize: 14 }]}>{config.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );
}

const createTabStyles = (theme: any) => StyleSheet.create({
  wrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  container: {
    flexDirection: 'row',
    paddingTop: 8,
    paddingBottom: 6,
    paddingHorizontal: 0,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  label: {
    fontSize: 10,
    textAlign: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    backgroundColor: '#FF4757',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: theme.text,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
});

const NUDGE_KEY_PREFIX = '@rhome/type_onboarding_nudge_count_';
const NUDGE_LAST_SHOWN_PREFIX = '@rhome/type_onboarding_nudge_last_';
const MAX_NUDGES = 3;
const NUDGE_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const NUDGE_DELAY_MS = 120000;

let sessionNudgeShown = false;

function TypeOnboardingNudge() {
  const { theme } = useTheme();
  const nudgeStyles = createNudgeStyles(theme);
  const { user } = useAuth();
  const navigation = useNavigation();
  const [visible, setVisible] = useState(false);
  const searchType = user?.profileData?.apartment_search_type;
  const userId = user?.id;
  const nudgeKey = userId ? `${NUDGE_KEY_PREFIX}${userId}` : null;
  const lastShownKey = userId ? `${NUDGE_LAST_SHOWN_PREFIX}${userId}` : null;

  useEffect(() => {
    if (!user || !nudgeKey || !lastShownKey || user.typeOnboardingComplete || !searchType) return;
    if (sessionNudgeShown) return;

    let timer: ReturnType<typeof setTimeout>;

    const check = async () => {
      try {
        const countStr = await AsyncStorage.getItem(nudgeKey);
        const count = countStr ? parseInt(countStr, 10) : 0;
        if (count >= MAX_NUDGES) return;

        const lastStr = await AsyncStorage.getItem(lastShownKey);
        if (lastStr) {
          const elapsed = Date.now() - parseInt(lastStr, 10);
          if (elapsed < NUDGE_COOLDOWN_MS) return;
        }

        timer = setTimeout(() => {
          const navState = (navigation as any).getState?.();
          const currentRoute = navState?.routes?.[navState.index]?.name;
          if (currentRoute === 'Profile') return;
          sessionNudgeShown = true;
          setVisible(true);
        }, NUDGE_DELAY_MS);
      } catch {}
    };

    check();
    return () => { if (timer) clearTimeout(timer); };
  }, [user?.typeOnboardingComplete, searchType, nudgeKey]);

  const incrementNudgeCount = useCallback(async () => {
    if (!nudgeKey) return;
    try {
      const countStr = await AsyncStorage.getItem(nudgeKey);
      const count = countStr ? parseInt(countStr, 10) : 0;
      await AsyncStorage.setItem(nudgeKey, String(count + 1));
    } catch {}
  }, [nudgeKey]);

  const dismiss = useCallback(async () => {
    setVisible(false);
    await incrementNudgeCount();
    if (lastShownKey) {
      try { await AsyncStorage.setItem(lastShownKey, String(Date.now())); } catch {}
    }
  }, [incrementNudgeCount, lastShownKey]);

  const handleSetup = useCallback(async () => {
    setVisible(false);
    await incrementNudgeCount();
    if (lastShownKey) {
      try { await AsyncStorage.setItem(lastShownKey, String(Date.now())); } catch {}
    }
    (navigation as any).navigate('Main', { screen: 'Profile', params: { screen: 'ProfileQuestionnaire' } });
  }, [navigation, incrementNudgeCount, lastShownKey]);

  // Rendered in the tab navigator's own view tree, not in a native Modal. A Modal presented while another Modal
  // (for example the Super Interest alert) is up fails on iOS with "already presenting" and can leave an invisible
  // layer that swallows tab-bar taps. As an overlay it simply appears above the tabs and never fights another Modal.
  if (!visible) return null;
  return (
    <View style={[StyleSheet.absoluteFill, nudgeStyles.overlay, { zIndex: 1000 }]} accessibilityViewIsModal testID="quick-setup-nudge">
        <View style={nudgeStyles.card}>
          <View style={nudgeStyles.iconWrap}>
            <Feather name="zap" size={28} color={palette.coral} />
          </View>
          <Text style={nudgeStyles.title}>
            Quick setup — {searchType === 'with_roommates' ? '2 minutes' : '1 minute'}
          </Text>
          <Text style={nudgeStyles.desc}>
            {searchType === 'with_roommates'
              ? 'Tell us a few things so we can find better matches for you'
              : 'Add a photo and bio to get started'}
          </Text>
          <Pressable style={nudgeStyles.setupBtn} onPress={handleSetup}>
            <Text style={nudgeStyles.setupBtnText}>Set up now</Text>
          </Pressable>
          <Pressable style={nudgeStyles.laterBtn} onPress={dismiss} accessibilityRole="button" accessibilityLabel="Later" testID="quick-setup-later">
            <Text style={nudgeStyles.laterBtnText}>Later</Text>
          </Pressable>
        </View>
    </View>
  );
}

const createNudgeStyles = (theme: any) => StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: theme.card,
    borderRadius: 20,
    padding: 28,
    marginHorizontal: 32,
    width: '85%',
    maxWidth: 340,
    alignItems: 'center',
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255,107,91,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  desc: {
    fontSize: 14,
    color: theme.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24,
  },
  setupBtn: {
    backgroundColor: palette.coral,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 28,
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
  },
  setupBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  laterBtn: {
    paddingVertical: 10,
  },
  laterBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textSecondary,
  },
});

function WebSidebarTab({ state, navigation }: BottomTabBarProps) {
  const { user: sideUser } = useAuth();
  const items = visibleTabs(state.routes, renterTabsFor(sideUser?.profileData?.apartment_search_type, sideUser?.profileData?.listing_type_preference))
    .map((route) => {
      const config = TAB_CONFIG[route.name] || { icon: 'circle', label: route.name };
      return { key: route.name, icon: config.icon, label: config.label };
    });
  const activeKey = state.routes[state.index]?.name || '';

  return (
    <WebSidebar
      items={items}
      activeKey={activeKey}
      onSelect={(key) => {
        if (key === 'Messages') {
          navigation.navigate('Messages' as any, { screen: 'MessagesList' } as any);
        } else if (key === 'Profile') {
          navigation.navigate('Profile' as any, { screen: 'ProfileMain' } as any);
        } else if (key === 'Groups') {
          navigation.navigate('Groups' as any, { screen: 'GroupsList' } as any);
        } else {
          navigation.navigate(key);
        }
      }}
    />
  );
}

const PiTab = () => (
  <FeatureErrorBoundary featureName="Pi"><AIAssistantScreen /></FeatureErrorBoundary>
);
const DiscoverTab = () => (
  <FeatureErrorBoundary featureName="Discover"><DiscoverScreen /></FeatureErrorBoundary>
);
const ExploreTab = () => (
  <FeatureErrorBoundary featureName="Explore"><DiscoverEmbedProvider value={Platform.OS !== 'web'}><ExploreStackNavigator /></DiscoverEmbedProvider></FeatureErrorBoundary>
);
const EventsTab = () => (
  <FeatureErrorBoundary featureName="Events"><EventsStackNavigator /></FeatureErrorBoundary>
);
const RoommatesTab = () => (
  // CTO-168: Roommates is its own bottom tab and keeps the D3 swipe deck (Pass / Save / Connect) on native.
  <FeatureErrorBoundary featureName="Roommates"><DiscoverEmbedProvider value={Platform.OS !== 'web'}><RoommatesStackNavigator /></DiscoverEmbedProvider></FeatureErrorBoundary>
);
const GroupsTab = () => (
  <FeatureErrorBoundary featureName="Groups"><GroupsStackNavigator /></FeatureErrorBoundary>
);
const MyGroupTab = () => (
  <FeatureErrorBoundary featureName="My Group"><MyGroupStackNavigator /></FeatureErrorBoundary>
);
const ApartmentGroupTab = () => (
  <FeatureErrorBoundary featureName="My Group"><ApartmentGroupStackNavigator /></FeatureErrorBoundary>
);
const SavedTab = () => (
  <FeatureErrorBoundary featureName="Saved Listings"><SavedListingsScreen /></FeatureErrorBoundary>
);
const MessagesTab = () => (
  <FeatureErrorBoundary featureName="Messages"><MessagesStackNavigator /></FeatureErrorBoundary>
);
const ProfileTab = () => (
  <FeatureErrorBoundary featureName="Profile"><ProfileStackNavigator /></FeatureErrorBoundary>
);
const AdminTab = () => (
  <FeatureErrorBoundary featureName="Admin"><AdminStackNavigator /></FeatureErrorBoundary>
);

const MemoCustomTabBar = React.memo(CustomTabBar);

export const RenterTabNavigator = () => {
  const { user } = useAuth();
  const placesChrome = useDiscoverPlacesChrome();
  const isDesktop = useIsDesktop();
  const isWideDesktop = useIsWideDesktop();
  const { width } = useWindowDimensions();
  const searchType = user?.profileData?.apartment_search_type;

  const showRoommates = needsRoommates(searchType);
  const showMyGroup = isPreformedGroup(searchType);
  const showSaved = isFastLane(searchType);
  const isApartmentSeeker = !!searchType && searchType !== 'with_roommates';
  const showApartmentGroup = isApartmentSeeker;

  const [shellRoute, setShellRoute] = useState('Discover');
  const [shellChat, setShellChat] = useState(false);
  const chatFocused = useChatFocused();

  const tabKey = (showRoommates ? 'full' : showMyGroup ? 'group' : showApartmentGroup ? 'apt-group' : 'lite') + (isWideDesktop ? '-sidebar' : isDesktop ? '-web' : '');

  const sidebarW = width >= 1280 ? SIDEBAR_WIDTH : SIDEBAR_COLLAPSED_WIDTH;

  const renderTabBar = useMemo(() => isWideDesktop
    ? (props: BottomTabBarProps) => <WebSidebarTab {...props} />
    : isDesktop
      ? (props: BottomTabBarProps) => <WebSidebarTab {...props} />
      : Platform.OS === 'web'
      // Dec 27: on mobile web the renter tabs drew the native 4-tab bar (Discover / Groups / Messages / Profile)
      // on top of the D3 marketplace 5-tab bar (Discover / Pi / Groups / Saved / Chat) that each web page renders,
      // and the yellow Pi tab peeked out as a sliver above the native bar. Mobile web now shows only the
      // marketplace bottom bar, the same one Pi, Discover, Groups, Saved and Chat use.
      ? () => null
      : (props: BottomTabBarProps) => <MemoCustomTabBar {...props} />,
    [isDesktop, isWideDesktop]);

  const screenOptions = useMemo(() => ({
    headerShown: false,
    lazy: true,
    freezeOnBlur: false,
  }), []);

  const sceneStyle = useMemo(
    // Pass 20: desktop renter tabs (incl. signed-in home /Explore/ExploreMain) now show the D3 marketplace top bar,
    // so scenes start below it, exactly like WebPage content on /explore.
    () => (isDesktop ? { marginLeft: sidebarW, paddingTop: placesChrome ? 0 : MARKETPLACE_TOPBAR_HEIGHT } : undefined),
    [isDesktop, sidebarW, placesChrome]
  );

  return (
    <TabSidebarProvider active={isDesktop}>
    <TabBarVisibilityProvider>
    <View style={{ flex: 1 }}>
    {isDesktop ? <MarketplaceTopBar /> : null}
    {/* Mobile web: the D3 top bar is position:fixed at the top, so this banner sat hidden behind it and left a blank gap above Filters. */}
    {Platform.OS === 'web' && !isDesktop ? null : (shellChat || chatFocused) && Platform.OS !== 'web' ? null : <VerificationBanner />}
    <NativeRenterShellProvider routeName={shellRoute} hideTopBar={shellChat}>
    <Tab.Navigator
      key={tabKey}
      screenListeners={{
        state: (e: any) => {
          const st = e?.data?.state;
          const name = st?.routes?.[st.index]?.name;
          if (name) setShellRoute(name);
          if (st) setShellChat(isChatTabRoute(st.routes?.[st.index]));
        },
      }}
      initialRouteName="Discover"
      tabBar={renderTabBar}
      backBehavior="history"
      screenOptions={screenOptions}
      sceneContainerStyle={sceneStyle}
    >
      {/* Visible tabs are exactly RENTER_TABS (utils/roleAccess). The screens below the first five stay registered so existing
          links keep working (My Group, Saved, Events are also reachable from Groups / Profile) but they are not in the bar. */}
      <Tab.Screen name="Discover" component={DiscoverTab} />
      <Tab.Screen name="Pi" component={PiTab} />
      <Tab.Screen name="Groups" component={GroupsTab} />
      {/* Legacy alias tabs stay registered so existing navigate('Explore' | 'Roommates') calls keep working */}
      <Tab.Screen name="Explore" component={ExploreTab} />
      <Tab.Screen name="Roommates" component={RoommatesTab} />
      <Tab.Screen name="Messages" component={MessagesTab} />
      <Tab.Screen name="Profile" component={ProfileTab} />
      {showMyGroup ? (
        <Tab.Screen name="MyGroup" component={MyGroupTab} />
      ) : null}
      {showApartmentGroup && !showMyGroup ? (
        <Tab.Screen name="MyGroup" component={ApartmentGroupTab} />
      ) : null}
      {/* CTO-168: Saved is always registered (not in the bar) so the logo drawer's Saved / Shortlist link works for every renter. */}
      <Tab.Screen name="Saved" component={SavedTab} />
      <Tab.Screen name="Events" component={EventsTab} />
      {user?.role === 'admin' ? (
        <Tab.Screen name="Admin" component={AdminTab} />
      ) : null}
    </Tab.Navigator>
    </NativeRenterShellProvider>
    <TypeOnboardingNudge />
    </View>
    </TabBarVisibilityProvider>
    </TabSidebarProvider>
  );
};
