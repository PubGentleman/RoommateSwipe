import { BOOST_EXPLAINER_PROFILE as LegalBoostExplainer } from '../../constants/boostVsSuperCopy';
import { BoostTile } from '../../components/boost/BoostKit';
import { BoostedBadge } from '../../components/boost/BoostKit';
import { isHostSide, resolveAppRole } from '../../utils/roleAccess';
import { isSoloWholeApartmentMode } from '../../utils/wholeApartment';
import { MyVerificationCard } from '../../components/verification/VerificationStatusBadges';
import { RENTER_PAID_PLANS_ENABLED } from '../../utils/planPrice';
import { updateProfile as saveProfileRow } from '../../services/profileService';
import { fetchMyProfileRow } from '../../lib/publicColumns';
import { displayNameOf, ownProfileDisplayName } from '../../utils/displayName';
import { hasPassedIdCheck, ID_VERIFIED_BADGE_SHORT } from '../../constants/verification';
import { RoommateGenderSettingsToggle } from '../../components/RoommateGenderSettingsToggle';
import { PiLearningSettingsToggle } from '../../components/PiLearningSettingsToggle';
import { MatchingExtrasSettingsCard } from '../../components/MatchingExtrasSettingsCard';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { View, StyleSheet, Pressable, Image as RNImage, Modal, ScrollView, Text, TextInput, TouchableOpacity, Platform, Switch, Alert, ActivityIndicator, KeyboardAvoidingView } from 'react-native';
import { whatIDoLine } from '../../utils/matchingCore';
import { PrivateImage as Image } from '../../components/PrivateImage';
import { pickAvatar } from '../../utils/avatar';
import EmailSettingsSheet from '../../components/EmailSettingsSheet';
import { emailRowSubtitle } from '../../utils/emailSettings';
import Animated, { useSharedValue, useAnimatedScrollHandler, useAnimatedStyle, interpolate, Extrapolation } from 'react-native-reanimated';
import { Feather } from '../../components/VectorIcons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../hooks/useTheme';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { BETA_MODE } from '../../constants/betaConfig';
import { SUPER_INTEREST_FREE } from '../../supabase/functions/_shared/renterMonetization';
import { useThemeContext } from '../../contexts/ThemeContext';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ProfileStackParamList } from '../../navigation/ProfileStackNavigator';
import type { RootStackParamList } from '../../navigation/RootNavigator';
import { useNotificationContext } from '../../contexts/NotificationContext';
import { ProfileCompletionCard } from '../../components/ProfileCompletionCard';
import { getCompletionPercentage, getProfileGaps } from '../../utils/profileReminderUtils';
import { getVerificationLevel } from '../../components/VerificationBadge';
import { calculateTrustScore } from '../../utils/trustScore';
import { TrustBadge } from '../../components/TrustBadge';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StorageService } from '../../utils/storage';
import { RhomeAISheet } from '../../components/RhomeAISheet';
import { AIFloatingButton } from '../../components/AIFloatingButton';
import { RhomeLogo } from '../../components/RhomeLogo';
import { AppHeader, HeaderIconButton } from '../../components/AppHeader';
import { getBoostTimeRemaining, getBoostDuration, isBoostExpired, RENTER_BOOST_OPTIONS, RenterBoostOptionId } from '../../utils/boostUtils';
import { isDev } from '../../utils/envUtils';
import * as Linking from 'expo-linking';
import { useConfirm } from '../../contexts/ConfirmContext';
import { ModeSwitchToggle } from '../../components/ModeSwitchToggle';
import HostRoommateProfileSwitch from '../../components/HostRoommateProfileSwitch';
import { HostRenterSearchSetting } from '../../components/HostRenterSearchPrompt';
import { getAffiliateForUser } from '../../services/affiliateService';
import { normalizeRenterPlan, getRenterPlanLimits } from '../../constants/renterPlanLimits';
import { getHostPlanDisplayInfo, resolveEffectiveHostPlan, isFreeTier } from '../../utils/planResolver';
import { getProfileGateStatus, TIER_INFO, ProfileTier } from '../../utils/profileGate';
import LevelUpToast from '../../components/LevelUpToast';
import { ShareProfileSheet } from '../../components/ShareProfileSheet';
import { getReceivedTestimonials, refreshProfileStats, updateTagline, getTraitEmoji, type PublicProfile, type Testimonial } from '../../services/socialProfileService';
import { createErrorHandler } from '../../utils/errorLogger';

import { palette } from '../../constants/tokens';
type ProfileScreenNavigationProp = NativeStackNavigationProp<ProfileStackParamList, 'ProfileMain'>;

const AnimatedScrollView = Animated.ScrollView;

import WebProfileScreen from '../web/WebProfileScreen';
import { DELETION_COPY, deleteConfirmText, APPLE_MANAGE_SUBSCRIPTIONS_URL } from '../../constants/deletionCopy';
import { nameWithAge, ownAgeOf } from '../../utils/ageDisplay';
import { pluralLabel } from '../../utils/pluralize';
import OfferGiftLine from '../../components/OfferGiftLine';
import { OFFER_COPY } from '../../constants/offerLinksCopy';
import { planLabel as offerPlanLabel } from '../../utils/offerLinksFormat';
export const ProfileScreen = () => {
  const monetization = useMonetizationFlags();
  if (Platform.OS === 'web') return <WebProfileScreen />;
  const { user, logout, updateUser, activateBoost, canBoost, checkAndUpdateBoostStatus, purchaseBoost, getHostPlan, getSuperInterestCount, activeMode, canSwitchMode, isFirstTimeHost, isPlaceSeeker, softDeleteAccount } = useAuth();
  const { theme } = useTheme();
  const { themePreference, setThemePreference } = useThemeContext();
  const styles = createStyles(theme);
  const { unreadCount } = useNotificationContext();
  const navigation = useNavigation<ProfileScreenNavigationProp>();
  const insets = useSafeAreaInsets();
  const { confirm, alert } = useConfirm();
  const [showPurchaseBoostModal, setShowPurchaseBoostModal] = useState(false);
  const [offerGiftPlan, setOfferGiftPlan] = useState<string | null>(null); // CTO-245: running gift after launch
  const [processingBoost, setProcessingBoost] = useState(false);
  const [selectedBoostTierId, setSelectedBoostTierId] = useState<RenterBoostOptionId>('standard');
  const [pendingInterestCount, setPendingInterestCount] = useState(0);
  const [showAISheet, setShowAISheet] = useState(false);
  const [aiSheetContext, setAiSheetContext] = useState<'profile' | 'profile_reminder'>('profile');
  const [devTapCount, setDevTapCount] = useState(0);
  const [devTapTimer, setDevTapTimer] = useState<ReturnType<typeof setTimeout> | null>(null);
  const [hasAffiliate, setHasAffiliate] = useState(false);
  const [searchPaused, setSearchPaused] = useState(false);
  const [searchPausedAt, setSearchPausedAt] = useState<string | null>(null);
  const [showShareSheet, setShowShareSheet] = useState(false);
  const [testimonials, setTestimonials] = useState<any[]>([]);
  const [profileStats, setProfileStats] = useState<any>({});
  const [editingTagline, setEditingTagline] = useState(false);
  const [taglineText, setTaglineText] = useState('');

  const PROFILE_COLLAPSE_H = 320;
  const profileScrollY = useSharedValue(0);
  const profileScrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => { profileScrollY.value = event.contentOffset.y; },
  });
  const profileCollapsibleStyle = useAnimatedStyle(() => {
    const opacity = interpolate(profileScrollY.value, [0, PROFILE_COLLAPSE_H * 0.5], [1, 0], Extrapolation.CLAMP);
    const maxH = interpolate(profileScrollY.value, [0, PROFILE_COLLAPSE_H], [PROFILE_COLLAPSE_H, 0], Extrapolation.CLAMP);
    const translateY = interpolate(profileScrollY.value, [0, PROFILE_COLLAPSE_H], [0, -PROFILE_COLLAPSE_H * 0.3], Extrapolation.CLAMP);
    return { opacity, maxHeight: maxH, overflow: 'hidden' as const, transform: [{ translateY }] };
  });

  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 80);
    return () => clearTimeout(timer);
  }, []);

  const handleDevTap = () => {
    const newCount = devTapCount + 1;
    if (devTapTimer) clearTimeout(devTapTimer);
    if (newCount >= 5) {
      setDevTapCount(0);
      // CTO-69 Wave 2: the Diagnostic screen is for development builds and admins only.
      if (__DEV__ || (user as any)?.role === 'admin') navigateToSub('Diagnostic');
      return;
    }
    setDevTapCount(newCount);
    setDevTapTimer(setTimeout(() => setDevTapCount(0), 3000));
  };

  // Same rule as the tab bar (utils/roleAccess): a host account flipped to renter mode is a RENTER here. The old
  // `|| user?.role === 'host'` sent that host's Upgrade button to the host plans (Dec 8 2026 report).
  const isHost = isHostSide(resolveAppRole({ role: user?.role, hostType: user?.hostType, activeMode }));
  // Main photo for host and renter: avatar_url, else the first loadable profile photo (file:// paths never load).
  const [emailSheetOpen, setEmailSheetOpen] = useState(false);
  const headerPhoto = pickAvatar(user?.profilePicture || (user as any)?.avatar_url, user?.photos);
  const hostPlanInfo = useMemo(() => getHostPlanDisplayInfo(user), [user?.hostSubscription?.plan, user?.hostType]);
  const getRoleLabel = () => {
    if (!user) return 'User';
    if (isHost && user.hostType === 'agent') return 'Agent';
    if (isHost && user.hostType === 'company') return 'Company';
    const mode = activeMode || user.role;
    return mode.charAt(0).toUpperCase() + mode.slice(1);
  };

  const displayName = user?.hostType === 'company'
    ? (user?.companyName || user?.agencyName || user?.brokerageName || user?.profileData?.companyName || user?.name)
    : user?.hostType === 'agent'
      ? (user?.agencyName || user?.companyName || user?.name)
      : ownProfileDisplayName(user as any, 'User');
  const userInitial = displayName ? displayName.charAt(0).toUpperCase() : 'U';
  const renterPlan = normalizeRenterPlan(user?.subscription?.plan);
  const renterLimits = getRenterPlanLimits(renterPlan);
  const [matchCount, setMatchCount] = useState(0);
  const [profileViewCount, setProfileViewCount] = useState(0);
  const [likesCount, setLikesCount] = useState(0);
  const [savedCount, setSavedCount] = useState(0);
  const [inquirySentCount, setInquirySentCount] = useState(0);
  const [hostListingCount, setHostListingCount] = useState(0);
  const [hostInquiryCount, setHostInquiryCount] = useState(0);
  const [hostViewCount, setHostViewCount] = useState(0);
  const [agentGroupCount, setAgentGroupCount] = useState(0);
  const [agentPlacementCount, setAgentPlacementCount] = useState(0);

  const scrollRef = useRef<any>(null);
  // Gear icon opens the Settings hub: the web Settings screen on web, the "Settings & Support" section on native
  // (it used to open Privacy & Security, which is the wrong screen).
  const settingsHubY = useRef(0);
  const pendingSettingsScroll = useRef(false);
  const openSettingsHub = React.useCallback(() => {
    if (Platform.OS === 'web') {
      (navigation as any).navigate('Settings');
      return;
    }
    const y = settingsHubY.current;
    if (y > 0) scrollRef.current?.scrollTo?.({ y: Math.max(0, y - 12), animated: true });
    else pendingSettingsScroll.current = true;
  }, [navigation]);
  const navigatedToSubScreen = useRef(false);

  const userId = user?.id;
  const userRole = user?.role;
  const profileLastLoadedRef = React.useRef<number>(0);
  const PROFILE_STALE_MS = 30000;

  const navigateToSub = React.useCallback((screen: string, params?: any) => {
    navigatedToSubScreen.current = true;
    (navigation as any).navigate(screen, params);
  }, [navigation]);

  React.useEffect(() => {
    const tabPressUnsub = navigation.getParent?.()?.addListener?.('tabPress', () => {
      navigatedToSubScreen.current = false;
      scrollRef.current?.scrollTo?.({ y: 0, animated: true });
    });
    return () => { tabPressUnsub?.(); };
  }, [navigation]);

  // Switching modes must reload the stats right away (the stale guard below would skip it).
  useEffect(() => { profileLastLoadedRef.current = 0; }, [activeMode]);

  useFocusEffect(
    React.useCallback(() => {
      let isMounted = true;
      if (!navigatedToSubScreen.current) {
        scrollRef.current?.scrollTo?.({ y: 0, animated: false });
      }
      navigatedToSubScreen.current = false;
      checkAndUpdateBoostStatus();

      if (!userId || !ready) return () => { isMounted = false; };

      const now = Date.now();
      const isStale = now - profileLastLoadedRef.current > PROFILE_STALE_MS;
      if (!isStale) return () => { isMounted = false; };
      profileLastLoadedRef.current = now;

      const loadData = async () => {
        try {
          // CTO-69: load the stats for the mode on screen. A host in renter mode used to load host stats and show
          // empty renter stats.
          if (isHost) {
            const { supabase: sb } = await import('../../lib/supabase');
            const [listingsRes, inquiriesRes, groups] = await Promise.all([
              sb.from('listings').select('id, is_active, is_rented, is_paused').eq('host_id', userId),
              sb.from('interest_cards').select('id', { count: 'exact', head: true }).eq('recipient_id', userId),
              (user?.hostType === 'agent' || user?.hostType === 'company') ? StorageService.getGroups() : Promise.resolve([]),
            ]);
            if (!isMounted) return;
            let totalListings = 0;
            let activeListings = 0;
            let rentedListings = 0;
            if (!listingsRes.error && Array.isArray(listingsRes.data)) {
              totalListings = listingsRes.data.length;
              activeListings = listingsRes.data.filter((l: any) => l.is_active && !l.is_rented && !l.is_paused).length;
              rentedListings = listingsRes.data.filter((l: any) => l.is_rented).length;
            } else {
              if (listingsRes.error) console.warn('[ProfileScreen] host listings stats error:', listingsRes.error);
              const allProperties = await StorageService.getProperties().catch(() => []);
              const myListings = allProperties.filter(p => p.hostId === userId);
              totalListings = myListings.length;
              activeListings = myListings.filter(p => p.available && !p.rentedDate).length;
              rentedListings = myListings.filter(p => p.rentedDate).length;
            }
            let totalInquiries = 0;
            if (!inquiriesRes.error && typeof inquiriesRes.count === 'number') {
              totalInquiries = inquiriesRes.count;
            } else {
              if (inquiriesRes.error) console.warn('[ProfileScreen] host inquiries stats error:', inquiriesRes.error);
              const localCards = await StorageService.getInterestCardsForHost(userId).catch(() => []);
              totalInquiries = localCards.length;
            }
            setHostListingCount(totalListings);
            setHostViewCount(activeListings);
            setHostInquiryCount(totalInquiries);

            if (user?.hostType === 'agent' || user?.hostType === 'company') {
              const myGroups = groups.filter((g: any) => g.createdByAgent === userId || g.agentId === userId);
              setAgentGroupCount(myGroups.length);
              setAgentPlacementCount(rentedListings);
            }
          } else {
            const [matches, allUsers, saved, renterCards] = await Promise.all([
              StorageService.getMatches(),
              StorageService.getUsers(),
              StorageService.getSavedProperties(userId),
              StorageService.getInterestCardsForRenter(userId),
            ]);
            if (!isMounted) return;
            const userMatches = matches.filter(m => m.userId1 === userId || m.userId2 === userId);
            setMatchCount(userMatches.length);
            const currentUser = allUsers.find(u => u.id === userId);
            const receivedLikes = currentUser?.receivedLikes || [];
            setProfileViewCount(receivedLikes.filter((l: any) => !l.isSuperLike).length);
            setLikesCount(receivedLikes.filter((l: any) => l.isSuperLike).length);
            setSavedCount(saved.length);
            setInquirySentCount(renterCards.length);
          }

          const { supabase } = await import('../../lib/supabase');

          const [searchPauseResult, pendingCards, aff] = await Promise.all([
            // Phone check Dec 7 2026: search_paused lives on profiles (not users); read your own row through get_my_profile.
            fetchMyProfileRow(),
            !isHost ? StorageService.getInterestCardsForRenter(userId).catch(() => []) : Promise.resolve([]),
            getAffiliateForUser(userId).catch(createErrorHandler('ProfileScreen', 'getAffiliateForUser')),
          ]);
          if (!isMounted) return;

          if (searchPauseResult.data?.search_paused !== undefined) setSearchPaused(!!searchPauseResult.data.search_paused);
          if (searchPauseResult.data?.search_paused_at) setSearchPausedAt(searchPauseResult.data.search_paused_at);
          if (!isHost) setPendingInterestCount((pendingCards as any[]).filter(c => c.status === 'pending').length);
          setHasAffiliate(!!aff);

          try {
            const tData = await getReceivedTestimonials(userId);
            if (!isMounted) return;
            setTestimonials(tData.filter((t: any) => t.status === 'approved'));
          } catch {}

          try {
            await refreshProfileStats(userId);
            const { supabase: sb } = await import('../../lib/supabase');
            const { data: statsData } = await sb.from('users').select('profile_stats, profile_slug, profile_tagline, public_profile_enabled').eq('id', userId).single();
            if (!isMounted) return;
            if (statsData) setProfileStats(statsData);
          } catch {}
        } catch (e) {
          console.warn('Failed to load profile data:', e);
        }
      };

      loadData();

      return () => { isMounted = false; };
    }, [userId, userRole, activeMode, isHost, ready])
  );

  const [boostTimeLabel, setBoostTimeLabel] = useState('');
  const boostTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (user?.boostData?.isBoosted && user.boostData.boostExpiresAt && !isBoostExpired(user.boostData.boostExpiresAt)) {
      const update = () => setBoostTimeLabel(getBoostTimeRemaining(user.boostData!.boostExpiresAt));
      update();
      boostTimerRef.current = setInterval(update, 60000);
      return () => { if (boostTimerRef.current) clearInterval(boostTimerRef.current); };
    } else {
      setBoostTimeLabel('');
    }
  }, [user?.boostData?.isBoosted, user?.boostData?.boostExpiresAt]);

  const boostIsActive = user?.boostData?.isBoosted && user?.boostData?.boostExpiresAt && !isBoostExpired(user.boostData.boostExpiresAt);

  const handleBoostPress = () => {
    setShowPurchaseBoostModal(true);
  };

  const handleBoostConfirm = async (paid?: boolean) => {
    setProcessingBoost(true);
    const selectedOption = RENTER_BOOST_OPTIONS.find(o => o.id === selectedBoostTierId)!;
    const plan = user?.subscription?.plan || 'basic';
    const freeDuration = plan === 'elite' ? 24 : plan === 'plus' ? 12 : 6;
    const result = paid
      ? await purchaseBoost(selectedOption.price, selectedOption.durationHours)
      : await activateBoost(freeDuration);
    setProcessingBoost(false);
    if (result.success) {
      setShowPurchaseBoostModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      await alert({ title: 'Cannot Boost', message: result.message, variant: 'warning' });
    }
  };

  const handleFoundPlace = async () => {
    const confirmed = await confirm({
      title: 'Pause your search?',
      message: "You'll stop appearing in Match, Explore, and Groups. Your conversations and account stay active.",
      confirmText: 'Yes, pause it',
      cancelText: 'Cancel',
    });
    if (!confirmed) return;

    const pausedAt = new Date().toISOString();
    setSearchPaused(true);
    setSearchPausedAt(pausedAt);

    try {
      // Phone check Dec 7 2026: the pause used to stay on this phone only; save it on profiles like the web does.
      await saveProfileRow(user!.id, { search_paused: true, search_paused_at: pausedAt } as any);
      await updateUser({ search_paused: true, search_paused_at: pausedAt });
    } catch (_e) {
      setSearchPaused(false);
      setSearchPausedAt(null);
      await alert({ title: 'Error', message: 'Could not pause your search. Please try again.', variant: 'warning' });
    }
  };

  const handleResumeSearch = async () => {
    setSearchPaused(false);
    setSearchPausedAt(null);

    try {
      await saveProfileRow(user!.id, { search_paused: false, search_paused_at: null } as any);
      await updateUser({ search_paused: false, search_paused_at: null });
    } catch (_e) {
      setSearchPaused(true);
      await alert({ title: 'Error', message: 'Could not resume your search. Please try again.', variant: 'warning' });
    }
  };

  const getLifestyleCards = (u: any): Array<{ icon: string; iconColor: string; label: string; value: string }> => {
    const prefs = u?.profileData?.preferences || {};
    const cards: Array<{ icon: string; iconColor: string; label: string; value: string }> = [];
    const sleep = prefs.sleepSchedule;
    if (sleep) {
      cards.push({
        icon: sleep === 'early_bird' ? 'sunrise' : sleep === 'night_owl' ? 'moon' : 'refresh-cw',
        iconColor: sleep === 'early_bird' ? '#f59e0b' : sleep === 'night_owl' ? '#C62F28' : '#C62F28',
        label: sleep === 'early_bird' ? 'Early Bird' : sleep === 'night_owl' ? 'Night Owl' : 'Flexible',
        value: 'Sleep',
      });
    }
    const clean = prefs.cleanliness;
    if (clean) {
      cards.push({
        icon: 'check-circle',
        iconColor: clean === 'very_tidy' ? '#3ECF8E' : clean === 'moderate' ? '#C62F28' : '#f59e0b',
        label: clean === 'very_tidy' ? 'Very Tidy' : clean === 'moderate' ? 'Moderate' : 'Relaxed',
        value: 'Clean',
      });
    }
    const pets = prefs.pets;
    if (pets) {
      cards.push({
        icon: pets === 'no_pets' ? 'slash' : 'heart',
        iconColor: pets === 'have_pets' ? palette.coral : pets === 'love_pets' ? '#C62F28' : '#888',
        label: pets === 'have_pets' ? 'Has Pet' : pets === 'love_pets' ? 'Pet Lover' : 'No Pets',
        value: 'Pets',
      });
    }
    const work = prefs.workLocation;
    if (work) {
      cards.push({
        icon: work === 'wfh' ? 'home' : work === 'office' ? 'briefcase' : 'refresh-cw',
        iconColor: work === 'wfh' ? '#3ECF8E' : work === 'office' ? '#C62F28' : '#f59e0b',
        label: work === 'wfh' ? 'WFH' : work === 'office' ? 'Office' : 'Hybrid',
        value: 'Work',
      });
    }
    const noise = prefs.noiseTolerance;
    if (noise) {
      cards.push({
        icon: noise === 'quiet' ? 'volume' : noise === 'moderate' ? 'volume-1' : 'volume-2',
        iconColor: noise === 'quiet' ? '#C62F28' : noise === 'moderate' ? '#C62F28' : '#f59e0b',
        label: noise === 'quiet' ? 'Quiet' : noise === 'moderate' ? 'Normal' : 'Loud OK',
        value: 'Noise',
      });
    }
    const budget = u?.profileData?.budget;
    if (budget) {
      cards.push({
        icon: 'dollar-sign',
        iconColor: '#3ECF8E',
        label: budget >= 3000 ? '$3K+' : `$${(budget / 1000).toFixed(1)}K`,
        value: 'Budget',
      });
    }
    const smoking = prefs.smoking;
    if (smoking) {
      cards.push({
        icon: smoking === 'no' ? 'wind' : 'cloud',
        iconColor: smoking === 'no' ? '#3ECF8E' : '#888',
        label: smoking === 'no' ? 'Non-Smoker' : 'Smoker',
        value: 'Smoking',
      });
    }
    const guests = prefs.guestPolicy;
    if (guests) {
      cards.push({
        icon: guests === 'rarely' ? 'lock' : guests === 'sometimes' ? 'users' : 'user-plus',
        iconColor: guests === 'rarely' ? '#888' : guests === 'sometimes' ? '#C62F28' : '#f59e0b',
        label: guests === 'rarely' ? 'Rarely' : guests === 'sometimes' ? 'Sometimes' : 'Often',
        value: 'Guests',
      });
    }
    return cards.slice(0, 6);
  };

  const gateStatus = useMemo(() => getProfileGateStatus(user), [user]);
  const prevTierRef = useRef<ProfileTier>(gateStatus.tier);
  const [levelUpTier, setLevelUpTier] = useState<ProfileTier | null>(null);

  useEffect(() => {
    const TIER_ORDER: ProfileTier[] = ['bronze', 'silver', 'gold', 'platinum'];
    const prev = TIER_ORDER.indexOf(prevTierRef.current);
    const curr = TIER_ORDER.indexOf(gateStatus.tier);
    if (curr > prev) {
      setLevelUpTier(gateStatus.tier);
    }
    prevTierRef.current = gateStatus.tier;
  }, [gateStatus.tier]);

  const profileCompletion = useMemo(() => {
    if (!user) return 0;
    return getCompletionPercentage(user);
  }, [user]);

  const nextImprovement = useMemo(() => {
    if (!user) return null;
    const gaps = getProfileGaps(user);
    if (gaps.length === 0) return null;
    return `Add your ${gaps[0].label.toLowerCase()} for better work-style matching`;
  }, [user]);

  if (!ready) {
    return (
      <View style={[styles.root, { paddingTop: 0, backgroundColor: theme.background }]}>
        <AppHeader
          title="Profile"
          role={isHost ? 'host' : 'renter'}
          hideSeparator
          rightActions={
            <>
              <AIFloatingButton onPress={() => setShowAISheet(true)} position="inline" />
              <HeaderIconButton
                icon="settings"
                onPress={openSettingsHub}
              />
            </>
          }
        />
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="small" color={theme.primary} />
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
    <View style={[styles.root, { paddingTop: 0, backgroundColor: theme.background }]}>
      {levelUpTier ? (
        <LevelUpToast
          tier={levelUpTier}
          visible={true}
          onDismiss={() => setLevelUpTier(null)}
        />
      ) : null}
      <AppHeader
        title="Profile"
        role={isHost ? 'host' : 'renter'}
        hideSeparator
        rightActions={
          <>
            <AIFloatingButton onPress={() => setShowAISheet(true)} position="inline" />
            <HeaderIconButton
              icon="settings"
              onPress={openSettingsHub}
            />
          </>
        }
      />

      <AnimatedScrollView ref={scrollRef} style={styles.scrollContent} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + 100 }} onScroll={profileScrollHandler} scrollEventThrottle={16}>
        <Animated.View style={profileCollapsibleStyle}>
        <LinearGradient
          colors={[user?.hostType === 'agent' ? 'rgba(30,120,200,0.08)' : user?.hostType === 'company' ? 'rgba(50,150,80,0.08)' : isHost ? 'rgba(123,94,167,0.08)' : 'rgba(255,107,91,0.08)', 'transparent']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.profileHeroGradient}
        >
        <View style={styles.profileHeader}>
          <View style={styles.avatarRing}>
            <View style={styles.avatarWrap}>
              {headerPhoto ? (
                <Image source={{ uri: headerPhoto }} style={styles.avatarImage} contentFit="cover" />
              ) : (
                <LinearGradient colors={[palette.coral, palette.coral]} style={styles.avatarCircle} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
                  <Text style={styles.avatarInitial}>{userInitial}</Text>
                </LinearGradient>
              )}
              <Pressable style={styles.cameraBtn} onPress={() => navigateToSub('ProfileQuestionnaire')}>
                <Feather name="camera" size={13} color={theme.text} />
              </Pressable>
            </View>
          </View>

          <View style={[styles.roleBadge, isHost && styles.roleBadgeHost]}>
            <Text style={[styles.roleBadgeText, isHost && styles.roleBadgeTextHost]}>{getRoleLabel()}</Text>
          </View>

          <View style={styles.nameRow}>
            <Text style={styles.profileName}>{user?.hostType === 'company' ? (user?.companyName || user?.brokerageName || user?.name || 'Company') : nameWithAge(ownProfileDisplayName(user as any, 'User'), ownAgeOf(user as any))}</Text>
            {user?.licenseVerificationStatus === 'verified' ? (
              <View style={styles.verifiedBadge}>
                <Feather name="shield" size={14} color="#3ECF8E" />
                <Text style={styles.verifiedBadgeText}>{user?.hostType === 'company' ? 'Company license verified' : 'License verified'}</Text>
              </View>
            ) : user?.licenseVerificationStatus === 'manual_review' || user?.licenseVerificationStatus === 'pending' ? (
              <View style={styles.pendingBadge}>
                <Feather name="clock" size={14} color="#F59E0B" />
                <Text style={styles.pendingBadgeText}>Verification Pending</Text>
              </View>
            ) : hasPassedIdCheck(user) ? (
              <View style={styles.verifiedBadge}>
                <Feather name="shield" size={14} color="#3ECF8E" />
                <Text style={styles.verifiedBadgeText}>{ID_VERIFIED_BADGE_SHORT}</Text>
              </View>
            ) : null}
          </View>
          {!isHost && !BETA_MODE ? (
            <View style={styles.rpTierDisplay}>
              <Feather name={TIER_INFO[gateStatus.tier].icon as any} size={18} color={TIER_INFO[gateStatus.tier].color} />
              <View>
                <Text style={[styles.rpTierLabel, { color: TIER_INFO[gateStatus.tier].color }]}>
                  {TIER_INFO[gateStatus.tier].label} Level
                </Text>
                {gateStatus.nextTier ? (
                  <Text style={styles.rpTierNextHint}>
                    {gateStatus.nextItems.length} step{gateStatus.nextItems.length !== 1 ? 's' : ''} to {TIER_INFO[gateStatus.nextTier].label}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}
          <View style={styles.statsRow}>
            {isHost && (user?.hostType === 'agent' || user?.hostType === 'company') ? (
              <>
                <Pressable style={styles.statBox}>
                  <Text style={[styles.statValue, styles.statPurple]}>{hostListingCount}</Text>
                  <Text style={styles.statLabel}>{pluralLabel(hostListingCount, 'Listing')}</Text>
                </Pressable>
                <View style={styles.statDivider} />
                <Pressable style={styles.statBox}>
                  <Text style={styles.statValue}>{agentGroupCount}</Text>
                  <Text style={styles.statLabel}>Groups</Text>
                </Pressable>
                <View style={styles.statDivider} />
                <Pressable style={styles.statBox}>
                  <Text style={[styles.statValue, styles.statPurple]}>{agentPlacementCount}</Text>
                  <Text style={styles.statLabel}>Move-ins</Text>
                </Pressable>
                <View style={styles.statDivider} />
                <Pressable style={styles.statBox}>
                  <Text style={styles.statValue}>{hostInquiryCount}</Text>
                  <Text style={styles.statLabel}>{pluralLabel(hostInquiryCount, 'Inquiry', 'Inquiries')}</Text>
                </Pressable>
              </>
            ) : isHost ? (
              <>
                <Pressable style={styles.statBox}>
                  <Text style={[styles.statValue, styles.statPurple]}>{hostListingCount}</Text>
                  <Text style={styles.statLabel}>{pluralLabel(hostListingCount, 'Listing')}</Text>
                </Pressable>
                <View style={styles.statDivider} />
                <Pressable style={styles.statBox}>
                  <Text style={styles.statValue}>{hostInquiryCount}</Text>
                  <Text style={styles.statLabel}>{pluralLabel(hostInquiryCount, 'Inquiry', 'Inquiries')}</Text>
                </Pressable>
                <View style={styles.statDivider} />
                <Pressable style={styles.statBox}>
                  <Text style={[styles.statValue, styles.statPurple]}>{hostViewCount}</Text>
                  <Text style={styles.statLabel}>Active</Text>
                </Pressable>
              </>
            ) : isPlaceSeeker() ? (
              <>
                <Pressable
                  style={styles.statBox}
                  onPress={() => navigateToSub('Explore', { screen: 'ExploreMain', params: { viewMode: 'saved' } })}
                >
                  <Text style={[styles.statValue, styles.statCoral]}>{savedCount}</Text>
                  <Text style={styles.statLabel}>Saved</Text>
                </Pressable>
                <View style={styles.statDivider} />
                <Pressable
                  style={styles.statBox}
                  onPress={() => navigateToSub('MyInterests')}
                >
                  <Text style={styles.statValue}>{inquirySentCount}</Text>
                  <Text style={styles.statLabel}>{pluralLabel(inquirySentCount, 'Inquiry', 'Inquiries')}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Pressable
                  style={styles.statBox}
                  onPress={() => navigateToSub('MatchesList')}
                >
                  <Text style={[styles.statValue, styles.statCoral]}>{matchCount}</Text>
                  <Text style={styles.statLabel}>Matches</Text>
                </Pressable>
                <View style={styles.statDivider} />
                <Pressable
                  style={styles.statBox}
                  onPress={() => navigateToSub('ProfileViews')}
                >
                  <Text style={styles.statValue}>{profileViewCount}</Text>
                  <Text style={styles.statLabel}>Likes</Text>
                </Pressable>
                {!BETA_MODE ? (
                  <>
                    <View style={styles.statDivider} />
                    <Pressable
                      style={styles.statBox}
                      onPress={() => navigateToSub('WhoLikedMe')}
                    >
                      <Text style={[styles.statValue, styles.statCoral]}>{likesCount}</Text>
                      <Text style={styles.statLabel}>Super messages</Text>
                    </Pressable>
                  </>
                ) : null}
              </>
            )}
          </View>

        </View>
        </LinearGradient>
        </Animated.View>

          {isHost ? null : isPlaceSeeker() ? null : BETA_MODE && !monetization.profileBoostLive ? null : renterLimits.hasProfileBoost ? (
            <TouchableOpacity activeOpacity={0.7} onPress={handleBoostPress} style={styles.boostBtnWrap}>
              {boostIsActive ? (
                <BoostedBadge msLeft={user?.boostData?.boostExpiresAt ? new Date(user.boostData.boostExpiresAt).getTime() - Date.now() : null} />
              ) : (
                <View style={[styles.boostBtn, { backgroundColor: palette.coral }]}>
                  <Feather name="trending-up" size={14} color="#111111" />
                  <Text style={styles.boostBtnText}>Boost your profile</Text>
                </View>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity activeOpacity={0.7} onPress={() => navigateToSub('Plans')} style={styles.boostBtnWrap}>
              <View style={[styles.boostBtn, { backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#111111' }]}>
                <Feather name="lock" size={12} color="#111111" />
                <Text style={[styles.boostBtnText, { color: '#111111' }]}>Boost your profile</Text>
              </View>
            </TouchableOpacity>
          )}

        {!isHost && !isPlaceSeeker() && !(BETA_MODE && !monetization.profileBoostLive) ? <Text testID="boost-explainer" style={{ fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#4B5563', marginTop: 6, marginBottom: 8, marginHorizontal: 16 }}>{LegalBoostExplainer}</Text> : null}

        {/* Host in renter mode: "Show my roommate profile" (renders nothing for renters or while the feature switch is off). */}
        {!isHost ? <HostRenterSearchSetting style={{ marginHorizontal: 16, marginBottom: 12 }} /> : null}
        {!isHost ? <HostRoommateProfileSwitch style={{ marginHorizontal: 16, marginBottom: 16 }} /> : null}

        {!isHost ? (
          <View style={styles.renterProfileCard}>
            <View style={styles.rpPhotoGrid}>
              <Pressable style={styles.rpMainPhoto} onPress={() => navigateToSub('ProfileQuestionnaire')}>
                {headerPhoto ? (
                  <Image source={{ uri: headerPhoto }} style={styles.rpMainPhotoImg} contentFit="cover" />
                ) : (
                  <LinearGradient colors={[palette.coral, '#ff8e53']} style={styles.rpMainPhotoImg}>
                    <Text style={styles.rpMainPhotoInitial}>
                      {ownProfileDisplayName(user as any, 'U').charAt(0).toUpperCase()}
                    </Text>
                  </LinearGradient>
                )}
                <View style={styles.rpEditPhotoOverlay}>
                  <Feather name="camera" size={14} color={theme.text} />
                </View>
              </Pressable>
              <View style={styles.rpThumbPhotos}>
                {(user?.photos || user?.profileData?.photos || []).slice(1, 4).map((photo: string, i: number) => (
                  <Image key={i} source={{ uri: photo }} style={styles.rpThumbPhoto} contentFit="cover" />
                ))}
                {(user?.photos || user?.profileData?.photos || []).length < 4 ? (
                  <Pressable style={styles.rpAddPhotoThumb} onPress={() => navigateToSub('ProfileQuestionnaire')}>
                    <Feather name="plus" size={18} color={theme.textFaint} />
                  </Pressable>
                ) : null}
              </View>
            </View>

            <View style={styles.rpIdentity}>
              {/* Visual polish 1227: name + age already shown once in the profile header above; no duplicate here. */}
              <View style={styles.rpInfoRow}>
                <Feather name="map-pin" size={12} color={palette.coral} />
                <Text style={styles.rpInfoText}>
                  {user?.profileData?.neighborhood || user?.profileData?.city || user?.city || 'Add your location'}
                </Text>
              </View>
              {whatIDoLine(user?.profileData as any) ? (
                <View style={styles.rpInfoRow}>
                  <Feather name="user" size={12} color={theme.textFaint} />
                  <Text style={styles.rpInfoText} numberOfLines={1}>What I do: {whatIDoLine(user?.profileData as any)}</Text>
                </View>
              ) : null}
              <View style={styles.rpBadgeRow}>
                {/* Server-verified only (the client-set hostVerificationBadge flag was fake). */}
                {user?.isVerified ? (
                  <View style={styles.rpVerifiedBadge}>
                    <Feather name="shield" size={10} color="#3ECF8E" />
                    <Text style={styles.rpVerifiedText}>Verified</Text>
                  </View>
                ) : null}
                {renterPlan && renterPlan !== 'basic' && renterPlan !== 'free' ? (
                  <View style={[styles.rpPlanBadge, {
                    backgroundColor: renterPlan === 'elite' ? 'rgba(255,215,0,0.1)' : '#FFE9E6',
                  }]}>
                    <Feather name="star" size={10} color={renterPlan === 'elite' ? '#FFD700' : '#C62F28'} />
                    <Text style={[styles.rpPlanBadgeText, {
                      color: renterPlan === 'elite' ? '#FFD700' : '#C62F28',
                    }]}>
                      {renterPlan === 'elite' ? 'Elite' : 'Plus'}
                    </Text>
                  </View>
                ) : null}
              </View>
            </View>

            {user?.profileData?.bio ? (
              <View style={styles.rpBioSection}>
                <Text style={styles.rpBioText} numberOfLines={3}>
                  "{user.profileData.bio}"
                </Text>
              </View>
            ) : (
              <Pressable style={styles.rpAddBioPrompt} onPress={() => navigateToSub('ProfileQuestionnaire')}>
                <Feather name="edit-2" size={14} color={palette.coral} />
                <Text style={styles.rpAddBioText}>{user?.role === 'renter' && isSoloWholeApartmentMode(user) ? 'Add a bio for your profile' : 'Add a bio to help roommates get to know you'}</Text>
              </Pressable>
            )}

            {editingTagline ? (
              <View style={styles.spTaglineEditRow}>
                <TextInput
                  style={styles.spTaglineInput}
                  value={taglineText}
                  onChangeText={t => setTaglineText(t.slice(0, 100))}
                  placeholder="Add a tagline..."
                  placeholderTextColor="#555"
                  maxLength={100}
                  autoFocus
                  onBlur={async () => {
                    setEditingTagline(false);
                    if (user?.id && taglineText !== (profileStats?.profile_tagline || '')) {
                      try {
                        await updateTagline(user.id, taglineText);
                        setProfileStats((prev: any) => ({ ...prev, profile_tagline: taglineText }));
                      } catch {}
                    }
                  }}
                  returnKeyType="done"
                  onSubmitEditing={async () => {
                    setEditingTagline(false);
                    if (user?.id && taglineText !== (profileStats?.profile_tagline || '')) {
                      try {
                        await updateTagline(user.id, taglineText);
                        setProfileStats((prev: any) => ({ ...prev, profile_tagline: taglineText }));
                      } catch {}
                    }
                  }}
                />
                <Text style={styles.spTaglineCount}>{taglineText.length}/100</Text>
              </View>
            ) : (
              <Pressable onPress={() => { setTaglineText(profileStats?.profile_tagline || ''); setEditingTagline(true); }}>
                {profileStats?.profile_tagline ? (
                  <Text style={styles.spTagline}>"{profileStats.profile_tagline}"</Text>
                ) : (
                  <Text style={styles.spTaglinePlaceholder}>Tap to add a tagline...</Text>
                )}
              </Pressable>
            )}

            <View style={styles.spStatsRow}>
              {/* CTO-159: solo whole-apartment renters don't see roommate Matches / Groups stats. */}
              {!(user?.role === 'renter' && isSoloWholeApartmentMode(user)) ? (
              <>
              <View style={styles.spStatItem}>
                <Text style={styles.spStatValue}>{profileStats?.profile_stats?.matchCount || 0}</Text>
                <Text style={styles.spStatLabel}>Matches</Text>
              </View>
              <View style={styles.spStatDivider} />
              <View style={styles.spStatItem}>
                <Text style={styles.spStatValue}>{profileStats?.profile_stats?.groupCount || 0}</Text>
                <Text style={styles.spStatLabel}>Groups</Text>
              </View>
              <View style={styles.spStatDivider} />
              </>
              ) : null}
              <Pressable
                style={styles.spStatItem}
                onPress={() => user?.role === 'renter' ? navigateToSub('MyReviews' as any) : navigateToSub('Testimonials' as any)}
              >
                <Text style={styles.spStatValue}>{testimonials.length}</Text>
                <Text style={styles.spStatLabel}>Reviews</Text>
              </Pressable>
            </View>

            {testimonials.length > 0 ? (
              <Pressable style={styles.spTestimonialsSection} onPress={() => navigateToSub('Testimonials' as any)}>
                <Text style={styles.spSectionTitle}>Testimonials ({testimonials.length})</Text>
                {testimonials.slice(0, 2).map((t: any) => (
                  <View key={t.id} style={styles.spTestimonialPreview}>
                    <View style={styles.spTestimonialStars}>
                      {[1, 2, 3, 4, 5].map(i => (
                        <Feather key={i} name="star" size={10} color={i <= (t.rating || 0) ? palette.coral : theme.borderLight} />
                      ))}
                    </View>
                    <Text style={styles.spTestimonialContent} numberOfLines={2}>"{t.content}"</Text>
                  </View>
                ))}
                <Text style={styles.spSeeAll}>See all</Text>
              </Pressable>
            ) : null}

            <Pressable style={styles.spShareBtn} onPress={() => setShowShareSheet(true)}>
              <Feather name="share-2" size={16} color={palette.coral} />
              <Text style={styles.spShareBtnText}>Share Profile</Text>
            </Pressable>

            {getLifestyleCards(user).length > 0 ? (
              <View style={styles.rpLifestyleGrid}>
                {getLifestyleCards(user).map((card, i) => (
                  <View key={i} style={styles.rpLifestyleCard}>
                    <Feather name={card.icon as any} size={20} color={card.iconColor} />
                    <Text style={styles.rpLifestyleLabel}>{card.label}</Text>
                    <Text style={styles.rpLifestyleValue}>{card.value}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {!(user?.role === 'renter' && isSoloWholeApartmentMode(user)) ? (
            <View style={styles.rpCompatPreview}>
              <Text style={styles.rpCompatPreviewTitle}>Your Match Profile</Text>
              <Text style={styles.rpCompatPreviewSubtext}>How others see your compatibility score</Text>
              <View style={styles.rpCompletionBar}>
                <View style={styles.rpCompletionTrack}>
                  <View style={[styles.rpCompletionFill, { width: `${profileCompletion}%` }]} />
                </View>
                <Text style={styles.rpCompletionPct}>{profileCompletion}%</Text>
              </View>
              {nextImprovement ? (
                <View style={styles.rpImprovementHint}>
                  <Feather name="zap" size={12} color="#f59e0b" />
                  <Text style={styles.rpImprovementText}>{nextImprovement}</Text>
                </View>
              ) : null}
            </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <View style={styles.sectionTitleBar} />
              <Text style={styles.sectionTitle}>Subscription</Text>
            </View>
          </View>
          <Pressable style={styles.subCard} onPress={() => navigateToSub(isHost ? 'HostSubscription' : 'Plans')}>
            <View style={styles.subLeft}>
              <Text style={styles.subLabel}>Current Plan</Text>
              <Text style={styles.subPlan}>
                {offerGiftPlan ? OFFER_COPY.currentPlanGift(offerPlanLabel(offerGiftPlan, 'short')) : isHost
                  ? hostPlanInfo.label
                  : (!RENTER_PAID_PLANS_ENABLED ? 'Free' : user?.subscription?.plan === 'basic' ? 'Basic' : user?.subscription?.plan === 'plus' ? 'Plus' : user?.subscription?.plan === 'elite' ? 'Elite' : 'Basic')
                }
              </Text>
              <Text style={styles.subDesc}>
                {isHost
                  ? hostPlanInfo.description
                  : (!RENTER_PAID_PLANS_ENABLED ? 'Free to use. Optional upgrades are shown before you buy.' : user?.subscription?.plan === 'basic' ? 'Upgrade to unlock unlimited matches' : 'You have full access')
                }
              </Text>
            </View>
            {(isHost ? hostPlanInfo.isFree : (RENTER_PAID_PLANS_ENABLED && user?.subscription?.plan === 'basic')) ? (
              <Pressable onPress={() => navigateToSub(isHost ? 'HostSubscription' : 'Plans')}>
                <LinearGradient colors={[palette.coral, '#e83a2a']} style={styles.upgradeBtn} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
                  <Text style={styles.upgradeBtnText}>Upgrade</Text>
                </LinearGradient>
              </Pressable>
            ) : null}
          </Pressable>
          {/* CTO-245: gift line from offer links, inside the Subscription card. */}
          <OfferGiftLine audience={isHost ? 'host' : 'renter'} onGiftPlan={setOfferGiftPlan} />
          {user?.subscription?.status === 'cancelling' ? (
            <View style={styles.cancellingBanner}>
              <Feather name="info" size={14} color={palette.coral} />
              <Text style={styles.cancellingText}>
                Your plan ends on {user?.subscription?.expiresAt ? new Date(user.subscription.expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'end of period'}. Resubscribe anytime.
              </Text>
            </View>
          ) : null}
          {isHost && (user?.hostSubscription?.status === 'cancelling' || user?.hostSubscription?.status === 'cancelled') ? (
            <View style={styles.cancellingBanner}>
              <Feather name="alert-circle" size={14} color="#F59E0B" />
              <Text style={styles.cancellingText}>
                {user.hostSubscription.status === 'cancelled' ? 'Host plan cancelled.' : 'Cancellation scheduled.'}{' '}
                {user.hostSubscription.scheduledChangeDate
                  ? `Reverts to Free on ${new Date(user.hostSubscription.scheduledChangeDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}.`
                  : 'Reverts to Free at end of billing period.'}{' '}
                Reactivate from the subscription page.
              </Text>
            </View>
          ) : null}
          {!isHost && !isPlaceSeeker() && monetization.superInterestLive ? (
            <View style={styles.superInterestTracker}>
              <Feather name="star" size={16} color="#4A90E2" />
              {user?.subscription?.plan === 'elite' || user?.subscription?.plan === 'plus' ? (
                (() => {
                  const allowance = user?.subscription?.plan === 'elite' ? SUPER_INTEREST_FREE.elitePerMonth : SUPER_INTEREST_FREE.plusPerMonth;
                  const used = user?.superInterestData?.usedThisMonth || 0;
                  return (
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={styles.superInterestTrackerText}>
                        Super messages: {Math.max(0, allowance - used)} / {allowance} this month
                      </Text>
                      <View style={styles.superInterestProgressBar}>
                        <View style={[styles.superInterestProgressFill, { width: `${Math.min(100, (used / allowance) * 100)}%` }]} />
                      </View>
                    </View>
                  );
                })()
              ) : (
                <View style={{ flex: 1, marginLeft: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={styles.superInterestTrackerText}>
                    Super messages: {getSuperInterestCount()} remaining
                  </Text>
                  <Pressable onPress={() => navigateToSub(isHost ? 'HostSubscription' : 'Plans')}>
                    <Text style={{ color: '#4A90E2', fontWeight: '600', fontSize: 14 }}>Buy more</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ) : null}
          {!(user?.role === 'renter' && isSoloWholeApartmentMode(user)) ? <RoommateGenderSettingsToggle /> : null}
          <MatchingExtrasSettingsCard />
          <PiLearningSettingsToggle ink={theme.text} muted={theme.textSecondary} />
          <View style={styles.settingsCard}>
            {/* CTO-69: renters have no paid plans, so Payment and Compare Plans only show for hosts. */}
            {isHost ? (<>
            <SettingsItem
              iconName="credit-card"
              iconColor="#C62F28"
              iconBgColor="rgba(102,126,234,0.15)"
              iconBorderColor="rgba(102,126,234,0.2)"
              title="Payment"
              subtitle="Manage payment methods"
              onPress={() => navigateToSub('Payment')}
            />
            <SettingsItem
              iconName="columns"
              iconColor={palette.amber}
              iconBgColor="rgba(108,92,231,0.12)"
              iconBorderColor="rgba(108,92,231,0.18)"
              title="Compare Plans"
              subtitle="Side-by-side feature comparison"
              onPress={() => navigateToSub('PlanComparison')}
            />
            </>) : null}
            <SettingsItem
              iconName="file-text"
              iconColor="#C62F28"
              iconBgColor="#FFE9E6"
              iconBorderColor="#E4E6EB"
              title="Billing History"
              subtitle="Payments, receipts, invoices"
              onPress={() => navigateToSub('BillingHistory')}
            />
            <SettingsItem
              iconName="gift"
              iconColor={palette.coral}
              iconBgColor="rgba(255,107,91,0.12)"
              iconBorderColor="rgba(255,107,91,0.18)"
              title="Redeem Code"
              subtitle="Enter a promo code"
              onPress={() => navigateToSub('RedeemPromo')}
              isLast
            />
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <View style={styles.sectionTitleBar} />
              <Text style={styles.sectionTitle}>Your Profile</Text>
            </View>
          </View>
          <View style={styles.settingsCard}>
            <SettingsItem
              iconName="user"
              iconColor="#C62F28"
              iconBgColor="rgba(102,126,234,0.15)"
              iconBorderColor="rgba(102,126,234,0.2)"
              title="Edit Profile"
              subtitle="Name, bio, photos, preferences"
              onPress={() => navigateToSub('ProfileQuestionnaire')}
            />
            {isHost && user?.hostType === 'company' ? (
              <SettingsItem
                iconName="users"
                iconColor="#22C55E"
                iconBgColor="rgba(34, 197, 94, 0.1)"
                iconBorderColor="rgba(34, 197, 94, 0.2)"
                title="Manage Team"
                subtitle="Invite agents, manage roles and permissions"
                onPress={() => navigateToSub('TeamManagement')}
              />
            ) : null}
            {user?.role === 'renter' ? (
              <SettingsItem
                iconName="target"
                iconColor="#C62F28"
                iconBgColor="rgba(74,158,255,0.12)"
                iconBorderColor="rgba(74,158,255,0.18)"
                title="Search Intent"
                subtitle={(() => {
                  const st = user?.profileData?.apartment_search_type;
                  const maxRm = user?.profileData?.max_roommates ?? user?.max_roommates;
                  const rmLabel = maxRm != null
                    ? ` \u00B7 Up to ${maxRm === 4 ? '4+' : maxRm} roommate${maxRm === 1 ? '' : 's'}`
                    : '';
                  if (st === 'entire_apartment') return 'Looking for a whole apartment';
                  if (st === 'solo') return 'Looking solo';
                  if (st === 'with_partner') return 'Looking with a partner';
                  if (st === 'have_group') return `Looking with your group${rmLabel}`;
                  if (st === 'with_roommates') return `Open to roommates${rmLabel}`;
                  return 'Set your search preference';
                })()}
                onPress={() => navigateToSub('SearchIntent')}
              />
            ) : null}
            {!isHost && !(user?.role === 'renter' && isSoloWholeApartmentMode(user)) ? (
              <SettingsItem
                iconName="sliders"
                iconColor={palette.amber}
                iconBgColor="rgba(108,92,231,0.12)"
                iconBorderColor="rgba(108,92,231,0.18)"
                title="Match Priorities"
                subtitle="Adjust what matters most in matches"
                onPress={() => navigateToSub('MatchPriorities')}
              />
            ) : null}
            <MyVerificationCard userId={user?.id} onPress={() => navigateToSub('Verification')} />
            <SettingsItem
              iconName="check-circle"
              iconColor="#3ECF8E"
              iconBgColor="rgba(62,207,142,0.12)"
              iconBorderColor="rgba(62,207,142,0.18)"
              title="Verify Identity"
              subtitle="Phone, ID, social verification"
              onPress={() => navigateToSub('Verification')}
              rightElement={(() => {
                const ts = calculateTrustScore(
                  user?.verification, user?.background_check_status,
                  null, 0, user?.createdAt
                );
                return ts.overall > 0 ? <TrustBadge trustScore={ts} size="small" /> : null;
              })()}
              isLast
            />
          </View>
        </View>

        {!isHost ? (
          <View style={styles.pauseCard}>
            {searchPaused ? (
              <>
                <View style={styles.pauseCardHeader}>
                  <View style={styles.pauseIconWrap}>
                    <Feather name="pause-circle" size={20} color="#C62F28" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pauseTitle}>Your search is paused</Text>
                    <Text style={styles.pauseSubtitle}>
                      You're not visible in searches or matches
                    </Text>
                  </View>
                </View>
                {renterPlan === 'plus' || renterPlan === 'elite' ? (
                  <Text style={styles.pauseSubscriptionNote}>
                    Your {renterPlan === 'elite' ? 'Elite' : 'Plus'} subscription is still active — your benefits are preserved.
                  </Text>
                ) : null}
                <Pressable
                  style={styles.resumeButton}
                  onPress={handleResumeSearch}
                >
                  <Feather name="search" size={15} color={theme.text} />
                  <Text style={styles.resumeButtonText}>Resume Search</Text>
                </Pressable>
              </>
            ) : (
              <>
                <View style={styles.pauseCardHeader}>
                  <View style={[styles.pauseIconWrap, { backgroundColor: 'rgba(76,175,80,0.12)' }]}>
                    <Feather name="home" size={20} color="#4CAF50" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.pauseTitle}>Found your place?</Text>
                    <Text style={styles.pauseSubtitle}>
                      Pause your profile — you can always come back
                    </Text>
                  </View>
                </View>
                <Pressable
                  style={styles.foundPlaceButton}
                  onPress={handleFoundPlace}
                >
                  <Text style={styles.foundPlaceButtonText}>I Found a Place</Text>
                </Pressable>
              </>
            )}
          </View>
        ) : null}

        <View
          style={styles.section}
          onLayout={(e) => {
            settingsHubY.current = e.nativeEvent.layout.y;
            if (pendingSettingsScroll.current) {
              pendingSettingsScroll.current = false;
              scrollRef.current?.scrollTo?.({ y: Math.max(0, settingsHubY.current - 12), animated: true });
            }
          }}
        >
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <View style={styles.sectionTitleBar} />
              <Text style={styles.sectionTitle}>Settings & Support</Text>
            </View>
          </View>
          <View style={styles.settingsCard}>
            <View style={styles.themeToggleRow}>
              <View style={styles.themeToggleHeader}>
                <View style={[styles.themeToggleIconBox, { backgroundColor: 'rgba(124,92,255,0.12)', borderColor: 'rgba(124,92,255,0.18)' }]}>
                  <Feather name="sun" size={16} color="#7c5cff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.themeToggleTitle}>Appearance</Text>
                  <Text style={styles.themeToggleSubtitle}>Light, dark, or follow system</Text>
                </View>
              </View>
              <View style={styles.themeSegment}>
                {(['light', 'dark', 'system'] as const).map((opt) => {
                  const active = themePreference === opt;
                  const label = opt === 'light' ? 'Light' : opt === 'dark' ? 'Dark' : 'System';
                  return (
                    <Pressable
                      key={opt}
                      onPress={() => setThemePreference(opt)}
                      style={[styles.themeSegmentBtn, active && styles.themeSegmentBtnActive]}
                    >
                      <Text style={[styles.themeSegmentText, active && styles.themeSegmentTextActive]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <SettingsItem
              iconName="mail"
              iconColor="#C62F28"
              iconBgColor="rgba(102,126,234,0.15)"
              iconBorderColor="rgba(102,126,234,0.2)"
              title="Contact Support"
              subtitle={
                isHost
                  ? (['business', 'agent_business', 'company_enterprise'].includes(getHostPlan()) || user?.hostType === 'company'
                    ? 'Priority support — we respond faster'
                    : "We'll get back to you as soon as possible")
                  : (renterLimits.plan === 'elite' || renterLimits.plan === 'plus'
                    ? 'Priority support — we respond faster'
                    : "We'll get back to you as soon as possible")
              }
              onPress={async () => {
                try {
                  const { findOrCreateSupportThread, SUPPORT_USER_ID } = await import('../../services/supportChatService');
                  const threadId = await findOrCreateSupportThread(user?.id || '');
                  navigateToSub('SupportChat', {
                    conversationId: `conv_${threadId}`,
                    matchId: threadId,
                    isSupportChat: true,
                    otherUser: { id: SUPPORT_USER_ID, name: 'Rhome Support', photos: [] },
                  });
                } catch {
                  const emailAddress = 'support@rhomeapp.io';
                  await alert({
                    title: 'Unable to open support chat',
                    message: `Please email us at ${emailAddress}`,
                    variant: 'info',
                  });
                }
              }}
            />
            <SettingsItem
              iconName="bell"
              iconColor="#2ecc71"
              iconBgColor="rgba(46,204,113,0.12)"
              iconBorderColor="rgba(46,204,113,0.18)"
              title="Notifications"
              subtitle={isHost ? 'Inquiries, messages, activity' : 'Matches, messages, activity'}
              onPress={() => navigateToSub('Notifications')}
              badge={unreadCount}
              isLast={isHost}
            />
            {!isHost ? (
              <SettingsItem
                iconName="heart"
                iconColor={palette.coral}
                iconBgColor="rgba(255,107,91,0.12)"
                iconBorderColor="rgba(255,107,91,0.18)"
                title="My Interests"
                subtitle="Interest cards you've sent"
                onPress={() => navigateToSub('MyInterests')}
                badge={pendingInterestCount}
              />
            ) : null}
            {!isHost ? (
              <SettingsItem
                iconName="star"
                iconColor="#3ECF8E"
                iconBgColor="rgba(62,207,142,0.12)"
                iconBorderColor="rgba(62,207,142,0.18)"
                title="My Reviews"
                subtitle="Reviews you've received and written"
                onPress={() => navigateToSub('MyReviews' as any)}
              />
            ) : null}
            {!isHost && !(user?.role === 'renter' && isSoloWholeApartmentMode(user)) ? (
              <SettingsItem
                iconName="moon"
                iconColor="#C62F28"
                iconBgColor="#FFE9E6"
                iconBorderColor="#E4E6EB"
                title="Lifestyle Questions"
                subtitle="Help us match you better"
                onPress={() => navigation.getParent<NativeStackNavigationProp<RootStackParamList>>()?.getParent<NativeStackNavigationProp<RootStackParamList>>()?.navigate('LifestyleQuestions')}
                isLast
              />
            ) : null}
          </View>

          <View style={styles.settingsCard}>
            <SettingsItem
              iconName={user?.emailVerified ? 'check-circle' : 'alert-circle'}
              iconColor={user?.emailVerified ? '#22c55e' : palette.coral}
              iconBgColor={user?.emailVerified ? 'rgba(34,197,94,0.12)' : 'rgba(255,107,91,0.12)'}
              iconBorderColor={user?.emailVerified ? 'rgba(34,197,94,0.18)' : 'rgba(255,107,91,0.18)'}
              title="Email Verification"
              subtitle={emailRowSubtitle(user?.email, !!user?.emailVerified)}
              onPress={() => setEmailSheetOpen(true)}
            />
            <SettingsItem
              iconName="lock"
              iconColor="orange"
              iconBgColor="rgba(255,165,0,0.12)"
              iconBorderColor="rgba(255,165,0,0.18)"
              title="Privacy & Safety"
              subtitle="Blocked users, data, visibility"
              onPress={() => navigateToSub('PrivacySecurity')}
            />
            {/* CTO-69 Wave 2: rows that were missing from the native Profile (existing SettingsItem styling). */}
            {(Platform.OS as string) !== 'web' && !isHost ? (
              <SettingsItem
                iconName="heart"
                iconColor={palette.coral}
                iconBgColor="rgba(255,107,91,0.12)"
                iconBorderColor="rgba(255,107,91,0.18)"
                title="Saved listings"
                subtitle="Listings you saved"
                onPress={() => { try { (navigation as any).navigate('Saved'); } catch { (navigation.getParent?.() as any)?.navigate?.('Saved'); } }}
              />
            ) : null}
                        {(Platform.OS as string) !== 'web' && isHost ? (
              <>
                <SettingsItem
                  iconName="home"
                  iconColor={palette.coral}
                  iconBgColor="rgba(255,107,91,0.12)"
                  iconBorderColor="rgba(255,107,91,0.18)"
                  title="My Listings"
                  subtitle="Manage your listings"
                  onPress={() => (navigation.getParent?.() as any)?.navigate?.('Listings')}
                />
                <SettingsItem
                  iconName="bar-chart-2"
                  iconColor={palette.coral}
                  iconBgColor="rgba(255,107,91,0.12)"
                  iconBorderColor="rgba(255,107,91,0.18)"
                  title="Analytics"
                  subtitle="Listing views and inquiries"
                  onPress={() => (navigation.getParent?.() as any)?.navigate?.('Dashboard', { screen: 'Analytics' })}
                />
                <SettingsItem
                  iconName="trending-up"
                  iconColor={palette.coral}
                  iconBgColor="rgba(255,107,91,0.12)"
                  iconBorderColor="rgba(255,107,91,0.18)"
                  title="Boosts"
                  subtitle="Boost your listings"
                  onPress={() => (navigation.getParent?.() as any)?.navigate?.('Listings', { screen: 'BoostManagement' })}
                />
                {user?.hostType === 'agent' || user?.hostType === 'company' ? (
                  <SettingsItem
                    iconName="award"
                    iconColor={palette.coral}
                    iconBgColor="rgba(255,107,91,0.12)"
                    iconBorderColor="rgba(255,107,91,0.18)"
                    title="License verification"
                    subtitle="Check or retry your license"
                    onPress={() => navigateToSub('LicenseVerification')}
                  />
                ) : null}
              </>
            ) : null}
            {(Platform.OS as string) !== 'web' ? (
              <>
                <SettingsItem
                  iconName="shield"
                  iconColor={palette.coral}
                  iconBgColor="rgba(255,107,91,0.12)"
                  iconBorderColor="rgba(255,107,91,0.18)"
                  title="Privacy Policy"
                  subtitle="How Rhome handles your data"
                  onPress={() => navigateToSub('PrivacyPolicy')}
                />
                {/* CTO-69: Contact Support already exists above on native, so no duplicate Help row. */}
              </>
            ) : null}
            <SettingsItem
              iconName="gift"
              iconColor={palette.coral}
              iconBgColor="rgba(255,107,91,0.12)"
              iconBorderColor="rgba(255,107,91,0.18)"
              title="Invite Friends"
              subtitle="Earn credits when friends join Rhome"
              onPress={() => navigateToSub('InviteFriends')}
            />
            {/* Affiliate Program entry hidden for the preview (program paused). */}
            <SettingsItem
              iconName="file-text"
              iconColor={theme.textMuted}
              iconBgColor={theme.surface2}
              iconBorderColor={theme.surface2}
              title="Terms of Service"
              subtitle="Rules and conditions"
              onPress={() => navigateToSub('TermsOfService')}
            />
            <SettingsItem
              iconName="info"
              iconColor={theme.textMuted}
              iconBgColor={theme.surface2}
              iconBorderColor={theme.surface2}
              title="About Rhome"
              subtitle="Version and info"
              onPress={() => navigateToSub('About')}
              isLast
            />
          </View>

          {canSwitchMode ? (
            <View style={styles.modeSwitchSection}>
              <Text style={styles.modeSwitchLabel}>Your Mode</Text>
              <ModeSwitchToggle />
              <Text style={styles.modeSwitchHint}>
                {isHost
                  ? 'Switch to Renter to find your next place'
                  : 'Switch to Host to manage your listings'}
              </Text>
            </View>
          ) : isFirstTimeHost ? (
            <Pressable
              style={styles.becomeHostBtn}
              onPress={async () => {
                const renterPlan = user?.subscription?.plan || 'basic';
                const hostPlan = renterPlan === 'plus' || renterPlan === 'elite' ? 'starter' : 'free';
                const hostPlanLabel = hostPlan === 'starter' ? 'Starter' : 'Free';
                const renterLabel = renterPlan === 'elite' ? 'Elite' : renterPlan === 'plus' ? 'Plus' : 'Basic';
                const msg = renterPlan === 'basic'
                  ? 'You\'ll start on the Free host plan. You can upgrade anytime from your host dashboard.'
                  : `Your ${renterLabel} renter plan includes ${hostPlanLabel} host features at no extra cost. You can upgrade to Pro or Business anytime.`;
                const ok = await confirm({
                  title: 'Switch to Host Mode',
                  message: msg,
                  confirmText: 'Become a Host',
                  cancelText: 'Cancel',
                });
                if (!ok) return;
                try {
                  const hostSub = hostPlan === 'starter' ? {
                    plan: 'starter' as const,
                    status: 'active' as const,
                    expiresAt: user?.subscription?.expiresAt,
                    billingCycle: user?.subscription?.billingCycle,
                  } : { plan: 'free' as const, status: 'active' as const };
                  if (user?.id) await AsyncStorage.setItem(`@rhome/active_mode:${user.id}`, 'host');
                  await updateUser({
                    hostType: 'individual',
                    role: 'host',
                    hostTypeLockedAt: new Date().toISOString(),
                    hasCompletedHostOnboarding: true,
                    activeMode: 'host' as 'renter' | 'host',
                    hostSubscription: hostSub,
                  });
                  await alert({ title: 'Welcome, Host!', message: `You\'re now in Host mode with the ${hostPlanLabel} plan. Create your first listing to start finding renters.`, variant: 'success' });
                } catch (e) {
                  console.error('[ProfileScreen] Become host failed:', e);
                  await alert({ title: 'Something went wrong', message: 'Please try again.', variant: 'warning' });
                }
              }}
            >
              <View style={styles.becomeHostLeft}>
                <View style={styles.becomeHostIcon}>
                  <Feather name="home" size={18} color="#111111" />
                </View>
                <View>
                  <Text style={styles.becomeHostTitle}>Become a Host</Text>
                  <Text style={styles.becomeHostSub}>List a room and find great renters</Text>
                </View>
              </View>
              <Feather name="chevron-right" size={16} color={theme.textFaint} />
            </Pressable>
          ) : (user?.hostType === 'agent' || user?.hostType === 'company') ? (
            <View style={styles.agentLockNotice}>
              <Feather name="lock" size={16} color={theme.textFaint} />
              <View style={styles.agentLockTextWrap}>
                <Text style={styles.agentLockTitle}>
                  {user?.hostType === 'agent' ? 'Agent Account' : 'Company Account'}
                </Text>
                <Text style={styles.agentLockSub}>
                  To browse Rhome as a renter, sign up with a separate renter account.
                </Text>
              </View>
            </View>
          ) : null}

          <Pressable
            style={styles.signoutBtn}
            onPress={() => {
              // CTO-69 Wave 2: confirm before signing out on native.
              if ((Platform.OS as string) === 'web') { logout(); return; }
              Alert.alert('Sign out?', 'You can sign back in anytime.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Sign out', style: 'destructive', onPress: () => { logout(); } },
              ]);
            }}
          >
            <Feather name="log-out" size={16} color="#ff4d4d" />
            <Text style={styles.signoutText}>Sign Out</Text>
          </Pressable>

          <Pressable
            style={styles.deleteAccountBtn}
            onPress={async () => {
              const ok = await confirm({
                title: 'Delete Account',
                message: (Platform.OS === 'ios' ? deleteConfirmText(Platform.OS, 'confirmMessage') + ' ' + APPLE_MANAGE_SUBSCRIPTIONS_URL : deleteConfirmText(Platform.OS, 'confirmMessage')),
                confirmText: 'Delete My Account',
                cancelText: 'Cancel',
                variant: 'danger',
              });
              if (!ok) return;
              try {
                await softDeleteAccount();
              } catch (e: any) {
                await alert({ title: 'Could not delete account', message: e?.message || 'Something went wrong. Your account was not deleted.', variant: 'warning' });
              }
            }}
          >
            <Feather name="trash-2" size={16} color="rgba(255,77,77,0.6)" />
            <Text style={styles.deleteAccountText}>Delete Account</Text>
          </Pressable>
        </View>

        <View style={{ height: 20 }} />
      </AnimatedScrollView>

      <Modal visible={showPurchaseBoostModal} animationType="slide" transparent onRequestClose={() => setShowPurchaseBoostModal(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setShowPurchaseBoostModal(false)}>
          <View style={styles.boostSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.boostSheetHandle} />
            {(() => {
              const plan = user?.subscription?.plan || 'basic';
              const boostCheck = canBoost();
              const duration = getBoostDuration(plan);

              if (boostIsActive) {
                return (
                  <>
                    <View style={styles.boostSheetHeader}>
                      <View style={styles.boostSheetIconWrap}>
                        <BoostTile />
                      </View>
                      <Text style={styles.boostSheetTitle}>Boost Already Active</Text>
                      <Text testID="boost-explainer" style={{ fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#4B5563', marginTop: 6, marginBottom: 8, textAlign: 'center' }}>{LegalBoostExplainer}</Text>
                      <BoostedBadge msLeft={user?.boostData?.boostExpiresAt ? new Date(user.boostData.boostExpiresAt).getTime() - Date.now() : null} style={{ alignSelf: 'center', marginBottom: 8 }} />
                      <Text style={styles.boostSheetDesc}>{boostTimeLabel}</Text>
                    </View>
                    {plan === 'elite' ? (
                      <Text style={styles.boostSheetNote}>You can activate a new boost once this one expires</Text>
                    ) : null}
                    <Pressable style={styles.boostSheetDismiss} onPress={() => setShowPurchaseBoostModal(false)}>
                      <Text style={styles.boostSheetDismissText}>Got it</Text>
                    </Pressable>
                  </>
                );
              }

              if (plan === 'basic') {
                const selOpt = RENTER_BOOST_OPTIONS.find(o => o.id === selectedBoostTierId)!;
                return (
                  <>
                    <View style={styles.boostSheetHeader}>
                      <View style={styles.boostSheetIconWrap}>
                        <BoostTile />
                      </View>
                      <Text style={styles.boostSheetTitle}>Boost your profile</Text>
                      <Text testID="boost-explainer" style={{ fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#4B5563', marginTop: 6, marginBottom: 8, textAlign: 'center' }}>{LegalBoostExplainer}</Text>
                      <Text style={styles.boostSheetDesc}>Your profile appears near the top of swipe decks</Text>
                    </View>
                    <View style={{ marginBottom: 16 }}>
                      {RENTER_BOOST_OPTIONS.map(option => (
                        <Pressable
                          key={option.id}
                          onPress={() => setSelectedBoostTierId(option.id)}
                          style={[
                            styles.boostTierRow,
                            selectedBoostTierId === option.id && styles.boostTierRowSelected,
                          ]}
                        >
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                              <Text style={styles.boostTierLabel}>{option.label}</Text>
                              {option.badge ? (
                                <View style={[
                                  styles.boostTierBadge,
                                  { backgroundColor: option.highlight ? palette.coral : '#22C55E' }
                                ]}>
                                  <Text style={styles.boostTierBadgeText}>{option.badge}</Text>
                                </View>
                              ) : null}
                            </View>
                            <Text style={styles.boostTierSub}>Priority placement for {option.label.toLowerCase()}</Text>
                          </View>
                          <Text style={styles.boostTierPrice}>${option.price.toFixed(2)}</Text>
                        </Pressable>
                      ))}
                    </View>
                    <Pressable
                      style={[styles.boostSheetCta, { opacity: processingBoost ? 0.7 : 1 }]}
                      onPress={() => handleBoostConfirm(true)}
                      disabled={processingBoost}
                    >
                      <LinearGradient colors={[palette.coral, '#e83a2a']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.boostSheetCtaGrad}>
                        <Text style={styles.boostSheetCtaText}>{processingBoost ? 'Processing...' : 'Not available in the app yet'}</Text>
                      </LinearGradient>
                    </Pressable>
                    <Pressable style={styles.boostSheetDismiss} onPress={() => setShowPurchaseBoostModal(false)}>
                      <Text style={styles.boostSheetDismissText}>Cancel</Text>
                    </Pressable>
                  </>
                );
              }

              if (plan === 'plus') {
                const hasFree = boostCheck.hasFreeBoost;
                const selOpt = RENTER_BOOST_OPTIONS.find(o => o.id === selectedBoostTierId)!;
                return (
                  <>
                    <View style={styles.boostSheetHeader}>
                      <View style={styles.boostSheetIconWrap}>
                        <BoostTile />
                      </View>
                      <Text style={styles.boostSheetTitle}>{hasFree ? 'Boost your profile — Free with Elite' : 'Free Boost Used'}</Text>
                      <Text testID="boost-explainer" style={{ fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#4B5563', marginTop: 6, marginBottom: 8, textAlign: 'center' }}>{LegalBoostExplainer}</Text>
                      <Text style={styles.boostSheetDesc}>
                        {hasFree
                          ? `Your profile appears near the top of swipe decks for ${duration} hours`
                          : boostCheck.nextAvailableAt
                            ? `Your next free boost is available on ${new Date(boostCheck.nextAvailableAt).toLocaleDateString()}`
                            : 'Your free boost is on cooldown'}
                      </Text>
                    </View>
                    {hasFree ? (
                      <Pressable
                        style={[styles.boostSheetCta, { opacity: processingBoost ? 0.7 : 1 }]}
                        onPress={() => handleBoostConfirm(false)}
                        disabled={processingBoost}
                      >
                        <LinearGradient colors={['#3ECF8E', '#2bb878']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.boostSheetCtaGrad}>
                          <Text style={styles.boostSheetCtaText}>{processingBoost ? 'Activating...' : `Activate Free Boost (${duration}h)`}</Text>
                        </LinearGradient>
                      </Pressable>
                    ) : (
                      <>
                        <View style={{ marginBottom: 16 }}>
                          {RENTER_BOOST_OPTIONS.map(option => (
                            <Pressable
                              key={option.id}
                              onPress={() => setSelectedBoostTierId(option.id)}
                              style={[
                                styles.boostTierRow,
                                selectedBoostTierId === option.id && styles.boostTierRowSelected,
                              ]}
                            >
                              <View style={{ flex: 1 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                  <Text style={styles.boostTierLabel}>{option.label}</Text>
                                  {option.badge ? (
                                    <View style={[styles.boostTierBadge, { backgroundColor: option.highlight ? palette.coral : '#22C55E' }]}>
                                      <Text style={styles.boostTierBadgeText}>{option.badge}</Text>
                                    </View>
                                  ) : null}
                                </View>
                                <Text style={styles.boostTierSub}>Priority placement for {option.label.toLowerCase()}</Text>
                              </View>
                              <Text style={styles.boostTierPrice}>${option.price.toFixed(2)}</Text>
                            </Pressable>
                          ))}
                        </View>
                        <Pressable
                          style={[styles.boostSheetCta, { opacity: processingBoost ? 0.7 : 1 }]}
                          onPress={() => handleBoostConfirm(true)}
                          disabled={processingBoost}
                        >
                          <LinearGradient colors={[palette.coral, '#e83a2a']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.boostSheetCtaGrad}>
                            <Text style={styles.boostSheetCtaText}>{processingBoost ? 'Processing...' : 'Not available in the app yet'}</Text>
                          </LinearGradient>
                        </Pressable>
                      </>
                    )}
                    <Pressable style={styles.boostSheetDismiss} onPress={() => setShowPurchaseBoostModal(false)}>
                      <Text style={styles.boostSheetDismissText}>Cancel</Text>
                    </Pressable>
                  </>
                );
              }

              return (
                <>
                  <View style={styles.boostSheetHeader}>
                    <View style={[styles.boostSheetIconWrap, { backgroundColor: 'rgba(255,215,0,0.15)' }]}>
                      <BoostTile />
                    </View>
                    <Text style={styles.boostSheetTitle}>Boost your profile — Unlimited with Elite</Text>
                    <Text testID="boost-explainer" style={{ fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#4B5563', marginTop: 6, marginBottom: 8, textAlign: 'center' }}>{LegalBoostExplainer}</Text>
                    <Text style={styles.boostSheetDesc}>Your profile appears near the top of swipe decks for {duration} hours</Text>
                  </View>
                  <Pressable
                    style={[styles.boostSheetCta, { opacity: processingBoost ? 0.7 : 1 }]}
                    onPress={() => handleBoostConfirm(false)}
                    disabled={processingBoost}
                  >
                    <LinearGradient colors={['#FFD700', '#f0c000']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.boostSheetCtaGrad}>
                      <Text style={[styles.boostSheetCtaText, { color: theme.background }]}>{processingBoost ? 'Activating...' : 'Activate Boost'}</Text>
                    </LinearGradient>
                  </Pressable>
                  <Pressable style={styles.boostSheetDismiss} onPress={() => setShowPurchaseBoostModal(false)}>
                    <Text style={styles.boostSheetDismissText}>Cancel</Text>
                  </Pressable>
                </>
              );
            })()}
          </View>
        </Pressable>
      </Modal>


      <EmailSettingsSheet
        visible={emailSheetOpen}
        onClose={() => setEmailSheetOpen(false)}
        fallbackEmail={user?.email}
        colors={{ bg: theme.backgroundRoot || theme.background, card: theme.card, ink: theme.text, muted: theme.textSecondary, line: theme.border, accent: palette.coral, good: '#22c55e', bad: '#ef4444' }}
      />
      <ShareProfileSheet
        visible={showShareSheet}
        onClose={() => setShowShareSheet(false)}
        profile={{
          slug: profileStats?.profile_slug || user?.id || '',
          name: ownProfileDisplayName(user as any, ''),
          tagline: profileStats?.profile_tagline,
          photo: headerPhoto || '',
          bio: user?.profileData?.bio,
          neighborhood: user?.profileData?.neighborhood,
          city: user?.city,
          interests: user?.profileData?.interests || [],
          verifications: [],
          stats: profileStats?.profile_stats || { matchCount: 0, groupCount: 0, responseRate: 0, memberSince: '' },
          testimonials: testimonials.map((t: any) => ({
            id: t.id,
            authorName: displayNameOf(t.author, 'Anonymous'),
            authorPhoto: t.author?.avatar_url,
            relationship: t.relationship,
            content: t.content,
            rating: t.rating,
            traits: t.traits || [],
            createdAt: t.created_at,
          })),
          traits: [],
        }}
        userId={user?.id || ''}
        userPlan={user?.subscription?.plan}
      />

      <RhomeAISheet
        visible={showAISheet}
        onDismiss={() => { setShowAISheet(false); setAiSheetContext('profile'); }}
        screenContext={aiSheetContext}
        contextData={aiSheetContext === 'profile' ? {
          profile: {
            savedListingsCount: 0,
          },
        } : undefined}
        onNavigate={(screen, params) => {
          navigateToSub(screen as any, params);
        }}
      />
    </View>
    </KeyboardAvoidingView>
  );
};

const SettingsItem = ({ iconName, iconColor, iconBgColor, iconBorderColor, title, subtitle, onPress, badge, isLast, rightElement }: any) => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  return (
    <Pressable style={[styles.settingsItem, isLast ? null : styles.settingsItemBorder]} onPress={onPress}>
      <View style={[styles.settingsIcon, { backgroundColor: iconBgColor, borderColor: iconBorderColor, borderWidth: 1 }]}>
        <Feather name={iconName} size={16} color={iconColor} />
      </View>
      <View style={styles.settingsTextWrap}>
        <Text style={styles.settingsTitle}>{title}</Text>
        <Text style={styles.settingsSubtitle}>{subtitle}</Text>
      </View>
      {rightElement ? rightElement : null}
      {badge > 0 ? (
        <View style={styles.navBadge}>
          <Text style={styles.navBadgeText}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      ) : null}
      <Feather name="chevron-right" size={14} color={theme.textSecondary} />
    </Pressable>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.background,
  },
  renterProfileCard: {
    margin: 16,
    backgroundColor: theme.background,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  rpPhotoGrid: {
    flexDirection: 'row',
    gap: 3,
    padding: 3,
  },
  rpMainPhoto: {
    flex: 2,
    height: 200,
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative',
  },
  rpMainPhotoImg: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rpMainPhotoInitial: {
    fontSize: 48,
    fontWeight: '800',
    color: theme.text,
  },
  rpEditPhotoOverlay: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rpThumbPhotos: {
    flex: 1,
    gap: 3,
  },
  rpThumbPhoto: {
    flex: 1,
    borderRadius: 12,
  },
  rpAddPhotoThumb: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: theme.surface1,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.surface2,
    borderStyle: 'dashed',
  },
  rpIdentity: {
    padding: 16,
    paddingBottom: 8,
    gap: 6,
  },
  rpProfileName: {
    fontSize: 22,
    fontWeight: '800',
    color: theme.text,
  },
  rpInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rpInfoText: {
    fontSize: 14,
    color: theme.textMuted,
  },
  rpBadgeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  rpVerifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(62,207,142,0.1)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  rpVerifiedText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#3ECF8E',
  },
  rpPlanBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  rpPlanBadgeText: {
    fontSize: 14,
    fontWeight: '600',
  },
  rpBioSection: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  rpBioText: {
    fontSize: 14,
    color: theme.text,
    fontStyle: 'italic',
    lineHeight: 20,
  },
  rpAddBioPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,107,91,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.15)',
    borderStyle: 'dashed',
  },
  rpAddBioText: {
    fontSize: 14,
    color: 'rgba(255,107,91,0.7)',
    flex: 1,
  },
  spTagline: {
    fontSize: 14,
    color: theme.textMuted,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  spTaglinePlaceholder: {
    fontSize: 14,
    color: '#555',
    fontStyle: 'italic',
    textAlign: 'center',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  spTaglineEditRow: {
    marginHorizontal: 16,
    marginBottom: 12,
  },
  spTaglineInput: {
    backgroundColor: theme.background,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: theme.text,
    fontStyle: 'italic',
    textAlign: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.3)',
  },
  spTaglineCount: {
    fontSize: 14,
    color: '#555',
    textAlign: 'right',
    marginTop: 4,
  },
  spStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    marginHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: theme.background,
    borderRadius: 14,
    marginBottom: 12,
  },
  spStatItem: {
    flex: 1,
    alignItems: 'center',
  },
  spStatValue: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.text,
  },
  spStatLabel: {
    fontSize: 14,
    color: theme.textSecondary,
    marginTop: 2,
  },
  spStatDivider: {
    width: 1,
    height: 28,
    backgroundColor: theme.surface2,
  },
  spTestimonialsSection: {
    marginHorizontal: 16,
    marginBottom: 12,
    backgroundColor: theme.background,
    borderRadius: 14,
    padding: 14,
  },
  spSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 10,
  },
  spTestimonialPreview: {
    marginBottom: 8,
  },
  spTestimonialStars: {
    flexDirection: 'row',
    gap: 2,
    marginBottom: 4,
  },
  spTestimonialContent: {
    fontSize: 14,
    color: theme.textMuted,
    fontStyle: 'italic',
    lineHeight: 18,
  },
  spSeeAll: {
    fontSize: 14,
    color: palette.coral,
    fontWeight: '600',
    marginTop: 4,
  },
  spShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingVertical: 12,
    backgroundColor: 'rgba(255,107,91,0.08)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.15)',
  },
  spShareBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: palette.coral,
  },
  rpLifestyleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  rpLifestyleCard: {
    width: '30%',
    backgroundColor: theme.surface1,
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  rpLifestyleLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
  },
  rpLifestyleValue: {
    fontSize: 14,
    color: theme.textFaint,
  },
  rpCompatPreview: {
    marginHorizontal: 16,
    padding: 14,
    borderRadius: 14,
    backgroundColor: theme.borderFaint,
    borderWidth: 1,
    borderColor: theme.surface2,
    marginBottom: 16,
    gap: 6,
  },
  rpCompatPreviewTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
  },
  rpCompatPreviewSubtext: {
    fontSize: 14,
    color: theme.textFaint,
  },
  rpCompletionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  rpCompletionTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.surface2,
    overflow: 'hidden',
  },
  rpCompletionFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: palette.coral,
  },
  rpCompletionPct: {
    fontSize: 14,
    fontWeight: '800',
    color: palette.coral,
  },
  rpImprovementHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  rpImprovementText: {
    fontSize: 14,
    color: '#f59e0b',
  },
  rpTierDisplay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.surface3,
    borderWidth: 1,
    borderColor: theme.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    marginTop: 8,
  },
  rpTierLabel: {
    fontSize: 14,
    fontWeight: '800',
  },
  rpTierNextHint: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textSecondary,
    marginTop: 1,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 12,
  },
  profileAiBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    overflow: 'hidden',
  },
  profileAiBtnInner: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: palette.coral,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: palette.coral,
    shadowOpacity: 0.4,
    shadowRadius: 8,
  },
  topNavTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -0.3,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: theme.borderSubtle,
    borderWidth: 1,
    borderColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    flex: 1,
  },
  profileHeroGradient: {
    paddingBottom: 12,
    paddingTop: 8,
  },
  profileHeader: {
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingTop: 4,
    paddingBottom: 10,
  },
  avatarRing: {
    width: 90,
    height: 90,
    borderRadius: 45,
    padding: 3,
    borderWidth: 2.5,
    borderColor: palette.coral,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 80,
    height: 80,
    borderRadius: 40,
  },
  avatarInitial: {
    fontSize: 30,
    fontWeight: '900',
    color: theme.text,
  },
  cameraBtn: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: palette.coral,
    borderWidth: 2.5,
    borderColor: theme.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleBadge: {
    backgroundColor: 'rgba(255,107,91,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.35)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 4,
    marginBottom: 10,
  },
  roleBadgeHost: {
    backgroundColor: 'rgba(123,94,167,0.2)',
    borderColor: 'rgba(123,94,167,0.35)',
  },
  roleBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.coral,
  },
  roleBadgeTextHost: {
    color: '#a68dd4',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 3,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(62,207,142,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(62,207,142,0.25)',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  verifiedBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#3ECF8E',
  },
  pendingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.25)',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pendingBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F59E0B',
  },
  profileName: {
    fontSize: 22,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -0.5,
  },
  profileEmail: {
    fontSize: 14,
    color: theme.textFaint,
    fontWeight: '400',
    marginBottom: 18,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    gap: 8,
  },
  statBox: {
    flex: 1,
    backgroundColor: theme.card,
    borderWidth: 1, borderColor: theme.border,
    borderRadius: 14,
    paddingTop: 14,
    paddingBottom: 18,
    paddingHorizontal: 6,
    alignItems: 'center',
    overflow: 'visible',
  },
  statDivider: {
    width: 1,
    height: 36,
    backgroundColor: theme.backgroundDefault,
    alignSelf: 'center',
  },
  statValue: {
    fontSize: 22,
    fontWeight: '800',
    color: theme.text,
  },
  statCoral: {
    color: palette.coral,
  },
  statPurple: {
    color: '#7B5EA7',
  },
  statLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: theme.textFaint,
    marginTop: 3,
    textAlign: 'center',
  },
  section: {
    marginHorizontal: 16,
    marginBottom: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitleBar: {
    width: 3,
    height: 16,
    borderRadius: 2,
    backgroundColor: palette.coral,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
    letterSpacing: -0.2,
  },
  sectionAction: {
    fontSize: 14,
    fontWeight: '600',
    color: palette.coral,
  },
  subCard: {
    backgroundColor: theme.card,
    borderWidth: 1, borderColor: theme.border,
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subLeft: {
    flex: 1,
  },
  subLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textFaint,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  subPlan: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.text,
  },
  subDesc: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 3,
  },
  upgradeBtn: {
    borderRadius: 20,
    paddingVertical: 9,
    paddingHorizontal: 16,
  },
  upgradeBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
  },
  cancellingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,107,91,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.2)',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 8,
  },
  cancellingText: {
    flex: 1,
    fontSize: 14,
    color: theme.textMuted,
    lineHeight: 16,
  },
  superInterestTracker: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(74,144,226,0.08)',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 8,
    borderWidth: 1,
    borderColor: 'rgba(74,144,226,0.15)',
  },
  superInterestTrackerText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
    marginLeft: 10,
  },
  superInterestProgressBar: {
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.surface3,
    marginTop: 6,
    overflow: 'hidden',
  },
  superInterestProgressFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#4A90E2',
  },
  settingsCard: {
    backgroundColor: theme.card,
    borderRadius: 16,
    borderWidth: 1, borderColor: theme.border,
    // Wave 1 D3 P2: Android elevation shadow (overflow hidden would clip it on Android).
    ...(Platform.OS === 'android' ? { elevation: 2 } : { overflow: 'hidden' as const }),
    shadowColor: '#111111',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  themeToggleRow: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.border,
  },
  themeToggleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  themeToggleIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  themeToggleTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.text,
  },
  themeToggleSubtitle: {
    fontSize: 14,
    color: theme.textSecondary,
    marginTop: 2,
  },
  themeSegment: {
    flexDirection: 'row',
    backgroundColor: theme.inputBackground,
    borderRadius: 10,
    padding: 3,
  },
  themeSegmentBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  themeSegmentBtnActive: {
    backgroundColor: palette.coral,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 2,
  },
  themeSegmentText: {
    fontSize: 14,
    fontWeight: '500',
    color: theme.textSecondary,
  },
  themeSegmentTextActive: {
    color: '#111111',
    fontWeight: '700',
  },
  settingsItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 14,
  },
  settingsItemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  settingsIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsTextWrap: {
    flex: 1,
  },
  settingsTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.text,
  },
  settingsSubtitle: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 1,
  },
  modeSwitchSection: {
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: theme.surface1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  modeSwitchLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
  },
  modeSwitchHint: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 8,
    textAlign: 'center',
  },
  becomeHostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,107,91,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.2)',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginTop: 16,
  },
  becomeHostLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  becomeHostIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: palette.coral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  becomeHostTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 2,
  },
  becomeHostSub: {
    fontSize: 14,
    color: theme.textFaint,
  },
  agentLockNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: theme.surface1,
    borderWidth: 1,
    borderColor: theme.surface2,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginTop: 16,
  },
  agentLockTextWrap: {
    flex: 1,
  },
  agentLockTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
    marginBottom: 3,
  },
  agentLockSub: {
    fontSize: 14,
    color: theme.textFaint,
    lineHeight: 17,
  },
  signoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 14,
    marginTop: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,77,77,0.2)',
  },
  signoutText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ff4d4d',
  },
  deleteAccountBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    marginTop: 6,
  },
  deleteAccountText: {
    fontSize: 14,
    fontWeight: '500',
    color: 'rgba(255,77,77,0.6)',
  },
  themeToggleCard: {
    marginTop: 10,
    marginBottom: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: theme.surface1,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  navBadge: {
    backgroundColor: '#ff4d4d',
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    marginRight: 4,
  },
  navBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  boostBtnWrap: {
    width: '100%',
    marginTop: 16,
    marginBottom: 8,
    paddingHorizontal: 16,
  },
  boostBtn: {
    height: 40,
    borderRadius: 20,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    shadowColor: palette.coral,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 5,
  },
  boostBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
  },
  boostActiveBtn: {
    backgroundColor: 'rgba(255,215,0,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.3)',
    borderRadius: 20,
    height: 40,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  boostActiveBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFD700',
  },
  boostSheet: {
    backgroundColor: theme.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    paddingBottom: 40,
    paddingTop: 12,
  },
  boostSheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.surface3,
    alignSelf: 'center',
    marginBottom: 20,
  },
  boostSheetHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  boostSheetIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  boostSheetTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: theme.text,
    textAlign: 'center',
    marginBottom: 6,
  },
  boostSheetDesc: {
    fontSize: 14,
    color: theme.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  boostSheetNote: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center',
    marginBottom: 16,
  },
  boostSheetPriceRow: {
    alignItems: 'center',
    marginBottom: 18,
    paddingVertical: 14,
    backgroundColor: theme.surface1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
  },
  boostSheetPrice: {
    fontSize: 26,
    fontWeight: '800',
    color: palette.coral,
    marginBottom: 2,
  },
  boostSheetPriceSub: {
    fontSize: 14,
    color: theme.textFaint,
  },
  boostSheetCta: {
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 10,
  },
  boostSheetCtaGrad: {
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  boostSheetCtaText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
  boostSheetDismiss: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boostSheetDismissText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textFaint,
  },
  boostTierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.card,
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1.5, borderColor: theme.border,
  },
  boostTierRowSelected: {
    borderColor: palette.coral,
    backgroundColor: 'rgba(255,107,91,0.08)',
  },
  boostTierLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
  boostTierSub: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 3,
  },
  boostTierPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: palette.coral,
  },
  boostTierBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  boostTierBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.text,
  },
  bgCheckCard: {
    backgroundColor: theme.card,
    borderRadius: 16,
    borderWidth: 1, borderColor: theme.border,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  bgCheckLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    flex: 1,
  },
  bgCheckIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(34,197,94,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bgCheckTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
  bgCheckDesc: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 3,
    lineHeight: 17,
  },
  bgCheckBtn: {
    backgroundColor: palette.coral,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  bgCheckBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
  },
  bgCheckClearedBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(34,197,94,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  bgCheckPendingBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(245,158,11,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 12,
  },
  pauseCard: {
    backgroundColor: theme.borderFaint,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.surface2,
    padding: 16,
    marginHorizontal: 20,
    marginBottom: 16,
  },
  pauseCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  pauseIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#FFE9E6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pauseTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
  pauseSubtitle: {
    fontSize: 14,
    color: theme.textMuted,
    marginTop: 2,
  },
  pauseSubscriptionNote: {
    fontSize: 14,
    color: theme.textFaint,
    marginBottom: 12,
    lineHeight: 17,
  },
  resumeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: '#FF5A4A',
    borderRadius: 10,
    paddingVertical: 10,
  },
  resumeButtonText: {
    color: theme.text,
    fontWeight: '700',
    fontSize: 14,
  },
  foundPlaceButton: {
    backgroundColor: 'rgba(76, 175, 80, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(76, 175, 80, 0.3)',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  foundPlaceButtonText: {
    color: '#4CAF50',
    fontWeight: '700',
    fontSize: 14,
  },
});
