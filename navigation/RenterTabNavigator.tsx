import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Pressable, StyleSheet, Platform, Text, Modal, useWindowDimensions } from 'react-native';
import { createBottomTabNavigator, BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Feather } from '../components/VectorIcons';
import { BlurView } from 'expo-blur';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabBarVisibilityProvider, useTabBarVisibility } from '../contexts/TabBarVisibilityContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import { ExploreStackNavigator } from './ExploreStackNavigator';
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
import { useEventsBadge } from '../contexts/EventsBadgeContext';
import { needsRoommates, isPreformedGroup, isFastLane } from '../utils/renterIntentUtils';
import { VerificationBanner } from '../components/VerificationBanner';
import { FeatureErrorBoundary } from '../components/FeatureErrorBoundary';
import { WebNavBar } from '../components/WebNavBar';
import { WebSidebar, SIDEBAR_WIDTH, SIDEBAR_COLLAPSED_WIDTH } from '../components/WebSidebar';
import { useIsDesktop, useIsWideDesktop } from '../components/WebLayout';

export type RenterTabParamList = {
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
  Explore: { icon: 'search', label: 'Explore' },
  Roommates: { icon: 'users', label: 'Match' },
  Groups: { icon: 'grid', label: 'Groups' },
  Events: { icon: 'calendar', label: 'Events' },
  Messages: { icon: 'message-circle', label: 'Chat' },
  Profile: { icon: 'user', label: 'Profile' },
  Saved: { icon: 'bookmark', label: 'Saved' },
  MyGroup: { icon: 'users', label: 'My Group' },
  Admin: { icon: 'shield', label: 'Admin' },
};

function CustomTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const { theme, isDark } = useTheme();
  const tabStyles = createTabStyles(theme);
  const nudgeStyles = createNudgeStyles(theme);
  const insets = useSafeAreaInsets();
  const { unreadCount } = useNotificationContext();
  const { upcomingEventCount } = useEventsBadge();
  const visibility = useTabBarVisibility();

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: visibility ? visibility.offset.value : 0 }],
  }));

  return (
    <Animated.View style={[tabStyles.wrapper, { paddingBottom: insets.bottom }, animatedStyle]}>
      {Platform.OS === 'ios' ? (
        <BlurView intensity={90} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.tabBar }]} />
      )}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: isDark ? 'rgba(26,26,26,0.6)' : 'rgba(242,242,247,0.85)' }]} />
      <View style={tabStyles.container}>
        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const config = TAB_CONFIG[route.name] || { icon: 'circle', label: route.name };
          const color = isFocused ? theme.primary : theme.tabIconDefault;
          const messageBadge = route.name === 'Messages' && unreadCount > 0;
          const eventBadge = route.name === 'Events' && upcomingEventCount > 0;
          const showBadge = messageBadge || eventBadge;
          const badgeValue = messageBadge ? unreadCount : eventBadge ? upcomingEventCount : 0;

          const onPress = () => {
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
              } else if (route.name === 'Explore' && isFocused) {
                navigation.navigate('Explore' as any, { screen: 'ExploreMain' } as any);
              } else if (route.name === 'Events') {
                navigation.navigate('Events' as any, { screen: 'EventsMain' } as any);
              } else if (!isFocused) {
                navigation.navigate(route.name);
              }
            }
          };

          return (
            <Pressable key={route.key} onPress={onPress} style={tabStyles.tab}>
              <View>
                <Feather name={config.icon as any} size={22} color={color} />
                {showBadge ? (
                  <View style={tabStyles.badge}>
                    <Text style={tabStyles.badgeText}>
                      {badgeValue > 99 ? '99+' : badgeValue}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[tabStyles.label, { color }]}>{config.label}</Text>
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
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: theme.text,
    fontSize: 10,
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

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismiss}>
      <View style={nudgeStyles.overlay}>
        <View style={nudgeStyles.card}>
          <View style={nudgeStyles.iconWrap}>
            <Feather name="zap" size={28} color="#ff6b5b" />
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
          <Pressable style={nudgeStyles.laterBtn} onPress={dismiss}>
            <Text style={nudgeStyles.laterBtnText}>Later</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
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
    backgroundColor: '#ff6b5b',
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
  const items = state.routes
    .filter((route) => route.name !== 'Events')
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
        } else if (key === 'Events') {
          navigation.navigate('Events' as any, { screen: 'EventsMain' } as any);
        } else {
          navigation.navigate(key);
        }
      }}
    />
  );
}

const ExploreTab = () => (
  <FeatureErrorBoundary featureName="Explore"><ExploreStackNavigator /></FeatureErrorBoundary>
);
const EventsTab = () => (
  <FeatureErrorBoundary featureName="Events"><EventsStackNavigator /></FeatureErrorBoundary>
);
const RoommatesTab = () => (
  <FeatureErrorBoundary featureName="Roommates"><RoommatesStackNavigator /></FeatureErrorBoundary>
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
  const isDesktop = useIsDesktop();
  const isWideDesktop = useIsWideDesktop();
  const { width } = useWindowDimensions();
  const searchType = user?.profileData?.apartment_search_type;

  const showRoommates = needsRoommates(searchType);
  const showMyGroup = isPreformedGroup(searchType);
  const showSaved = isFastLane(searchType);
  const isApartmentSeeker = !!searchType && searchType !== 'with_roommates';
  const showApartmentGroup = isApartmentSeeker;

  const tabKey = (showRoommates ? 'full' : showMyGroup ? 'group' : showApartmentGroup ? 'apt-group' : 'lite') + (isWideDesktop ? '-sidebar' : isDesktop ? '-web' : '');

  const sidebarW = width >= 1280 ? SIDEBAR_WIDTH : SIDEBAR_COLLAPSED_WIDTH;

  const renderTabBar = useMemo(() => isWideDesktop
    ? (props: BottomTabBarProps) => <WebSidebarTab {...props} />
    : isDesktop
      ? (props: BottomTabBarProps) => <WebSidebarTab {...props} />
      : (props: BottomTabBarProps) => <MemoCustomTabBar {...props} />,
    [isDesktop, isWideDesktop]);

  const screenOptions = useMemo(() => ({
    headerShown: false,
    lazy: true,
    freezeOnBlur: true,
  }), []);

  const sceneStyle = useMemo(
    () => (isDesktop ? { marginLeft: sidebarW } : undefined),
    [isDesktop, sidebarW]
  );

  return (
    <TabBarVisibilityProvider>
    <VerificationBanner />
    <Tab.Navigator
      key={tabKey}
      initialRouteName={showRoommates ? 'Roommates' : 'Explore'}
      tabBar={renderTabBar}
      backBehavior="history"
      screenOptions={screenOptions}
      sceneContainerStyle={sceneStyle}
    >
      <Tab.Screen name="Explore" component={ExploreTab} />
      {showRoommates ? (
        <Tab.Screen name="Roommates" component={RoommatesTab} />
      ) : null}
      {showRoommates ? (
        <Tab.Screen name="Groups" component={GroupsTab} />
      ) : null}
      {showMyGroup ? (
        <Tab.Screen name="MyGroup" component={MyGroupTab} />
      ) : null}
      {showApartmentGroup && !showMyGroup ? (
        <Tab.Screen name="MyGroup" component={ApartmentGroupTab} />
      ) : null}
      {(showSaved || showMyGroup || showApartmentGroup) ? (
        <Tab.Screen name="Saved" component={SavedTab} />
      ) : null}
      <Tab.Screen name="Events" component={EventsTab} />
      <Tab.Screen name="Messages" component={MessagesTab} />
      <Tab.Screen name="Profile" component={ProfileTab} />
      {user?.role === 'admin' ? (
        <Tab.Screen name="Admin" component={AdminTab} />
      ) : null}
    </Tab.Navigator>
    <TypeOnboardingNudge />
    </TabBarVisibilityProvider>
  );
};
