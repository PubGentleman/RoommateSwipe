import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth, getInitialRoute } from '../contexts/AuthContext';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { peekOAuthError } from '../services/socialAuthService';
import { navigationRef } from './navigationRef';
import { NewPasswordScreen } from '../screens/auth/NewPasswordScreen';
import { ProfileQuestionnaireScreen } from '../screens/shared/ProfileQuestionnaireScreen';
import { PlanSelectionScreen } from '../screens/shared/PlanSelectionScreen';
import { HostTypeSelectScreen } from '../screens/host/onboarding/HostTypeSelectScreen';
import { HostCompanySetupScreen } from '../screens/host/onboarding/HostCompanySetupScreen';
import { HostAgentSetupScreen } from '../screens/host/onboarding/HostAgentSetupScreen';
import WhatAreYouLookingForScreen from '../screens/renter/WhatAreYouLookingForScreen';
import { RenterTabNavigator } from './RenterTabNavigator';
import { HostTabNavigator } from './HostTabNavigator';
import { ProfileReminderOverlay } from '../components/ProfileReminderOverlay';
import { PlansScreen } from '../screens/shared/PlansScreen';
import { PaymentScreen } from '../screens/shared/PaymentScreen';
import { NotificationsScreen } from '../screens/shared/NotificationsScreen';
import { OccupationPickerScreen } from '../screens/shared/OccupationPickerScreen';
import { LifestyleQuestionsScreen } from '../screens/shared/LifestyleQuestionsScreen';
import { JoinTeamScreen } from '../screens/host/JoinTeamScreen';
import { View, ActivityIndicator, StyleSheet, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '../hooks/useTheme';
import { StorageService } from '../utils/storage';
import { WebLandingScreen } from '../screens/WebLandingScreen';
import WebExploreScreen from '../screens/web/WebExploreScreen';
import WebRoommatesScreen from '../screens/web/WebRoommatesScreen';
import WebGroupsScreen from '../screens/web/WebGroupsScreen';
import WebMessagesScreen from '../screens/web/WebMessagesScreen';
import WebProfileScreen from '../screens/web/WebProfileScreen';
import WebSettingsScreen from '../screens/web/WebSettingsScreen';
import WebPlansScreen from '../screens/web/WebPlansScreen';
import WebSignUpScreen from '../screens/web/WebSignUpScreen';
import WebHostOnboardingScreen from '../screens/web/WebHostOnboardingScreen';
import WebPaymentSuccessScreen from '../screens/web/WebPaymentSuccessScreen';
import WebHomeScreen from '../screens/web/marketing/WebHomeScreen';
import WebHowItWorksScreen from '../screens/web/marketing/WebHowItWorksScreen';
import WebPricingScreen from '../screens/web/marketing/WebPricingScreen';
import WebAboutScreen from '../screens/web/marketing/WebAboutScreen';
import WebDownloadScreen from '../screens/web/marketing/WebDownloadScreen';
import WebFAQScreen from '../screens/web/marketing/WebFAQScreen';
import WebContactScreen from '../screens/web/marketing/WebContactScreen';
import WebAgentGroupsScreen from '../screens/web/agent/WebAgentGroupsScreen';
import WebAgentBuildGroupScreen from '../screens/web/agent/WebAgentBuildGroupScreen';
import WebAgentShortlistsScreen from '../screens/web/agent/WebAgentShortlistsScreen';
import WebAgentBrowseRentersScreenImpl from '../screens/web/agent/WebAgentBrowseRentersScreen';
import WebAgentChatScreen from '../screens/web/agent/WebAgentChatScreen';
import WebAgentAIPairingScreen from '../screens/web/agent/WebAgentAIPairingScreen';
import WebAgentOnboardingScreen from '../screens/web/agent/WebAgentOnboardingScreen';
import AgentToolsComingSoonScreen from '../screens/shared/AgentToolsComingSoonScreen';
// Preview: agent dashboard / group detail / revenue / settings are hidden behind a coming-soon page (Errol, Nov 30 2026).
import WebAgentTopAgentScreen from '../screens/web/agent/WebAgentTopAgentScreen';
import WebCompanyDashboardScreen from '../screens/web/company/WebCompanyDashboardScreen';
import WebCompanyPipelineScreen from '../screens/web/company/WebCompanyPipelineScreen';
import WebCompanyListingsScreen from '../screens/web/company/WebCompanyListingsScreen';
import WebCompanyTeamScreen from '../screens/web/company/WebCompanyTeamScreen';
import WebAssignListingsScreen from '../screens/web/company/WebAssignListingsScreen';
import WebCompanyAnalyticsScreen from '../screens/web/company/WebCompanyAnalyticsScreen';
import WebCompanyMessagesScreen from '../screens/web/company/WebCompanyMessagesScreen';
import WebCompanySettingsScreen from '../screens/web/company/WebCompanySettingsScreen';
import WebCompanyBrowseRentersScreenImpl from '../screens/web/company/WebCompanyBrowseRentersScreen';
import WebCompanyGroupsScreen from '../screens/web/company/WebCompanyGroupsScreen';
// WebCompanyRevenueScreen (hardcoded mock revenue) is not routed in the preview; WebCompanyRevenue → coming soon.
// WebCompanyAIPairScreen (hardcoded sample groups) is not routed in the preview; WebCompanyAIPair → coming soon.
import WebCompanyOnboardingScreen from '../screens/web/company/WebCompanyOnboardingScreen';
import WebCompanyProfileScreen from '../screens/web/company/WebCompanyProfileScreen';
import WebActivityFeedScreen from '../screens/web/WebActivityFeedScreen';
import WebAIAssistantScreen from '../screens/web/WebAIAssistantScreen';
import WebApartmentGroupScreen from '../screens/web/WebApartmentGroupScreen';
import WebAdminConsoleScreen from '../screens/web/admin/WebAdminConsoleScreen';
import { withAdminGuard } from '../screens/web/admin/AdminGate';
import WebApartmentPreferencesScreen from '../screens/web/WebApartmentPreferencesScreen';
import WebOccupationPickerScreen from '../screens/web/WebOccupationPickerScreen';
import WebPlanComparisonScreen from '../screens/web/WebPlanComparisonScreen';
import WebManageSubscriptionScreen from '../screens/web/WebManageSubscriptionScreen';
import WebPaymentMethodsScreen from '../screens/web/WebPaymentMethodsScreen';
import WebDiagnosticScreen from '../screens/web/WebDiagnosticScreen';

import WebRoommateOnboardingScreen from '../screens/web/WebRoommateOnboardingScreen';
import WebPlaceSeekerOnboardingScreen from '../screens/web/WebPlaceSeekerOnboardingScreen';
import WebAcceptGroupInviteScreen from '../screens/web/WebAcceptGroupInviteScreen';
import WebBackgroundCheckScreen from '../screens/web/WebBackgroundCheckScreen';
import WebBlockedUsersScreen from '../screens/web/WebBlockedUsersScreen';
import WebBoostManagementScreen from '../screens/web/WebBoostManagementScreen';
import WebBoostPacksScreen from '../screens/web/WebBoostPacksScreen';
import WebBrowseRenterGroupsScreenImpl from '../screens/web/WebBrowseRenterGroupsScreen';
import WebPiGroupsScreen from '../screens/web/WebPiGroupsScreen';
import WebPiGroupDetailScreen from '../screens/web/WebPiGroupDetailScreen';
import WebPiInviteScreen from '../screens/web/WebPiInviteScreen';
import WebPiReplacementVoteScreen from '../screens/web/WebPiReplacementVoteScreen';
import WebAiGroupInviteScreen from '../screens/web/WebAiGroupInviteScreen';
import WebListingGroupsScreen from '../screens/web/WebListingGroupsScreen';
import WebGroupApartmentSuggestionsScreen from '../screens/web/WebGroupApartmentSuggestionsScreen';
import WebRequestJoinGroupScreen from '../screens/web/WebRequestJoinGroupScreen';
import WebJoinRequestsScreen from '../screens/web/WebJoinRequestsScreen';
import WebGroupInviteScreen from '../screens/web/WebGroupInviteScreen';
import WebGroupInfoScreen from '../screens/web/WebGroupInfoScreen';
import WebNewGroupScreen from '../screens/web/WebNewGroupScreen';
import WebListingPerformanceScreen from '../screens/web/WebListingPerformanceScreen';
import WebComparativeInsightsScreen from '../screens/web/WebComparativeInsightsScreen';
import WebInquiryTrendsScreen from '../screens/web/WebInquiryTrendsScreen';
import WebRevenueOverviewScreen from '../screens/web/WebRevenueOverviewScreen';
import WebBillingHistoryScreen from '../screens/web/WebBillingHistoryScreen';
import WebGroupMatchesScreen from '../screens/web/WebGroupMatchesScreen';
import WebGroupOutreachScreen from '../screens/web/WebGroupOutreachScreen';
import WebRenterGroupDetailScreen from '../screens/web/WebRenterGroupDetailScreen';
import WebJoinTeamScreen from '../screens/web/WebJoinTeamScreen';
import WebInviteRoommatesScreen from '../screens/web/WebInviteRoommatesScreen';
import WebPromoteAdminScreen from '../screens/web/WebPromoteAdminScreen';
import WebOnboardingScreen from '../screens/web/WebOnboardingScreen';
import WebSharedMediaScreen from '../screens/web/WebSharedMediaScreen';
import WebChatScreen from '../screens/web/WebChatScreen';
import WebCreateListingScreen from '../screens/web/WebCreateListingScreen';
import WebDownloadDataScreen from '../screens/web/WebDownloadDataScreen';
import WebForgotPasswordScreen from '../screens/web/WebForgotPasswordScreen';
import WebNewPasswordScreen from '../screens/web/WebNewPasswordScreen';
import WebResetEmailSentScreen from '../screens/web/WebResetEmailSentScreen';
import WebPrivacySecurityScreen from '../screens/web/WebPrivacySecurityScreen';
import WebAboutInAppScreen from '../screens/web/WebAboutInAppScreen';
// WebCompanyGroupInviteScreen (hardcoded sample renters: "Alex K.", "Maya R.", match scores) is not routed; WebCompanyGroupInvite → coming soon.
import WebHostBrowseRentersScreenImpl from '../screens/web/host/WebHostBrowseRentersScreen';
import WebGroupSetupScreen from '../screens/web/WebGroupSetupScreen';
import WebHostAnalyticsScreen from '../screens/web/WebHostAnalyticsScreen';
import WebHostDashboardScreen from '../screens/web/WebHostDashboardScreen';
import WebHostInquiriesScreen from '../screens/web/WebHostInquiriesScreen';
import WebHostListingDetailScreen from '../screens/web/WebHostListingDetailScreen';
import WebListingDetailScreen from '../screens/web/WebListingDetailScreen';
import WebHostPublicProfileScreen from '../screens/web/WebHostPublicProfileScreen';
import WebHostReviewsScreen from '../screens/web/WebHostReviewsScreen';
import WebInterestedUsersScreen from '../screens/web/WebInterestedUsersScreen';
import WebInviteFriendsScreen from '../screens/web/WebInviteFriendsScreen';
import WebListingBoostScreen from '../screens/web/WebListingBoostScreen';
import WebMatchesListScreen from '../screens/web/WebMatchesListScreen';
import WebMatchPrioritiesScreen from '../screens/web/WebMatchPrioritiesScreen';
import WebMyGroupScreen from '../screens/web/WebMyGroupScreen';
import WebMyListingsScreen from '../screens/web/WebMyListingsScreen';
import WebMyReportsScreen from '../screens/web/WebMyReportsScreen';
import WebNotificationPreferencesScreen from '../screens/web/WebNotificationPreferencesScreen';
import WebNotificationsScreen from '../screens/web/WebNotificationsScreen';
import WebMoveInCheckInScreen from '../screens/web/WebMoveInCheckInScreen';
import WebMoveInSuccessScreen from '../screens/web/WebMoveInSuccessScreen';
import WebOpenGroupsScreen from '../screens/web/WebOpenGroupsScreen';
import WebPaymentScreen from '../screens/web/WebPaymentScreen';
import WebPiAutoMatchSettingsScreen from '../screens/web/WebPiAutoMatchSettingsScreen';
import WebPrivacyPolicyScreen from '../screens/web/WebPrivacyPolicyScreen';
import WebProfileQuestionnaireScreen from '../screens/web/WebProfileQuestionnaireScreen';
import WebProfileViewsScreen from '../screens/web/WebProfileViewsScreen';
import WebPropertyReviewsScreen from '../screens/web/WebPropertyReviewsScreen';
import WebRedeemPromoScreen from '../screens/web/WebRedeemPromoScreen';
import WebRenterProfileDetailScreenImpl from '../screens/web/WebRenterProfileDetailScreen';
import WebRoommateDetailScreen from '../screens/web/WebRoommateDetailScreen';
import WebHostPricingScreen from '../screens/web/WebHostPricingScreen';
import WebHostSubscriptionScreen from '../screens/web/WebHostSubscriptionScreen';
import WebCompatibilityMatrixScreen from '../screens/web/WebCompatibilityMatrixScreen';
import WebSavedListingsScreen from '../screens/web/WebSavedListingsScreen';
import WebSavedSearchesScreen from '../screens/web/WebSavedSearchesScreen';
import WebTeamManagementScreen from '../screens/web/WebTeamManagementScreen';
import WebTermsOfServiceScreen from '../screens/web/WebTermsOfServiceScreen';
import WebVerificationScreen from '../screens/web/WebVerificationScreen';
import WebVerificationPendingScreen from '../screens/web/WebVerificationPendingScreen';
import WebEventsScreen from '../screens/web/WebEventsScreen';
import WebEventDetailScreen from '../screens/web/WebEventDetailScreen';
import WebCreateEventScreen from '../screens/web/WebCreateEventScreen';
import WebTestimonialsScreen from '../screens/web/WebTestimonialsScreen';
import WebMyInterestsScreen from '../screens/web/WebMyInterestsScreen';
import WebLifestyleQuestionsScreen from '../screens/web/WebLifestyleQuestionsScreen';
// Affiliate program paused for the preview: affiliate routes show a coming-soon page.
import AffiliateComingSoonScreen from '../screens/shared/AffiliateComingSoonScreen';
import WebRenterReviewsScreen from '../screens/web/WebRenterReviewsScreen';
import WebWhoLikedMeScreen from '../screens/web/WebWhoLikedMeScreen';
import WebWriteTestimonialScreen from '../screens/web/WebWriteTestimonialScreen';
import { gateScreen, RENTER_BROWSE_OFF_COPY } from '../utils/gateScreen';
import { HOST_RENTER_BROWSE_ENABLED } from '../constants/noLicenseFlags';
// ONE flag (constants/noLicenseFlags.ts HOST_RENTER_BROWSE_ENABLED, default on) turns off host-side renter browsing on the web too.
const WebAgentBrowseRentersScreen = gateScreen(WebAgentBrowseRentersScreenImpl, HOST_RENTER_BROWSE_ENABLED, RENTER_BROWSE_OFF_COPY);
const WebCompanyBrowseRentersScreen = gateScreen(WebCompanyBrowseRentersScreenImpl, HOST_RENTER_BROWSE_ENABLED, RENTER_BROWSE_OFF_COPY);
const WebHostBrowseRentersScreen = gateScreen(WebHostBrowseRentersScreenImpl, HOST_RENTER_BROWSE_ENABLED, RENTER_BROWSE_OFF_COPY);
const WebBrowseRenterGroupsScreen = gateScreen(WebBrowseRenterGroupsScreenImpl, HOST_RENTER_BROWSE_ENABLED, RENTER_BROWSE_OFF_COPY);
const WebRenterProfileDetailScreen = gateScreen(WebRenterProfileDetailScreenImpl, HOST_RENTER_BROWSE_ENABLED, RENTER_BROWSE_OFF_COPY);

export type RootStackParamList = {
  WebAdmin: undefined;
  WebPrivacyPolicy: undefined;
  WebTermsOfService: undefined;
  Login: undefined;
  Main: undefined;
  OnboardingProfile: undefined;
  OnboardingHostType: undefined;
  HostCompanySetup: undefined;
  HostAgentSetup: undefined;
  OnboardingPlan: undefined;
  Plans: undefined;
  Payment: undefined;
  Notifications: undefined;
  OccupationPicker: undefined;
  LifestyleQuestions: undefined;
  JoinTeam: { inviteId: string };
  WebMessages: undefined;
};

// /diagnostic exposes account and database details: admins only (same guard as /admin).
const GuardedDiagnosticScreen = withAdminGuard(WebDiagnosticScreen);

const Stack = createNativeStackNavigator<RootStackParamList>();

function MainScreen() {
  const { user, activeMode } = useAuth();
  const navigation = (require('@react-navigation/native').useNavigation as any)();
  const route = user ? getInitialRoute(user) : 'RenterTabs';
  const [stableRoute, setStableRoute] = useState(route);

  useEffect(() => {
    if (route !== stableRoute) {
      setStableRoute(route);
    }
  }, [activeMode, user?.role, user?.hostType]);

  const isDesktopWebHost = Platform.OS === 'web'
    && stableRoute === 'HostTabs'
    && typeof window !== 'undefined'
    && (window.innerWidth || 0) >= 768;

  useEffect(() => {
    if (!isDesktopWebHost) return;
    const ht = (user as any)?.hostType;
    const role = (user as any)?.role;
    let target = 'WebHostDashboard';
    if (ht === 'company' || role === 'company') target = 'WebCompanyDashboard';
    else if (ht === 'agent' || role === 'agent') target = 'WebAgentGroups'; // agent dashboard hidden in preview
    const t = setTimeout(() => {
      try {
        const state = navigation.getState?.();
        const current = state?.routes?.[state.index]?.name;
        if (current === 'Main') {
          navigation.reset({ index: 0, routes: [{ name: target as any }] });
        }
      } catch { /* no-op */ }
    }, 0);
    return () => clearTimeout(t);
  }, [isDesktopWebHost, user?.hostType, user?.role]);

  if (stableRoute === 'HostTabs') return <HostTabNavigator />;
  return <RenterTabNavigator />;
}

export const RootNavigator = () => {
  const { user, isLoading, passwordRecoveryMode, clearPasswordRecovery, logout, completeOnboardingStep, refreshSession } = useAuth();
  const { theme } = useTheme();
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [intentCompletedForUserId, setIntentCompletedForUserId] = useState<string | null>(null);
  const [intentCheckDone, setIntentCheckDone] = useState(false);
  const [hasPendingInvite, setHasPendingInvite] = useState(false);
  const [pendingInviteChecked, setPendingInviteChecked] = useState(false);
  const [showWebLogin, setShowWebLogin] = useState(false);

  // A social provider sent the visitor back with an error (cancelled, signup off, ...): show it on the login screen.
  useEffect(() => {
    if (Platform.OS !== 'web' || user || !peekOAuthError()) return;
    let tries = 0;
    const t = setInterval(() => {
      tries += 1;
      if (navigationRef.isReady()) {
        clearInterval(t);
        try { navigationRef.navigate('Login' as never); } catch { /* ignore */ }
      } else if (tries > 20) clearInterval(t);
    }, 100);
    return () => clearInterval(t);
  }, [user]);

  useEffect(() => {
    if (!user?.id || user.role !== 'renter') {
      setIntentCheckDone(true);
      return;
    }
    if (user.profileData?.apartment_search_type) {
      setIntentCompletedForUserId(user.id);
      setIntentCheckDone(true);
      return;
    }
    if (intentCompletedForUserId === user.id) {
      setIntentCheckDone(true);
      return;
    }
    AsyncStorage.getItem('@rhome/renter_intent').then(saved => {
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (parsed.apartment_search_type) {
            setIntentCompletedForUserId(user.id);
          }
        } catch (_) {}
      }
      setIntentCheckDone(true);
    }).catch(() => setIntentCheckDone(true));
  }, [user?.id, user?.profileData?.apartment_search_type]);

  useEffect(() => {
    StorageService.isOnboardingCompleted().then((completed) => {
      if (!completed) {
        StorageService.setOnboardingCompleted(true);
      }
      setShowOnboarding(false);
      setOnboardingChecked(true);
    });
  }, []);

  useEffect(() => {
    AsyncStorage.getItem('pending_invite_code').then(val => {
      setHasPendingInvite(!!val);
      setPendingInviteChecked(true);
    });
  }, []);

  useEffect(() => {
    if (!user || !pendingInviteChecked) return;
    const consumePendingInvite = async () => {
      const code = await AsyncStorage.getItem('pending_invite_code');
      if (!code) return;
      await AsyncStorage.removeItem('pending_invite_code');
      setHasPendingInvite(false);
      await AsyncStorage.setItem('pending_group_join_code', code);
    };
    consumePendingInvite();
  }, [user, pendingInviteChecked]);

  const handleOnboardingComplete = useCallback(() => {
    StorageService.setOnboardingCompleted(true);
    setShowOnboarding(false);
  }, []);

  const step = user?.onboardingStep || 'complete';
  const isHostProfessional = !!user && user.role === 'host' && (user.hostType === 'agent' || user.hostType === 'company');
  const shouldSkipProfile = false;
  const shouldSkipHostType = !!user && step === 'hostType' && user.role === 'host' && !!user.hostType;

  useEffect(() => {
    if (shouldSkipProfile) {
      completeOnboardingStep(user!.hostType ? 'plan' : 'hostType');
    } else if (shouldSkipHostType) {
      completeOnboardingStep('plan');
    }
  }, [shouldSkipProfile, shouldSkipHostType]);

  if (isLoading || !onboardingChecked) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.backgroundRoot }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  if (showOnboarding) {
    handleOnboardingComplete();
    return (
      <View style={[styles.loading, { backgroundColor: theme.backgroundRoot }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  if (passwordRecoveryMode) {
    return (
      <NewPasswordScreen onComplete={async () => {
        clearPasswordRecovery();
        try { await logout(); } catch {}
      }} />
    );
  }

  if (!user) {
    return (
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {Platform.OS === 'web' && !showWebLogin ? (
          <>
            <Stack.Screen name="WebHome" component={WebHomeScreen} />
            <Stack.Screen name="WebHowItWorks" component={WebHowItWorksScreen} />
            <Stack.Screen name="WebPricing" component={WebPricingScreen} />
            <Stack.Screen name="WebAbout" component={WebAboutScreen} />
            <Stack.Screen name="WebDownload" component={WebDownloadScreen} />
            <Stack.Screen name="WebFAQ" component={WebFAQScreen} />
            <Stack.Screen name="WebContact" component={WebContactScreen} />
            <Stack.Screen name="WebExplore" component={WebExploreScreen} />
            <Stack.Screen name="WebRoommates" component={WebRoommatesScreen} />
            <Stack.Screen name="WebGroups" component={WebGroupsScreen} />
            <Stack.Screen name="WebMessages" component={WebMessagesScreen} />
            <Stack.Screen name="WebProfile" component={WebProfileScreen} />
            <Stack.Screen name="WebSettings" component={WebSettingsScreen} />
            <Stack.Screen name="WebPlans" component={WebPlansScreen} />
            <Stack.Screen name="WebSignUp" component={WebSignUpScreen} />
            <Stack.Screen name="WebAgentDashboard" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebAgentGroups" component={WebAgentGroupsScreen} />
            <Stack.Screen name="WebAgentBuildGroup" component={WebAgentBuildGroupScreen} />
            <Stack.Screen name="WebAgentShortlists" component={WebAgentShortlistsScreen} />
            <Stack.Screen name="WebAgentBrowseRenters" component={WebAgentBrowseRentersScreen} />
            <Stack.Screen name="WebAgentChat" component={WebAgentChatScreen} />
            <Stack.Screen name="WebAgentSettings" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebAgentAIPairing" component={WebAgentAIPairingScreen} />
            <Stack.Screen name="WebAgentGroupDetail" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebAgentOnboarding" component={WebAgentOnboardingScreen} />
            <Stack.Screen name="WebAgentRevenue" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebAgentTopAgent" component={WebAgentTopAgentScreen} />
            <Stack.Screen name="WebCompanyDashboard" component={WebCompanyDashboardScreen} />
            <Stack.Screen name="WebCompanyPipeline" component={WebCompanyPipelineScreen} />
            <Stack.Screen name="WebCompanyListings" component={WebCompanyListingsScreen} />
            <Stack.Screen name="WebCompanyListingsLegacy" component={WebCompanyListingsScreen} />
            <Stack.Screen name="WebCompanyTeam" component={WebCompanyTeamScreen} />
            <Stack.Screen name="WebAssignListings" component={WebAssignListingsScreen} />
            <Stack.Screen name="WebCompanyAnalytics" component={WebCompanyAnalyticsScreen} />
            <Stack.Screen name="WebCompanyMessages" component={WebCompanyMessagesScreen} />
            <Stack.Screen name="WebCompanySettings" component={WebCompanySettingsScreen} />
            <Stack.Screen name="WebCompanyBrowseRenters" component={WebCompanyBrowseRentersScreen} />
            <Stack.Screen name="WebCompanyGroups" component={WebCompanyGroupsScreen} />
            <Stack.Screen name="WebCompanyRevenue" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebCompanyAIPair" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebCompanyOnboarding" component={WebCompanyOnboardingScreen} />
            <Stack.Screen name="WebCompanyProfile" component={WebCompanyProfileScreen} />
            <Stack.Screen name="WebActivityFeed" component={WebActivityFeedScreen} />
            <Stack.Screen name="WebAIAssistant" component={WebAIAssistantScreen} />
            <Stack.Screen name="WebApartmentGroup" component={WebApartmentGroupScreen} />
            <Stack.Screen name="WebAdmin" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminDashboard" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminUsers" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminModeration" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebModerationQueue" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminSettings" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminPromotions" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminNotifications" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminSupport" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebApartmentPreferences" component={WebApartmentPreferencesScreen} />
            <Stack.Screen name="WebOccupationPicker" component={WebOccupationPickerScreen} />
            <Stack.Screen name="WebPlanComparison" component={WebPlansScreen} />
            <Stack.Screen name="WebManageSubscription" component={WebManageSubscriptionScreen} />
            <Stack.Screen name="WebPaymentMethods" component={WebPaymentMethodsScreen} />
            <Stack.Screen name="WebDiagnostic" component={GuardedDiagnosticScreen} />
            <Stack.Screen name="WebRoommateOnboarding" component={WebRoommateOnboardingScreen} />
            <Stack.Screen name="WebPlaceSeekerOnboarding" component={WebPlaceSeekerOnboardingScreen} />
            <Stack.Screen name="WebAcceptGroupInvite" component={WebAcceptGroupInviteScreen} />
            <Stack.Screen name="WebBackgroundCheck" component={WebBackgroundCheckScreen} />
            <Stack.Screen name="WebBlockedUsers" component={WebBlockedUsersScreen} />
            <Stack.Screen name="WebBoostManagement" component={WebBoostManagementScreen} />
            <Stack.Screen name="WebBoostPacks" component={WebBoostPacksScreen} />
            <Stack.Screen name="WebBrowseRenterGroups" component={WebBrowseRenterGroupsScreen} />
            <Stack.Screen name="WebPiGroups" component={WebPiGroupsScreen} />
            <Stack.Screen name="WebPiGroupDetail" component={WebPiGroupDetailScreen} />
            <Stack.Screen name="WebPiInvite" component={WebPiInviteScreen} />
            <Stack.Screen name="WebPiReplacementVote" component={WebPiReplacementVoteScreen} />
            <Stack.Screen name="WebAiGroupInvite" component={WebAiGroupInviteScreen} />
            <Stack.Screen name="WebListingGroups" component={WebListingGroupsScreen} />
            <Stack.Screen name="WebGroupApartmentSuggestions" component={WebGroupApartmentSuggestionsScreen} />
            <Stack.Screen name="WebRequestJoinGroup" component={WebRequestJoinGroupScreen} />
            <Stack.Screen name="WebJoinRequests" component={WebJoinRequestsScreen} />
            <Stack.Screen name="WebGroupInvite" component={WebGroupInviteScreen} />
            <Stack.Screen name="WebGroupInfo" component={WebGroupInfoScreen} />
            <Stack.Screen name="WebNewGroup" component={WebNewGroupScreen} />
            <Stack.Screen name="WebListingPerformance" component={WebListingPerformanceScreen} />
            <Stack.Screen name="WebComparativeInsights" component={WebComparativeInsightsScreen} />
            <Stack.Screen name="WebInquiryTrends" component={WebInquiryTrendsScreen} />
            <Stack.Screen name="WebRevenueOverview" component={WebRevenueOverviewScreen} />
            <Stack.Screen name="WebBillingHistory" component={WebBillingHistoryScreen} />
            <Stack.Screen name="WebGroupMatches" component={WebGroupMatchesScreen} />
            <Stack.Screen name="WebGroupOutreach" component={WebGroupOutreachScreen} />
            <Stack.Screen name="WebRenterGroupDetail" component={WebRenterGroupDetailScreen} />
            <Stack.Screen name="WebJoinTeam" component={WebJoinTeamScreen} />
            <Stack.Screen name="WebInviteRoommates" component={WebInviteRoommatesScreen} />
            <Stack.Screen name="WebPromoteAdmin" component={WebPromoteAdminScreen} />
            <Stack.Screen name="WebOnboarding" component={WebOnboardingScreen} />
            <Stack.Screen name="WebSharedMedia" component={WebSharedMediaScreen} />
            <Stack.Screen name="WebChat" component={WebChatScreen} />
            <Stack.Screen name="WebCreateListing" component={WebCreateListingScreen} />
            <Stack.Screen name="WebDownloadData" component={WebDownloadDataScreen} />
            <Stack.Screen name="WebForgotPassword" component={WebForgotPasswordScreen} />
            <Stack.Screen name="WebNewPassword" component={WebNewPasswordScreen} />
            <Stack.Screen name="WebResetEmailSent" component={WebResetEmailSentScreen} />
            <Stack.Screen name="WebPrivacySecurity" component={WebPrivacySecurityScreen} />
            <Stack.Screen name="WebAboutInApp" component={WebAboutInAppScreen} />
            <Stack.Screen name="WebCompanyGroupInvite" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebHostBrowseRenters" component={WebHostBrowseRentersScreen} />
            <Stack.Screen name="WebGroupSetup" component={WebGroupSetupScreen} />
            <Stack.Screen name="WebHostAnalytics" component={WebHostAnalyticsScreen} />
            <Stack.Screen name="WebHostDashboard" component={WebHostDashboardScreen} />
            <Stack.Screen name="WebHostOnboarding" component={WebHostOnboardingScreen} />
            <Stack.Screen name="WebPaymentSuccess" component={WebPaymentSuccessScreen} />
            <Stack.Screen name="WebHostInquiries" component={WebHostInquiriesScreen} />
            <Stack.Screen name="WebHostListingDetail" component={WebHostListingDetailScreen} />
            <Stack.Screen name="WebHostPublicProfile" component={WebHostPublicProfileScreen} />
            <Stack.Screen name="WebHostReviews" component={WebHostReviewsScreen} />
            <Stack.Screen name="WebInterestedUsers" component={WebInterestedUsersScreen} />
            <Stack.Screen name="WebInviteFriends" component={WebInviteFriendsScreen} />
            <Stack.Screen name="WebListingBoost" component={WebListingBoostScreen} />
            <Stack.Screen name="WebMatchesList" component={WebMatchesListScreen} />
            <Stack.Screen name="WebMatchPriorities" component={WebMatchPrioritiesScreen} />
            <Stack.Screen name="WebMyGroup" component={WebMyGroupScreen} />
            <Stack.Screen name="WebMyListings" component={WebMyListingsScreen} />
            <Stack.Screen name="WebMyReports" component={WebMyReportsScreen} />
            <Stack.Screen name="WebNotificationPreferences" component={WebNotificationPreferencesScreen} />
            <Stack.Screen name="WebNotifications" component={WebNotificationsScreen} />
            <Stack.Screen name="WebOpenGroups" component={WebOpenGroupsScreen} />
            <Stack.Screen name="WebPayment" component={WebPaymentScreen} />
            <Stack.Screen name="WebPiAutoMatchSettings" component={WebPiAutoMatchSettingsScreen} />
            <Stack.Screen name="WebPrivacyPolicy" component={WebPrivacyPolicyScreen} />
            <Stack.Screen name="WebProfileQuestionnaire" component={WebProfileQuestionnaireScreen} />
            <Stack.Screen name="WebProfileViews" component={WebProfileViewsScreen} />
            <Stack.Screen name="WebPropertyReviews" component={WebPropertyReviewsScreen} />
            <Stack.Screen name="WebMoveInCheckIn" component={WebMoveInCheckInScreen} />
            <Stack.Screen name="WebMoveInSuccess" component={WebMoveInSuccessScreen} />
            <Stack.Screen name="WebRedeemPromo" component={WebRedeemPromoScreen} />
            <Stack.Screen name="WebRenterProfileDetail" component={WebRenterProfileDetailScreen} />
            <Stack.Screen name="WebRoommateDetail" component={WebRoommateDetailScreen} />
            <Stack.Screen name="WebHostPricing" component={WebHostPricingScreen} />
            <Stack.Screen name="WebHostSubscription" component={WebHostSubscriptionScreen} />
            <Stack.Screen name="WebCompatibilityMatrix" component={WebCompatibilityMatrixScreen} />
            <Stack.Screen name="WebListingDetail" component={WebListingDetailScreen} />
            <Stack.Screen name="WebSavedListings" component={WebSavedListingsScreen} />
            <Stack.Screen name="WebSavedSearches" component={WebSavedSearchesScreen} />
            <Stack.Screen name="WebTeamManagement" component={WebTeamManagementScreen} />
            <Stack.Screen name="WebTermsOfService" component={WebTermsOfServiceScreen} />
            <Stack.Screen name="WebVerification" component={WebVerificationScreen} />
            <Stack.Screen name="WebVerificationPending" component={WebVerificationPendingScreen} />
            <Stack.Screen name="WebEvents" component={WebEventsScreen} />
            <Stack.Screen name="WebEventDetail" component={WebEventDetailScreen} />
            <Stack.Screen name="WebCreateEvent" component={WebCreateEventScreen} />
            <Stack.Screen name="WebTestimonials" component={WebTestimonialsScreen} />
            <Stack.Screen name="WebMyInterests" component={WebMyInterestsScreen} />
            <Stack.Screen name="WebLifestyleQuestions" component={WebLifestyleQuestionsScreen} />
            <Stack.Screen name="WebAffiliateApply" component={AffiliateComingSoonScreen} />
            <Stack.Screen name="WebAffiliateDashboard" component={AffiliateComingSoonScreen} />
            <Stack.Screen name="WebRenterReviews" component={WebRenterReviewsScreen} />
            <Stack.Screen name="WebWhoLikedMe" component={WebWhoLikedMeScreen} />
            <Stack.Screen name="WebWriteTestimonial" component={WebWriteTestimonialScreen} />
          </>
        ) : null}
        <Stack.Screen name="Login" component={LoginScreen} />
        {Platform.OS === 'web' && showWebLogin ? (
          <>
            {/* Draft legal pages must be reachable from the sign-up form too (Legal, Nov 30 2026). */}
            <Stack.Screen name="WebPrivacyPolicy" component={WebPrivacyPolicyScreen} />
            <Stack.Screen name="WebTermsOfService" component={WebTermsOfServiceScreen} />
          </>
        ) : null}
      </Stack.Navigator>
    );
  }

  const needsRenterIntent = user.role === 'renter'
    && intentCheckDone
    && intentCompletedForUserId !== user.id
    && !user.profileData?.apartment_search_type
    && !hasPendingInvite;
  if (needsRenterIntent) {
    return (
      <WhatAreYouLookingForScreen
        onComplete={(action) => {
          if (action === 'create_group') {
            AsyncStorage.setItem('pending_group_create', 'true');
          }
          setIntentCompletedForUserId(user.id);
        }}
      />
    );
  }

  if (shouldSkipProfile || shouldSkipHostType) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  if (step === 'profile' && user.role === 'host') {
    return (
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="OnboardingProfile" component={ProfileQuestionnaireScreen} />
      </Stack.Navigator>
    );
  }

  if (step === 'hostType' && user.role === 'host') {
    return (
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="OnboardingHostType" component={HostTypeSelectScreen} />
        <Stack.Screen name="HostCompanySetup" component={HostCompanySetupScreen} />
        <Stack.Screen name="HostAgentSetup" component={HostAgentSetupScreen} />
      </Stack.Navigator>
    );
  }

  if (step === 'plan') {
    return (
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="OnboardingPlan" component={PlanSelectionScreen} />
      </Stack.Navigator>
    );
  }

  

  return (
    <>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Main" component={MainScreen} />
        {Platform.OS === 'web' ? (
          <>
            <Stack.Screen name="WebAgentDashboard" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebAgentGroups" component={WebAgentGroupsScreen} />
            <Stack.Screen name="WebAgentBuildGroup" component={WebAgentBuildGroupScreen} />
            <Stack.Screen name="WebAgentShortlists" component={WebAgentShortlistsScreen} />
            <Stack.Screen name="WebAgentBrowseRenters" component={WebAgentBrowseRentersScreen} />
            <Stack.Screen name="WebAgentChat" component={WebAgentChatScreen} />
            <Stack.Screen name="WebAgentSettings" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebAgentAIPairing" component={WebAgentAIPairingScreen} />
            <Stack.Screen name="WebAgentGroupDetail" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebAgentOnboarding" component={WebAgentOnboardingScreen} />
            <Stack.Screen name="WebAgentRevenue" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebAgentTopAgent" component={WebAgentTopAgentScreen} />
            <Stack.Screen name="WebCompanyDashboard" component={WebCompanyDashboardScreen} />
            <Stack.Screen name="WebCompanyPipeline" component={WebCompanyPipelineScreen} />
            <Stack.Screen name="WebCompanyListings" component={WebCompanyListingsScreen} />
            <Stack.Screen name="WebCompanyListingsLegacy" component={WebCompanyListingsScreen} />
            <Stack.Screen name="WebCompanyTeam" component={WebCompanyTeamScreen} />
            <Stack.Screen name="WebAssignListings" component={WebAssignListingsScreen} />
            <Stack.Screen name="WebCompanyAnalytics" component={WebCompanyAnalyticsScreen} />
            <Stack.Screen name="WebCompanyMessages" component={WebCompanyMessagesScreen} />
            <Stack.Screen name="WebCompanySettings" component={WebCompanySettingsScreen} />
            <Stack.Screen name="WebCompanyBrowseRenters" component={WebCompanyBrowseRentersScreen} />
            <Stack.Screen name="WebCompanyGroups" component={WebCompanyGroupsScreen} />
            <Stack.Screen name="WebCompanyRevenue" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebCompanyAIPair" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebCompanyOnboarding" component={WebCompanyOnboardingScreen} />
            <Stack.Screen name="WebCompanyProfile" component={WebCompanyProfileScreen} />
            <Stack.Screen name="WebExplore" component={WebExploreScreen} />
            <Stack.Screen name="WebRoommates" component={WebRoommatesScreen} />
            <Stack.Screen name="WebGroups" component={WebGroupsScreen} />
            <Stack.Screen name="WebProfile" component={WebProfileScreen} />
            <Stack.Screen name="WebMessages" component={WebMessagesScreen} />
            <Stack.Screen name="WebSettings" component={WebSettingsScreen} />
            <Stack.Screen name="WebPlans" component={WebPlansScreen} />
            <Stack.Screen name="WebActivityFeed" component={WebActivityFeedScreen} />
            <Stack.Screen name="WebAIAssistant" component={WebAIAssistantScreen} />
            <Stack.Screen name="WebApartmentGroup" component={WebApartmentGroupScreen} />
            <Stack.Screen name="WebAdmin" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminDashboard" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminUsers" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminModeration" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebModerationQueue" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminSettings" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminPromotions" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminNotifications" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminSupport" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebApartmentPreferences" component={WebApartmentPreferencesScreen} />
            <Stack.Screen name="WebOccupationPicker" component={WebOccupationPickerScreen} />
            <Stack.Screen name="WebPlanComparison" component={WebPlansScreen} />
            <Stack.Screen name="WebManageSubscription" component={WebManageSubscriptionScreen} />
            <Stack.Screen name="WebPaymentMethods" component={WebPaymentMethodsScreen} />
            <Stack.Screen name="WebDiagnostic" component={GuardedDiagnosticScreen} />
            <Stack.Screen name="WebRoommateOnboarding" component={WebRoommateOnboardingScreen} />
            <Stack.Screen name="WebPlaceSeekerOnboarding" component={WebPlaceSeekerOnboardingScreen} />
            <Stack.Screen name="WebAcceptGroupInvite" component={WebAcceptGroupInviteScreen} />
            <Stack.Screen name="WebBackgroundCheck" component={WebBackgroundCheckScreen} />
            <Stack.Screen name="WebBlockedUsers" component={WebBlockedUsersScreen} />
            <Stack.Screen name="WebBoostManagement" component={WebBoostManagementScreen} />
            <Stack.Screen name="WebBoostPacks" component={WebBoostPacksScreen} />
            <Stack.Screen name="WebBrowseRenterGroups" component={WebBrowseRenterGroupsScreen} />
            <Stack.Screen name="WebPiGroups" component={WebPiGroupsScreen} />
            <Stack.Screen name="WebPiGroupDetail" component={WebPiGroupDetailScreen} />
            <Stack.Screen name="WebPiInvite" component={WebPiInviteScreen} />
            <Stack.Screen name="WebPiReplacementVote" component={WebPiReplacementVoteScreen} />
            <Stack.Screen name="WebAiGroupInvite" component={WebAiGroupInviteScreen} />
            <Stack.Screen name="WebListingGroups" component={WebListingGroupsScreen} />
            <Stack.Screen name="WebGroupApartmentSuggestions" component={WebGroupApartmentSuggestionsScreen} />
            <Stack.Screen name="WebRequestJoinGroup" component={WebRequestJoinGroupScreen} />
            <Stack.Screen name="WebJoinRequests" component={WebJoinRequestsScreen} />
            <Stack.Screen name="WebGroupInvite" component={WebGroupInviteScreen} />
            <Stack.Screen name="WebGroupInfo" component={WebGroupInfoScreen} />
            <Stack.Screen name="WebNewGroup" component={WebNewGroupScreen} />
            <Stack.Screen name="WebListingPerformance" component={WebListingPerformanceScreen} />
            <Stack.Screen name="WebComparativeInsights" component={WebComparativeInsightsScreen} />
            <Stack.Screen name="WebInquiryTrends" component={WebInquiryTrendsScreen} />
            <Stack.Screen name="WebRevenueOverview" component={WebRevenueOverviewScreen} />
            <Stack.Screen name="WebBillingHistory" component={WebBillingHistoryScreen} />
            <Stack.Screen name="WebGroupMatches" component={WebGroupMatchesScreen} />
            <Stack.Screen name="WebGroupOutreach" component={WebGroupOutreachScreen} />
            <Stack.Screen name="WebRenterGroupDetail" component={WebRenterGroupDetailScreen} />
            <Stack.Screen name="WebJoinTeam" component={WebJoinTeamScreen} />
            <Stack.Screen name="WebInviteRoommates" component={WebInviteRoommatesScreen} />
            <Stack.Screen name="WebPromoteAdmin" component={WebPromoteAdminScreen} />
            <Stack.Screen name="WebOnboarding" component={WebOnboardingScreen} />
            <Stack.Screen name="WebSharedMedia" component={WebSharedMediaScreen} />
            <Stack.Screen name="WebChat" component={WebChatScreen} />
            <Stack.Screen name="WebCreateListing" component={WebCreateListingScreen} />
            <Stack.Screen name="WebDownloadData" component={WebDownloadDataScreen} />
            <Stack.Screen name="WebForgotPassword" component={WebForgotPasswordScreen} />
            <Stack.Screen name="WebNewPassword" component={WebNewPasswordScreen} />
            <Stack.Screen name="WebResetEmailSent" component={WebResetEmailSentScreen} />
            <Stack.Screen name="WebPrivacySecurity" component={WebPrivacySecurityScreen} />
            <Stack.Screen name="WebAboutInApp" component={WebAboutInAppScreen} />
            <Stack.Screen name="WebCompanyGroupInvite" component={AgentToolsComingSoonScreen} />
            <Stack.Screen name="WebHostBrowseRenters" component={WebHostBrowseRentersScreen} />
            <Stack.Screen name="WebGroupSetup" component={WebGroupSetupScreen} />
            <Stack.Screen name="WebHostAnalytics" component={WebHostAnalyticsScreen} />
            <Stack.Screen name="WebHostDashboard" component={WebHostDashboardScreen} />
            <Stack.Screen name="WebHostOnboarding" component={WebHostOnboardingScreen} />
            <Stack.Screen name="WebPaymentSuccess" component={WebPaymentSuccessScreen} />
            <Stack.Screen name="WebHostInquiries" component={WebHostInquiriesScreen} />
            <Stack.Screen name="WebHostListingDetail" component={WebHostListingDetailScreen} />
            <Stack.Screen name="WebHostPublicProfile" component={WebHostPublicProfileScreen} />
            <Stack.Screen name="WebHostReviews" component={WebHostReviewsScreen} />
            <Stack.Screen name="WebInterestedUsers" component={WebInterestedUsersScreen} />
            <Stack.Screen name="WebInviteFriends" component={WebInviteFriendsScreen} />
            <Stack.Screen name="WebListingBoost" component={WebListingBoostScreen} />
            <Stack.Screen name="WebMatchesList" component={WebMatchesListScreen} />
            <Stack.Screen name="WebMatchPriorities" component={WebMatchPrioritiesScreen} />
            <Stack.Screen name="WebMyGroup" component={WebMyGroupScreen} />
            <Stack.Screen name="WebMyListings" component={WebMyListingsScreen} />
            <Stack.Screen name="WebMyReports" component={WebMyReportsScreen} />
            <Stack.Screen name="WebNotificationPreferences" component={WebNotificationPreferencesScreen} />
            <Stack.Screen name="WebNotifications" component={WebNotificationsScreen} />
            <Stack.Screen name="WebOpenGroups" component={WebOpenGroupsScreen} />
            <Stack.Screen name="WebPayment" component={WebPaymentScreen} />
            <Stack.Screen name="WebPiAutoMatchSettings" component={WebPiAutoMatchSettingsScreen} />
            <Stack.Screen name="WebPrivacyPolicy" component={WebPrivacyPolicyScreen} />
            <Stack.Screen name="WebProfileQuestionnaire" component={WebProfileQuestionnaireScreen} />
            <Stack.Screen name="WebProfileViews" component={WebProfileViewsScreen} />
            <Stack.Screen name="WebPropertyReviews" component={WebPropertyReviewsScreen} />
            <Stack.Screen name="WebMoveInCheckIn" component={WebMoveInCheckInScreen} />
            <Stack.Screen name="WebMoveInSuccess" component={WebMoveInSuccessScreen} />
            <Stack.Screen name="WebRedeemPromo" component={WebRedeemPromoScreen} />
            <Stack.Screen name="WebRenterProfileDetail" component={WebRenterProfileDetailScreen} />
            <Stack.Screen name="WebRoommateDetail" component={WebRoommateDetailScreen} />
            <Stack.Screen name="WebHostPricing" component={WebHostPricingScreen} />
            <Stack.Screen name="WebHostSubscription" component={WebHostSubscriptionScreen} />
            <Stack.Screen name="WebCompatibilityMatrix" component={WebCompatibilityMatrixScreen} />
            <Stack.Screen name="WebListingDetail" component={WebListingDetailScreen} />
            <Stack.Screen name="WebSavedListings" component={WebSavedListingsScreen} />
            <Stack.Screen name="WebSavedSearches" component={WebSavedSearchesScreen} />
            <Stack.Screen name="WebTeamManagement" component={WebTeamManagementScreen} />
            <Stack.Screen name="WebTermsOfService" component={WebTermsOfServiceScreen} />
            <Stack.Screen name="WebVerification" component={WebVerificationScreen} />
            <Stack.Screen name="WebVerificationPending" component={WebVerificationPendingScreen} />
            <Stack.Screen name="WebEvents" component={WebEventsScreen} />
            <Stack.Screen name="WebEventDetail" component={WebEventDetailScreen} />
            <Stack.Screen name="WebCreateEvent" component={WebCreateEventScreen} />
            <Stack.Screen name="WebTestimonials" component={WebTestimonialsScreen} />
            <Stack.Screen name="WebMyInterests" component={WebMyInterestsScreen} />
            <Stack.Screen name="WebLifestyleQuestions" component={WebLifestyleQuestionsScreen} />
            <Stack.Screen name="WebAffiliateApply" component={AffiliateComingSoonScreen} />
            <Stack.Screen name="WebAffiliateDashboard" component={AffiliateComingSoonScreen} />
            <Stack.Screen name="WebRenterReviews" component={WebRenterReviewsScreen} />
            <Stack.Screen name="WebWhoLikedMe" component={WebWhoLikedMeScreen} />
            <Stack.Screen name="WebWriteTestimonial" component={WebWriteTestimonialScreen} />
          </>
        ) : null}
        <Stack.Screen
          name="Plans"
          component={PlansScreen}
          options={{
            presentation: 'modal',
            headerShown: false,
            animation: 'slide_from_bottom',
          }}
        />
        <Stack.Screen
          name="Payment"
          component={PaymentScreen}
          options={{
            presentation: 'modal',
            headerShown: false,
            animation: 'slide_from_bottom',
          }}
        />
        <Stack.Screen
          name="Notifications"
          component={NotificationsScreen}
          options={{
            presentation: 'modal',
            headerShown: false,
            animation: 'slide_from_bottom',
          }}
        />
        <Stack.Screen
          name="OccupationPicker"
          component={OccupationPickerScreen}
          options={{
            presentation: 'modal',
            headerShown: false,
            animation: 'slide_from_bottom',
          }}
        />
        <Stack.Screen
          name="LifestyleQuestions"
          component={LifestyleQuestionsScreen}
          options={{
            presentation: 'modal',
            headerShown: false,
            animation: 'slide_from_bottom',
          }}
        />
        <Stack.Screen
          name="JoinTeam"
          component={JoinTeamScreen}
          options={{
            presentation: 'modal',
            headerShown: false,
            animation: 'slide_from_bottom',
          }}
        />
      </Stack.Navigator>
      <ProfileReminderOverlay />
    </>
  );
};

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
