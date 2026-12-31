import React from 'react';
import { Pressable, Platform } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Feather } from '../components/VectorIcons';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../hooks/useTheme';
import { ProfileScreen } from '../screens/shared/ProfileScreen';
import { PaymentScreen } from '../screens/shared/PaymentScreen';
import { PlansScreen } from '../screens/shared/PlansScreen';
import { ProfileQuestionnaireScreen } from '../screens/shared/ProfileQuestionnaireScreen';
import { NotificationsScreen } from '../screens/shared/NotificationsScreen';
import { PrivacySecurityScreen } from '../screens/shared/PrivacySecurityScreen';
import { ProfileViewsScreen } from '../screens/renter/ProfileViewsScreen';
import PrivacyPolicyScreen from '../screens/shared/PrivacyPolicyScreen';
import TermsOfServiceScreen from '../screens/shared/TermsOfServiceScreen';
import FairHousingScreen from '../screens/shared/FairHousingScreen';
import { legalBackHeaderLeft } from './legalHeaderOptions';
import AboutScreen from '../screens/shared/AboutScreen';
import { DownloadDataScreen } from '../screens/shared/DownloadDataScreen';
import { BlockedUsersScreen } from '../screens/shared/BlockedUsersScreen';
import { MyReportsScreen } from '../screens/shared/MyReportsScreen';
import { ModerationQueueScreen } from '../screens/admin/ModerationQueueScreen';
import AdminOfferLinksScreen from '../screens/admin/AdminOfferLinksScreen';
import OfferRedeemRedirectScreen from '../screens/shared/OfferRedeemRedirectScreen';
import { NotificationPreferencesScreen } from '../screens/shared/NotificationPreferencesScreen';
import { VerificationScreen } from '../screens/shared/VerificationScreen';
import { BackgroundCheckScreen } from '../screens/shared/BackgroundCheckScreen';
import { MyInterestsScreen } from '../screens/shared/MyInterestsScreen';
import { MatchesListScreen } from '../screens/shared/MatchesListScreen';
import { WhoLikedMeScreen } from '../screens/shared/WhoLikedMeScreen';
import { HostPricingScreen } from '../screens/host/HostPricingScreen';
import { HostSubscriptionScreen } from '../screens/host/HostSubscriptionScreen';
import { ManageSubscriptionScreen } from '../screens/shared/ManageSubscriptionScreen';
import { DiagnosticScreen } from '../screens/shared/DiagnosticScreen';
import { HostTypeSelectScreen } from '../screens/host/onboarding/HostTypeSelectScreen';
import { HostCompanySetupScreen } from '../screens/host/onboarding/HostCompanySetupScreen';
import { HostAgentSetupScreen } from '../screens/host/onboarding/HostAgentSetupScreen';
import ApartmentPreferencesScreen from '../screens/shared/ApartmentPreferencesScreen';
import { TeamManagementScreen } from '../screens/host/TeamManagementScreen';
// Affiliate program paused for the preview: all affiliate routes show a coming-soon page.
import { AffiliateComingSoonScreen } from '../screens/shared/AffiliateComingSoonScreen';
import type { AffiliatePayout } from '../services/affiliateService';
import MoveInCheckinScreen from '../screens/renter/MoveInCheckinScreen';
import MoveInSuccessScreen from '../screens/renter/MoveInSuccessScreen';
import { PiAutoMatchSettingsScreen } from '../screens/renter/PiAutoMatchSettingsScreen';
import WebSettingsScreen from '../screens/web/WebSettingsScreen';
import D3NativeProfileScreen from '../screens/shared/D3NativeProfileScreen';
import WhatAreYouLookingForScreen from '../screens/renter/WhatAreYouLookingForScreen';
import { HostPublicProfileScreen } from '../screens/renter/HostPublicProfileScreen';
import { AssignListingsScreen } from '../screens/host/AssignListingsScreen';
import { PlanComparisonScreen } from '../screens/shared/PlanComparisonScreen';
import { BillingHistoryScreen } from '../screens/shared/BillingHistoryScreen';
import MatchPrioritiesScreen from '../screens/renter/MatchPrioritiesScreen';
import { ActivityFeedScreen } from '../screens/shared/ActivityFeedScreen';
import TestimonialsScreen from '../screens/shared/TestimonialsScreen';
import WriteTestimonialScreen from '../screens/shared/WriteTestimonialScreen';
import InviteFriendsScreen from '../screens/shared/InviteFriendsScreen';
import WebProfileBoostScreen from '../screens/web/WebProfileBoostScreen';
import BoostInviteCodeScreen from '../screens/shared/BoostInviteCodeScreen';
import { roleScreen } from '../components/RoleGate';
import { ChatScreen } from '../screens/shared/ChatScreen';
import MyRenterReviewsScreen from '../screens/shared/MyRenterReviewsScreen';

export type ProfileStackParamList = {
  ProfileMain: undefined;
  Settings: undefined;
  LicenseVerification: undefined;
  HostTypeSelect: undefined;
  HostCompanySetup: undefined;
  HostAgentSetup: undefined;
  Payment: undefined;
  Plans: undefined;
  HostPricing: undefined;
  HostSubscription: undefined;
  ManageSubscription: undefined;
  Diagnostic: undefined;
  ProfileQuestionnaire: { missingSteps?: string[] } | undefined;
  Notifications: undefined;
  PrivacySecurity: undefined;
  ProfileViews: undefined;
  PrivacyPolicy: undefined;
  TermsOfService: undefined;
  FairHousing: undefined;
  About: undefined;
  DownloadData: undefined;
  BlockedUsers: undefined;
  MyReports: undefined;
  ModerationQueue: undefined;
  Promotions: undefined;
  RedeemPromo: undefined;
  NotificationPreferences: undefined;
  Verification: { fromHostPurchase?: boolean } | undefined;
  BackgroundCheck: undefined;
  MyInterests: undefined;
  MatchesList: undefined;
  WhoLikedMe: undefined;
  ApartmentPreferences: undefined;
  TeamManagement: undefined;
  HostPublicProfile: { hostId: string };
  AssignListings: { agentId: string; agentName: string };
  AffiliateApply: undefined;
  AffiliateDashboard: undefined;
  AffiliatePayoutDetail: { payout: AffiliatePayout };
  MoveInCheckin: { bookingId: string };
  MoveInSuccess: undefined;
  PiAutoMatchSettings: undefined;
  SearchIntent: undefined;
  PlanComparison: undefined;
  BillingHistory: undefined;
  MatchPriorities: undefined;
  ActivityFeed: undefined;
  Testimonials: undefined;
  WriteTestimonial: { recipientId: string; recipientName: string; recipientPhoto?: string; relationship?: string };
  InviteFriends: undefined;
  WebProfileBoost: undefined;
  BoostInviteCode: undefined;
  SupportChat: { conversationId: string; matchId: string; isSupportChat?: boolean; otherUser?: any };
  MyReviews: undefined;
};

const Stack = createNativeStackNavigator<ProfileStackParamList>();
const GuardedWebProfileBoostScreen = roleScreen('WebProfileBoost', WebProfileBoostScreen);
const GuardedBoostInviteCodeScreen = roleScreen('BoostInviteCode', BoostInviteCodeScreen);

function useThemedHeaderOptions() {
  const { theme } = useTheme();
  return {
    headerStyle: { backgroundColor: theme.headerBackground },
    headerTintColor: theme.text,
    headerTitleStyle: {
      fontSize: 17,
      fontWeight: '600' as const,
      color: theme.text,
    },
    headerShadowVisible: false,
  };
}

function SearchIntentScreen({ navigation }: { navigation: any }) {
  const { user } = useAuth();
  const currentSearchType = user?.profileData?.apartment_search_type;
  const currentIntent = currentSearchType === 'with_roommates' ? 'find_roommates' as const
    : currentSearchType === 'solo' || currentSearchType === 'with_partner' || currentSearchType === 'have_group' ? 'find_place' as const
    : undefined;

  return (
    <WhatAreYouLookingForScreen
      isSettings
      onComplete={() => {
        navigation.goBack();
        navigation.getParent()?.navigate('Explore');
      }}
      initialIntent={currentIntent}
      initialSubIntent={currentSearchType}
      initialListingPref={user?.profileData?.listing_type_preference}
    />
  );
}

import LicenseVerificationRoute from '../screens/shared/LicenseVerificationRoute';
export const ProfileStackNavigator = () => {
  const themedHeader = useThemedHeaderOptions();
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="ProfileMain" component={D3NativeProfileScreen} />
      {Platform.OS !== 'web' && (
        <>
          <Stack.Screen name="WebProfileBoost" component={GuardedWebProfileBoostScreen} options={{ headerShown: false }} />
          <Stack.Screen name="BoostInviteCode" component={GuardedBoostInviteCodeScreen} options={{ headerShown: false }} />
        </>
      )}
      {Platform.OS === 'web' && (
        <Stack.Screen name="Settings" component={WebSettingsScreen} />
      )}
      <Stack.Screen 
        name="Payment" 
        component={PaymentScreen}
        options={({ navigation }) => ({
          headerShown: true,
          ...themedHeader,
          headerTitle: 'Payment Methods',
          headerBackVisible: false,
          headerLeft: () => (
            <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
              <Feather name="chevron-left" size={28} color={themedHeader.headerTintColor} />
            </Pressable>
          ),
        })}
      />
      <Stack.Screen 
        name="Plans" 
        component={PlansScreen}
        options={() => ({
          headerShown: false,
        })}
      />
      <Stack.Screen 
        name="HostPricing" 
        component={HostPricingScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen 
        name="HostSubscription" 
        component={HostSubscriptionScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen 
        name="ManageSubscription" 
        component={ManageSubscriptionScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen 
        name="PlanComparison" 
        component={PlanComparisonScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen 
        name="BillingHistory" 
        component={BillingHistoryScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen 
        name="MatchPriorities" 
        component={MatchPrioritiesScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen 
        name="Diagnostic" 
        component={DiagnosticScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen 
        name="HostTypeSelect" 
        component={HostTypeSelectScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen 
        name="HostCompanySetup" 
        component={HostCompanySetupScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen 
        name="HostAgentSetup" 
        component={HostAgentSetupScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen 
        name="ProfileQuestionnaire" 
        component={ProfileQuestionnaireScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen 
        name="Notifications" 
        component={NotificationsScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen name="LicenseVerification" component={LicenseVerificationRoute} />
      <Stack.Screen 
        name="PrivacySecurity" 
        component={PrivacySecurityScreen}
        options={({ navigation }) => ({
          headerShown: true,
          ...themedHeader,
          headerTitle: 'Privacy & Security',
          headerBackVisible: false,
          headerLeft: () => (
            <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
              <Feather name="chevron-left" size={28} color={themedHeader.headerTintColor} />
            </Pressable>
          ),
        })}
      />
      <Stack.Screen 
        name="ProfileViews" 
        component={ProfileViewsScreen}
        options={({ navigation }) => ({
          headerShown: true,
          ...themedHeader,
          headerTitle: 'Who Likes You',
          headerBackVisible: false,
          headerLeft: () => (
            <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
              <Feather name="chevron-left" size={28} color={themedHeader.headerTintColor} />
            </Pressable>
          ),
        })}
      />
      <Stack.Screen 
        name="PrivacyPolicy" 
        component={PrivacyPolicyScreen}
        options={({ navigation }) => ({
          headerShown: true,
          ...themedHeader,
          headerTitle: 'Privacy Policy',
          headerBackVisible: false,
          headerLeft: () => (
            legalBackHeaderLeft(navigation, themedHeader.headerTintColor)
          ),
        })}
      />
      <Stack.Screen 
        name="TermsOfService" 
        component={TermsOfServiceScreen}
        options={({ navigation }) => ({
          headerShown: true,
          ...themedHeader,
          headerTitle: 'Terms of Service',
          headerBackVisible: false,
          headerLeft: () => (
            legalBackHeaderLeft(navigation, themedHeader.headerTintColor)
          ),
        })}
      />
      <Stack.Screen
        name="FairHousing"
        component={FairHousingScreen}
        options={({ navigation }) => ({
          headerShown: true,
          ...themedHeader,
          headerTitle: 'Fair Housing Disclaimer',
          headerBackVisible: false,
          headerLeft: () => legalBackHeaderLeft(navigation, themedHeader.headerTintColor),
        })}
      />
      <Stack.Screen 
        name="About" 
        component={AboutScreen}
        options={({ navigation }) => ({
          headerShown: true,
          ...themedHeader,
          headerTitle: 'About Rhome',
          headerBackVisible: false,
          headerLeft: () => (
            <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
              <Feather name="chevron-left" size={28} color={themedHeader.headerTintColor} />
            </Pressable>
          ),
        })}
      />
      <Stack.Screen 
        name="DownloadData" 
        component={DownloadDataScreen}
        options={({ navigation }) => ({
          headerShown: true,
          ...themedHeader,
          headerTitle: 'Download My Data',
          headerBackVisible: false,
          headerLeft: () => (
            <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
              <Feather name="chevron-left" size={28} color={themedHeader.headerTintColor} />
            </Pressable>
          ),
        })}
      />
      <Stack.Screen 
        name="BlockedUsers" 
        component={BlockedUsersScreen}
        options={({ navigation }) => ({
          headerShown: true,
          ...themedHeader,
          headerTitle: 'Blocked Users',
          headerBackVisible: false,
          headerLeft: () => (
            <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
              <Feather name="chevron-left" size={28} color={themedHeader.headerTintColor} />
            </Pressable>
          ),
        })}
      />
      <Stack.Screen 
        name="MyReports" 
        component={MyReportsScreen}
        options={({ navigation }) => ({
          headerShown: true,
          ...themedHeader,
          headerTitle: 'My Reports',
          headerBackVisible: false,
          headerLeft: () => (
            <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
              <Feather name="chevron-left" size={28} color={themedHeader.headerTintColor} />
            </Pressable>
          ),
        })}
      />
      <Stack.Screen 
        name="ModerationQueue" 
        component={ModerationQueueScreen}
        options={({ navigation }) => ({
          headerShown: true,
          ...themedHeader,
          headerTitle: 'Moderation Queue',
          headerBackVisible: false,
          headerLeft: () => (
            <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
              <Feather name="chevron-left" size={28} color={themedHeader.headerTintColor} />
            </Pressable>
          ),
        })}
      />
      <Stack.Screen 
        name="Promotions" 
        component={AdminOfferLinksScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen 
        name="RedeemPromo" 
        component={OfferRedeemRedirectScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen 
        name="NotificationPreferences" 
        component={NotificationPreferencesScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen 
        name="Verification" 
        component={VerificationScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen
        name="BackgroundCheck"
        component={BackgroundCheckScreen}
        options={{
          title: 'Get Verified',
          headerShown: true,
          ...themedHeader,
        }}
      />
      <Stack.Screen 
        name="MyInterests" 
        component={MyInterestsScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen 
        name="MatchesList" 
        component={MatchesListScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen 
        name="WhoLikedMe" 
        component={WhoLikedMeScreen}
        options={{
          headerShown: false,
        }}
      />
      <Stack.Screen
        name="ApartmentPreferences"
        component={ApartmentPreferencesScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="TeamManagement"
        component={TeamManagementScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="HostPublicProfile"
        component={HostPublicProfileScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AssignListings"
        component={AssignListingsScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AffiliateApply"
        component={AffiliateComingSoonScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AffiliateDashboard"
        component={AffiliateComingSoonScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="AffiliatePayoutDetail"
        component={AffiliateComingSoonScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="MoveInCheckin"
        component={MoveInCheckinScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="MoveInSuccess"
        component={MoveInSuccessScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="PiAutoMatchSettings"
        component={PiAutoMatchSettingsScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="SearchIntent"
        component={SearchIntentScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="ActivityFeed"
        component={ActivityFeedScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Testimonials"
        component={TestimonialsScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="WriteTestimonial"
        component={WriteTestimonialScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="InviteFriends"
        component={InviteFriendsScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="SupportChat"
        component={ChatScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="MyReviews"
        component={MyRenterReviewsScreen}
        options={{ headerShown: false }}
      />
    </Stack.Navigator>
  );
};
