import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth, getInitialRoute } from '../contexts/AuthContext';
import { LoginScreen } from '../screens/auth/LoginScreen';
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
import WebHomeScreen from '../screens/web/marketing/WebHomeScreen';
import WebHowItWorksScreen from '../screens/web/marketing/WebHowItWorksScreen';
import WebPricingScreen from '../screens/web/marketing/WebPricingScreen';
import WebAboutScreen from '../screens/web/marketing/WebAboutScreen';
import WebDownloadScreen from '../screens/web/marketing/WebDownloadScreen';
import WebFAQScreen from '../screens/web/marketing/WebFAQScreen';
import WebContactScreen from '../screens/web/marketing/WebContactScreen';
import WebAgentDashboardScreen from '../screens/web/agent/WebAgentDashboardScreen';
import WebAgentGroupsScreen from '../screens/web/agent/WebAgentGroupsScreen';
import WebAgentBuildGroupScreen from '../screens/web/agent/WebAgentBuildGroupScreen';
import WebAgentShortlistsScreen from '../screens/web/agent/WebAgentShortlistsScreen';
import WebAgentBrowseRentersScreen from '../screens/web/agent/WebAgentBrowseRentersScreen';
import WebAgentChatScreen from '../screens/web/agent/WebAgentChatScreen';
import WebAgentSettingsScreen from '../screens/web/agent/WebAgentSettingsScreen';

export type RootStackParamList = {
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
};

const Stack = createNativeStackNavigator<RootStackParamList>();

function MainScreen() {
  const { user, activeMode } = useAuth();
  const route = user ? getInitialRoute(user) : 'RenterTabs';
  const [stableRoute, setStableRoute] = useState(route);

  useEffect(() => {
    if (route !== stableRoute) {
      setStableRoute(route);
    }
  }, [activeMode, user?.role, user?.hostType]);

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
            <Stack.Screen name="WebAgentDashboard" component={WebAgentDashboardScreen} />
            <Stack.Screen name="WebAgentGroups" component={WebAgentGroupsScreen} />
            <Stack.Screen name="WebAgentBuildGroup" component={WebAgentBuildGroupScreen} />
            <Stack.Screen name="WebAgentShortlists" component={WebAgentShortlistsScreen} />
            <Stack.Screen name="WebAgentBrowseRenters" component={WebAgentBrowseRentersScreen} />
            <Stack.Screen name="WebAgentChat" component={WebAgentChatScreen} />
            <Stack.Screen name="WebAgentSettings" component={WebAgentSettingsScreen} />
          </>
        ) : null}
        <Stack.Screen name="Login" component={LoginScreen} />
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
            <Stack.Screen name="WebAgentDashboard" component={WebAgentDashboardScreen} />
            <Stack.Screen name="WebAgentGroups" component={WebAgentGroupsScreen} />
            <Stack.Screen name="WebAgentBuildGroup" component={WebAgentBuildGroupScreen} />
            <Stack.Screen name="WebAgentShortlists" component={WebAgentShortlistsScreen} />
            <Stack.Screen name="WebAgentBrowseRenters" component={WebAgentBrowseRentersScreen} />
            <Stack.Screen name="WebAgentChat" component={WebAgentChatScreen} />
            <Stack.Screen name="WebAgentSettings" component={WebAgentSettingsScreen} />
            <Stack.Screen name="WebExplore" component={WebExploreScreen} />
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
