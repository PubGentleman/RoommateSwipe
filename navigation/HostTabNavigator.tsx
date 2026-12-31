import { useNativeDeckTabBar } from '../components/deck/DeckFit';
import React, { useMemo } from 'react';
import { View, Pressable, StyleSheet, Platform, Text, useWindowDimensions } from 'react-native';
import { createBottomTabNavigator, BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { Feather } from '../components/VectorIcons';
import { BlurView } from 'expo-blur';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TabBarVisibilityProvider, useTabBarVisibility } from '../contexts/TabBarVisibilityContext';
import { VerificationBanner } from '../components/VerificationBanner';
import { WebNavBar } from '../components/WebNavBar';
import { WebSidebar, SIDEBAR_WIDTH, SIDEBAR_COLLAPSED_WIDTH } from '../components/WebSidebar';
import { TabSidebarProvider } from '../components/web/sidebarHost';
import { useIsDesktop, useIsWideDesktop } from '../components/WebLayout';
import { HostDashboardScreen } from '../screens/host/HostDashboardScreen';
import HostGroupInvitesScreen from '../screens/host/HostGroupInvitesScreen';
import { HostMobileShellProvider } from '../components/host/HostChrome';
import { HostRoommatesDeckD3 } from '../components/host/HostRoommatesDeckD3';
import { HostGroupsDeckD3 } from '../components/host/HostGroupsDeckD3';
import { HOST_D3 } from '../utils/hostTabsD3';
import { MyListingsScreen } from '../screens/host/MyListingsScreen';
import { CreateEditListingScreen } from '../screens/host/CreateEditListingScreen';
import { HostInquiriesScreen } from '../screens/host/HostInquiriesScreen';
import { HostAnalyticsScreen } from '../screens/host/HostAnalyticsScreen';
import { HostPricingScreen } from '../screens/host/HostPricingScreen';
import { HostSubscriptionScreen } from '../screens/host/HostSubscriptionScreen';
import { ListingBoostScreen } from '../screens/host/ListingBoostScreen';
import { BoostManagementScreen } from '../screens/host/BoostManagementScreen';
import { HostGroupOutreachScreen } from '../screens/host/HostGroupOutreachScreen';
import { BrowseRenterGroupsScreen as BrowseRenterGroupsScreenImpl } from '../screens/host/BrowseRenterGroupsScreen';
import { HostRenterGroupDetailScreen } from '../screens/host/HostRenterGroupDetailScreen';
import { BrowseRentersScreen as BrowseRentersScreenImpl } from '../screens/host/BrowseRentersScreen';
import { gateScreen, RENTER_BROWSE_OFF_COPY } from '../utils/gateScreen';
import { HOST_RENTER_BROWSE_ENABLED } from '../constants/noLicenseFlags';
import { HOST_TABS, HOST_TAB_LABELS, visibleTabs } from '../utils/roleAccess';
import { RenterProfileDetailScreen as RenterProfileDetailScreenImpl } from '../screens/host/RenterProfileDetailScreen';
import { RenterCompatibilityScreen } from '../screens/host/RenterCompatibilityScreen';
import { AgentGroupBuilderScreen } from '../screens/host/AgentGroupBuilderScreen';
// Preview: AgentGroupsScreen (placement pipeline) is hidden behind a coming-soon page (Errol, Nov 30 2026).
import { AgentToolsComingSoonScreen } from '../screens/shared/AgentToolsComingSoonScreen';
import { AgentGroupDetailScreen } from '../screens/host/AgentGroupDetailScreen';
import { HostGroupMatchesScreen } from '../screens/host/HostGroupMatchesScreen';
import { CompanyFillPipelineScreen } from '../screens/host/CompanyFillPipelineScreen';
import { CompanyListingAIScreen } from '../screens/host/CompanyListingAIScreen';
import { ActivityFeedScreen } from '../screens/shared/ActivityFeedScreen';
import { PiClaimedGroupDetailScreen } from '../screens/host/PiClaimedGroupDetailScreen';
import { InviteExistingRoommatesScreen } from '../screens/host/InviteExistingRoommatesScreen';
import { ChatScreen } from '../screens/shared/ChatScreen';
import { HostMessagesStackNavigator } from './HostMessagesStackNavigator';
import { NotificationsScreen } from '../screens/shared/NotificationsScreen';
import { ProfileStackNavigator } from './ProfileStackNavigator';
import { AdminStackNavigator } from './AdminStackNavigator';
import { TeamManagementScreen } from '../screens/host/TeamManagementScreen';
import { HostListingDetailScreen } from '../screens/host/HostListingDetailScreen';
import { ListingPerformanceScreen } from '../screens/host/ListingPerformanceScreen';
import { InquiryTrendsScreen } from '../screens/host/InquiryTrendsScreen';
import { RevenueOverviewScreen } from '../screens/host/RevenueOverviewScreen';
import { ComparativeInsightsScreen } from '../screens/host/ComparativeInsightsScreen';
import { VerificationScreen } from '../screens/shared/VerificationScreen';
import { useTheme } from '../hooks/useTheme';
import { useAuth } from '../contexts/AuthContext';
import { useNotificationContext } from '../contexts/NotificationContext';
import { FeatureErrorBoundary } from '../components/FeatureErrorBoundary';

// ONE flag (constants/noLicenseFlags.ts HOST_RENTER_BROWSE_ENABLED, default on) turns off host-side renter browsing everywhere.
const BrowseRentersScreen = gateScreen(BrowseRentersScreenImpl, HOST_RENTER_BROWSE_ENABLED, RENTER_BROWSE_OFF_COPY);
// Individual hosts browse roommates only through the shared card deck.
// Agent and company accounts keep their separate matchmaker and group-building tools.
function HostBrowseRentersRoute(props: any) {
  const { user } = useAuth();
  const hostType = user?.hostType || (user as any)?.host_type;
  if (hostType === 'agent' || hostType === 'company') return <BrowseRentersScreenImpl {...props} />;
  const params = props.route?.params;
  const listingId = params?.listingId ?? params?.targetListingId;
  return <HostRoommatesDeckD3 key={listingId ? String(listingId) : 'default'} useWebRoutes={Platform.OS === 'web'} initialListingId={listingId ? String(listingId) : undefined} />;
}
const HostBrowseRenters = gateScreen(HostBrowseRentersRoute, HOST_RENTER_BROWSE_ENABLED, RENTER_BROWSE_OFF_COPY);
const RenterProfileDetailScreen = gateScreen(RenterProfileDetailScreenImpl, HOST_RENTER_BROWSE_ENABLED, RENTER_BROWSE_OFF_COPY);
const BrowseRenterGroupsScreen = gateScreen(BrowseRenterGroupsScreenImpl, HOST_RENTER_BROWSE_ENABLED, RENTER_BROWSE_OFF_COPY);

const ChatScreenWithBoundary = React.memo((props: any) => (
  <FeatureErrorBoundary featureName="Chat"><ChatScreen {...props} /></FeatureErrorBoundary>
));

export type HostListingsStackParamList = {
  RenterGroupDetail: { group: any; groups?: any[]; initialIndex?: number };
  MyListings: undefined;
  CreateEditListing: { propertyId?: string };
  HostListingDetail: { listingId: string };
  ListingBoost: { listingId: string };
  HostGroupOutreach: { listingId: string; listingTitle: string };
  InviteExistingRoommates: { listingId: string; count: number; listingAddress?: string };
  ListingPerformance: { listingId: string };
  ComparativeInsights: { listingId?: string } | undefined;
  BoostManagement: undefined;
  BrowseRenters: { targetListingId?: string; listingId?: string } | undefined;
  HostSubscription: undefined;
};

export type HostDashboardStackParamList = {
  DashboardMain: undefined;
  CreateEditListing: { propertyId?: string };
  HostListingDetail: { listingId: string };
  Analytics: undefined;
  Inquiries: { filter?: 'all' | 'pending' | 'accepted' | 'passed' } | undefined;
  Notifications: undefined;
  HostPricing: undefined;
  HostSubscription: undefined;
  ListingBoost: { listingId: string };
  GroupMatches: { listingId?: string; listing?: any } | undefined;
  CompanyFillPipeline: undefined;
  TeamManagement: undefined;
  HostGroupInvites: undefined;
  CompanyListingAI: { listingId: string; autoRunPairing?: boolean };
  BrowseRenters: { targetListingId?: string; listingId?: string } | undefined;
  RenterProfileDetail: { renter: any };
  RenterCompatibility: { renters: any[] };
  InviteExistingRoommates: { listingId: string; count: number; listingAddress?: string };
  PiMatchedGroups: { listing?: any } | undefined;
  PiClaimedGroupDetail: { groupId: string };
  MyListings: undefined;
  Chat: { conversationId: string; otherUser: any };
  AgentGroupBuilder: { preselectedIds?: string[]; preselectedRenters?: any[]; listingId?: string };
  ListingPerformance: { listingId: string };
  InquiryTrends: undefined;
  RevenueOverview: undefined;
  ComparativeInsights: { listingId?: string } | undefined;
  BoostManagement: undefined;
  ActivityFeed: undefined;
  Verification: { fromHostPurchase?: boolean } | undefined;
  BrowseRenterGroups: undefined;
  RenterGroupDetail: { group: any; groups?: any[]; initialIndex?: number };
};

export type HostGroupsStackParamList = {
  GroupMatchesRoot: undefined;
  BrowseRenterGroups: undefined;
  RenterGroupDetail: { group: any; groups?: any[]; initialIndex?: number };
  PiMatchedGroups: { listing?: any } | undefined;
  PiClaimedGroupDetail: { groupId: string };
};

export type AgentBrowseStackParamList = {
  RenterGroupDetail: { group: any; groups?: any[]; initialIndex?: number };
  BrowseRenters: undefined;
  RenterProfileDetail: { renter: any; isShortlisted?: boolean };
  RenterCompatibility: { renters: any[] };
  AgentGroupBuilder: { preselectedIds?: string[]; preselectedRenters?: any[]; listingId?: string };
  PiMatchedGroups: { listing?: any } | undefined;
  PiClaimedGroupDetail: { groupId: string };
  Chat: { conversationId: string; otherUser: any };
};

export type AgentGroupsStackParamList = {
  RenterGroupDetail: { group: any; groups?: any[]; initialIndex?: number };
  AgentGroupsList: undefined;
  AgentGroupDetail: { groupId: string; group: any };
  AgentGroupBuilder: { preselectedIds?: string[]; preselectedRenters?: any[]; listingId?: string };
  Chat: { conversationId: string; otherUser: any };
  RenterCompatibility: { renters: any[] };
  BrowseRenters: undefined;
  HostListingDetail: { listingId: string };
  PiMatchedGroups: { listing?: any } | undefined;
  PiClaimedGroupDetail: { groupId: string };
};

export type HostTabParamList = {
  Dashboard: undefined;
  Roommates: undefined;
  Listings: undefined;
  Team: undefined;
  Groups: undefined;
  Inquiries: undefined;
  BrowseRenters: undefined;
  AgentGroups: undefined;
  Messages: { role?: string } | undefined;
  Profile: undefined;
};

const Tab = createBottomTabNavigator<HostTabParamList>();
const ListingsStack = createNativeStackNavigator<HostListingsStackParamList>();
const DashboardStack = createNativeStackNavigator<HostDashboardStackParamList>();
const GroupsStack = createNativeStackNavigator<HostGroupsStackParamList>();
const AgentBrowseStack = createNativeStackNavigator<AgentBrowseStackParamList>();
const AgentGroupsStack = createNativeStackNavigator<AgentGroupsStackParamList>();

function DashboardStackNavigator({ initialRouteName = 'DashboardMain' }: { initialRouteName?: keyof HostDashboardStackParamList } = {}) {
  return (
    <DashboardStack.Navigator initialRouteName={initialRouteName} screenOptions={{ headerShown: false }}>
      <DashboardStack.Screen name="DashboardMain" component={HostDashboardScreen} />
      <DashboardStack.Screen name="CreateEditListing" component={CreateEditListingScreen} />
      <DashboardStack.Screen name="HostListingDetail" component={HostListingDetailScreen} />
      <DashboardStack.Screen name="Analytics" component={HostAnalyticsScreen} />
      <DashboardStack.Screen name="Inquiries" component={HostInquiriesScreen} />
      <DashboardStack.Screen name="Notifications" component={NotificationsScreen} />
      <DashboardStack.Screen name="HostPricing" component={HostPricingScreen} />
      <DashboardStack.Screen name="HostSubscription" component={HostSubscriptionScreen} />
      <DashboardStack.Screen name="ListingBoost" component={ListingBoostScreen} />
      <DashboardStack.Screen name="GroupMatches" component={HostGroupMatchesScreen} />
      <DashboardStack.Screen name="CompanyFillPipeline" component={CompanyFillPipelineScreen} />
      <DashboardStack.Screen name="TeamManagement" component={TeamManagementScreen} />
      <DashboardStack.Screen name="CompanyListingAI" component={CompanyListingAIScreen} />
      <DashboardStack.Screen name="BrowseRenters" component={HostBrowseRenters} />
      <DashboardStack.Screen name="RenterProfileDetail" component={RenterProfileDetailScreen} />
      <DashboardStack.Screen name="InviteExistingRoommates" component={InviteExistingRoommatesScreen} />
      <DashboardStack.Screen name="PiMatchedGroups" component={HostGroupMatchesScreen} />
      <DashboardStack.Screen name="PiClaimedGroupDetail" component={PiClaimedGroupDetailScreen} />
      <DashboardStack.Screen name="MyListings" component={MyListingsScreen} />
      <DashboardStack.Screen name="Chat" component={ChatScreenWithBoundary} />
      <DashboardStack.Screen name="AgentGroupBuilder" component={AgentGroupBuilderScreen} />
      <DashboardStack.Screen name="ListingPerformance" component={ListingPerformanceScreen} />
      <DashboardStack.Screen name="InquiryTrends" component={InquiryTrendsScreen} />
      <DashboardStack.Screen name="RevenueOverview" component={RevenueOverviewScreen} />
      <DashboardStack.Screen name="ComparativeInsights" component={ComparativeInsightsScreen} />
      <DashboardStack.Screen name="BoostManagement" component={BoostManagementScreen} />
      <DashboardStack.Screen name="ActivityFeed" component={ActivityFeedScreen} />
      <DashboardStack.Screen name="Verification" component={VerificationScreen} />
      <DashboardStack.Screen name="RenterCompatibility" component={RenterCompatibilityScreen} />
      <DashboardStack.Screen name="BrowseRenterGroups" component={BrowseRenterGroupsScreen} />
      <DashboardStack.Screen name="HostGroupInvites" component={HostGroupInvitesScreen} />
      <DashboardStack.Screen name="RenterGroupDetail" component={HostRenterGroupDetailScreen} />
    </DashboardStack.Navigator>
  );
}

function ListingsStackNavigator() {
  return (
    <ListingsStack.Navigator screenOptions={{ headerShown: false }}>
      <ListingsStack.Screen name="MyListings" component={MyListingsScreen} />
      <ListingsStack.Screen name="CreateEditListing" component={CreateEditListingScreen} />
      <ListingsStack.Screen name="HostListingDetail" component={HostListingDetailScreen} />
      <ListingsStack.Screen name="ListingBoost" component={ListingBoostScreen} />
      <ListingsStack.Screen name="BoostManagement" component={BoostManagementScreen} />
      <ListingsStack.Screen name="HostGroupOutreach" component={HostGroupOutreachScreen} />
      <ListingsStack.Screen name="InviteExistingRoommates" component={InviteExistingRoommatesScreen} />
      <ListingsStack.Screen name="ListingPerformance" component={ListingPerformanceScreen} />
      <ListingsStack.Screen name="ComparativeInsights" component={ComparativeInsightsScreen} />
      <ListingsStack.Screen name="BrowseRenters" component={HostBrowseRenters} />
      <ListingsStack.Screen name="HostSubscription" component={HostSubscriptionScreen} />
      <ListingsStack.Screen name="PiMatchedGroups" component={HostGroupMatchesScreen} />
      <ListingsStack.Screen name="PiClaimedGroupDetail" component={PiClaimedGroupDetailScreen} />
      <ListingsStack.Screen name="RenterGroupDetail" component={HostRenterGroupDetailScreen} />
      <ListingsStack.Screen name="RenterProfileDetail" component={RenterProfileDetailScreen} />
    </ListingsStack.Navigator>
  );
}

function HostGroupsStackNavigator() {
  return (
    <GroupsStack.Navigator screenOptions={{ headerShown: false }}>
      <GroupsStack.Screen name="GroupMatchesRoot" component={HostGroupMatchesScreen} />
      <GroupsStack.Screen name="BrowseRenterGroups" component={BrowseRenterGroupsScreen} />
      <GroupsStack.Screen name="RenterGroupDetail" component={HostRenterGroupDetailScreen} />
      <GroupsStack.Screen name="PiMatchedGroups" component={HostGroupMatchesScreen} />
      <GroupsStack.Screen name="PiClaimedGroupDetail" component={PiClaimedGroupDetailScreen} />
    </GroupsStack.Navigator>
  );
}

function AgentBrowseStackNavigator() {
  return (
    <AgentBrowseStack.Navigator screenOptions={{ headerShown: false }}>
      <AgentBrowseStack.Screen name="BrowseRenters" component={BrowseRentersScreen} />
      <AgentBrowseStack.Screen name="RenterProfileDetail" component={RenterProfileDetailScreen} />
      <AgentBrowseStack.Screen name="RenterCompatibility" component={RenterCompatibilityScreen} />
      <AgentBrowseStack.Screen name="AgentGroupBuilder" component={AgentGroupBuilderScreen} />
      <AgentBrowseStack.Screen name="PiMatchedGroups" component={HostGroupMatchesScreen} />
      <AgentBrowseStack.Screen name="PiClaimedGroupDetail" component={PiClaimedGroupDetailScreen} />
      <AgentBrowseStack.Screen name="RenterGroupDetail" component={HostRenterGroupDetailScreen} />
      <AgentBrowseStack.Screen name="Chat" component={ChatScreenWithBoundary} />
    </AgentBrowseStack.Navigator>
  );
}

function AgentGroupsStackNavigator() {
  return (
    <AgentGroupsStack.Navigator screenOptions={{ headerShown: false }}>
      <AgentGroupsStack.Screen name="AgentGroupsList" component={AgentToolsComingSoonScreen} />
      <AgentGroupsStack.Screen name="AgentGroupDetail" component={AgentGroupDetailScreen} />
      <AgentGroupsStack.Screen name="AgentGroupBuilder" component={AgentGroupBuilderScreen} />
      <AgentGroupsStack.Screen name="Chat" component={ChatScreenWithBoundary} />
      <AgentGroupsStack.Screen name="RenterCompatibility" component={RenterCompatibilityScreen} />
      <AgentGroupsStack.Screen name="BrowseRenters" component={BrowseRentersScreen} />
      <AgentGroupsStack.Screen name="HostListingDetail" component={HostListingDetailScreen} />
      <AgentGroupsStack.Screen name="PiMatchedGroups" component={HostGroupMatchesScreen} />
      <AgentGroupsStack.Screen name="PiClaimedGroupDetail" component={PiClaimedGroupDetailScreen} />
      <AgentGroupsStack.Screen name="RenterGroupDetail" component={HostRenterGroupDetailScreen} />
    </AgentGroupsStack.Navigator>
  );
}

const HOST_TAB_CONFIG: Record<string, { icon: string; label: string }> = {
  Dashboard: { icon: 'grid', label: 'Dashboard' },
  Listings: { icon: 'home', label: HOST_TAB_LABELS.Listings },
  Inquiries: { icon: 'inbox', label: HOST_TAB_LABELS.Inquiries },
  Groups: { icon: 'users', label: 'Groups' },
  Roommates: { icon: 'users', label: 'Roommates' },
  BrowseRenters: { icon: 'search', label: 'Renters' },
  AgentGroups: { icon: 'users', label: 'My Groups' },
  Messages: { icon: 'message-circle', label: 'Messages' },
  Profile: { icon: 'user', label: 'Profile' },
  Admin: { icon: 'shield', label: 'Admin' },
};

const SCREENS_HIDE_TAB_BAR = ['CreateEditListing', 'HostListingDetail', 'Chat', 'SupportChat', 'AdminChatView'];

/** `order` limits the bar to those tabs, in that order (individual hosts: HOST_TABS). Agent/company bars show every tab. */
type HostBarProps = BottomTabBarProps & { order?: readonly string[] };

function HostCustomTabBar({ state, descriptors, navigation, order }: HostBarProps) {
  const { theme, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const onDeckTabLayout = useNativeDeckTabBar('host', insets.bottom);
  const { unreadCount, unreadMessageCount } = useNotificationContext();
  const visibility = useTabBarVisibility();

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: visibility ? visibility.offset.value : 0 }],
  }));

  const focusedRoute = state.routes[state.index];
  const focusedChildName = getFocusedRouteNameFromRoute(focusedRoute) ?? '';
  if (SCREENS_HIDE_TAB_BAR.includes(focusedChildName)) {
    return null;
  }

  return (
    <Animated.View onLayout={onDeckTabLayout} style={[hostTabStyles.wrapper, { paddingBottom: insets.bottom }, animatedStyle]}>
      {Platform.OS === 'ios' ? (
        <BlurView intensity={90} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.tabBar }]} />
      )}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: isDark ? 'rgba(26,26,26,0.6)' : 'rgba(242,242,247,0.85)' }]} />
      <View style={hostTabStyles.container}>
        {(order ? visibleTabs(state.routes, order) : state.routes).map((route) => {
          const index = state.routes.indexOf(route);
          const isFocused = state.index === index;
          const config = HOST_TAB_CONFIG[route.name] || { icon: 'circle', label: route.name };
          const color = isFocused ? HOST_D3.ink : HOST_D3.secondary;
          const badgeCount = route.name === 'Messages' ? unreadMessageCount : unreadCount;
          const showBadge = (route.name === 'Dashboard' || route.name === 'Messages') && badgeCount > 0;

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
                navigation.navigate('Groups' as any, { screen: 'GroupMatchesRoot' } as any);
              } else if (route.name === 'Inquiries') {
                // Back to the Inquiries list if the tab was left on Chat / a group detail.
                navigation.navigate('Inquiries' as any, { screen: 'Inquiries' } as any);
              } else if (!isFocused) {
                navigation.navigate(route.name);
              }
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityLabel={config.label}
              accessibilityState={{ selected: isFocused }}
              testID={'host-tab-' + route.name.toLowerCase()}
              style={hostTabStyles.tab}
            >
              <View style={[hostTabStyles.iconPill, isFocused && hostTabStyles.iconPillActive]}>
                <Feather name={config.icon as any} size={24} color={route.name === 'Roommates' ? '#111111' : color} />
                {showBadge ? (
                  <View style={hostTabStyles.badge}>
                    <Text style={hostTabStyles.badgeText}>
                      {badgeCount > 99 ? '99+' : badgeCount}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[hostTabStyles.label, { color, fontWeight: isFocused ? '700' : '600' }]}>{config.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );
}

const hostTabStyles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: HOST_D3.card,
    borderTopWidth: 1,
    borderTopColor: HOST_D3.border,
    overflow: 'hidden',
  },
  container: {
    flexDirection: 'row',
    height: 68,
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 4,
  },
  tab: {
    flex: 1,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  iconPill: {
    width: 56,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillActive: {
    backgroundColor: HOST_D3.tint,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: 4,
    backgroundColor: HOST_D3.coral,
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: HOST_D3.inkOnCoral,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 14,
  },
});

function HostWebSidebarTab({ state, navigation, order }: HostBarProps) {
  const items = (order ? visibleTabs(state.routes, order) : state.routes).map((route) => {
    const config = HOST_TAB_CONFIG[route.name] || { icon: 'circle', label: route.name };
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
          navigation.navigate('Groups' as any, { screen: 'GroupMatchesRoot' } as any);
        } else if (key === 'Inquiries') {
          navigation.navigate('Inquiries' as any, { screen: 'Inquiries' } as any);
        } else {
          navigation.navigate(key);
        }
      }}
    />
  );
}

const HostDashboardTab = () => (
  <FeatureErrorBoundary featureName="Dashboard"><DashboardStackNavigator /></FeatureErrorBoundary>
);
const HostBrowseRentersTab = () => (
  <FeatureErrorBoundary featureName="Browse Renters"><AgentBrowseStackNavigator /></FeatureErrorBoundary>
);
const HostAgentGroupsTab = () => (
  <FeatureErrorBoundary featureName="Groups"><AgentGroupsStackNavigator /></FeatureErrorBoundary>
);
const HostMessagesTab = () => (
  <FeatureErrorBoundary featureName="Messages"><HostMessagesStackNavigator /></FeatureErrorBoundary>
);
const HostProfileTab = () => (
  <FeatureErrorBoundary featureName="Profile"><ProfileStackNavigator /></FeatureErrorBoundary>
);
const HostAdminTab = () => (
  <FeatureErrorBoundary featureName="Admin"><AdminStackNavigator /></FeatureErrorBoundary>
);
const HostListingsTab = () => (
  <FeatureErrorBoundary featureName="Listings"><ListingsStackNavigator /></FeatureErrorBoundary>
);
// Dec 27 2026: the 3rd host tab is Inquiries. It reuses the Dashboard stack's screen set with Inquiries as the root, so
// every screen HostInquiriesScreen opens (Chat, BrowseRenterGroups -> RenterGroupDetail, AI sheet targets such as
// CreateEditListing / MyListings / HostSubscription) is registered, and Back from those returns to the Inquiries list.
const HostInquiriesTab = () => (
  <FeatureErrorBoundary featureName="Inquiries"><DashboardStackNavigator initialRouteName="Inquiries" /></FeatureErrorBoundary>
);
const HostRoommatesTab = () => (
  <FeatureErrorBoundary featureName="Roommates"><HostRoommatesDeckD3 useWebRoutes={false} /></FeatureErrorBoundary>
);
const HostGroupsScreenTab = () => (
  <FeatureErrorBoundary featureName="Groups"><HostGroupsDeckD3 useWebRoutes={false} /></FeatureErrorBoundary>
);

const MemoHostCustomTabBar = React.memo(HostCustomTabBar);

const HOST_SCREEN_OPTIONS = {
  headerShown: false,
  lazy: true,
  freezeOnBlur: false,
} as const;

export const HostTabNavigator = () => {
  const { user } = useAuth();
  const isDesktop = useIsDesktop();
  const { width } = useWindowDimensions();
  const hostType = user?.hostType;

  const sidebarW = width >= 1280 ? SIDEBAR_WIDTH : SIDEBAR_COLLAPSED_WIDTH;

  // Individual hosts get exactly HOST_TABS; agent and company (hidden in the beta) keep their own tab sets.
  const order = hostType === 'agent' || hostType === 'company' ? undefined : HOST_TABS;
  const renderTabBar = useMemo(() => isDesktop
    ? (props: BottomTabBarProps) => <HostWebSidebarTab {...props} order={order} />
    : (props: BottomTabBarProps) => <MemoHostCustomTabBar {...props} order={order} />,
    [isDesktop, order]);

  const sceneStyle = useMemo(
    () => (isDesktop ? { marginLeft: sidebarW } : undefined),
    [isDesktop, sidebarW]
  );

  if (hostType === 'agent') {
    return (
      <TabSidebarProvider active={isDesktop}>
    <TabBarVisibilityProvider>
      <VerificationBanner />
      <Tab.Navigator
        initialRouteName="Dashboard"
        tabBar={renderTabBar}
        backBehavior="history"
        screenOptions={HOST_SCREEN_OPTIONS}
        sceneContainerStyle={sceneStyle}
      >
        <Tab.Screen name="Dashboard" component={HostDashboardTab} />
        {HOST_RENTER_BROWSE_ENABLED ? <Tab.Screen name="BrowseRenters" component={HostBrowseRentersTab} /> : null}
        <Tab.Screen name="AgentGroups" component={HostAgentGroupsTab} />
        <Tab.Screen name="Messages" component={HostMessagesTab} initialParams={{ role: 'agent' }} />
        <Tab.Screen name="Profile" component={HostProfileTab} />
        {user?.role === 'admin' ? (
          <Tab.Screen name="Admin" component={HostAdminTab} />
        ) : null}
      </Tab.Navigator>
      </TabBarVisibilityProvider>
    </TabSidebarProvider>
    );
  }

  if (hostType === 'company') {
    return (
      <TabSidebarProvider active={isDesktop}>
    <TabBarVisibilityProvider>
      <VerificationBanner />
      <Tab.Navigator
        initialRouteName="Dashboard"
        tabBar={renderTabBar}
        backBehavior="history"
        screenOptions={HOST_SCREEN_OPTIONS}
        sceneContainerStyle={sceneStyle}
      >
        <Tab.Screen name="Dashboard" component={HostDashboardTab} />
        {HOST_RENTER_BROWSE_ENABLED ? <Tab.Screen name="BrowseRenters" component={HostBrowseRentersTab} /> : null}
        <Tab.Screen name="AgentGroups" component={HostAgentGroupsTab} />
        <Tab.Screen name="Messages" component={HostMessagesTab} initialParams={{ role: 'company' }} />
        <Tab.Screen name="Profile" component={HostProfileTab} />
        {user?.role === 'admin' ? (
          <Tab.Screen name="Admin" component={HostAdminTab} />
        ) : null}
      </Tab.Navigator>
      </TabBarVisibilityProvider>
    </TabSidebarProvider>
    );
  }

  return (
    <TabSidebarProvider active={isDesktop}>
    <TabBarVisibilityProvider>
    <HostMobileShellProvider enabled={!isDesktop}>
    <VerificationBanner />
    <Tab.Navigator
      initialRouteName="Dashboard"
      tabBar={renderTabBar}
      backBehavior="history"
      screenOptions={HOST_SCREEN_OPTIONS}
      sceneContainerStyle={sceneStyle}
    >
      {/* D3 Host Tabs (Dec 29, 2026): 4 visible tabs in order Dashboard, Roommates, Groups, Messages.
          Listings, Inquiries, and Profile stay registered for drawer & in-screen navigation. */}
      <Tab.Screen name="Dashboard" component={HostDashboardTab} />
      <Tab.Screen name="Roommates" component={HostRoommatesTab} />
      <Tab.Screen name="Groups" component={HostGroupsScreenTab} />
      <Tab.Screen name="Messages" component={HostMessagesTab} />
      <Tab.Screen name="Listings" component={HostListingsTab} />
      <Tab.Screen name="Inquiries" component={HostInquiriesTab} />
      <Tab.Screen name="Profile" component={HostProfileTab} />
      {user?.role === 'admin' ? (
        <Tab.Screen name="Admin" component={HostAdminTab} />
      ) : null}
    </Tab.Navigator>
    </HostMobileShellProvider>
    </TabBarVisibilityProvider>
    </TabSidebarProvider>
  );
};
