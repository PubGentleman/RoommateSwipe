import { nativeHostOnboardingPending } from '../utils/nativeHostOnboarding';
import { parseNativeDeepLink } from '../utils/nativeDeepLink';
import { Linking } from 'react-native';
import NativeGroupInviteAcceptScreen from '../screens/renter/GroupInviteAcceptScreen';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth, getInitialRoute } from '../contexts/AuthContext';
import { LoginScreen } from '../screens/auth/LoginScreen';
import { peekOAuthError } from '../services/socialAuthService';
import { clearExpiredAuthLinkForSignedInUser, clearPendingExpiredLinkNavigation } from '../utils/authCallbackUrl';
import { consumePendingRedirect, readPendingRedirect, savePendingRedirect, resolveRedirectTarget, isPendingGroupInviteRedirect, normalizeGroupInvitePath } from '../utils/pendingRedirect';
import { consumePendingNativeDeepLink, getNativeDeepLinkNavigationArgs, peekPendingNativeDeepLink, subscribePendingNativeDeepLink } from '../utils/nativeDeepLink';
import { navigationRef } from './navigationRef';
import { NewPasswordScreen } from '../screens/auth/NewPasswordScreen';
import { ProfileQuestionnaireScreen } from '../screens/shared/ProfileQuestionnaireScreen';
import { PlanSelectionScreen } from '../screens/shared/PlanSelectionScreen';
import { HostTypeSelectScreen } from '../screens/host/onboarding/HostTypeSelectScreen';
import { hostRoleAlreadyChosen } from '../utils/signupHostRoles';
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
import WebDiscoverScreen, { WebExploreAliasScreen, WebRoommatesAliasScreen } from '../screens/web/WebDiscoverScreen';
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
import WebCityAreasScreen from '../screens/web/marketing/WebCityAreasScreen';
import CityAreasScreen from '../screens/shared/CityAreasScreen';
import HelpFaqScreen from '../screens/shared/HelpFaqScreen';
import WebAgentGroupsScreen from '../screens/web/agent/WebAgentGroupsScreen';
import WebAgentBuildGroupScreen from '../screens/web/agent/WebAgentBuildGroupScreen';
import WebAgentShortlistsScreen from '../screens/web/agent/WebAgentShortlistsScreen';
import WebAgentBrowseRentersScreenImpl from '../screens/web/agent/WebAgentBrowseRentersScreen';
import WebAgentChatScreen from '../screens/web/agent/WebAgentChatScreen';
import WebAgentAIPairingScreen from '../screens/web/agent/WebAgentAIPairingScreen';
import WebAgentOnboardingScreen from '../screens/web/agent/WebAgentOnboardingScreen';
import AgentToolsComingSoonScreen from '../screens/shared/AgentToolsComingSoonScreen';
import WebAgentSettingsScreen from '../screens/web/agent/WebAgentSettingsScreen';
import LicenseVerificationRoute from '../screens/shared/LicenseVerificationRoute';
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
import WebProfileBoostScreen from '../screens/web/WebProfileBoostScreen';
import BoostInviteCodeScreen from '../screens/shared/BoostInviteCodeScreen';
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
import WebRoommateGroupDetailScreen from '../screens/web/WebRoommateGroupDetailScreen';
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
import WebNotFoundScreen from '../screens/web/WebNotFoundScreen';
import WebReferralInviteScreen from '../screens/web/WebReferralInviteScreen';
import WebOfferLinkScreen from '../screens/web/WebOfferLinkScreen';
import { offerCodeFromUrl, savePendingOfferCode, loadPendingOfferCode, clearPendingOfferCode } from '../utils/offerLink';
import { redeemOfferLink } from '../services/offerLinkService';
import WebUnsubscribeScreen from '../screens/web/WebUnsubscribeScreen';
import WebSignedOutGateScreen from '../screens/web/WebSignedOutGateScreen';
import { isSignedOutPublicRoute } from './signedOutRoutes';
import WelcomeHeroScreen from '../screens/welcome/WelcomeHeroScreen';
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
import { StackActions, useNavigation } from '@react-navigation/native';
import { roleScreen } from '../components/RoleGate';
import BirthdayGateScreen from '../screens/auth/BirthdayGateScreen';
import UpdateRequiredScreen from '../screens/auth/UpdateRequiredScreen';
import { useUpdateRequired } from '../hooks/useUpdateRequired';
import { isAccountPaused, needsBirthday, needsProfileQuestionnaire } from '../utils/onboardingGate';
import { needsTermsConsent } from '../utils/legalConsent';
import ConsentGateScreen from '../screens/auth/ConsentGateScreen';
import PiProfileOverlays from '../components/PiProfileOverlays';
import PrivacyPolicyScreen from '../screens/shared/PrivacyPolicyScreen';
import TermsOfServiceScreen from '../screens/shared/TermsOfServiceScreen';
import FairHousingScreen from '../screens/shared/FairHousingScreen';
import { nativeLegalScreenOptions } from './legalHeaderOptions';
import { ROLE_HOME_WEB, resolveAppRole } from '../utils/roleAccess';
import WebMyReportsScreen from '../screens/web/WebMyReportsScreen';
import WebNotificationPreferencesScreen from '../screens/web/WebNotificationPreferencesScreen';
import WebNotificationsScreen from '../screens/web/WebNotificationsScreen';
import WebMoveInCheckInScreen from '../screens/web/WebMoveInCheckInScreen';
import WebMoveInSuccessScreen from '../screens/web/WebMoveInSuccessScreen';
import WebOpenGroupsScreen from '../screens/web/WebOpenGroupsScreen';
import WebGroupSwipeScreen from '../screens/web/WebGroupSwipeScreen';
import WebHostShowingsScreen from '../screens/web/host/WebHostShowingsScreen';
import WebHostInviteGroupsScreen from '../screens/web/host/WebHostInviteGroupsScreen';
import HostGroupInvitesScreen from '../screens/host/HostGroupInvitesScreen';
import WebPaymentScreen from '../screens/web/WebPaymentScreen';
import WebPiAutoMatchSettingsScreen from '../screens/web/WebPiAutoMatchSettingsScreen';
import WebPrivacyPolicyScreen from '../screens/web/WebPrivacyPolicyScreen';
import WebProfileQuestionnaireScreen from '../screens/web/WebProfileQuestionnaireScreen';
import WebProfileViewsScreen from '../screens/web/WebProfileViewsScreen';
import WebPropertyReviewsScreen from '../screens/web/WebPropertyReviewsScreen';
import OfferRedeemRedirectScreen from '../screens/shared/OfferRedeemRedirectScreen';
import WebRenterProfileDetailScreenImpl from '../screens/web/WebRenterProfileDetailScreen';
import WebRoommateDetailScreen from '../screens/web/WebRoommateDetailScreen';
import WebHostPricingScreen from '../screens/web/WebHostPricingScreen';
import WebHostSubscriptionScreen from '../screens/web/WebHostSubscriptionScreen';
import WebCompatibilityMatrixScreen from '../screens/web/WebCompatibilityMatrixScreen';
import WebSavedListingsScreen from '../screens/web/WebSavedListingsScreen';
import WebMyApartmentsScreen from '../screens/web/WebMyApartmentsScreen';
import WebSavedSearchesScreen from '../screens/web/WebSavedSearchesScreen';
import WebTeamManagementScreen from '../screens/web/WebTeamManagementScreen';
import WebTermsOfServiceScreen from '../screens/web/WebTermsOfServiceScreen';
import WebFairHousingScreen from '../screens/web/WebFairHousingScreen';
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
  LicenseVerification: undefined;
  WebAdmin: undefined;
  WebApplications: undefined;
  WebPrivacyPolicy: undefined;
  WebTermsOfService: undefined;
  WebFairHousing: undefined;
  WebCityAreas: undefined;
  WebPricing: undefined;
  WebCityArea: { slug: string };
  CityAreas: undefined;
  HelpFaq: undefined;
  CityArea: { slug: string };
  Login: { mode?: 'signup' } | undefined;
  WelcomeHero: undefined;
  NotFound: undefined;
  WebReferralInvite: { code: string } | undefined;
  WebOfferLink: { code: string } | undefined;
  WebUnsubscribe: undefined;
  Main: undefined;
  OnboardingProfile: undefined;
  ConsentGate: undefined;
  TermsOfService: undefined;
  PrivacyPolicy: undefined;
  FairHousing: undefined;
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
  WebDiscover: { tab?: 'rooms' | 'roommates' } | undefined;
  WebMessages: undefined;
  WebMyApartments: undefined;
  WebHostGroupInvites: undefined;
  WebProfileBoost: undefined;
  BoostInviteCode: undefined;
  WebRoommateGroupDetail: { id: string; groupId?: string; listing?: any };
};

// /diagnostic exposes account and database details: admins only (same guard as /admin).
const GuardedDiagnosticScreen = withAdminGuard(WebDiagnosticScreen);

const Stack = createNativeStackNavigator<RootStackParamList>();

// Signed-out visitors only see public pages; every other linkable route shows the sign-in gate (never the member app shell).
// Dec 27 2026: the host Applications page was replaced by Inquiries. The legacy /WebApplications route stays registered
// (so old links and bookmarks don't 404) and replaces itself (history entry included) with WebHostInquiries, which renders meanwhile.
const LegacyWebApplicationsRedirect: React.ComponentType<any> = () => {
  const navigation = useNavigation<any>();
  useEffect(() => {
    try { navigation.dispatch(StackActions.replace('WebHostInquiries')); } catch { /* no-op */ }
  }, [navigation]);
  return <WebHostInquiriesScreen />;
};

function NativeWelcomeWithInvite(props: any) {
  const { navigation } = props;
  useEffect(() => {
    let alive = true;
    const open = (code: string | null | undefined) => {
      if (alive && code) navigation.navigate('GroupInviteAccept', { inviteCode: code });
    };
    const first = setTimeout(() => {
      AsyncStorage.getItem('pending_invite_code').then(open).catch(() => {});
    }, 300);
    const sub = Linking.addEventListener('url', ({ url }) => {
      const target = parseNativeDeepLink(url);
      if (target?.kind === 'group_invite') open(target.code);
    });
    return () => { alive = false; clearTimeout(first); sub.remove(); };
  }, [navigation]);
  return <WelcomeHeroScreen {...props} />;
}

const signedOutScreen = (name: string, C: React.ComponentType<any>): React.ComponentType<any> =>
  isSignedOutPublicRoute(name) ? C : WebSignedOutGateScreen;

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

  // Open the invited group right after sign-in instead of waiting for the user to visit Groups.
  useEffect(() => {
    if (!user?.id || Platform.OS === 'web' || route !== 'RenterTabs' || stableRoute !== 'RenterTabs') return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const raw = await AsyncStorage.getItem('rhome.group_invite_auto_join');
        if (!raw || !active) return;
        const pending = JSON.parse(raw) as { code?: string; at?: number };
        if (!pending?.code || !pending.at || Date.now() - pending.at >= 24 * 60 * 60 * 1000) {
          await AsyncStorage.removeItem('rhome.group_invite_auto_join');
          return;
        }
        if (!active) return;
        navigation.navigate('Main', { screen: 'Groups', params: { screen: 'GroupInviteAccept', params: { inviteCode: pending.code }, initial: false } });
      } catch { /* The existing Groups handoff remains available. */ }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [user?.id, route, stableRoute]);

  const isDesktopWebHost = Platform.OS === 'web'
    && stableRoute === 'HostTabs'
    && typeof window !== 'undefined'
    && (window.innerWidth || 0) >= 768;

  useEffect(() => {
    if (!isDesktopWebHost) return;
    const target = ROLE_HOME_WEB[resolveAppRole(user)];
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
  }, [isDesktopWebHost, user?.hostType, user?.role, user?.activeMode]);

  if (stableRoute === 'HostTabs') return <HostTabNavigator />;
  return <RenterTabNavigator />;
}

const RootNavigatorInner = () => {
  const { user, isLoading, passwordRecoveryMode, clearPasswordRecovery, logout, completeOnboardingStep, refreshSession } = useAuth();
  const { theme } = useTheme();
  const [onboardingChecked, setOnboardingChecked] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [intentCompletedForUserId, setIntentCompletedForUserId] = useState<string | null>(null);
  const [intentCheckDone, setIntentCheckDone] = useState(false);
  const [hasPendingInvite, setHasPendingInvite] = useState(false);
  const [pendingInviteChecked, setPendingInviteChecked] = useState(false);
  const [showWebLogin, setShowWebLogin] = useState(false);

  // Capture /groups/accept?code=..., /join/:code, and non-UUID /group-invite/:code on signed-out web load
  // so the invite code survives navigation to /login, /signup, email confirmation, and onboarding gates.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const norm = normalizeGroupInvitePath(`${window.location.pathname || ''}${window.location.search || ''}`);
    if (norm && !user?.id) {
      savePendingRedirect(norm);
    }
  }, [user?.id]);

  // CTO-245: keep /offer/:code for a signed-out visitor so it survives sign-up / login.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || user?.id) return;
    const code = offerCodeFromUrl(`${window.location.pathname || ''}`);
    if (!code) return;
    savePendingOfferCode(code);
    savePendingRedirect(`/offer/${encodeURIComponent(code)}`);
  }, [user?.id]);

  // Preserve /invite/:code, /join-team/:id, and /groups/accept?code=... across login/signup AND every onboarding gate
  // that hides the main authenticated Stack.Navigator. Only consume once the target route is mounted.
  const gateStep = user?.onboardingStep || 'complete';
  const waitingOnGate = !!user && (
    isAccountPaused(user)
    || needsBirthday(user)
    || needsTermsConsent(user)
    || (user.role === 'renter' && !user.profileData?.apartment_search_type && (!intentCheckDone || !pendingInviteChecked))
    || (user.role === 'renter' && intentCheckDone && intentCompletedForUserId !== user.id && !user.profileData?.apartment_search_type && !hasPendingInvite && !isPendingGroupInviteRedirect(readPendingRedirect()))
    || (gateStep === 'profile' && user.role === 'host')
    || needsProfileQuestionnaire(user)
    || (gateStep === 'hostType' && user.role === 'host')
    || gateStep === 'plan'
  );
  useEffect(() => {
    if (!user?.id || waitingOnGate) return;
    const pendingRaw = readPendingRedirect();
    if (!pendingRaw) return;
    const target = resolveRedirectTarget(pendingRaw);
    if (!target) {
      consumePendingRedirect();
      return;
    }
    let tries = 0;
    const t = setInterval(() => {
      tries += 1;
      if (navigationRef.isReady()) {
        const routeNames: string[] | undefined = (navigationRef as any).getRootState?.()?.routeNames;
        if (!Array.isArray(routeNames) || routeNames.includes(target.screen)) {
          clearInterval(t);
          consumePendingRedirect();
          try { (navigationRef as any).navigate(target.screen, target.params); } catch { /* ignore */ }
        }
      }
      if (tries > 40) clearInterval(t);
    }, 100);
    return () => clearInterval(t);
  }, [user?.id, waitingOnGate]);

  // CTO-245: native has no offer screen yet (Designer / native batch). Once the user is signed in and past
  // the onboarding gates, redeem an offer link that was opened while signed out, then clear it.
  useEffect(() => {
    if (Platform.OS === 'web' || !user?.id || waitingOnGate) return;
    let cancelled = false;
    (async () => {
      const code = await loadPendingOfferCode();
      if (!code || cancelled) return;
      const result = await redeemOfferLink(code);
      if (result.status !== 'error' && result.status !== 'unauthenticated') clearPendingOfferCode();
    })();
    return () => { cancelled = true; };
  }, [user?.id, waitingOnGate]);

  // Flush queued native deep links (cold-start getInitialURL and warm-start 'url' events)
  // once auth + onboarding gates finish and the authenticated Main navigator is mounted.
  useEffect(() => {
    if (Platform.OS === 'web' || !user?.id || waitingOnGate) return;
    let cancelled = false;
    let activeTimer: ReturnType<typeof setInterval> | null = null;

    const flush = () => {
      if (cancelled || !peekPendingNativeDeepLink()) return;
      if (activeTimer) clearInterval(activeTimer);
      let tries = 0;
      activeTimer = setInterval(() => {
        if (cancelled) {
          if (activeTimer) clearInterval(activeTimer);
          return;
        }
        tries += 1;
        if (navigationRef.isReady()) {
          const routeNames: string[] | undefined = (navigationRef as any).getRootState?.()?.routeNames;
          if (Array.isArray(routeNames) && routeNames.includes('Main')) {
            const target = consumePendingNativeDeepLink();
            if (activeTimer) clearInterval(activeTimer);
            activeTimer = null;
            if (target) {
              const [screenName, params] = getNativeDeepLinkNavigationArgs(target);
              try {
                (navigationRef as any).navigate(screenName, params);
              } catch { /* ignore */ }
            }
            return;
          }
        }
        if (tries > 50 && activeTimer) {
          clearInterval(activeTimer);
          activeTimer = null;
        }
      }, 100);
    };

    flush();
    const unsub = subscribePendingNativeDeepLink(() => flush());
    return () => {
      cancelled = true;
      unsub();
      if (activeTimer) clearInterval(activeTimer);
    };
  }, [user?.id, waitingOnGate]);

  // Discard an expired email-link notice once the initial auth load finishes with a signed-in user.
  const initialExpiredLinkChecked = useRef(false);
  useEffect(() => {
    if (Platform.OS !== 'web' || isLoading || initialExpiredLinkChecked.current) return;
    initialExpiredLinkChecked.current = true;
    if (user) clearExpiredAuthLinkForSignedInUser();
  }, [isLoading, user]);

  // A social provider sent the visitor back with an error (cancelled, signup off, ...): show it on the login screen.
  useEffect(() => {
    if (Platform.OS !== 'web' || user || !peekOAuthError()) return;
    let tries = 0;
    const t = setInterval(() => {
      tries += 1;
      if (navigationRef.isReady()) {
        clearInterval(t);
        try { navigationRef.navigate('Login' as never); } catch { /* ignore */ }
        clearPendingExpiredLinkNavigation();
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

  const awaitingRenterIntentCheck = !!user
    && user.role === 'renter'
    && !user.profileData?.apartment_search_type
    && (!intentCheckDone || !pendingInviteChecked);
  if (isLoading || !onboardingChecked || awaitingRenterIntentCheck) {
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
    if (Platform.OS === 'web') {
      return (
        <WebNewPasswordScreen onComplete={async () => {
          clearPasswordRecovery();
          try { await logout(); } catch {}
        }} />
      );
    }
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
            <Stack.Screen name="WebHome" component={signedOutScreen('WebHome', WebHomeScreen)} />
            <Stack.Screen name="WebHowItWorks" component={signedOutScreen('WebHowItWorks', WebHowItWorksScreen)} />
            <Stack.Screen name="WebPricing" component={signedOutScreen('WebPricing', WebPricingScreen)} />
            <Stack.Screen name="WebAbout" component={signedOutScreen('WebAbout', WebAboutScreen)} />
            <Stack.Screen name="WebDownload" component={signedOutScreen('WebDownload', WebDownloadScreen)} />
            <Stack.Screen name="WebFAQ" component={signedOutScreen('WebFAQ', WebFAQScreen)} />
            <Stack.Screen name="WebContact" component={signedOutScreen('WebContact', WebContactScreen)} />
            <Stack.Screen name="WebCityAreas" component={signedOutScreen('WebCityAreas', WebCityAreasScreen)} />
            <Stack.Screen name="WebCityArea" component={signedOutScreen('WebCityArea', WebCityAreasScreen)} />
            <Stack.Screen name="WebDiscover" component={signedOutScreen('WebDiscover', WebDiscoverScreen)} />
            <Stack.Screen name="WebExplore" component={signedOutScreen('WebExplore', WebExploreAliasScreen)} />
            <Stack.Screen name="WebRoommates" component={signedOutScreen('WebRoommates', WebRoommatesAliasScreen)} />
            <Stack.Screen name="WebGroups" component={signedOutScreen('WebGroups', WebGroupsScreen)} />
            <Stack.Screen name="WebMessages" component={signedOutScreen('WebMessages', WebMessagesScreen)} />
            <Stack.Screen name="WebProfile" component={signedOutScreen('WebProfile', WebProfileScreen)} />
            <Stack.Screen name="WebSettings" component={signedOutScreen('WebSettings', WebSettingsScreen)} />
            <Stack.Screen name="WebPlans" component={signedOutScreen('WebPlans', WebPlansScreen)} />
            <Stack.Screen name="WebSignUp" component={signedOutScreen('WebSignUp', WebSignUpScreen)} />
            <Stack.Screen name="WebAgentDashboard" component={signedOutScreen('WebAgentDashboard', AgentToolsComingSoonScreen)} />
            <Stack.Screen name="WebAgentGroups" component={signedOutScreen('WebAgentGroups', WebAgentGroupsScreen)} />
            <Stack.Screen name="WebAgentBuildGroup" component={signedOutScreen('WebAgentBuildGroup', WebAgentBuildGroupScreen)} />
            <Stack.Screen name="WebAgentShortlists" component={signedOutScreen('WebAgentShortlists', WebAgentShortlistsScreen)} />
            <Stack.Screen name="WebAgentBrowseRenters" component={signedOutScreen('WebAgentBrowseRenters', WebAgentBrowseRentersScreen)} />
            <Stack.Screen name="WebAgentChat" component={signedOutScreen('WebAgentChat', WebAgentChatScreen)} />
            <Stack.Screen name="WebAgentSettings" component={signedOutScreen('WebAgentSettings', WebAgentSettingsScreen)} />
            <Stack.Screen name="WebAgentAIPairing" component={signedOutScreen('WebAgentAIPairing', WebAgentAIPairingScreen)} />
            <Stack.Screen name="WebAgentGroupDetail" component={signedOutScreen('WebAgentGroupDetail', AgentToolsComingSoonScreen)} />
            <Stack.Screen name="WebAgentOnboarding" component={signedOutScreen('WebAgentOnboarding', WebAgentOnboardingScreen)} />
            <Stack.Screen name="WebAgentRevenue" component={signedOutScreen('WebAgentRevenue', AgentToolsComingSoonScreen)} />
            <Stack.Screen name="WebAgentTopAgent" component={signedOutScreen('WebAgentTopAgent', WebAgentTopAgentScreen)} />
            <Stack.Screen name="WebCompanyDashboard" component={signedOutScreen('WebCompanyDashboard', WebCompanyDashboardScreen)} />
            <Stack.Screen name="WebCompanyPipeline" component={signedOutScreen('WebCompanyPipeline', WebCompanyPipelineScreen)} />
            <Stack.Screen name="WebCompanyListings" component={signedOutScreen('WebCompanyListings', WebCompanyListingsScreen)} />
            <Stack.Screen name="WebCompanyListingsLegacy" component={signedOutScreen('WebCompanyListingsLegacy', WebCompanyListingsScreen)} />
            <Stack.Screen name="WebCompanyTeam" component={signedOutScreen('WebCompanyTeam', WebCompanyTeamScreen)} />
            <Stack.Screen name="WebAssignListings" component={signedOutScreen('WebAssignListings', WebAssignListingsScreen)} />
            <Stack.Screen name="WebCompanyAnalytics" component={signedOutScreen('WebCompanyAnalytics', WebCompanyAnalyticsScreen)} />
            <Stack.Screen name="WebCompanyMessages" component={signedOutScreen('WebCompanyMessages', WebCompanyMessagesScreen)} />
            <Stack.Screen name="WebCompanySettings" component={signedOutScreen('WebCompanySettings', WebCompanySettingsScreen)} />
            <Stack.Screen name="WebCompanyBrowseRenters" component={signedOutScreen('WebCompanyBrowseRenters', WebCompanyBrowseRentersScreen)} />
            <Stack.Screen name="WebCompanyGroups" component={signedOutScreen('WebCompanyGroups', WebCompanyGroupsScreen)} />
            <Stack.Screen name="WebCompanyRevenue" component={signedOutScreen('WebCompanyRevenue', AgentToolsComingSoonScreen)} />
            <Stack.Screen name="WebCompanyAIPair" component={signedOutScreen('WebCompanyAIPair', AgentToolsComingSoonScreen)} />
            <Stack.Screen name="WebCompanyOnboarding" component={signedOutScreen('WebCompanyOnboarding', WebCompanyOnboardingScreen)} />
            <Stack.Screen name="WebCompanyProfile" component={signedOutScreen('WebCompanyProfile', WebCompanyProfileScreen)} />
            <Stack.Screen name="WebActivityFeed" component={signedOutScreen('WebActivityFeed', WebActivityFeedScreen)} />
            <Stack.Screen name="WebAIAssistant" component={signedOutScreen('WebAIAssistant', WebAIAssistantScreen)} />
            <Stack.Screen name="WebApartmentGroup" component={signedOutScreen('WebApartmentGroup', WebApartmentGroupScreen)} />
            <Stack.Screen name="WebAdmin" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminDashboard" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminUsers" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminModeration" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebModerationQueue" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminSettings" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminPromotions" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminNotifications" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminSupport" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebApartmentPreferences" component={signedOutScreen('WebApartmentPreferences', WebApartmentPreferencesScreen)} />
            <Stack.Screen name="WebOccupationPicker" component={signedOutScreen('WebOccupationPicker', WebOccupationPickerScreen)} />
            <Stack.Screen name="WebPlanComparison" component={signedOutScreen('WebPlanComparison', WebPlansScreen)} />
            <Stack.Screen name="WebManageSubscription" component={signedOutScreen('WebManageSubscription', WebManageSubscriptionScreen)} />
            <Stack.Screen name="WebPaymentMethods" component={signedOutScreen('WebPaymentMethods', WebPaymentMethodsScreen)} />
            <Stack.Screen name="WebDiagnostic" component={GuardedDiagnosticScreen} />
            <Stack.Screen name="WebRoommateOnboarding" component={signedOutScreen('WebRoommateOnboarding', WebRoommateOnboardingScreen)} />
            <Stack.Screen name="WebPlaceSeekerOnboarding" component={signedOutScreen('WebPlaceSeekerOnboarding', WebPlaceSeekerOnboardingScreen)} />
            <Stack.Screen name="WebAcceptGroupInvite" component={signedOutScreen('WebAcceptGroupInvite', WebAcceptGroupInviteScreen)} />
            {/* bugfix-batch-1222: referral links /invite/:code */}
            <Stack.Screen name="WebReferralInvite" component={WebReferralInviteScreen} />
            {/* CTO-245: offer links /offer/:code */}
            <Stack.Screen name="WebOfferLink" component={WebOfferLinkScreen} />
            {/* CTO-246: /unsubscribe?t=token */}
            <Stack.Screen name="WebUnsubscribe" component={WebUnsubscribeScreen} />
            <Stack.Screen name="WebBackgroundCheck" component={signedOutScreen('WebBackgroundCheck', WebBackgroundCheckScreen)} />
            <Stack.Screen name="WebBlockedUsers" component={signedOutScreen('WebBlockedUsers', WebBlockedUsersScreen)} />
            <Stack.Screen name="WebBoostManagement" component={signedOutScreen('WebBoostManagement', WebBoostManagementScreen)} />
            <Stack.Screen name="WebBoostPacks" component={signedOutScreen('WebBoostPacks', WebBoostPacksScreen)} />
            <Stack.Screen name="WebProfileBoost" component={signedOutScreen('WebProfileBoost', WebProfileBoostScreen)} />
            <Stack.Screen name="BoostInviteCode" component={signedOutScreen('BoostInviteCode', BoostInviteCodeScreen)} />
            <Stack.Screen name="WebBrowseRenterGroups" component={signedOutScreen('WebBrowseRenterGroups', WebBrowseRenterGroupsScreen)} />
            <Stack.Screen name="WebPiGroups" component={signedOutScreen('WebPiGroups', WebPiGroupsScreen)} />
            <Stack.Screen name="WebPiGroupDetail" component={signedOutScreen('WebPiGroupDetail', WebPiGroupDetailScreen)} />
            <Stack.Screen name="WebPiInvite" component={signedOutScreen('WebPiInvite', WebPiInviteScreen)} />
            <Stack.Screen name="WebPiReplacementVote" component={signedOutScreen('WebPiReplacementVote', WebPiReplacementVoteScreen)} />
            <Stack.Screen name="WebAiGroupInvite" component={signedOutScreen('WebAiGroupInvite', WebAiGroupInviteScreen)} />
            <Stack.Screen name="WebListingGroups" component={signedOutScreen('WebListingGroups', WebListingGroupsScreen)} />
            <Stack.Screen name="WebGroupApartmentSuggestions" component={signedOutScreen('WebGroupApartmentSuggestions', WebGroupApartmentSuggestionsScreen)} />
            <Stack.Screen name="WebRequestJoinGroup" component={signedOutScreen('WebRequestJoinGroup', WebRequestJoinGroupScreen)} />
            <Stack.Screen name="WebJoinRequests" component={signedOutScreen('WebJoinRequests', WebJoinRequestsScreen)} />
            <Stack.Screen name="WebGroupInvite" component={signedOutScreen('WebGroupInvite', WebGroupInviteScreen)} />
            <Stack.Screen name="WebGroupInfo" component={signedOutScreen('WebGroupInfo', WebGroupInfoScreen)} />
            <Stack.Screen name="WebRoommateGroupDetail" component={signedOutScreen('WebRoommateGroupDetail', WebRoommateGroupDetailScreen)} />
            <Stack.Screen name="WebNewGroup" component={signedOutScreen('WebNewGroup', WebNewGroupScreen)} />
            <Stack.Screen name="WebListingPerformance" component={signedOutScreen('WebListingPerformance', WebListingPerformanceScreen)} />
            <Stack.Screen name="WebComparativeInsights" component={signedOutScreen('WebComparativeInsights', WebComparativeInsightsScreen)} />
            <Stack.Screen name="WebInquiryTrends" component={signedOutScreen('WebInquiryTrends', WebInquiryTrendsScreen)} />
            <Stack.Screen name="WebRevenueOverview" component={signedOutScreen('WebRevenueOverview', WebRevenueOverviewScreen)} />
            <Stack.Screen name="WebBillingHistory" component={signedOutScreen('WebBillingHistory', WebBillingHistoryScreen)} />
            <Stack.Screen name="WebGroupMatches" component={signedOutScreen('WebGroupMatches', WebGroupMatchesScreen)} />
            <Stack.Screen name="WebGroupOutreach" component={signedOutScreen('WebGroupOutreach', WebGroupOutreachScreen)} />
            <Stack.Screen name="WebRenterGroupDetail" component={signedOutScreen('WebRenterGroupDetail', WebRenterGroupDetailScreen)} />
            <Stack.Screen name="WebJoinTeam" component={signedOutScreen('WebJoinTeam', WebJoinTeamScreen)} />
            <Stack.Screen name="WebInviteRoommates" component={signedOutScreen('WebInviteRoommates', WebInviteRoommatesScreen)} />
            <Stack.Screen name="WebPromoteAdmin" component={signedOutScreen('WebPromoteAdmin', WebPromoteAdminScreen)} />
            <Stack.Screen name="WebOnboarding" component={signedOutScreen('WebOnboarding', WebOnboardingScreen)} />
            {/* qa17 Bug C: /OnboardingProfile is the host profile questionnaire URL. Signed out it fell through to the
                NotFound '*' page ("Page not found"); show the signed-out gate instead. */}
            <Stack.Screen name="OnboardingProfile" component={WebSignedOutGateScreen} />
            <Stack.Screen name="WebSharedMedia" component={signedOutScreen('WebSharedMedia', WebSharedMediaScreen)} />
            <Stack.Screen name="WebChat" component={signedOutScreen('WebChat', WebChatScreen)} />
            <Stack.Screen name="WebCreateListing" component={signedOutScreen('WebCreateListing', WebCreateListingScreen)} />
            <Stack.Screen name="WebDownloadData" component={signedOutScreen('WebDownloadData', WebDownloadDataScreen)} />
            <Stack.Screen name="WebForgotPassword" component={signedOutScreen('WebForgotPassword', WebForgotPasswordScreen)} />
            <Stack.Screen name="WebNewPassword" component={signedOutScreen('WebNewPassword', WebNewPasswordScreen)} />
            <Stack.Screen name="WebResetEmailSent" component={signedOutScreen('WebResetEmailSent', WebResetEmailSentScreen)} />
            <Stack.Screen name="WebPrivacySecurity" component={signedOutScreen('WebPrivacySecurity', WebPrivacySecurityScreen)} />
            <Stack.Screen name="LicenseVerification" component={LicenseVerificationRoute} />
            <Stack.Screen name="WebAboutInApp" component={signedOutScreen('WebAboutInApp', WebAboutInAppScreen)} />
            <Stack.Screen name="WebCompanyGroupInvite" component={signedOutScreen('WebCompanyGroupInvite', AgentToolsComingSoonScreen)} />
            <Stack.Screen name="WebHostBrowseRenters" component={signedOutScreen('WebHostBrowseRenters', WebHostBrowseRentersScreen)} />
            <Stack.Screen name="WebGroupSetup" component={signedOutScreen('WebGroupSetup', WebGroupSetupScreen)} />
            <Stack.Screen name="WebHostAnalytics" component={signedOutScreen('WebHostAnalytics', WebHostAnalyticsScreen)} />
            <Stack.Screen name="WebHostDashboard" component={signedOutScreen('WebHostDashboard', WebHostDashboardScreen)} />
            <Stack.Screen name="WebHostOnboarding" component={signedOutScreen('WebHostOnboarding', WebHostOnboardingScreen)} />
            <Stack.Screen name="WebPaymentSuccess" component={signedOutScreen('WebPaymentSuccess', WebPaymentSuccessScreen)} />
            <Stack.Screen name="WebHostInquiries" component={signedOutScreen('WebHostInquiries', WebHostInquiriesScreen)} />
            <Stack.Screen name="WebHostListingDetail" component={signedOutScreen('WebHostListingDetail', WebHostListingDetailScreen)} />
            <Stack.Screen name="WebHostPublicProfile" component={signedOutScreen('WebHostPublicProfile', WebHostPublicProfileScreen)} />
            <Stack.Screen name="WebHostReviews" component={signedOutScreen('WebHostReviews', WebHostReviewsScreen)} />
            <Stack.Screen name="WebInterestedUsers" component={signedOutScreen('WebInterestedUsers', WebInterestedUsersScreen)} />
            <Stack.Screen name="WebInviteFriends" component={signedOutScreen('WebInviteFriends', WebInviteFriendsScreen)} />
            <Stack.Screen name="WebListingBoost" component={signedOutScreen('WebListingBoost', WebListingBoostScreen)} />
            <Stack.Screen name="WebMatchesList" component={signedOutScreen('WebMatchesList', WebMatchesListScreen)} />
            <Stack.Screen name="WebMatchPriorities" component={signedOutScreen('WebMatchPriorities', WebMatchPrioritiesScreen)} />
            <Stack.Screen name="WebMyGroup" component={signedOutScreen('WebMyGroup', WebMyGroupScreen)} />
            <Stack.Screen name="WebMyListings" component={signedOutScreen('WebMyListings', WebMyListingsScreen)} />
            <Stack.Screen name="WebApplications" component={signedOutScreen('WebApplications', LegacyWebApplicationsRedirect)} />
            <Stack.Screen name="WebMyReports" component={signedOutScreen('WebMyReports', WebMyReportsScreen)} />
            <Stack.Screen name="WebNotificationPreferences" component={signedOutScreen('WebNotificationPreferences', WebNotificationPreferencesScreen)} />
            <Stack.Screen name="WebNotifications" component={signedOutScreen('WebNotifications', WebNotificationsScreen)} />
            <Stack.Screen name="WebOpenGroups" component={signedOutScreen('WebOpenGroups', WebOpenGroupsScreen)} />
            <Stack.Screen name="WebGroupSwipe" component={signedOutScreen('WebGroupSwipe', WebGroupSwipeScreen)} />
            <Stack.Screen name="WebHostShowings" component={signedOutScreen('WebHostShowings', WebHostShowingsScreen)} />
            <Stack.Screen name="WebHostInviteGroups" component={signedOutScreen('WebHostInviteGroups', WebHostInviteGroupsScreen)} />
            <Stack.Screen name="WebPayment" component={signedOutScreen('WebPayment', WebPaymentScreen)} />
            <Stack.Screen name="WebPiAutoMatchSettings" component={signedOutScreen('WebPiAutoMatchSettings', WebPiAutoMatchSettingsScreen)} />
            <Stack.Screen name="WebPrivacyPolicy" component={signedOutScreen('WebPrivacyPolicy', WebPrivacyPolicyScreen)} />
            <Stack.Screen name="WebProfileQuestionnaire" component={signedOutScreen('WebProfileQuestionnaire', WebProfileQuestionnaireScreen)} />
            <Stack.Screen name="WebProfileViews" component={signedOutScreen('WebProfileViews', WebProfileViewsScreen)} />
            <Stack.Screen name="WebPropertyReviews" component={signedOutScreen('WebPropertyReviews', WebPropertyReviewsScreen)} />
            <Stack.Screen name="WebMoveInCheckIn" component={signedOutScreen('WebMoveInCheckIn', WebMoveInCheckInScreen)} />
            <Stack.Screen name="WebMoveInSuccess" component={signedOutScreen('WebMoveInSuccess', WebMoveInSuccessScreen)} />
            <Stack.Screen name="WebRedeemPromo" component={signedOutScreen('WebRedeemPromo', OfferRedeemRedirectScreen)} />
            <Stack.Screen name="WebRenterProfileDetail" component={signedOutScreen('WebRenterProfileDetail', WebRenterProfileDetailScreen)} />
            <Stack.Screen name="WebRoommateDetail" component={signedOutScreen('WebRoommateDetail', WebRoommateDetailScreen)} />
            <Stack.Screen name="WebHostPricing" component={signedOutScreen('WebHostPricing', WebHostPricingScreen)} />
            <Stack.Screen name="WebHostSubscription" component={signedOutScreen('WebHostSubscription', WebHostSubscriptionScreen)} />
            <Stack.Screen name="WebCompatibilityMatrix" component={signedOutScreen('WebCompatibilityMatrix', WebCompatibilityMatrixScreen)} />
            <Stack.Screen name="WebListingDetail" component={signedOutScreen('WebListingDetail', WebListingDetailScreen)} />
            <Stack.Screen name="WebSavedListings" component={signedOutScreen('WebSavedListings', WebSavedListingsScreen)} />
            <Stack.Screen name="WebSavedSearches" component={signedOutScreen('WebSavedSearches', WebSavedSearchesScreen)} />
            <Stack.Screen name="WebTeamManagement" component={signedOutScreen('WebTeamManagement', WebTeamManagementScreen)} />
            <Stack.Screen name="WebTermsOfService" component={signedOutScreen('WebTermsOfService', WebTermsOfServiceScreen)} />
            <Stack.Screen name="WebFairHousing" component={signedOutScreen('WebFairHousing', WebFairHousingScreen)} />
            <Stack.Screen name="WebVerification" component={signedOutScreen('WebVerification', WebVerificationScreen)} />
            <Stack.Screen name="WebVerificationPending" component={signedOutScreen('WebVerificationPending', WebVerificationPendingScreen)} />
            <Stack.Screen name="WebEvents" component={signedOutScreen('WebEvents', WebEventsScreen)} />
            <Stack.Screen name="WebEventDetail" component={signedOutScreen('WebEventDetail', WebEventDetailScreen)} />
            <Stack.Screen name="WebCreateEvent" component={signedOutScreen('WebCreateEvent', WebCreateEventScreen)} />
            <Stack.Screen name="WebTestimonials" component={signedOutScreen('WebTestimonials', WebTestimonialsScreen)} />
            <Stack.Screen name="WebMyInterests" component={signedOutScreen('WebMyInterests', WebMyInterestsScreen)} />
            <Stack.Screen name="WebLifestyleQuestions" component={signedOutScreen('WebLifestyleQuestions', WebLifestyleQuestionsScreen)} />
            <Stack.Screen name="WebAffiliateApply" component={AffiliateComingSoonScreen} />
            <Stack.Screen name="WebAffiliateDashboard" component={AffiliateComingSoonScreen} />
            <Stack.Screen name="WebRenterReviews" component={signedOutScreen('WebRenterReviews', WebRenterReviewsScreen)} />
            <Stack.Screen name="WebWhoLikedMe" component={signedOutScreen('WebWhoLikedMe', WebWhoLikedMeScreen)} />
            <Stack.Screen name="WebWriteTestimonial" component={signedOutScreen('WebWriteTestimonial', WebWriteTestimonialScreen)} />
          </>
        ) : null}
        {/* Option H1 (Dec 27 2026): native signed-out users land on the H1 welcome hero before Login. */}
        {Platform.OS !== 'web' ? <Stack.Screen name="WelcomeHero" component={NativeWelcomeWithInvite} /> : null}
        {Platform.OS !== 'web' ? <Stack.Screen name={"GroupInviteAccept" as any} component={NativeGroupInviteAcceptScreen} /> : null}
        <Stack.Screen name="Login" component={LoginScreen} />
        <Stack.Screen name="TermsOfService" component={TermsOfServiceScreen} options={nativeLegalScreenOptions('Terms of Service')} />
        <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} options={nativeLegalScreenOptions('Privacy Policy')} />
        <Stack.Screen name="FairHousing" component={FairHousingScreen} options={nativeLegalScreenOptions('Fair Housing Disclaimer')} />
        <Stack.Screen name="NotFound" component={WebNotFoundScreen} />
        {Platform.OS === 'web' && showWebLogin ? (
          <>
            {/* Draft legal pages must be reachable from the sign-up form too (Legal, Nov 30 2026). */}
            <Stack.Screen name="WebPrivacyPolicy" component={signedOutScreen('WebPrivacyPolicy', WebPrivacyPolicyScreen)} />
            <Stack.Screen name="WebTermsOfService" component={signedOutScreen('WebTermsOfService', WebTermsOfServiceScreen)} />
            <Stack.Screen name="WebFairHousing" component={signedOutScreen('WebFairHousing', WebFairHousingScreen)} />
          </>
        ) : null}
      </Stack.Navigator>
    );
  }

  // A paused account (server flag, read from the user's own row on every load) never reaches the app, whatever else is missing.
  if (isAccountPaused(user) || needsBirthday(user)) return <BirthdayGateScreen />;

  // CTO-60: Terms/Privacy consent (server timestamp + version, draft 181) before anything else in the app.
  if (needsTermsConsent(user)) {
    return (
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="ConsentGate" component={ConsentGateScreen} />
        {Platform.OS === 'web' ? (
          <>
            <Stack.Screen name="WebTermsOfService" component={WebTermsOfServiceScreen} />
            <Stack.Screen name="WebFairHousing" component={WebFairHousingScreen} />
            <Stack.Screen name="WebPrivacyPolicy" component={WebPrivacyPolicyScreen} />
          </>
        ) : (
          <>
            <Stack.Screen name="TermsOfService" component={TermsOfServiceScreen} options={nativeLegalScreenOptions('Terms of Service')} />
            <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} options={nativeLegalScreenOptions('Privacy Policy')} />
            <Stack.Screen name="FairHousing" component={FairHousingScreen} options={nativeLegalScreenOptions('Fair Housing Disclaimer')} />
          </>
        )}
      </Stack.Navigator>
    );
  }

  const needsRenterIntent = user.role === 'renter'
    && intentCheckDone
    && intentCompletedForUserId !== user.id
    && !user.profileData?.apartment_search_type
    && !hasPendingInvite
    && !isPendingGroupInviteRedirect(readPendingRedirect());
  if (needsRenterIntent) {
    // Inside a navigator on purpose: the web version of this screen is a normal web page and the next gate needs one too.
    return (
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="OnboardingIntent">
          {() => (
            <WhatAreYouLookingForScreen
              onComplete={(action) => {
                if (action === 'create_group') {
                  AsyncStorage.setItem('pending_group_create', 'true');
                }
                setIntentCompletedForUserId(user.id);
              }}
            />
          )}
        </Stack.Screen>
              {Platform.OS === 'web' ? (
          <>
            <Stack.Screen name="WebTermsOfService" component={WebTermsOfServiceScreen} />
            <Stack.Screen name="WebFairHousing" component={WebFairHousingScreen} />
            <Stack.Screen name="WebPrivacyPolicy" component={WebPrivacyPolicyScreen} />
          </>
        ) : (
          <>
            <Stack.Screen name="TermsOfService" component={TermsOfServiceScreen} options={nativeLegalScreenOptions('Terms of Service')} />
            <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} options={nativeLegalScreenOptions('Privacy Policy')} />
            <Stack.Screen name="FairHousing" component={FairHousingScreen} options={nativeLegalScreenOptions('Fair Housing Disclaimer')} />
          </>
        )}
      </Stack.Navigator>
    );
  }

  if (Platform.OS !== 'web' && user.role === 'host' && (step === 'plan' || step === 'hostType') && nativeHostOnboardingPending(user)) {
    return (
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="OnboardingHostType" component={HostTypeSelectScreen} />
      </Stack.Navigator>
    );
  }

  if (shouldSkipProfile || shouldSkipHostType) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  if ((step === 'profile' && user.role === 'host') || needsProfileQuestionnaire(user)) {
    return (
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="OnboardingProfile" component={ProfileQuestionnaireScreen} />
        {/* Pass 14 polish: Terms and Privacy stay readable while onboarding is unfinished. */}
        {Platform.OS === 'web' ? (
          <>
            <Stack.Screen name="WebTermsOfService" component={WebTermsOfServiceScreen} />
            <Stack.Screen name="WebFairHousing" component={WebFairHousingScreen} />
            <Stack.Screen name="WebPrivacyPolicy" component={WebPrivacyPolicyScreen} />
          </>
        ) : (
          <>
            <Stack.Screen name="TermsOfService" component={TermsOfServiceScreen} options={nativeLegalScreenOptions('Terms of Service')} />
            <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} options={nativeLegalScreenOptions('Privacy Policy')} />
            <Stack.Screen name="FairHousing" component={FairHousingScreen} options={nativeLegalScreenOptions('Fair Housing Disclaimer')} />
          </>
        )}
      </Stack.Navigator>
    );
  }

  if (step === 'hostType' && user.role === 'host') {
    return (
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="OnboardingHostType" component={HostTypeSelectScreen} />
        <Stack.Screen name="HostCompanySetup" component={HostCompanySetupScreen} />
        <Stack.Screen name="HostAgentSetup" component={HostAgentSetupScreen} />
        {Platform.OS === 'web' ? (
          <>
            <Stack.Screen name="WebTermsOfService" component={WebTermsOfServiceScreen} />
            <Stack.Screen name="WebFairHousing" component={WebFairHousingScreen} />
            <Stack.Screen name="WebPrivacyPolicy" component={WebPrivacyPolicyScreen} />
          </>
        ) : (
          <>
            <Stack.Screen name="TermsOfService" component={TermsOfServiceScreen} options={nativeLegalScreenOptions('Terms of Service')} />
            <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} options={nativeLegalScreenOptions('Privacy Policy')} />
            <Stack.Screen name="FairHousing" component={FairHousingScreen} options={nativeLegalScreenOptions('Fair Housing Disclaimer')} />
          </>
        )}
      </Stack.Navigator>
    );
  }

  // Dec 27 2026 (Errol): a host who picked "Listing a Place" chooses one of four host roles once, before the plan step.
  // onboarding_step can't store 'hostType' (DB CHECK: profile | plan | complete), so this rides on the 'plan' gate.
  if (step === 'plan' && user.role === 'host' && !hostRoleAlreadyChosen(user as any)) {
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
        {Platform.OS === 'web' ? (
          <>
            <Stack.Screen name="WebTermsOfService" component={WebTermsOfServiceScreen} />
            <Stack.Screen name="WebFairHousing" component={WebFairHousingScreen} />
            <Stack.Screen name="WebPrivacyPolicy" component={WebPrivacyPolicyScreen} />
          </>
        ) : (
          <>
            <Stack.Screen name="TermsOfService" component={TermsOfServiceScreen} options={nativeLegalScreenOptions('Terms of Service')} />
            <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} options={nativeLegalScreenOptions('Privacy Policy')} />
            <Stack.Screen name="FairHousing" component={FairHousingScreen} options={nativeLegalScreenOptions('Fair Housing Disclaimer')} />
          </>
        )}
      </Stack.Navigator>
    );
  }

  

  return (
    <>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Main" component={MainScreen} />
        <Stack.Screen name="NotFound" component={WebNotFoundScreen} />
        {Platform.OS === 'web' ? (
          <>
            <Stack.Screen name="WebAgentDashboard" component={roleScreen('WebAgentDashboard', AgentToolsComingSoonScreen)} />
            <Stack.Screen name="WebAgentGroups" component={roleScreen('WebAgentGroups', WebAgentGroupsScreen)} />
            <Stack.Screen name="WebAgentBuildGroup" component={roleScreen('WebAgentBuildGroup', WebAgentBuildGroupScreen)} />
            <Stack.Screen name="WebAgentShortlists" component={roleScreen('WebAgentShortlists', WebAgentShortlistsScreen)} />
            <Stack.Screen name="WebAgentBrowseRenters" component={roleScreen('WebAgentBrowseRenters', WebAgentBrowseRentersScreen)} />
            <Stack.Screen name="WebAgentChat" component={roleScreen('WebAgentChat', WebAgentChatScreen)} />
            <Stack.Screen name="WebAgentSettings" component={roleScreen('WebAgentSettings', WebAgentSettingsScreen)} />
            <Stack.Screen name="WebAgentAIPairing" component={roleScreen('WebAgentAIPairing', WebAgentAIPairingScreen)} />
            <Stack.Screen name="WebAgentGroupDetail" component={roleScreen('WebAgentGroupDetail', AgentToolsComingSoonScreen)} />
            <Stack.Screen name="WebAgentOnboarding" component={roleScreen('WebAgentOnboarding', WebAgentOnboardingScreen)} />
            <Stack.Screen name="WebAgentRevenue" component={roleScreen('WebAgentRevenue', AgentToolsComingSoonScreen)} />
            <Stack.Screen name="WebAgentTopAgent" component={roleScreen('WebAgentTopAgent', WebAgentTopAgentScreen)} />
            <Stack.Screen name="WebCompanyDashboard" component={roleScreen('WebCompanyDashboard', WebCompanyDashboardScreen)} />
            <Stack.Screen name="WebCompanyPipeline" component={roleScreen('WebCompanyPipeline', WebCompanyPipelineScreen)} />
            <Stack.Screen name="WebCompanyListings" component={roleScreen('WebCompanyListings', WebCompanyListingsScreen)} />
            <Stack.Screen name="WebCompanyListingsLegacy" component={roleScreen('WebCompanyListingsLegacy', WebCompanyListingsScreen)} />
            <Stack.Screen name="WebCompanyTeam" component={roleScreen('WebCompanyTeam', WebCompanyTeamScreen)} />
            <Stack.Screen name="WebAssignListings" component={roleScreen('WebAssignListings', WebAssignListingsScreen)} />
            <Stack.Screen name="WebCompanyAnalytics" component={roleScreen('WebCompanyAnalytics', WebCompanyAnalyticsScreen)} />
            <Stack.Screen name="WebCompanyMessages" component={roleScreen('WebCompanyMessages', WebCompanyMessagesScreen)} />
            <Stack.Screen name="WebCompanySettings" component={roleScreen('WebCompanySettings', WebCompanySettingsScreen)} />
            <Stack.Screen name="WebCompanyBrowseRenters" component={roleScreen('WebCompanyBrowseRenters', WebCompanyBrowseRentersScreen)} />
            <Stack.Screen name="WebCompanyGroups" component={roleScreen('WebCompanyGroups', WebCompanyGroupsScreen)} />
            <Stack.Screen name="WebCompanyRevenue" component={roleScreen('WebCompanyRevenue', AgentToolsComingSoonScreen)} />
            <Stack.Screen name="WebCompanyAIPair" component={roleScreen('WebCompanyAIPair', AgentToolsComingSoonScreen)} />
            <Stack.Screen name="WebCompanyOnboarding" component={roleScreen('WebCompanyOnboarding', WebCompanyOnboardingScreen)} />
            <Stack.Screen name="WebCompanyProfile" component={roleScreen('WebCompanyProfile', WebCompanyProfileScreen)} />
            <Stack.Screen name="WebDiscover" component={WebDiscoverScreen} />
            <Stack.Screen name="WebExplore" component={WebExploreAliasScreen} />
            <Stack.Screen name="WebRoommates" component={roleScreen('WebRoommates', WebRoommatesAliasScreen)} />
            <Stack.Screen name="WebGroups" component={roleScreen('WebGroups', WebGroupsScreen)} />
            <Stack.Screen name="WebProfile" component={WebProfileScreen} />
            <Stack.Screen name="WebMessages" component={WebMessagesScreen} />
            <Stack.Screen name="WebSettings" component={WebSettingsScreen} />
            {Platform.OS === 'web' ? <Stack.Screen name="WebPricing" component={WebPricingScreen} /> : null}
            <Stack.Screen name="WebFAQ" component={WebFAQScreen} />
            <Stack.Screen name="WebContact" component={WebContactScreen} />
            <Stack.Screen name="WebCityAreas" component={WebCityAreasScreen} />
            <Stack.Screen name="WebCityArea" component={WebCityAreasScreen} />
            <Stack.Screen name="WebPlans" component={WebPlansScreen} />
            <Stack.Screen name="WebActivityFeed" component={WebActivityFeedScreen} />
            <Stack.Screen name="WebAIAssistant" component={WebAIAssistantScreen} />
            <Stack.Screen name="WebApartmentGroup" component={roleScreen('WebApartmentGroup', WebApartmentGroupScreen)} />
            <Stack.Screen name="WebAdmin" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminDashboard" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminUsers" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminModeration" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebModerationQueue" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminSettings" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminPromotions" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminNotifications" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebAdminSupport" component={WebAdminConsoleScreen} />
            <Stack.Screen name="WebApartmentPreferences" component={roleScreen('WebApartmentPreferences', WebApartmentPreferencesScreen)} />
            <Stack.Screen name="WebOccupationPicker" component={WebOccupationPickerScreen} />
            <Stack.Screen name="WebPlanComparison" component={WebPlansScreen} />
            <Stack.Screen name="WebManageSubscription" component={WebManageSubscriptionScreen} />
            <Stack.Screen name="WebPaymentMethods" component={WebPaymentMethodsScreen} />
            <Stack.Screen name="WebDiagnostic" component={GuardedDiagnosticScreen} />
            <Stack.Screen name="WebRoommateOnboarding" component={roleScreen('WebRoommateOnboarding', WebRoommateOnboardingScreen)} />
            <Stack.Screen name="WebPlaceSeekerOnboarding" component={roleScreen('WebPlaceSeekerOnboarding', WebPlaceSeekerOnboardingScreen)} />
            <Stack.Screen name="WebAcceptGroupInvite" component={WebAcceptGroupInviteScreen} />
            <Stack.Screen name="WebReferralInvite" component={WebReferralInviteScreen} />
            {/* CTO-245: offer links /offer/:code */}
            <Stack.Screen name="WebOfferLink" component={WebOfferLinkScreen} />
            {/* CTO-246: /unsubscribe?t=token */}
            <Stack.Screen name="WebUnsubscribe" component={WebUnsubscribeScreen} />
            <Stack.Screen name="WebBackgroundCheck" component={WebBackgroundCheckScreen} />
            <Stack.Screen name="WebBlockedUsers" component={WebBlockedUsersScreen} />
            <Stack.Screen name="WebBoostManagement" component={roleScreen('WebBoostManagement', WebBoostManagementScreen)} />
            <Stack.Screen name="WebBoostPacks" component={roleScreen('WebBoostPacks', WebBoostPacksScreen)} />
            <Stack.Screen name="WebProfileBoost" component={roleScreen('WebProfileBoost', WebProfileBoostScreen)} />
            <Stack.Screen name="BoostInviteCode" component={roleScreen('BoostInviteCode', BoostInviteCodeScreen)} />
            <Stack.Screen name="WebBrowseRenterGroups" component={roleScreen('WebBrowseRenterGroups', WebBrowseRenterGroupsScreen)} />
            <Stack.Screen name="WebPiGroups" component={roleScreen('WebPiGroups', WebPiGroupsScreen)} />
            <Stack.Screen name="WebPiGroupDetail" component={roleScreen('WebPiGroupDetail', WebPiGroupDetailScreen)} />
            <Stack.Screen name="WebPiInvite" component={WebPiInviteScreen} />
            <Stack.Screen name="WebPiReplacementVote" component={WebPiReplacementVoteScreen} />
            <Stack.Screen name="WebAiGroupInvite" component={WebAiGroupInviteScreen} />
            <Stack.Screen name="WebListingGroups" component={WebListingGroupsScreen} />
            <Stack.Screen name="WebGroupApartmentSuggestions" component={roleScreen('WebGroupApartmentSuggestions', WebGroupApartmentSuggestionsScreen)} />
            <Stack.Screen name="WebRequestJoinGroup" component={roleScreen('WebRequestJoinGroup', WebRequestJoinGroupScreen)} />
            <Stack.Screen name="WebJoinRequests" component={roleScreen('WebJoinRequests', WebJoinRequestsScreen)} />
            <Stack.Screen name="WebGroupInvite" component={roleScreen('WebGroupInvite', WebGroupInviteScreen)} />
            <Stack.Screen name="WebGroupInfo" component={WebGroupInfoScreen} />
            <Stack.Screen name="WebRoommateGroupDetail" component={roleScreen('WebRoommateGroupDetail', WebRoommateGroupDetailScreen)} />
            <Stack.Screen name="WebNewGroup" component={roleScreen('WebNewGroup', WebNewGroupScreen)} />
            <Stack.Screen name="WebListingPerformance" component={roleScreen('WebListingPerformance', WebListingPerformanceScreen)} />
            <Stack.Screen name="WebComparativeInsights" component={roleScreen('WebComparativeInsights', WebComparativeInsightsScreen)} />
            <Stack.Screen name="WebInquiryTrends" component={roleScreen('WebInquiryTrends', WebInquiryTrendsScreen)} />
            <Stack.Screen name="WebRevenueOverview" component={roleScreen('WebRevenueOverview', WebRevenueOverviewScreen)} />
            <Stack.Screen name="WebBillingHistory" component={WebBillingHistoryScreen} />
            <Stack.Screen name="WebGroupMatches" component={roleScreen('WebGroupMatches', WebGroupMatchesScreen)} />
            <Stack.Screen name="WebGroupOutreach" component={roleScreen('WebGroupOutreach', WebGroupOutreachScreen)} />
            <Stack.Screen name="WebRenterGroupDetail" component={roleScreen('WebRenterGroupDetail', WebRenterGroupDetailScreen)} />
            <Stack.Screen name="WebJoinTeam" component={WebJoinTeamScreen} />
            <Stack.Screen name="WebInviteRoommates" component={roleScreen('WebInviteRoommates', WebInviteRoommatesScreen)} />
            <Stack.Screen name="WebPromoteAdmin" component={WebPromoteAdminScreen} />
            <Stack.Screen name="WebOnboarding" component={WebOnboardingScreen} />
            <Stack.Screen name="WebSharedMedia" component={WebSharedMediaScreen} />
            <Stack.Screen name="WebChat" component={WebChatScreen} />
            <Stack.Screen name="WebCreateListing" component={roleScreen('WebCreateListing', WebCreateListingScreen)} />
            <Stack.Screen name="WebDownloadData" component={WebDownloadDataScreen} />
            <Stack.Screen name="WebForgotPassword" component={WebForgotPasswordScreen} />
            <Stack.Screen name="WebNewPassword" component={WebNewPasswordScreen} />
            <Stack.Screen name="WebResetEmailSent" component={WebResetEmailSentScreen} />
            <Stack.Screen name="WebPrivacySecurity" component={WebPrivacySecurityScreen} />
            <Stack.Screen name="LicenseVerification" component={LicenseVerificationRoute} />
            <Stack.Screen name="WebAboutInApp" component={WebAboutInAppScreen} />
            <Stack.Screen name="WebCompanyGroupInvite" component={roleScreen('WebCompanyGroupInvite', AgentToolsComingSoonScreen)} />
            <Stack.Screen name="WebHostBrowseRenters" component={roleScreen('WebHostBrowseRenters', WebHostBrowseRentersScreen)} />
            <Stack.Screen name="WebGroupSetup" component={roleScreen('WebGroupSetup', WebGroupSetupScreen)} />
            <Stack.Screen name="WebHostAnalytics" component={roleScreen('WebHostAnalytics', WebHostAnalyticsScreen)} />
            <Stack.Screen name="WebHostDashboard" component={roleScreen('WebHostDashboard', WebHostDashboardScreen)} />
            <Stack.Screen name="WebHostOnboarding" component={WebHostOnboardingScreen} />
            <Stack.Screen name="WebPaymentSuccess" component={WebPaymentSuccessScreen} />
            <Stack.Screen name="WebHostInquiries" component={roleScreen('WebHostInquiries', WebHostInquiriesScreen)} />
            <Stack.Screen name="WebHostListingDetail" component={roleScreen('WebHostListingDetail', WebHostListingDetailScreen)} />
            <Stack.Screen name="WebHostPublicProfile" component={WebHostPublicProfileScreen} />
            <Stack.Screen name="WebHostReviews" component={roleScreen('WebHostReviews', WebHostReviewsScreen)} />
            <Stack.Screen name="WebInterestedUsers" component={roleScreen('WebInterestedUsers', WebInterestedUsersScreen)} />
            <Stack.Screen name="WebInviteFriends" component={WebInviteFriendsScreen} />
            <Stack.Screen name="WebListingBoost" component={roleScreen('WebListingBoost', WebListingBoostScreen)} />
            <Stack.Screen name="WebMatchesList" component={roleScreen('WebMatchesList', WebMatchesListScreen)} />
            <Stack.Screen name="WebMatchPriorities" component={roleScreen('WebMatchPriorities', WebMatchPrioritiesScreen)} />
            <Stack.Screen name="WebMyGroup" component={roleScreen('WebMyGroup', WebMyGroupScreen)} />
            <Stack.Screen name="WebMyListings" component={roleScreen('WebMyListings', WebMyListingsScreen)} />
            <Stack.Screen name="WebApplications" component={roleScreen('WebApplications', LegacyWebApplicationsRedirect)} />
            <Stack.Screen name="WebMyReports" component={WebMyReportsScreen} />
            <Stack.Screen name="WebNotificationPreferences" component={WebNotificationPreferencesScreen} />
            <Stack.Screen name="WebNotifications" component={WebNotificationsScreen} />
            <Stack.Screen name="WebOpenGroups" component={roleScreen('WebOpenGroups', WebOpenGroupsScreen)} />
            <Stack.Screen name="WebGroupSwipe" component={roleScreen('WebGroupSwipe', WebGroupSwipeScreen)} />
            <Stack.Screen name="WebHostShowings" component={roleScreen('WebHostShowings', WebHostShowingsScreen)} />
            <Stack.Screen name="WebHostInviteGroups" component={roleScreen('WebHostInviteGroups', WebHostInviteGroupsScreen)} />
            <Stack.Screen name="WebHostGroupInvites" component={roleScreen('WebHostGroupInvites', HostGroupInvitesScreen)} />
            <Stack.Screen name="WebPayment" component={WebPaymentScreen} />
            <Stack.Screen name="WebPiAutoMatchSettings" component={WebPiAutoMatchSettingsScreen} />
            <Stack.Screen name="WebPrivacyPolicy" component={WebPrivacyPolicyScreen} />
            <Stack.Screen name="WebProfileQuestionnaire" component={WebProfileQuestionnaireScreen} />
            <Stack.Screen name="WebProfileViews" component={WebProfileViewsScreen} />
            <Stack.Screen name="WebPropertyReviews" component={WebPropertyReviewsScreen} />
            <Stack.Screen name="WebMoveInCheckIn" component={WebMoveInCheckInScreen} />
            <Stack.Screen name="WebMoveInSuccess" component={WebMoveInSuccessScreen} />
            <Stack.Screen name="WebRedeemPromo" component={OfferRedeemRedirectScreen} />
            <Stack.Screen name="WebRenterProfileDetail" component={WebRenterProfileDetailScreen} />
            <Stack.Screen name="WebRoommateDetail" component={roleScreen('WebRoommateDetail', WebRoommateDetailScreen)} />
            <Stack.Screen name="WebHostPricing" component={WebHostPricingScreen} />
            <Stack.Screen name="WebHostSubscription" component={WebHostSubscriptionScreen} />
            <Stack.Screen name="WebCompatibilityMatrix" component={WebCompatibilityMatrixScreen} />
            <Stack.Screen name="WebListingDetail" component={WebListingDetailScreen} />
            <Stack.Screen name="WebSavedListings" component={roleScreen('WebSavedListings', WebSavedListingsScreen)} />
            <Stack.Screen name="WebMyApartments" component={WebMyApartmentsScreen} />
            <Stack.Screen name="WebSavedSearches" component={roleScreen('WebSavedSearches', WebSavedSearchesScreen)} />
            <Stack.Screen name="WebTeamManagement" component={roleScreen('WebTeamManagement', WebTeamManagementScreen)} />
            <Stack.Screen name="WebTermsOfService" component={WebTermsOfServiceScreen} />
            <Stack.Screen name="WebFairHousing" component={WebFairHousingScreen} />
            <Stack.Screen name="WebVerification" component={WebVerificationScreen} />
            <Stack.Screen name="WebVerificationPending" component={WebVerificationPendingScreen} />
            <Stack.Screen name="WebEvents" component={WebEventsScreen} />
            <Stack.Screen name="WebEventDetail" component={WebEventDetailScreen} />
            <Stack.Screen name="WebCreateEvent" component={WebCreateEventScreen} />
            <Stack.Screen name="WebTestimonials" component={WebTestimonialsScreen} />
            <Stack.Screen name="WebMyInterests" component={roleScreen('WebMyInterests', WebMyInterestsScreen)} />
            <Stack.Screen name="WebLifestyleQuestions" component={WebLifestyleQuestionsScreen} />
            <Stack.Screen name="WebAffiliateApply" component={AffiliateComingSoonScreen} />
            <Stack.Screen name="WebAffiliateDashboard" component={AffiliateComingSoonScreen} />
            <Stack.Screen name="WebRenterReviews" component={WebRenterReviewsScreen} />
            <Stack.Screen name="WebWhoLikedMe" component={roleScreen('WebWhoLikedMe', WebWhoLikedMeScreen)} />
            <Stack.Screen name="WebWriteTestimonial" component={WebWriteTestimonialScreen} />
          </>
        ) : (
          <>
            <Stack.Screen name="HelpFaq" component={HelpFaqScreen} options={{ headerShown: false }} />
            <Stack.Screen name="CityAreas" component={CityAreasScreen} />
            <Stack.Screen name="CityArea" component={CityAreasScreen} />
            {/* Signed-in native legal deep links (rhome://privacy, rhome://terms, rhome://fair-housing). */}
            <Stack.Screen name="TermsOfService" component={TermsOfServiceScreen} options={nativeLegalScreenOptions('Terms of Service')} />
            <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} options={nativeLegalScreenOptions('Privacy Policy')} />
            <Stack.Screen name="FairHousing" component={FairHousingScreen} options={nativeLegalScreenOptions('Fair Housing Disclaimer')} />
          </>
        )}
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
      <PiProfileOverlays
        waitingOnGate={waitingOnGate}
        onOpenPrivacyPolicy={() => {
          if (!navigationRef.isReady()) return;
          const routeNames: string[] | undefined = (navigationRef as any).getRootState?.()?.routeNames;
          const screen = Platform.OS === 'web' && routeNames?.includes('WebPrivacyPolicy') ? 'WebPrivacyPolicy' : 'PrivacyPolicy';
          try { (navigationRef as any).navigate(screen); } catch { /* ignore */ }
        }}
      />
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

/** Native builds older than the server minimum (draft 26) see only the update screen; web and up-to-date builds are unaffected. */
export const RootNavigator = () => {
  const updateRequired = useUpdateRequired();
  if (updateRequired) return <UpdateRequiredScreen />;
  return <RootNavigatorInner />;
};
