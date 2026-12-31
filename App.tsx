import { RoleSwitchOverlayHost } from './components/navigation/RhomeAccountDrawer';
import { AnnouncementsProvider } from "./components/announcements/AnnouncementBanner";
import { isInviteOptoutPath } from "./utils/inviteOptoutPath";
import React, { useEffect, useRef } from "react";
import { getAuthUser } from './lib/authUser';
import { AppState, StyleSheet } from "react-native";
import { NavigationContainer, DefaultTheme, DarkTheme, getStateFromPath as defaultGetStateFromPath } from "@react-navigation/native";
import { navigationRef } from "./navigation/navigationRef";
import HostRenterSearchPrompt from "./components/HostRenterSearchPrompt";
import { hostHighMatchPushTarget } from "./supabase/functions/_shared/matching/hostAlerts.ts";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider as RNKeyboardProvider } from "react-native-keyboard-controller";
import { Platform } from "react-native";
const KeyboardProvider: React.FC<{ children: React.ReactNode }> =
  Platform.OS === 'ios'
    ? ({ children }) => <>{children}</>
    : (RNKeyboardProvider as any);
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import * as Font from "expo-font";
import { Feather } from "@expo/vector-icons";
import * as Linking from "expo-linking";
import { applyWebMeta } from "./utils/webSeo";

import * as Sentry from "@sentry/react-native";
import { initSentry } from "./lib/sentry";

import { RootNavigator } from "./navigation/RootNavigator";
import { UNLINKED_WEB_SCREEN_PATHS } from "./navigation/unlinkedWebScreenPaths";
import { getLegalLinkingScreens, getLegalPathAliases } from "./utils/legalRoutes";
import { parseNativeDeepLink, savePendingNativeDeepLink } from "./utils/nativeDeepLink";
import { savePendingOfferCode } from "./utils/offerLink";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { AuthProvider } from "./contexts/AuthContext";
import { SaveDestinationHost } from "./components/groupShare/SaveDestinationSheet";
import { CardShareMenuHost } from "./components/groupShare/CardShareMenu";
import { NotificationProvider } from "./contexts/NotificationContext";
import { FeedBadgeProvider } from "./contexts/FeedBadgeContext";
import { EventsBadgeProvider } from "./contexts/EventsBadgeContext";
import { CityProvider } from "./contexts/CityContext";
import { ProfileReminderProvider } from "./contexts/ProfileReminderContext";
import { ConfirmProvider } from "./contexts/ConfirmContext";
import { StripeWrapper } from "./components/StripeWrapper";
import { RevenueCatProvider } from "./contexts/RevenueCatContext";
import { RenterPaywallHost } from "./components/renterPaywall/RenterPaywallHost";
import { TourProvider } from "./contexts/TourContext";
import { ThemeProvider, useThemeContext } from "./contexts/ThemeContext";
import { Colors } from "./constants/theme";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StorageService } from "./utils/storage";
import { checkDailyTrigger } from "./utils/insightRefresh";
import { useResponseTracking } from "./hooks/useResponseTracking";
import { supabase } from "./lib/supabase";
import { addNotificationResponseListener } from "./services/pushNotificationService";
import { joinGlobalPresence, leaveGlobalPresence, startPresenceHeartbeat, stopPresenceHeartbeat, schedulePresenceOffline, clearPresenceTimersLocally } from "./services/presenceService";
import { ACTIVITY_WRITE_THROTTLE_MS, shouldRunThrottled } from "./utils/requestThrottle";

SplashScreen.preventAutoHideAsync();
initSentry();

function ResponseTracker() {
  useResponseTracking();
  return null;
}

function ThemedStatusBar() {
  const { colorScheme } = useThemeContext();
  return <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />;
}

const RhomeDarkNavTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: Colors.dark.primary,
    background: Colors.dark.background,
    card: Colors.dark.card,
    text: Colors.dark.text,
    border: Colors.dark.border,
  },
};

const RhomeLightNavTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: Colors.light.primary,
    background: Colors.light.background,
    card: Colors.light.card,
    text: Colors.light.text,
    border: Colors.light.border,
  },
};

function ThemedNavigation() {
  const { isDark } = useThemeContext();
  const navTheme = isDark ? RhomeDarkNavTheme : RhomeLightNavTheme;
  return (
    <NavigationContainer
      ref={navigationRef}
      theme={navTheme}
      documentTitle={{ enabled: false }}
      onReady={() => applyWebMeta(navigationRef.getCurrentRoute()?.name, navigationRef.getCurrentRoute()?.params as any)}
      onStateChange={() => applyWebMeta(navigationRef.getCurrentRoute()?.name, navigationRef.getCurrentRoute()?.params as any)}
      linking={{
        prefixes: [Linking.createURL('/'), 'rhome://', 'https://rhomeapp.io', 'https://www.rhomeapp.io'],
        getStateFromPath: (path, options) => {
          const [rawPathname, ...rest] = path.split('?');
          const query = rest.length ? `?${rest.join('?')}` : '';
          const lower = rawPathname.toLowerCase();
          const ALIASES: Record<string, string> = {
            '/webmyinterests': '/profile/interests',
            '/webverificationscreen': '/verification',
            '/profile/blocked': '/WebBlockedUsers',
            '/profile/reports': '/WebMyReports',
            '/profile/edit': '/WebProfileQuestionnaire',
            '/host/listings/undefined/performance': '/host/performance',
            '/host/listings/undefined/outreach': '/host/outreach',
            '/notifications': '/WebNotifications',
            '/preferences': '/preferences/apartment',
            '/occupationpicker': '/preferences/occupation',
            '/lifestylequestions': '/profile/lifestyle',
            '/forgot-password': '/WebForgotPassword',
            ...getLegalPathAliases(Platform.OS),
            '/my-interests': '/profile/interests',
            // CTO-69: /support opens the contact / support page.
            '/support': '/contact',
            '/support/': '/contact',
            '/webexplore': '/explore',
            '/jointeam': '/team/join/invalid',
            '/plans': '/plans',
            '/payment': '/payment',
            '/waitlist': '/download',
            '/waitlist/': '/download',
            // Dec 27 2026: the host Applications tab/page became Inquiries. Old links keep working.
            '/applications': Platform.OS === 'web' ? '/WebHostInquiries' : '/Inquiries/Inquiries',
            '/applications/': Platform.OS === 'web' ? '/WebHostInquiries' : '/Inquiries/Inquiries',
            '/webapplications': Platform.OS === 'web' ? '/WebHostInquiries' : '/Inquiries/Inquiries',
            '/webapplications/': Platform.OS === 'web' ? '/WebHostInquiries' : '/Inquiries/Inquiries',
          };
          let normalized = ALIASES[lower] ? `${ALIASES[lower]}${query}` : path;
          // qa12: /join-team/:id is the native JoinTeam route, which the signed-out web stack does not register (it fell back
          // to the home page). On web both team-invite URLs open the web invite page.
          if (Platform.OS === 'web') {
            const teamMatch = rawPathname.match(/^\/join-team\/([^/]+)\/?$/i);
            if (teamMatch) normalized = '/team/join/' + teamMatch[1] + query;
            const joinCodeMatch = rawPathname.match(/^\/(?:join|groups\/invite)\/([^/]+)\/?$/i);
            if (joinCodeMatch) {
              const code = decodeURIComponent(joinCodeMatch[1]).trim().toUpperCase();
              normalized = code ? `/groups/accept?code=${encodeURIComponent(code)}` : '/groups/accept';
            }
            const giCodeMatch = rawPathname.match(/^\/group-invite\/([^/]+)\/?$/i);
            if (giCodeMatch && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(giCodeMatch[1])) {
              const code = decodeURIComponent(giCodeMatch[1]).trim().toUpperCase();
              normalized = code ? `/groups/accept?code=${encodeURIComponent(code)}` : '/groups/accept';
            }
          } else {
            // Native deep links: rhome://l/:id, https://rhomeapp.io/l/:id, rhome://groups/accept?code=...
            const nativeTarget = parseNativeDeepLink(path);
            if (nativeTarget?.kind === 'listing') {
              normalized = `/Explore/ExploreMain?viewListingId=${encodeURIComponent(nativeTarget.listingId)}`;
            } else if (nativeTarget?.kind === 'group_invite') {
              normalized = `/join/${encodeURIComponent(nativeTarget.code)}`;
            } else if (nativeTarget?.kind === 'offer_link') {
              // CTO-245: rhome://offer/:code opens the offer screen
              normalized = `/offer/${encodeURIComponent(nativeTarget.code)}`;
            } else if (nativeTarget?.kind === 'groups_list' || /^\/groups\/accept\/?$/i.test(rawPathname)) {
              normalized = '/GroupsList';
            }
          }
          if (!ALIASES[lower]) {
            // Pass13 Bug #1: bare /group/:id (e.g. from activity_feed triggers / shared links) maps to WebGroupInfo (/group/:id/info).
            const groupMatch = rawPathname.match(/^\/group\/([^/]+)\/?$/i);
            if (groupMatch) {
              normalized = '/group/' + groupMatch[1] + '/info' + query;
            }
            const perfMatch = rawPathname.match(/^\/host\/listings\/([^/]+)\/performance$/i);
            const outreachMatch = rawPathname.match(/^\/host\/listings\/([^/]+)\/outreach$/i);
            if (perfMatch) {
              const id = perfMatch[1];
              const sep = query ? '&' : '?';
              normalized = id.toLowerCase() === 'undefined' ? `/host/performance${query}` : `/host/performance${query}${sep}listingId=${encodeURIComponent(id)}`;
            } else if (outreachMatch) {
              const id = outreachMatch[1];
              const sep = query ? '&' : '?';
              normalized = id.toLowerCase() === 'undefined' ? `/host/outreach${query}` : `/host/outreach${query}${sep}listingId=${encodeURIComponent(id)}`;
            }
          }
          return defaultGetStateFromPath(normalized, options);
        },
        config: {
          screens: {
            WebHome: '',
            WebHowItWorks: 'how-it-works',
            WebPricing: 'pricing',
            WebAbout: 'about',
            WebDownload: 'download',
            WebFAQ: 'faq',
            ...getLegalLinkingScreens(Platform.OS),
            WebContact: 'contact',
            ...(Platform.OS === 'web'
              ? { WebCityAreas: 'boroughs', WebCityArea: 'boroughs/:slug' }
              : { CityAreas: 'boroughs', CityArea: 'boroughs/:slug' }),
            WebDiscover: 'discover',
            WebExplore: 'explore',
            WebRoommates: 'roommates',
            WebGroups: 'groups',
            WebMessages: 'messages',
            WebProfile: 'profile',
            WebSettings: 'settings',
            WebVerification: 'verification',
            WebAIAssistant: 'ai-assistant',
            WebEvents: 'events',
            WebEventDetail: 'events/:id',
            WebCreateEvent: 'events/new',
            WebTestimonials: 'profile/testimonials',
            WebMyInterests: 'profile/interests',
            WebLifestyleQuestions: 'profile/lifestyle',
            WebAffiliateApply: 'affiliate/apply',
            WebAffiliateDashboard: 'affiliate',
            WebRenterReviews: 'profile/my-reviews',
            WebHostReviews: 'host/reviews',
            WebPiGroups: 'host/pi-groups',
            WebPiGroupDetail: 'host/pi-groups/:id',
            WebPiInvite: 'pi-invite/:id',
            WebPiReplacementVote: 'pi-vote/:id',
            WebAiGroupInvite: 'ai-invite/:id',
            WebPiAutoMatchSettings: 'pi-auto-match',
            WebHostListingDetail: 'listing/:listingId',
            ...(Platform.OS === 'web' ? { WebListingDetail: 'l/:listingId' } : {}),
            WebRoommateDetail: 'roommate/:userId',
            WebHostPricing: 'host/pricing',
            WebHostSubscription: 'host/subscription',
            WebCompatibilityMatrix: 'host/compatibility/:groupId',
            WebListingGroups: 'listing/:id/groups',
            WebGroupApartmentSuggestions: 'group/:id/suggestions',
            WebRequestJoinGroup: 'group/:id/request-join',
            WebJoinRequests: 'group/:id/join-requests',
            WebGroupInvite: 'group-invite/:id',
            WebGroupInfo: 'group/:id/info',
            WebRoommateGroupDetail: 'group/:id/detail',
            WebApartmentGroup: 'groups/apartment',
            WebNewGroup: 'groups/new',
            WebOpenGroups: 'groups/open',
            WebGroupSwipe: 'groups/swipe',
            WebHostShowings: 'host/showings',
            WebHostInviteGroups: 'host/invite-groups',
            WebListingPerformance: 'host/performance',
            WebListingBoost: 'host/listings/:listingId/boost',
            WebBoostPacks: 'host/boosts/packs',
            WebProfileBoost: 'profile/boost',
            BoostInviteCode: 'profile/invite-code',
            WebInviteFriends: 'invite-friends',
            WebDownloadData: 'account/download-data',
            WebHostOnboarding: 'host/onboarding',
            WebPaymentSuccess: 'payment/success',
            WebComparativeInsights: 'host/insights/compare',
            WebInquiryTrends: 'host/insights/inquiries',
            WebRevenueOverview: 'host/insights/revenue',
            WebBillingHistory: 'billing/history',
            WebGroupMatches: 'host/group-matches',
            WebGroupOutreach: 'host/outreach',
            WebRenterGroupDetail: 'host/groups/:id',
            WebJoinTeam: 'team/join/:inviteId',
            WebInviteRoommates: 'invite-roommates',
            WebPromoteAdmin: 'groups/:id/promote-admin',
            WebOnboarding: 'onboarding',
            WebSharedMedia: 'chat/:id/media',
            WebMoveInCheckIn: 'move-in/check-in',
            WebMoveInSuccess: 'move-in/success',
            WebNewPassword: 'auth/new-password',
            WebResetEmailSent: 'auth/reset-sent',
            WebPrivacySecurity: 'settings/privacy-security',
            // CTO-69: license verification (agent/company hosts) stable URL.
            LicenseVerification: 'license-verification',
            WebAboutInApp: 'about-app',
            WebCompanyGroupInvite: 'company/group-invite/:id',
            WebHostBrowseRenters: 'host/browse-renters',
            WebPlans: 'plans',
            WebPlanComparison: 'upgrade',
            WebApartmentPreferences: 'preferences/apartment',
            WebOccupationPicker: 'preferences/occupation',
            WebManageSubscription: 'profile/subscription',
            WebPaymentMethods: 'profile/payment',
            WebDiagnostic: 'diagnostic',
            WebRoommateOnboarding: 'onboarding/roommate',
            WebPlaceSeekerOnboarding: 'onboarding/place-seeker',
            ...(Platform.OS === 'web' ? { WebAcceptGroupInvite: 'groups/accept' } : {}),
            WebAdmin: 'admin',
            WebAdminDashboard: 'panel',
            WebAdminUsers: 'panel/users',
            WebAdminModeration: 'panel/moderation',
            WebModerationQueue: 'panel/queue',
            WebAdminSettings: 'panel/settings',
            WebAdminPromotions: 'panel/promotions',
            WebAdminNotifications: 'panel/notifications',
            WebAdminSupport: 'panel/support',
            WebPayment: 'payment',
            WebSignUp: 'signup',
            // bugfix-batch-1222: referral links (https://rhomeapp.io/invite/RHOME-...) used to hit the NotFound '*' page.
            WebReferralInvite: 'invite/:code',
            // CTO-245: admin offer links /offer/:code
            WebOfferLink: 'offer/:code',
            // CTO-246: one-click email unsubscribe link from announcement emails.
            WebUnsubscribe: 'unsubscribe',
            WebAgentDashboard: 'agent',
            WebAgentGroups: 'agent/groups',
            WebAgentBuildGroup: 'agent/build-group',
            WebAgentShortlists: 'agent/shortlists',
            WebAgentBrowseRenters: 'agent/browse-renters',
            WebAgentChat: 'agent/messages',
            WebAgentSettings: 'agent/settings',
            WebAgentAIPairing: 'agent/ai-pairing',
            WebAgentGroupDetail: 'agent/group',
            WebAgentOnboarding: 'agent/onboarding',
            WebAgentRevenue: 'agent/revenue',
            WebAgentTopAgent: 'agent/top-agent',
            WebCompanyDashboard: 'company',
            WebCompanyPipeline: 'company/pipeline',
            WebCompanyListings: 'company/listings',
            WebCompanyListingsLegacy: 'company/properties',
            WebCompanyTeam: 'company/team',
            WebAssignListings: 'company/team/:id/assign',
            WebCompanyAnalytics: 'company/analytics',
            WebCompanyMessages: 'company/messages',
            WebCompanySettings: 'company/settings',
            WebCompanyBrowseRenters: 'company/browse-renters',
            WebCompanyGroups: 'company/groups',
            WebCompanyRevenue: 'company/revenue',
            WebCompanyAIPair: 'company/ai-pair',
            WebCompanyOnboarding: 'company/onboarding',
            WebCompanyProfile: 'company/profile',
            Login: 'login',
            // qa17: /OnboardingProfile (host profile questionnaire) reloads onto the signed-out gate instead of NotFound.
            OnboardingProfile: 'OnboardingProfile',
            // Web pages whose URL is the screen name (no custom path above). Without these, reloading or opening
            // e.g. /WebMyListings or /WebCreateListing fell through to the NotFound '*' page ("Page not found").
            ...((UNLINKED_WEB_SCREEN_PATHS as unknown) as Record<string, string>),
            // Anything that matches no route above: real 404 page instead of the home page.
            ...(Platform.OS === 'web' ? { NotFound: '*' } : {}),
            // Phone-width web uses the native tab navigators, whose URLs look like /Listings/MyListings,
            // /Dashboard/DashboardMain, /Messages/MessagesList, /Profile/ProfileMain, /Roommates/RoommatesList.
            Main: {
              screens: {
                Listings: {
                  screens: {
                    MyListings: 'Listings/MyListings',
                    CreateEditListing: 'Listings/CreateEditListing',
                    HostListingDetail: 'Listings/HostListingDetail',
                  },
                },
                Dashboard: {
                  screens: {
                    DashboardMain: 'Dashboard/DashboardMain',
                    MyListings: 'Dashboard/MyListings',
                  },
                },
                Inquiries: {
                  screens: {
                    Inquiries: 'Inquiries/Inquiries',
                    Chat: 'Inquiries/Chat',
                  },
                },
                Messages: {
                  screens: {
                    MessagesList: 'Messages/MessagesList',
                  },
                },
                Profile: {
                  screens: {
                    ProfileMain: 'Profile/ProfileMain',
                  },
                },
                Discover: 'Discover',
                Explore: {
                  screens: {
                    ExploreMain: 'Explore/ExploreMain',
                  },
                },
                Roommates: {
                  screens: {
                    RoommatesList: 'Roommates/RoommatesList',
                  },
                },
                Groups: {
                  screens: {
                    GroupsList: 'GroupsList',
                    GroupInviteAccept: 'join/:inviteCode',
                    PiGroupInvite: 'pi-group-invite/:groupId',
                    PiReplacementVote: 'pi-replacement-vote/:groupId',
                  },
                },
              },
            },
            JoinTeam: 'join-team/:inviteId',
          },
        },
      }}
    >
      <RootNavigator />
      <ResponseTracker />
      <RenterPaywallHost />
      {/* "What are you looking for?" the first time a host opens renter mode (renders nothing while LIVE_IN_HOST_MATCHING_ENABLED is off). */}
      <HostRenterSearchPrompt />
      <CardShareMenuHost />
    </NavigationContainer>
  );
}

function App() {
  const appState = useRef(AppState.currentState);

  useEffect(() => {
    SplashScreen.hideAsync();
    if (Platform.OS === 'web') {
      Font.loadAsync(Feather.font).catch(() => {});
    } else {
      Font.loadAsync({
        'PlusJakartaSans-Bold': require('./assets/fonts/PlusJakartaSans-Bold.ttf'),
        'Inter-Regular': require('./assets/fonts/Inter-Regular.ttf'),
        'Inter-SemiBold': require('./assets/fonts/Inter-SemiBold.ttf'),
        'Inter-Bold': require('./assets/fonts/Inter-Bold.ttf'),
      }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    const handleInitialDeepLink = async () => {
      try {
        const initialUrl = await Linking.getInitialURL();
        if (!initialUrl) return;

        if (initialUrl.includes('auth/verify') || initialUrl.includes('auth/reset-password')) {
          return;
        }

        if (Platform.OS !== 'web') {
          const nativeTarget = parseNativeDeepLink(initialUrl);
          if (nativeTarget) {
            savePendingNativeDeepLink(nativeTarget);
            // CTO-245: keep an offer link opened while signed out until the user signs in.
            if (nativeTarget.kind === 'offer_link') savePendingOfferCode(nativeTarget.code);
            if (nativeTarget.kind === 'group_invite') {
              const { data: { user } } = await getAuthUser();
              if (!user) {
                await AsyncStorage.setItem('pending_invite_code', nativeTarget.code);
              }
            }
          }
        } else {
          const match = initialUrl.match(/join\/([A-Za-z0-9]+)/);
          if (match && match[1]) {
            const inviteCode = match[1];
            const { data: { user } } = await getAuthUser();
            if (!user) {
              await AsyncStorage.setItem('pending_invite_code', inviteCode);
            }
          }
        }

        const referralMatch = initialUrl.match(/invite\/(RHOME-[A-Za-z0-9]+)/i);
        if (referralMatch && referralMatch[1]) {
          await AsyncStorage.setItem('pending_referral_code', referralMatch[1].toUpperCase());
        }
      } catch {}
    };

    handleInitialDeepLink();

    const subscription = Linking.addEventListener('url', async (event: { url: string }) => {
      try {
        if (Platform.OS !== 'web') {
          const nativeTarget = parseNativeDeepLink(event.url);
          if (nativeTarget) {
            savePendingNativeDeepLink(nativeTarget);
            // CTO-245: keep an offer link opened while signed out until the user signs in.
            if (nativeTarget.kind === 'offer_link') savePendingOfferCode(nativeTarget.code);
            if (nativeTarget.kind === 'group_invite') {
              const { data: { user } } = await getAuthUser();
              if (!user) {
                await AsyncStorage.setItem('pending_invite_code', nativeTarget.code);
              }
            }
          }
        }
        const rm = event.url.match(/invite\/(RHOME-[A-Za-z0-9]+)/i);
        if (rm && rm[1]) {
          await AsyncStorage.setItem('pending_referral_code', rm[1].toUpperCase());
        }
      } catch {}
    });

    return () => subscription.remove();
  }, []);

  useEffect(() => {
    let currentUserId: string | null = null;

    const initPresence = async () => {
      try {
        const { data: { user } } = await getAuthUser();
        if (user) {
          currentUserId = user.id;
          joinGlobalPresence(user.id);
          startPresenceHeartbeat(user.id);
        }
      } catch {}
    };

    initPresence();

    const sub = AppState.addEventListener('change', async (nextState) => {
      if (appState.current.match(/inactive|background/) && nextState === 'active') {
        try {
          const { data: { user } } = await getAuthUser();
          if (user) {
            currentUserId = user.id;
            if (shouldRunThrottled(`last_active:${user.id}`, ACTIVITY_WRITE_THROTTLE_MS)) {
              await supabase.from('users').update({ last_active_at: new Date().toISOString() }).eq('id', user.id);
            }
            joinGlobalPresence(user.id);
            startPresenceHeartbeat(user.id);
          }
        } catch {}
      } else if (nextState === 'background' || nextState === 'inactive') {
        if (currentUserId) {
          // Pass 20: on web, hidden also happens on reload/navigation; delay the offline mark past the unload.
          if (Platform.OS === 'web') schedulePresenceOffline(currentUserId);
          else stopPresenceHeartbeat(currentUserId);
          leaveGlobalPresence();
        }
      }
      appState.current = nextState;
    });
    // Pass 21: by the time SIGNED_OUT fires the JWT is already revoked, so an offline PATCH here returns 401.
    // AuthContext.logout writes is_online=false BEFORE signOut; here we only clear local timers/channels.
    const { data: { subscription: authSub } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && currentUserId) {
        clearPresenceTimersLocally();
        leaveGlobalPresence();
      }
    });
    return () => {
      sub.remove();
      authSub?.unsubscribe?.();
      if (currentUserId) {
        stopPresenceHeartbeat(currentUserId);
        leaveGlobalPresence();
      }
    };
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      (window as any).resetApp = async () => {
        await StorageService.clearAllData();
        console.log('All app data cleared! Refreshing...');
        window.location.reload();
      };
    }
    checkDailyTrigger();
  }, []);

  useEffect(() => {
    const cleanup = addNotificationResponseListener((response) => {
      const data = response.notification.request.content.data;

      if (data?.type === 'new_message' && data?.matchId) {
        navigationRef.current?.navigate('Main', {
          screen: 'Messages',
          params: {
            screen: 'Chat',
            params: {
              conversationId: data.matchId,
            },
          },
        });
      } else if (data?.type === 'host_high_match') {
        // Matching gaps item 8: same destination as the in-app row (Browse Renters, listing preselected).
        const target = hostHighMatchPushTarget(data as any);
        if (target) (navigationRef.current as any)?.navigate(target.name, target.params);
      } else if (data?.type === 'new_group_message' && data?.groupId) {
        // CTO-248: roommate groups open as 'group-<id>'; listing inquiry groups as 'inquiry_<id>'. The server sends
        // conversationId; older pushes without it keep opening the inquiry route.
        const cid = typeof data.conversationId === 'string' && /^(group-|inquiry_)[0-9a-f-]{36}$/i.test(data.conversationId)
          ? data.conversationId
          : `inquiry_${data.groupId}`;
        navigationRef.current?.navigate('Main', {
          screen: 'Messages',
          params: {
            screen: 'Chat',
            params: cid.startsWith('group-')
              ? { conversationId: cid }
              : { conversationId: cid, inquiryGroup: { id: data.groupId } },
          },
        });
      }
    });

    return cleanup;
  }, []);

  return (
    <ThemeProvider>
    <ErrorBoundary>
      <StripeWrapper>
        <SafeAreaProvider>
          <GestureHandlerRootView style={styles.root}>
            <KeyboardProvider>
              <AuthProvider>
                <AnnouncementsProvider>
                <CityProvider>
                  <ProfileReminderProvider>
                    <NotificationProvider>
                      <FeedBadgeProvider>
                      <EventsBadgeProvider>
                      <ConfirmProvider>
                        <RevenueCatProvider>
                          <TourProvider>
                          <ThemedNavigation />
                          <SaveDestinationHost />
                          <RoleSwitchOverlayHost primary />
                          <ThemedStatusBar />
                          </TourProvider>
                        </RevenueCatProvider>
                      </ConfirmProvider>
                      </EventsBadgeProvider>
                      </FeedBadgeProvider>
                    </NotificationProvider>
                  </ProfileReminderProvider>
                </CityProvider>
              </AnnouncementsProvider>
              </AuthProvider>
            </KeyboardProvider>
          </GestureHandlerRootView>
        </SafeAreaProvider>
      </StripeWrapper>
    </ErrorBoundary>
    </ThemeProvider>
  );
}

let RootComponent: any;
try {
  RootComponent = Sentry.wrap(App);
} catch {
  RootComponent = App;
}

// Fully public web page: independent of sign-in, consent and onboarding gates.
const WebInviteOptoutScreen = Platform.OS === 'web' ? require('./screens/web/WebInviteOptoutScreen').default : null;
function PublicWebEntry(props: any) {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && isInviteOptoutPath(window.location.pathname) && WebInviteOptoutScreen) {
    return <WebInviteOptoutScreen />;
  }
  return <RootComponent {...props} />;
}

export default PublicWebEntry;


const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
