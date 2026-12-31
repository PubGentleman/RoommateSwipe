import { BOOST_EXPLAINER_PROFILE as LegalBoostExplainer } from '../../constants/boostVsSuperCopy';
import { BoostTile } from '../../components/boost/BoostKit';
import { SUPER_EXPLAINER } from '../../constants/boostVsSuperCopy';
import { SuperStarIcon } from '../../components/superMessage/SuperStarIcon';
import { BoostedBadge } from '../../components/boost/BoostKit';
'use no memo';
import { fetchVerificationStatuses } from '../../services/verificationBadgeService';
import { isVerifiedStatus } from '../../utils/verificationBadges';
import { verifiedFilterAllowedForRenter } from '../../utils/verifiedFilterGate';
import { VerificationBadgesFor } from '../../components/verification/VerificationStatusBadges';
import { NATIVE_BUY_NOTE } from '../../services/profileBoostService';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { SUPER_INTEREST_FREE } from '../../supabase/functions/_shared/renterMonetization';
import { sendSuperInterestServer } from '../../services/superInterestCreditsService';
import { SuperMessageComposerModal } from '../../components/superMessage/SuperMessageComposerModal';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import { useKeepMountedWhileClosing, useLastPresent } from '../../hooks/useKeepMountedWhileClosing';
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { View, StyleSheet, Image, Pressable, Dimensions, Modal, ScrollView, Text, Animated as RNAnimated, InteractionManager, Platform, useWindowDimensions } from 'react-native';
import WebRoommatesScreen from '../web/WebRoommatesScreen';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { extractSmartMatchSignals, deckLoopCandidates, DECK_LOOP_NOTE, piOrderSwipeDeck, shuffleDeckRestart, applyRestartOrder } from '../../utils/roommateSwipe';
import { getLastDeckMeta } from '../../services/discoverService';
import { loadPiSkipSignals, persistPiSwipeSignal } from '../../utils/piMatchmaker';
import { photoSwipeStep } from '../../utils/photoSwipe';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, withTiming, withSequence, runOnJS, interpolate, FadeInDown } from 'react-native-reanimated';
import { Feather } from '../../components/VectorIcons';
import * as Haptics from 'expo-haptics';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { getUserProfile as getLinkedProfile } from '../../services/profileService';
import { buildRoommateProfile as buildLinkedProfile, buildUserForMatch as buildLinkedViewer } from '../web/_matchMappers';
import { scoreRoommate as scoreLinked } from '../../utils/matchingAlgorithm';
import { ThemedText } from '../../components/ThemedText';
import { ThemedView } from '../../components/ThemedView';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { recordPiBrowseContext } from '../../utils/piStarterPrompts';
import { Colors, Spacing, BorderRadius, Typography } from '../../constants/theme';
import { StorageService } from '../../utils/storage';
import { RoommateProfile, Match, InterestCard, Group, Conversation, Property } from '../../types/models';
import { isBoostExpired, getBoostDuration, getBoostTimeRemaining, RENTER_BOOST_OPTIONS, RenterBoostOptionId } from '../../utils/boostUtils';
import { dispatchInsightTrigger } from '../../utils/insightRefresh';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scaleFont, moderateScale, getResponsiveSpacing } from '../../utils/responsive';
import { formatRoommateMoveIn } from '../../utils/formatMoveInDate';
import { calculateCompatibility, calculateDetailedCompatibility, MatchScore, getMatchQualityColor, getCleanlinessLabel, getSocialLevelLabel, getWorkScheduleLabel, getWorkStyleTag, validateProfileDataConsistency, formatMoveInDate, getGenderSymbol } from '../../utils/matchingAlgorithm';
import { getTagLabel, INTEREST_TAGS } from '../../constants/interestTags';
import { getCityFromNeighborhood } from '../../utils/locationData';
import { useCityContext } from '../../contexts/CityContext';
import { recordInBrowseCity } from '../../constants/launchCities';
import { CityPickerModal, CityPillButton } from '../../components/CityPickerModal';
import { getZodiacSymbol, getZodiacCompatibilityLevel } from '../../utils/zodiacUtils';
import { whatIDoLine } from '../../utils/matchingCore';
import { ReportBlockModal } from '../../components/ReportBlockModal';
import { SubwayBullets } from '../../components/ui/DirectionACard';
import { MatchCelebrationModal } from '../../components/MatchCelebrationModal';
import { PaywallSheet } from '../../components/PaywallSheet';
import { VerificationBadgeInline, getVerificationLevel } from '../../components/VerificationBadge';
import { checkVerificationGate } from '../../utils/verificationGating';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { withTimeout } from '../../utils/asyncHelpers';
import { mapListingToProperty } from '../../services/listingService';
import { applyBoostRotation, placeBoostedFairly } from '../../utils/boostRotation';
import { fetchLiveProfileBoostUserIds, fetchLiveProfileBoostExpiries, boostMsLeft } from '../../services/profileBoostService';
import { recordProfileCardView } from '../../services/profileBoostGrantsService';
import { NEIGHBORHOOD_TRAINS } from '../../constants/transitData';
import { trackImpression } from '../../services/boostImpressionService';
import { LinearGradient } from 'expo-linear-gradient';
import CoachMarkOverlay from '../../components/CoachMark';
import { useTourSetup } from '../../hooks/useTourSetup';
import { TOUR_CONTENT } from '../../constants/tourSteps';
import { getProfileGateStatus, getItemsForTier, ProfileTier } from '../../utils/profileGate';
import FeatureGateModal from '../../components/FeatureGateModal';
import { RhomeLogo } from '../../components/RhomeLogo';
import { AppHeader, HeaderIconButton } from '../../components/AppHeader';
import { NativeDiscoverFilterStrip, useNativeDiscoverSearch } from '../../components/NativeDiscoverChrome';
import { useDiscoverEmbedded } from '../../contexts/DiscoverEmbedContext';
import { RoommateFilterSheet, MatchFilters, DEFAULT_FILTERS, getActiveFilterCount, getActiveFilterChips, removeFilterChip, loadSavedFilters, saveFilters, applyFiltersToProfiles } from '../../components/RoommateFilterSheet';
import { PlanBadge } from '../../components/PlanBadge';
import { normalizeRenterPlan, getRenterPlanLimits, canSwipe } from '../../constants/renterPlanLimits';
import { PlanBadgeInline } from '../../components/LockedFeatureOverlay';
import { getDailySwipeCount, incrementDailySwipeCount, decrementDailySwipeCount, getTimeUntilMidnight } from '../../utils/dailySwipeLimit';
import SmartUpgradePrompt from '../../components/SmartUpgradePrompt';
import { getUpgradePromptData, shouldShowUpgradePrompt, type UpgradePromptData } from '../../services/upgradePromptService';
import { useNotificationContext } from '../../contexts/NotificationContext';
import { useFeedBadge } from '../../contexts/FeedBadgeContext';
import { RhomeAISheet } from '../../components/RhomeAISheet';
import type { ScreenContext } from '../../components/RhomeAISheet';
import { trackSwipe, startSession, shouldShowRefinementQuestion, getQuestionsAsked } from '../../utils/refinementEngine';
import { getNextRefinementQuestion, REFINEMENT_QUESTIONS } from '../../utils/refinementQuestions';
import type { RefinementQuestion } from '../../utils/refinementQuestions';
import { runUndo } from '../../utils/undoFlow';
import { getSwipeDeck, sendLike, sendPass, undoLastAction, saveRefinementAnswer } from '../../services/discoverService';
import { getMyGroups as getMyGroupsFromSupabase } from '../../services/groupService';
import { inviteToGroup } from '../../services/groupInviteService';
import { groupActionsFor, friendlyInviteError } from '../../utils/groupInvite';
import { recordSwipe, getAIMemory } from '../../utils/aiMemory';
import { getNextMicroQuestion } from '../../utils/aiMicroQuestions';
import { AIQuestionCard } from '../../components/AIQuestionCard';
import { AIInsightBanner } from '../../components/AIInsightBanner';
import { AskAboutPersonModal } from '../../components/AskAboutPersonModal';
import { markQuestionAsked } from '../../utils/refinementEngine';
import { useConfirm } from '../../contexts/ConfirmContext';
import { getBestMatchToday, bestMatchFromDeck } from '../../utils/bestMatchToday';
import { AIGroupSuggestionCard } from '../../components/AIGroupSuggestionCard';
import { InstagramBadge } from '../../components/InstagramBadge';
import { WhyThisMatchModal } from '../../components/WhyThisMatchModal';
import InsightChip from '../../components/InsightChip';
import { generateAlgorithmicInsights, selectCardInsight, getEnhancedInsight, QuickInsight } from '../../services/quickInsightService';
import { getCachedOrGenerateInsight, getCachedDeckRanking } from '../../services/piMatchingService';
import { withRenterGate } from '../../components/renterPaywall/RenterGate';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BETA_MODE } from '../../constants/betaConfig';
import { getCompletionPercentage } from '../../utils/profileReminderUtils';
import { QuickMatchQuestionPrompt } from '../../components/QuickMatchQuestionModal';
import { isQuickMatchPromptActive, recordQuickMatchSwipe, subscribeQuickMatchAnswerSaved, qmHabitFromTags } from '../../utils/quickMatchQuestions';
import { displayNameOf } from '../../utils/displayName';
import { genderDisplayLabel } from '../../constants/genderFieldCopy';
import { filterRoommateCandidateIds } from '../../services/roommateGenderFilter';
import { withGenderOptIn } from '../../utils/genderPreferenceOptIn';
import { fetchMyProfileRow } from '../../lib/publicColumns';
import { createErrorHandler } from '../../utils/errorLogger';
import { useRenterAccess } from '../../hooks/useRenterAccess';
import { requestRenterPaywall } from '../../utils/renterPaywallEvents';
import { RenterSwipeCounter } from '../../components/renterPaywall/RenterSwipeCounter';

import { palette } from '../../constants/tokens';
import { nameWithAge, renterAgeForViewer } from '../../utils/ageDisplay';
import { humanizePiRefTokens } from '../../utils/piRefTokens';
import { cleanlinessWord, noiseWord } from '../../utils/roommateCardLabels';
const PROFILE_PROMPT_KEY = 'hasSeenProfilePrompt';
const PROFILE_PROMPT_DISMISS_KEY = 'profile_prompt_dismissed_date';
const PROFILE_PROMPT_COOLDOWN_DAYS = 7;

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
// Limit card size for web/desktop viewing
const MAX_CARD_WIDTH = 420;
const CARD_WIDTH = Math.min(SCREEN_WIDTH - Spacing.xxl, MAX_CARD_WIDTH);

const CATEGORY_MAXES: Record<string, number> = {
  location: 16, budget: 12, sleepSchedule: 12, cleanliness: 12,
  smoking: 10, age: 8, workLocation: 6, guestPolicy: 6,
  noiseTolerance: 4, pets: 4, moveInTimeline: 4,
  roommateRelationship: 2, sharedExpenses: 2, lifestyle: 2, zodiac: 2,
};
const CATEGORY_LABELS: Record<string, string> = {
  location: 'Location', budget: 'Budget', sleepSchedule: 'Sleep',
  cleanliness: 'Cleanliness', smoking: 'Smoking', age: 'Age',
  workLocation: 'Work Style', guestPolicy: 'Guests', noiseTolerance: 'Noise',
  pets: 'Pets', moveInTimeline: 'Move-in', roommateRelationship: 'Vibe',
  sharedExpenses: 'Expenses', lifestyle: 'Lifestyle', zodiac: 'Zodiac',
};

const MatchInsights = ({ score }: { score: MatchScore }) => {
  'use no memo';
  const { theme } = useTheme();
  const insightStyles = createInsightStyles(theme);
  const { breakdown, reasons } = score;
  const strengths = reasons.strengths.slice(0, 3);
  const topConcern = reasons.concerns[0];

  const topCategories = Object.entries(breakdown)
    .filter(([key]) => CATEGORY_MAXES[key])
    .map(([key, val]) => ({
      key,
      label: CATEGORY_LABELS[key] || key,
      pct: Math.round(((val as number) / CATEGORY_MAXES[key]) * 100),
    }))
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 4);

  return (
    <View style={insightStyles.container}>
      {strengths.length > 0 ? (
        <View style={insightStyles.chipRow}>
          {strengths.map((s, i) => (
            <View key={i} style={insightStyles.strengthChip}>
              <Feather name="check-circle" size={12} color="#0F6B3F" />
              <Text style={insightStyles.strengthText} numberOfLines={1}>{s}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {topConcern ? (
        <View style={insightStyles.chipRow}>
          <View style={insightStyles.concernChip}>
            <Feather name="alert-circle" size={10} color="#f59e0b" />
            <Text style={insightStyles.concernText} numberOfLines={1}>{topConcern}</Text>
          </View>
        </View>
      ) : null}
      <View style={insightStyles.barsContainer}>
        {topCategories.map((cat) => (
          <View key={cat.key} style={insightStyles.barRow}>
            <Text style={insightStyles.barLabel}>{cat.label}</Text>
            <View style={insightStyles.barTrack}>
              <View
                style={[
                  insightStyles.barFill,
                  {
                    width: `${Math.max(5, cat.pct)}%`,
                    backgroundColor: cat.pct >= 80 ? '#3ECF8E' : cat.pct >= 50 ? palette.coral : '#f59e0b',
                  },
                ]}
              />
            </View>
            <Text style={insightStyles.barPct}>{cat.pct}%</Text>
          </View>
        ))}
      </View>
    </View>
  );
};

const createInsightStyles = (theme: any) => StyleSheet.create({
  container: { paddingHorizontal: 16, paddingVertical: 10, gap: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  strengthChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#E7F6EE', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12,
  },
  strengthText: { fontSize: 14, color: '#0F6B3F', fontWeight: '700' },
  concernChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#FFF4DC', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12,
  },
  concernText: { fontSize: 14, color: '#7A4100', fontWeight: '700' },
  barsContainer: { gap: 6, marginTop: 4 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barLabel: { fontSize: 14, color: theme.textSecondary, width: 60, fontWeight: '600' },
  barTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: 'rgba(127,127,127,0.18)', overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 2 },
  barPct: { fontSize: 14, color: theme.textSecondary, width: 28, textAlign: 'right' },
});

const RoommatesScreenInner = () => {
  const roommatesEmbedded = useDiscoverEmbedded();
  const [nativeSavedRoommates, setNativeSavedRoommates] = useState<Set<string>>(new Set());
  const toggleNativeSavedRoommate = (id: string) => {
    setNativeSavedRoommates((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  const monetization = useMonetizationFlags();
  if (Platform.OS === 'web') return <WebRoommatesScreen />;
  'use no memo';
  const { theme, isDark } = useTheme();
  const D3D = roommateDetailD3(isDark, theme);
  const nd = useMemo(() => createDetailD3Styles(D3D), [isDark, theme]);
  const renterAccess = useRenterAccess();   // paid renter plans (Elite extras); inert while RENTER_PAYWALL_ENABLED is OFF
  const styles = createStyles(theme);
  const insightStyles = createInsightStyles(theme);
  const { user, applyLocalProfileData, purchaseUndoPass, canRewind, useRewind, canSuperLike, useSuperLike, blockUser, reportUser, canSendSuperInterest, useSuperInterestCredit, getSuperInterestCount, purchaseSuperInterest, canSendColdMessage, activateBoost, canBoost, purchaseBoost, checkAndUpdateBoostStatus, refreshSuperInterestBalance } = useAuth();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { refreshUnreadCount } = useNotificationContext();
  const { unreadFeedCount } = useFeedBadge();
  const { confirm, alert: showAlert } = useConfirm();
  const renterPlan = normalizeRenterPlan(user?.subscription?.plan);
  const renterLimits = getRenterPlanLimits(renterPlan);
  const [profiles, setProfiles] = useState<RoommateProfile[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showMatch, setShowMatch] = useState(false);
  const [swipedIds, setSwipedIds] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [profileUsers, setProfileUsers] = useState<Map<string, any>>(new Map());
  const [showPaywall, setShowPaywall] = useState(false);
  
  const [lastSwipedProfile, setLastSwipedProfile] = useState<{ profile: RoommateProfile; action: 'like' | 'nope' | 'superlike' } | null>(null);
  const [showUndoUpgradeModal, setShowUndoUpgradeModal] = useState(false);
  const [processingUndoPass, setProcessingUndoPass] = useState(false);
  const [showProfileDetail, setShowProfileDetail] = useState(false);
  // Pi intelligent starter pills: remember that the user was browsing roommates (no profile data stored).
  useEffect(() => {
    if (!showProfileDetail || !user?.id) return;
    recordPiBrowseContext(user.id, { topic: 'roommate' }).catch(() => { /* ignore */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showProfileDetail]);
  const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0);
  const [showPhotoGrid, setShowPhotoGrid] = useState(false);
  const [photoGridIndex, setPhotoGridIndex] = useState(0);
  const [showSuperLikeUpgradeModal, setShowSuperLikeUpgradeModal] = useState(false);
  const [showSuperInterestUpsell, setShowSuperInterestUpsell] = useState(false);
  const [showSuperInterestConfirm, setShowSuperInterestConfirm] = useState(false);
  const [superComposerOpen, setSuperComposerOpen] = useState(false);
  const monFlags = useMonetizationFlags();
  const [superInterestGlow, setSuperInterestGlow] = useState(false);
  const [showSuperInterestFlash, setShowSuperInterestFlash] = useState(false);
  const superInterestScale = useSharedValue(1);
  const [showReportBlockModal, setShowReportBlockModal] = useState(false);
  // Roommate Detail D3 (Dec 27 2026): overflow in the detail top bar opens the same Report/Block modal.
  const [detailReportOpen, setDetailReportOpen] = useState(false);
  const pdPhotoRef = useRef<ScrollView>(null);
  // Photo grid swipe (Dec 28 2026): horizontal swipe on the enlarged photo moves to the next / previous photo.
  const gridSwipeStart = useRef<{ x: number; y: number } | null>(null);
  // Swipe deck auto-loop (Dec 28 2026): remember passes, likes and blocks from this session.
  const [nativePassedIds, setNativePassedIds] = useState<Set<string>>(new Set());
  const [nativeLikedIds, setNativeLikedIds] = useState<Set<string>>(new Set());
  const [nativeBlockedIds, setNativeBlockedIds] = useState<Set<string>>(new Set());
  const [deckLoopNote, setDeckLoopNote] = useState(false);
  const { width: pdWidth } = useWindowDimensions();
  const [matchedProfileData, setMatchedProfileData] = useState<{ profile: RoommateProfile; compatibility: number } | null>(null);
  const [gateModal, setGateModal] = useState<{ visible: boolean; feature: string; requiredTier: ProfileTier } | null>(null);
  // Keep the gate Modal mounted until it has dismissed, so iOS cannot leave a stuck invisible layer over the tab bar.
  const gateModalMounted = useKeepMountedWhileClosing(!!gateModal);
  const gateModalShown = useLastPresent(gateModal);
  const gateStatus = useMemo(() => getProfileGateStatus(user), [user]);
  const { activeCity, activeSubArea, recentCities, setActiveCity, setActiveSubArea, initialized: cityInitialized } = useCityContext();
  const [showCityPicker, setShowCityPicker] = useState(false);
  const [showCityPrompt, setShowCityPrompt] = useState(false);
  const [showFilterSheet, setShowFilterSheet] = useState(false);
  const [matchFilters, setMatchFilters] = useState<MatchFilters>({ ...DEFAULT_FILTERS });
  const [genderPref, setGenderPref] = useState<string>('any');
  const [unfilteredCount, setUnfilteredCount] = useState(0);
  const [unfilteredProfiles, setUnfilteredProfiles] = useState<RoommateProfile[]>([]);
  const [showAISheet, setShowAISheet] = useState(false);
  const roommatesTour = useTourSetup('roommates', TOUR_CONTENT.roommates);
  const [aiSheetContext, setAiSheetContext] = useState<ScreenContext>('match');
  const [showWhyModal, setShowWhyModal] = useState(false);
  const [piCardSummary, setPiCardSummary] = useState<string | null>(null);
  const [piCardLoading, setPiCardLoading] = useState(false);
  const piSummaryCache = useRef<Record<string, string>>({});
  const [piBoostedIds, setPiBoostedIds] = useState<Set<string>>(new Set());
  const [askAboutVisible, setAskAboutVisible] = useState(false);
  const [askAboutTarget, setAskAboutTarget] = useState<{ id: string; name: string; age?: number; compatibility?: number; entryPoint: 'swipe_card' | 'match_screen' | 'chat_screen' } | null>(null);
  const [pendingQuestion, setPendingQuestion] = useState<RefinementQuestion | null>(null);
  const [questionInjectedAtIndex, setQuestionInjectedAtIndex] = useState<number | null>(null);
  const [rightSwipeCount, setRightSwipeCount] = useState(0);
  const [totalSwipeCount, setTotalSwipeCount] = useState(0);
  const [dailySwipesUsed, setDailySwipesUsed] = useState(-1);
  const [showSwipeLimitModal, setShowSwipeLimitModal] = useState(false);
  const [swipeUpgradePrompt, setSwipeUpgradePrompt] = useState<UpgradePromptData | null>(null);
  const [bestMatch, setBestMatch] = useState<{ profile: any; score: number; reason: string } | null>(null);
  const [highlightedProfileId, setHighlightedProfileId] = useState<string | null>(null);
  const [showBoostModal, setShowBoostModal] = useState(false);
  const [processingBoost, setProcessingBoost] = useState(false);
  const [selectedBoostTierId, setSelectedBoostTierId] = useState<RenterBoostOptionId>('standard');
  const [boostTimeLabel, setBoostTimeLabel] = useState('');
  const [userOpenGroup, setUserOpenGroup] = useState<Group | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [showFirstSessionPrompt, setShowFirstSessionPrompt] = useState(false);
  const [suggestedListingForPair, setSuggestedListingForPair] = useState<{
    listing: Property;
    perPersonRent: number;
    sharedNeighborhoods: string[];
    isBoosted: boolean;
  } | null>(null);
  const [allListingsCache, setAllListingsCache] = useState<Property[]>([]);
  const profileCompletion = user ? getCompletionPercentage(user) : 0;
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const rotation = useSharedValue(0);
  const cardOpacity = useSharedValue(1);
  const isAnimatingSwipe = useSharedValue(false);
  const swipingOutId = useRef<string | null>(null);
  // Swipe motion feedback (Dec 27): directional stamps driven by the real drag position.
  const connectStampStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [10, 90], [0, 1], 'clamp'),
  }));
  const passStampStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-90, -10], [1, 0], 'clamp'),
  }));
  const nextPeekStyle = useAnimatedStyle(() => {
    const p = Math.min(1, Math.abs(translateX.value) / 200);
    return { opacity: 0.55 + 0.45 * p, transform: [{ scale: 0.95 + 0.05 * p }] };
  });
  const animatedCardStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { rotate: `${rotation.value}deg` },
    ],
  }));

  useEffect(() => {
    const init = async () => {
      try {
        const savedFilters = await loadSavedFilters();
        setMatchFilters(savedFilters);
      } catch {}
    };
    init();
  }, []);

  useEffect(() => {
    const checkFirstSessionPrompt = async () => {
      try {
        const isOnboarded = user?.onboardingStep === 'complete' || !user?.onboardingStep;
        if (!isOnboarded) return;

        const completion = user ? getCompletionPercentage(user) : 0;
        if (completion > 50) return;
        // Dec 28 2026: short quick match question pop-ups come first; never stack two pop-ups.
        await new Promise((resolve) => setTimeout(resolve, 2600));
        if (isQuickMatchPromptActive()) return;

        const dismissedDate = await AsyncStorage.getItem(PROFILE_PROMPT_DISMISS_KEY);
        if (dismissedDate) {
          const dismissed = new Date(dismissedDate);
          if (!isNaN(dismissed.getTime())) {
            const now = new Date();
            const daysSince = (now.getTime() - dismissed.getTime()) / (1000 * 60 * 60 * 24);
            if (daysSince < PROFILE_PROMPT_COOLDOWN_DAYS) return;
          }
        }

        const seen = await AsyncStorage.getItem(PROFILE_PROMPT_KEY);
        if (seen !== 'true') {
          setShowFirstSessionPrompt(true);
        } else if (!dismissedDate) {
          setShowFirstSessionPrompt(true);
        }
      } catch {}
    };
    if (user) checkFirstSessionPrompt();
  }, [user?.id]);

  useEffect(() => {
    if (cityInitialized && !activeCity) {
      setShowCityPrompt(true);
    } else if (activeCity) {
      setShowCityPrompt(false);
    }
  }, [cityInitialized, activeCity]);

  useEffect(() => {
    startSession();
  }, []);

  // CTO-65: renters are free; Pi match insights are open to everyone.
  const canSeeAIMatch = true;
  useEffect(() => {
    if (canSeeAIMatch && user) {
      getBestMatchToday(user.id).then(result => {
        setBestMatch(result);
        if (result) {
          setHighlightedProfileId(result.profile.id);
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      }).catch(createErrorHandler('RoommatesScreen', 'getBestMatchToday'));
    }
  }, [user?.id]);

  const lastLoadTime = useRef<number>(0);
  const RELOAD_THRESHOLD_MS = 5 * 60 * 1000;

  useEffect(() => {
    loadProfiles();
  }, [activeCity, activeSubArea, matchFilters]);

  const checkRefinementTrigger = async () => {
    if (pendingQuestion) return;

    const alreadyAsked = await getQuestionsAsked();
    const allDone = alreadyAsked.length >= REFINEMENT_QUESTIONS.length;

    const should = await shouldShowRefinementQuestion(
      rightSwipeCount,
      totalSwipeCount,
      user?.profileData?.personalityAnswers ?? {},
      allDone
    );

    if (should) {
      const question = getNextRefinementQuestion(
        alreadyAsked,
        user?.profileData?.personalityAnswers ?? {}
      );
      if (question) {
        setPendingQuestion(question);
        setQuestionInjectedAtIndex(currentIndex + 1);
      }
    }
  };

  const checkMicroQuestionTrigger = async () => {
    if (pendingQuestion || !user) return;
    try {
      const mem = await getAIMemory();
      if (mem.rightSwipes % 25 !== 0 || mem.rightSwipes === 0) return;
      if (mem.lastRefinementTimestamp) {
        const hoursSince = (Date.now() - new Date(mem.lastRefinementTimestamp).getTime()) / (1000 * 60 * 60);
        if (hoursSince < 3) return;
      }
      const nextQ = getNextMicroQuestion(user);
      if (!nextQ) return;
      const asRefinement: RefinementQuestion = {
        id: nextQ.id,
        aiMessage: nextQ.question,
        followUpMessage: 'Thanks for sharing! This helps us refine your matches.',
        options: nextQ.options.map(opt => ({ value: opt.value, label: opt.label, icon: opt.icon })),
        profileField: nextQ.category,
      };
      setPendingQuestion(asRefinement);
      setQuestionInjectedAtIndex(currentIndex + 1);
    } catch {}
  };

  const handleQuestionAnswer = async (questionId: string, value: string) => {
    await markQuestionAsked(questionId);
    await saveRefinementAnswer(user!.id, questionId, value);
    setPendingQuestion(null);
    setQuestionInjectedAtIndex(null);
  };

  const handleQuestionSkip = () => {
    setPendingQuestion(null);
    setQuestionInjectedAtIndex(null);
  };

  useFocusEffect(
    React.useCallback(() => {
      const now = Date.now();
      const shouldReload = now - lastLoadTime.current > RELOAD_THRESHOLD_MS;

      if (shouldReload) {
        console.log('[RoommatesScreen] Screen focused, reloading profiles (threshold met)');
        loadProfiles();
        lastLoadTime.current = now;
      }

      getDailySwipeCount().then(count => setDailySwipesUsed(count)).catch(createErrorHandler('RoommatesScreen', 'getDailySwipeCount'));

      if (user) {
        (async () => {
          try {
            const supabaseGroups = await withTimeout(getMyGroupsFromSupabase(user.id, 'roommate'), 5000, 'getMyGroups');
            if (supabaseGroups && supabaseGroups.length > 0) {
              // group-invites-1215: a group I run (admin) that has room, most recently active first (getMyGroups sorts).
              // The old code read g.group_members (always empty) and the creator, not the current admin.
              const { addable } = groupActionsFor(supabaseGroups as any, user.id, '');
              const g: any = addable[0];
              setUserOpenGroup(g ? ({ id: g.id, name: g.name, members: (g.members || []).map((m: any) => m.user_id), maxMembers: g.max_members || 4, createdBy: g.created_by } as any) : null);
              return;
            }
          } catch {}
          try {
            const groups = await StorageService.getGroups();
            const openGroup = groups.find(g =>
              g.createdBy === user.id &&
              g.members.includes(user.id) &&
              g.members.length < g.maxMembers
            );
            setUserOpenGroup(openGroup || null);
          } catch {}
        })();
      }
      return () => {
        dispatchInsightTrigger('swipe_session_end');
      };
    }, [activeCity, user])
  );

  // Quick match pop-up answer saved: refetch and re-rank the deck with the new answer right away.
  const loadProfilesRef = React.useRef<() => Promise<void>>(async () => {});
  React.useEffect(() => subscribeQuickMatchAnswerSaved(() => { void loadProfilesRef.current(); }), []);

  const loadProfiles = async () => {
    try {
      setIsLoading(true);
    loadProfilesRef.current = loadProfiles;
      lastLoadTime.current = Date.now();

      let allProfiles: RoommateProfile[] = [];
      let allUsers: any[] = [];
      let history = new Set<string>();
      let usedSupabase = false;

      try {
        const supabaseFilters: any = {};
        if (matchFilters.budgetMin > 0 || matchFilters.budgetMax < 10000) {
          supabaseFilters.budgetMin = matchFilters.budgetMin;
          supabaseFilters.budgetMax = matchFilters.budgetMax;
        }
        if (matchFilters.roomTypes && matchFilters.roomTypes.length > 0) {
          supabaseFilters.roomType = matchFilters.roomTypes[0];
        }
        if (matchFilters.minCompatibility && matchFilters.minCompatibility > 0) {
          supabaseFilters.minCompatibility = matchFilters.minCompatibility;
        }
        const deckProfiles = await withTimeout(getSwipeDeck(user!.id, activeCity || undefined, supabaseFilters, 'normal', { autoLoop: true }), 5000, 'getSwipeDeck');
        if (deckProfiles && deckProfiles.length > 0) {
          allProfiles = deckProfiles.map((p: any) => ({
            id: p.id,
            name: displayNameOf(p, '') || p.name || 'Unknown',
            age: p.age || p.profile?.age || 0,
            gender: p.gender || p.profile?.gender,
            occupation: '',
            bio: p.bio || p.profile?.bio || '',
            budget: p.profile?.budget_max || p.profile?.budget || 0,
            photos: p.avatar_url ? [p.avatar_url] : p.profile?.photos || [],
            preferences: p.profile?.preferences || { location: '', moveInDate: '', bedrooms: 1 },
            lifestyle: p.profile?.lifestyle || { cleanliness: 3, socialLevel: 3, workSchedule: 'regular', pets: false, smoking: false },
            // The deck item carries its own score (getSwipeDeck: p.compatibility / p._match). It was read from p.profile.compatibility, which
            // never exists, so every card fell through to calculateCompatibility on placeholder lifestyle defaults (a blank profile showed 88%,
            // a near-identical one 79%) and the deck was re-sorted by that number.
            compatibility: p.compatibility ?? p._match?.score,
            matchConfidence: typeof p._match?.confidence === 'number' ? p._match.confidence : undefined,
            _deckRow: p,
            // Opt-in only (ageZodiac.ts): a sign the renter picked AND chose to show; never the legacy derived column.
            zodiacSign: p.profile?.zodiac_show_opt_in && p.profile?.zodiac_sign_selected ? String(p.profile.zodiac_sign_selected) : undefined,
            whatIDo: whatIDoLine(p),
            genderLabel: genderDisplayLabel(p.gender),
            // Host who opted into roommate matching (draft 191): "Also hosting" tag on the card.
            alsoHosting: p.also_hosting === true,
            moveInDate: p.profile?.move_in_date,
            verified: p.profile?.verified || false,
            instagram_verified: p.profile?.instagram_verified || false,
            instagram_handle: p.profile?.instagram_handle || undefined,
            preferred_neighborhoods: p.profile?.preferred_neighborhoods || [],
            ideal_roommate_text: p.profile?.ideal_roommate_text || undefined,
            profileData: {
              interests: Array.isArray(p.profile?.interests) ? p.profile.interests : [],
              profileNote: p.profile?.profile_note || undefined,
            },
          })) as RoommateProfile[];
          usedSupabase = true;
          console.log('[RoommatesScreen] Loaded profiles from Supabase:', allProfiles.length);
        }
      } catch (supabaseError) {
        console.log('[RoommatesScreen] Supabase getSwipeDeck failed, falling back to StorageService:', supabaseError);
      }

      if (!usedSupabase) {
        allProfiles = await StorageService.getRoommateProfiles();
        allUsers = await StorageService.getUsers();
        history = await StorageService.getSwipeHistory();
        setSwipedIds(history);

        const userMap = new Map(allUsers.map(u => [u.id, u]));
        setProfileUsers(userMap);

        const blockedIds = new Set(user?.blockedUsers || []);
        const filterCity = activeCity;
        const filterSubArea = activeSubArea;
        const subAreaNeighborhoods = filterCity && filterSubArea
          ? require('../../utils/locationData').getNeighborhoodsBySubArea(filterCity, filterSubArea) as string[]
          : [];
        const unseen = allProfiles.filter(p => {
          if (history.has(p.id) || p.id === user?.id || blockedIds.has(p.id)) return false;
          if (filterCity) {
            const profileUser = userMap.get(p.id);
            const profileUserCity = profileUser?.profileData?.city;
            if (profileUserCity && !recordInBrowseCity(profileUserCity, filterCity)) return false;
            if (!profileUserCity && p.preferences?.location) {
              const profileCity = getCityFromNeighborhood(p.preferences.location);
              if (profileCity && profileCity !== filterCity) return false;
            }
            if (filterSubArea && subAreaNeighborhoods.length > 0) {
              const profileNeighborhood = profileUser?.profileData?.neighborhood || p.preferences?.location || '';
              if (profileNeighborhood && !subAreaNeighborhoods.some((n: string) =>
                profileNeighborhood.toLowerCase().includes(n.toLowerCase())
              )) return false;
            }
          }
          return true;
        });
        allProfiles = unseen;
      }
      
      const profilesWithCompatibility = allProfiles.map(profile => {
        const compatibility = profile.compatibility ?? (user ? calculateCompatibility(user, profile) : 50);
        return {
          ...profile,
          compatibility,
        };
      });
      
      setUnfilteredCount(profilesWithCompatibility.length);
      setUnfilteredProfiles(profilesWithCompatibility);

      let filteredProfiles = applyFiltersToProfiles(profilesWithCompatibility, matchFilters);
      if (user?.id && filteredProfiles.length > 0) {
        const gRes = await filterRoommateCandidateIds(filteredProfiles.map((p: any) => p.id), { viewerPref: genderPref });
        if (gRes.ok) filteredProfiles = filteredProfiles.filter((p: any) => gRes.allowed.has(p.id));
      }
      // Elite "verified" filter: server-trusted phone/ID status only (services/verificationBadgeService).
      if (matchFilters.verifiedOnly && verifiedFilterAllowedForRenter()) {
        const vstat = await fetchVerificationStatuses(filteredProfiles.map((p: any) => p.id));
        filteredProfiles = filteredProfiles.filter((p: any) => isVerifiedStatus(vstat[p.id]));
      }

      const userMap = profileUsers.size > 0 ? profileUsers : new Map(allUsers.map((u: any) => [u.id, u]));
      // CTO-66: live profile boosts from the server (is_active AND expires_at > now()).
      const liveProfileBoostEnds = usedSupabase ? await fetchLiveProfileBoostExpiries().catch(() => new Map<string, string>()) : new Map<string, string>();
      const liveProfileBoostIds = new Set<string>(liveProfileBoostEnds.keys());

      const byCompatibility = (a: typeof filteredProfiles[0], b: typeof filteredProfiles[0]) =>
        (b.compatibility || 0) - (a.compatibility || 0);

      const isBoostedProfile = (p: typeof filteredProfiles[0]) => {
        if (liveProfileBoostIds.has(String(p.id)) || (p as any).profileBoostLive === true) return true;
        const u = userMap.get(p.id);
        return !!(u?.boostData?.isBoosted && u?.boostData?.boostExpiresAt && !isBoostExpired(String(u.boostData.boostExpiresAt)));
      };

      const boosted = filteredProfiles.filter(isBoostedProfile).sort(byCompatibility);
      const normal = filteredProfiles.filter(p => !isBoostedProfile(p)).sort(byCompatibility);

      const topSlots = Math.ceil(filteredProfiles.length * 0.2);
      const boostedForTop = boosted.slice(0, topSlots);
      const boostedRemainder = boosted.slice(topSlots);

      // Pi-controlled deck ordering: practical move-in + budget guardrails with small-pool widening, 2:1 pacing, and opt-in Pi skip-pattern refinement.
      const piOptIn = (user as any)?.piChatLearningOptIn === true;
      const piSignals = piOptIn && user?.id ? await loadPiSkipSignals(user.id, true) : [];
      const viewerDb = (user as any)?.profileData?.dealbreakers;
      const rawOrdered = usedSupabase ? filteredProfiles : [...boostedForTop, ...boostedRemainder, ...normal];
      const sortedProfiles = piOrderSwipeDeck(
        rawOrdered.map((p: any, idx: number) => ({ ...p, deckRank: idx, match: typeof p.compatibility === 'number' ? p.compatibility : undefined })),
        {
          viewer: {
            budget: (user as any)?.profileData?.budget ?? (user as any)?.profileData?.budget_max ?? (user as any)?.budget_max ?? null,
            moveInDate: (user as any)?.profileData?.preferences?.moveInDate ?? null,
            budgetFlex: qmHabitFromTags(viewerDb, 'budgetFlex') ?? null,
            moveInFlex: qmHabitFromTags(viewerDb, 'moveInFlex') ?? null,
            piChatLearningOptIn: piOptIn,
          },
          skipSignals: piSignals,
          sessionSeed: `native-rm-${user?.id ?? 'anon'}`,
        },
      );
      
      sortedProfiles.forEach(p => validateProfileDataConsistency(p));
      // CTO-66: boost placement runs AFTER the filters and the Pi ordering, capped at ~1 in 3 slots.
      const placedProfiles = placeBoostedFairly(sortedProfiles, isBoostedProfile, user?.id ?? '')
        .map((p: any) => ({ ...p, profileBoostLive: isBoostedProfile(p), profileBoostEndsAt: liveProfileBoostEnds.get(String(p.id)) ?? p.profileBoostEndsAt ?? null }));
      // CTO-230: when the unseen deck was empty, getSwipeDeck looped back to people passed on earlier.
      // Show that restart in a random order; a refetch during the same restart keeps the stored order.
      const loadedMeta = usedSupabase ? getLastDeckMeta() : null;
      if (loadedMeta?.looped && placedProfiles.length > 0) {
        if (nativeRestartOrderRef.current) {
          setProfiles(applyRestartOrder(placedProfiles, nativeRestartOrderRef.current));
        } else {
          setProfiles(nativeRestartRestart(placedProfiles as { id: string }[], null) as typeof placedProfiles);
        }
      } else {
        nativeRestartOrderRef.current = null;
        setProfiles(placedProfiles);
      }
      if (usedSupabase) {
        // "Best match today" used to read match_scores, a table nothing fills (2 rows ever), so the card never appeared.
        const best = bestMatchFromDeck(sortedProfiles.map((p: any) => p._deckRow).filter(Boolean));
        if (best) {
          setBestMatch((prev) => prev ?? best);
          setHighlightedProfileId((prev) => prev ?? best.profile.id);
        }
      }
      setCurrentIndex(0);
      prefetchNextImages(sortedProfiles, 0);
    } catch (error) {
      console.error('Error loading profiles:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isLoading && profiles.length > 0 && roommatesTour.shouldShowTour) {
      roommatesTour.startTour();
    }
  }, [isLoading, profiles.length, roommatesTour.shouldShowTour]);

  const prefetchNextImages = useCallback((profileList: RoommateProfile[], fromIndex: number) => {
    const nextProfiles = profileList.slice(fromIndex, fromIndex + 3);
    nextProfiles.forEach(profile => {
      const photos = Array.isArray(profile.photos) ? profile.photos : profile.photos ? [profile.photos] : [];
      (photos as string[]).slice(0, 2).forEach((uri: string) => {
        if (uri && uri.startsWith('http')) {
          Image.prefetch(uri).catch(createErrorHandler('RoommatesScreen', 'prefetch'));
        }
      });
    });
  }, []);

  const resetSwipeHistory = async () => {
    await StorageService.clearSwipeHistory();
    await loadProfiles();
  };

  const compatibilityMap = useMemo(() => {
    if (!user) return new Map<string, number>();
    const map = new Map<string, number>();
    profiles.forEach(profile => {
      const score = profile.compatibility ?? calculateCompatibility(user, profile);
      map.set(profile.id, score);
    });
    return map;
  }, [profiles, user?.id]);

  // Group Detail tap-through: open one roommate's full profile, even when they are not in today's deck.
  const linkedRoute = useRoute<any>();
  const viewUserId: string | undefined = linkedRoute?.params?.viewUserId;
  useEffect(() => {
    if (!viewUserId || isLoading || !user?.id) return;
    let live = true;
    (async () => {
      const idx = profiles.findIndex((p) => p.id === viewUserId);
      if (idx >= 0) {
        setCurrentIndex(idx);
      } else {
        const [row, me] = await Promise.all([getLinkedProfile(viewUserId).catch(() => null), getLinkedProfile(user.id).catch(() => null)]);
        if (!live) return;
        if (!row?.user) { (navigation as any).setParams({ viewUserId: undefined }); return; }
        const p: any = row.profile || {};
        const base: any = buildLinkedProfile(row.user, p);
        let compatibility: number | undefined;
        try { if (me?.user) compatibility = Math.round(Number(scoreLinked(buildLinkedViewer(me.user, me.profile), base)?.score) || 0); } catch { /* no score */ }
        const linked: any = {
          ...base,
          age: base.age || 0,
          occupation: '',
          bio: base.bio || '',
          budget: base.budget || 0,
          photos: row.user.avatar_url ? [row.user.avatar_url] : (Array.isArray(p.photos) ? p.photos : []),
          preferences: { location: '', moveInDate: '', bedrooms: 1, ...base.preferences },
          compatibility,
          zodiacSign: p.zodiac_show_opt_in && p.zodiac_sign_selected ? String(p.zodiac_sign_selected) : undefined,
          whatIDo: whatIDoLine(row.user),
          genderLabel: genderDisplayLabel(row.user.gender),
          moveInDate: p.move_in_date,
          verified: false,
          profileData: { interests: Array.isArray(p.interests) ? p.interests : [], profileNote: p.profile_note || undefined },
        };
        setProfiles((prev) => [linked, ...prev.filter((x) => x.id !== viewUserId)]);
        setCurrentIndex(0);
      }
      setCurrentPhotoIndex(0);
      setShowProfileDetail(true);
      (navigation as any).setParams({ viewUserId: undefined });
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewUserId, isLoading, user?.id]);

  const currentProfile = profiles[currentIndex];
  // CTO-66: record a profile-card view (server dedupes to once per viewer per person per ET day) so boost stats are real.
  const currentProfileId = currentProfile?.id;
  useEffect(() => {
    if (user?.id && currentProfileId && currentProfileId !== user.id) {
      recordProfileCardView(String(currentProfileId)).catch(() => {});
    }
  }, [user?.id, currentProfileId]);
  const nextProfile = profiles[currentIndex + 1];
  const currentProfileUser = currentProfile ? profileUsers.get(currentProfile.id) : null;
  
  const isBoostActive = currentProfileUser?.boostData?.isBoosted && currentProfileUser?.boostData?.boostExpiresAt
    ? !isBoostExpired(String(currentProfileUser.boostData.boostExpiresAt))
    : false;
  const isBoosted = isBoostActive || (currentProfile as any)?.profileBoostLive === true;
  const subscriptionPlan = currentProfileUser?.subscription?.plan || 'basic';
  
  const canSeeOnlineStatus = () => {
    const userPlan = user?.subscription?.plan || 'basic';
    const userStatus = user?.subscription?.status || 'active';
    const canSee = (userPlan === 'plus' || userPlan === 'elite') && userStatus === 'active';
    console.log('[RoommatesScreen] Online status check:', { userPlan, userStatus, canSee });
    return canSee;
  };
  
  const isProfileOnline = currentProfile
    ? (() => {
        const lastActive = currentProfileUser?.last_active_at || currentProfile?.lastActiveAt;
        if (!lastActive) return false;
        const minutesAgo = (Date.now() - new Date(lastActive).getTime()) / 60000;
        return minutesAgo < 30;
      })()
    : false;

  useEffect(() => {
    const loadListings = async () => {
      try {
        if (isSupabaseConfigured) {
          const { data } = await withTimeout(
            supabase.from('listings').select('*').eq('is_active', true),
            5000, 'listings'
          );
          if (data) {
            setAllListingsCache(data.map((l: any) => mapListingToProperty(l)));
          }
        } else {
          const props = await StorageService.getProperties();
          setAllListingsCache(props.filter((p: Property) => p.available));
        }
      } catch (err) {
        console.warn('Failed to load listings for pair suggestions:', err);
      }
    };
    loadListings();
  }, []);

  useEffect(() => {
    if (!user || !currentProfile || allListingsCache.length === 0) {
      setSuggestedListingForPair(null);
      return;
    }

    const myNeighborhoods: string[] = user.preferred_neighborhoods || [];
    const myBudget = user.profileData?.budget || user.budget || 1500;
    const myTrains: string[] = user.profileData?.preferredTrains || user.required_train_lines || [];

    const theirNeighborhoods: string[] = currentProfile.preferred_neighborhoods || [];
    const theirBudget = currentProfile.budget || 1500;
    const theirTrains: string[] = (currentProfile as any).requiredTrainLines || [];

    const allPreferredNeighborhoods = [...new Set([...myNeighborhoods, ...theirNeighborhoods])];
    const sharedNeighborhoods = myNeighborhoods.filter(n => theirNeighborhoods.includes(n));

    const combinedMaxBudget = myBudget + theirBudget;

    const candidates = allListingsCache
      .filter(l => {
        if (!l.price || l.price > combinedMaxBudget) return false;
        if (l.bedrooms && l.bedrooms < 2) return false;
        const listingNeighborhood = l.neighborhood || '';
        const isInPreferred = allPreferredNeighborhoods.includes(listingNeighborhood);
        const listingTrains = NEIGHBORHOOD_TRAINS[listingNeighborhood] || [];
        const allWantedTrains = [...new Set([...myTrains, ...theirTrains])];
        const hasTransitOverlap = allWantedTrains.length === 0 ||
          allWantedTrains.some(t => listingTrains.includes(t));
        return isInPreferred || hasTransitOverlap;
      })
      .map(l => ({
        listing: l,
        perPersonRent: Math.round((l.price || 0) / 2),
        sharedNeighborhoods: sharedNeighborhoods.filter(n =>
          n === l.neighborhood || NEIGHBORHOOD_TRAINS[n]?.some(t =>
            NEIGHBORHOOD_TRAINS[l.neighborhood || '']?.includes(t)
          )
        ),
        isBoosted: !!(l.listingBoost?.isActive && new Date(l.listingBoost.expiresAt) > new Date()),
      }));

    if (candidates.length === 0) {
      setSuggestedListingForPair(null);
      return;
    }

    const boosted = candidates.filter(c => c.isBoosted);
    const regular = candidates.filter(c => !c.isBoosted);

    const rotatedBoosted = boosted.length > 0 && user
      ? applyBoostRotation(boosted, [], user.id)
      : boosted;

    const best = rotatedBoosted[0]
      || regular.sort((a, b) => a.perPersonRent - b.perPersonRent)[0]
      || null;

    if (best) {
      setSuggestedListingForPair(best);
      if (best.isBoosted) {
        trackImpression(best.listing.id, 'card_view', {
          boostType: best.listing.listingBoost?.includesTopPicks ? 'extended'
            : best.listing.listingBoost?.includesFeaturedBadge ? 'standard' : 'quick',
          section: 'roommate_card',
        });
      }
    } else {
      setSuggestedListingForPair(null);
    }
  }, [currentIndex, allListingsCache.length]);

  useEffect(() => {
    if (!renterLimits.hasPiDeckReranking || profiles.length === 0) return;
    getCachedDeckRanking(user!.id).then((ranking) => {
      if (!ranking?.adjustments) return;
      const boosted = new Set<string>();
      for (const adj of ranking.adjustments) {
        if (adj.direction === 'up') boosted.add(adj.user_id);
      }
      setPiBoostedIds(boosted);
    }).catch(createErrorHandler('RoommatesScreen', 'getCachedDeckRanking'));
  }, [renterLimits.hasPiDeckReranking, profiles.length]);

  useEffect(() => {
    if (!currentProfile?.id) {
      setPiCardSummary(null);
      setPiCardLoading(false);
      return;
    }
    const profileId = currentProfile.id;
    if (piSummaryCache.current[profileId]) {
      setPiCardSummary(piSummaryCache.current[profileId]);
      setPiCardLoading(false);
      return;
    }
    let stale = false;
    setPiCardSummary(null);
    setPiCardLoading(true);
    getCachedOrGenerateInsight(user!.id, profileId, currentProfile?.compatibility).then((insight) => {
      if (stale) return;
      if (insight?.summary) {
        piSummaryCache.current[profileId] = insight.summary;
        setPiCardSummary(insight.summary);
      }
    }).catch(createErrorHandler('RoommatesScreen', 'finally')).finally(() => { if (!stale) setPiCardLoading(false); });
    return () => { stale = true; };
  }, [currentProfile?.id]);

  const advanceCard = () => {
    swipingOutId.current = null;
    setCurrentPhotoIndex(0);
    setCurrentIndex(prev => {
      const next = prev + 1;
      prefetchNextImages(profiles, next + 1);
      return next;
    });
    translateX.value = 0;
    translateY.value = 0;
    rotation.value = 0;
    cardOpacity.value = 1;
    isAnimatingSwipe.value = false;
  };

  const handleInviteToGroup = async () => {
    if (!userOpenGroup || !user || !matchedProfileData?.profile) return;
    try {
      // group-invites-1215: same server flow as chat / profile (invite_to_group: admin, matched, room, not removed, rate limit).
      await inviteToGroup(userOpenGroup.id, matchedProfileData.profile.id);
      setShowMatch(false);
      setMatchedProfileData(null);
      await showAlert({ title: 'Invite Sent!', message: `${matchedProfileData.profile.name} can join "${userOpenGroup.name}" from your chat.`, variant: 'success' });
    } catch (e: any) {
      await showAlert({ title: 'Could not invite', message: friendlyInviteError(e), variant: 'warning' });
    }
  };

  const handleResendVerification = async () => {
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email: user?.email ?? '' });
      if (!error) {
        await showAlert({ title: 'Sent', message: 'Verification email sent! Check your inbox.' });
      }
    } catch {}
  };

  const handleSwipeAction = async (action: 'like' | 'nope' | 'superlike') => {
    if (!currentProfile || !user || isAnimatingSwipe.value) return;

    const verificationCheck = checkVerificationGate(user, 'swipe');
    if (!verificationCheck.allowed) {
      const resend = await confirm({
        title: 'Email Verification Required',
        message: 'Please verify your email address to start swiping. Check your inbox for the verification link.',
        confirmText: 'Resend Email',
        cancelText: 'OK',
      });
      if (resend) {
        handleResendVerification();
      }
      return;
    }

    if (!gateStatus.canSwipe) {
      setGateModal({ visible: true, feature: 'Swiping', requiredTier: 'silver' });
      return;
    }
    recordQuickMatchSwipe();

    if (action === 'superlike' && !gateStatus.canSuperLike) {
      setGateModal({ visible: true, feature: 'Super messages', requiredTier: 'gold' });
      return;
    }

    // CTO-65: renters are free, so there is no daily swipe cap or upgrade prompt in the middle of the deck.

    if (action === 'superlike') {
      const superLikeCheck = canSuperLike();
      if (!superLikeCheck.canSuperLike) {
        showAlert({ title: 'Super message', message: "Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99." });
        return;
      }
      await useSuperLike();
    }

    isAnimatingSwipe.value = true;
    swipingOutId.current = currentProfile.id;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    
    setLastSwipedProfile({ profile: currentProfile, action });
    nativeLastSwipedRef.current = currentProfile.id;
    if (action === 'nope') {
      setNativePassedIds((prev) => { const next = new Set(prev); next.add(currentProfile.id); return next; });
    } else {
      setNativeLikedIds((prev) => { const next = new Set(prev); next.add(currentProfile.id); return next; });
      setNativePassedIds((prev) => { if (!prev.has(currentProfile.id)) return prev; const next = new Set(prev); next.delete(currentProfile.id); return next; });
    }
    
    const direction = action === 'like' ? 1 : action === 'nope' ? -1 : 0;
    const toX = direction * SCREEN_WIDTH * 1.5;
    const toY = action === 'superlike' ? -SCREEN_HEIGHT : 0;
    const exitDuration = 200;

    translateX.value = withTiming(toX, { duration: exitDuration });
    translateY.value = withTiming(toY, { duration: exitDuration });
    rotation.value = withTiming(direction * 15, { duration: exitDuration });
    cardOpacity.value = withTiming(0, { duration: exitDuration }, () => {
      runOnJS(advanceCard)();
    });

    processSwipeAsync(action, currentProfile.id, user.id);
  };

  const handleUndo = async () => {
    // Paid renter plans: undo on the last swipe is an Elite feature while the switch is ON.
    if (renterAccess.eliteLocked('undo_last_swipe')) { requestRenterPaywall('undo_last_swipe'); return; }
    const rewindCheck = canRewind();
    
    if (!rewindCheck.canRewind) {
      showAlert({ title: 'Undo', message: rewindCheck.message || "You've used today's undos. You get more tomorrow." });
      return;
    }
    
    if (!lastSwipedProfile) return;
    
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    
    // The server decides. A refusal leaves everything as it was (no local undo, no rewind spent, card stays).
    const outcome = await runUndo({
      serverUndo: () => undoLastAction(user!.id),
      consumeRewind: () => useRewind(),
      decrementSwipeCount: async () => {
        if (renterLimits.dailySwipes !== -1) {
          const newCount = await decrementDailySwipeCount();
          setDailySwipesUsed(newCount);
        }
      },
      stepBack: () => {
        setCurrentIndex(prev => prev - 1);
        setLastSwipedProfile(null);
        const undoneId = lastSwipedProfile.profile.id;
        setNativePassedIds((prev) => { if (!prev.has(undoneId)) return prev; const next = new Set(prev); next.delete(undoneId); return next; });
        setNativeLikedIds((prev) => { if (!prev.has(undoneId)) return prev; const next = new Set(prev); next.delete(undoneId); return next; });
      },
    });
    if (!outcome.ok) {
      await showAlert({ title: 'Undo not available', message: outcome.message, variant: 'warning' });
    }
  };

  const processSwipeAsync = async (action: 'like' | 'nope' | 'superlike', profileId: string, userId: string) => {
    try {
      let supabaseResult: any = null;
      let usedSupabase = false;
      // The % the card showed, stored on the like/pass by record_swipe (draft 131); null when the card had no score.
      const swipedCard = profiles.find((p) => p.id === profileId) as any;
      const shownScore = swipedCard?.compatibility;
      if ((user as any)?.piChatLearningOptIn === true && user?.id && swipedCard) {
        void persistPiSwipeSignal(user.id, swipedCard, action === 'nope' ? 'pass' : 'like', true);
      }
      const storeScore = typeof shownScore === 'number' ? shownScore : null;

      try {
        if (action === 'like' || action === 'superlike') {
          supabaseResult = await sendLike(user!.id, profileId, undefined, undefined, undefined, storeScore);
          usedSupabase = true;
          console.log('[RoommatesScreen] Sent like via Supabase');
        } else {
          await sendPass(user!.id, profileId, undefined, undefined, undefined, storeScore);
          usedSupabase = true;
          console.log('[RoommatesScreen] Sent pass via Supabase');
        }
      } catch (supabaseError) {
        console.log('[RoommatesScreen] Supabase swipe failed, falling back to StorageService:', supabaseError);
      }

      if (!usedSupabase) {
        await StorageService.addToSwipeHistory(profileId);
      }
      
      if (action === 'like' || action === 'superlike') {
        const isSuperLike = action === 'superlike';

        if (!usedSupabase) {
          await StorageService.addLike(userId, profileId, isSuperLike);
        }
        
        if (isSuperLike) {
          await StorageService.addNotification({
            id: `notification_superlike_${Date.now()}_${Math.random()}`,
            userId: profileId,
            type: 'super_like',
            title: 'Super message!',
            body: `${user?.name || 'Someone'} sent you a Super message!`,
            isRead: false,
            createdAt: new Date().toISOString(),
            data: {
              fromUserId: userId,
              fromUserName: user?.name,
              fromUserPhoto: user?.profilePicture,
            },
          });
          
          await StorageService.addSuperLike(profileId, userId, user?.name, user?.profilePicture);
        }

        let supabaseMatch: any = null;
        if (usedSupabase && supabaseResult?.matchPromise) {
          supabaseMatch = await supabaseResult.matchPromise;
        }
        // CTO-65: only a real server match opens a chat (no local match_<time> ids).
        const hasMatch = usedSupabase ? !!supabaseMatch : false;
        
        if (hasMatch) {

          const matchedProfile = profiles.find(p => p.id === profileId);
          if (matchedProfile) {
            setMatchedProfileData({
              profile: matchedProfile,
              compatibility: matchedProfile.compatibility ?? 50,
            });
          }

          const matchedName = matchedProfile?.name || 'Someone';
          const matchId = supabaseMatch?.id;

          await StorageService.addNotification({
            id: `notification_match_${Date.now()}_${Math.random()}`,
            userId: userId,
            type: 'match',
            title: 'New Match!',
            body: `You and ${matchedName} are a match! Start a conversation.`,
            isRead: false,
            createdAt: new Date().toISOString(),
            data: {
              matchId,
              fromUserId: profileId,
              fromUserName: matchedName,
              fromUserPhoto: matchedProfile?.photos?.[0],
            },
          });

          await StorageService.addNotification({
            id: `notification_match_${Date.now()}_${Math.random()}_other`,
            userId: profileId,
            type: 'match',
            title: 'New Match!',
            body: `You and ${user?.name || 'Someone'} are a match! Start a conversation.`,
            isRead: false,
            createdAt: new Date().toISOString(),
            data: {
              matchId,
              fromUserId: userId,
              fromUserName: user?.name,
              fromUserPhoto: user?.profilePicture,
            },
          });

          setShowMatch(true);
          await refreshUnreadCount();
        }
      }
      trackSwipe();
      setTotalSwipeCount(prev => prev + 1);
      const isRight = action === 'like' || action === 'superlike';
      if (isRight) {
        setRightSwipeCount(prev => prev + 1);
      }
      const matchedProfile = profiles.find(p => p.id === profileId);
      const score = matchedProfile?.compatibility;
      recordSwipe(isRight, score).catch(createErrorHandler('RoommatesScreen', 'recordSwipe'));
      if (isRight) {
        checkMicroQuestionTrigger().catch(createErrorHandler('RoommatesScreen', 'checkMicroQuestionTrigger'));
      }
      checkRefinementTrigger();
    } catch (error) {
      console.error('[RoommatesScreen] Error processing swipe:', error);
    }
  };

  const superInterestBtnStyle = useAnimatedStyle(() => ({
    transform: [{ scale: superInterestScale.value }],
  }));

  const handleSuperInterest = async () => {
    if (!currentProfile || !user) return;
    if (monFlags.superMessageEnabled) {
      setSuperComposerOpen(true);
      return;
    }
    const check = canSendSuperInterest();
    if (!check.canSend) {
      showAlert({ title: 'Super message', message: "Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99." });
      return;
    }
    // Server-side send (draft 75): spends the free weekly / monthly or a paid credit and inserts the card.
    // A DB trigger (draft 76) creates the recipient's notification.
    // The % the card showed (same as likes/passes), stored on the Super message card (draft 136).
    const shownSuperScore = (currentProfile as any)?.compatibility;
    const serverResult = await sendSuperInterestServer(currentProfile.id, typeof shownSuperScore === 'number' ? shownSuperScore : null);
    if (!serverResult.ok) {
      if (serverResult.outOfCredits || /coming soon/i.test(serverResult.message)) showAlert({ title: 'Super message', message: "Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99." });
      else showAlert({ title: 'Super message', message: serverResult.message });
      return;
    }
    if (serverResult.spentFrom === 'already_sent') {
      showAlert({ title: 'Super message', message: 'You already sent this person a Super message.' });
      return;
    }
    refreshSuperInterestBalance?.();
    superInterestScale.value = withSequence(
      withTiming(1.3, { duration: 150 }),
      withTiming(1.0, { duration: 150 })
    );
    setShowSuperInterestFlash(true);
    setSuperInterestGlow(true);
    setShowSuperInterestConfirm(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTimeout(() => setShowSuperInterestFlash(false), 400);
    setTimeout(() => {
      setShowSuperInterestConfirm(false);
      setSuperInterestGlow(false);
    }, 2000);
    // The recipient's notification is created server-side by the interest_cards trigger (draft 76).
    await StorageService.addLike(user.id, currentProfile.id, true);
    await StorageService.addSuperLike(currentProfile.id, user.id, user.name, user.profilePicture);

    // CTO-65: no fake local Super message card, conversation (a local "super conv" id) or match (match_<time>) any more. The server
    // (send_super_interest, draft 75) stores the card; a real match and its chat come from the server when the other person likes back.
    setTimeout(() => handleSwipeAction('like'), 500);
  };

  const pan = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .activeOffsetY([-10, 10])
    .onChange((event) => {
      if (isAnimatingSwipe.value) return;
      translateX.value = event.translationX;
      translateY.value = event.translationY;
      rotation.value = event.translationX / 20;
    })
    .onEnd((event) => {
      if (isAnimatingSwipe.value) return;
      if (Math.abs(event.translationX) > 120) {
        const action = event.translationX > 0 ? 'like' : 'nope';
        runOnJS(handleSwipeAction)(action);
      } else if (event.translationY < -120) {
        runOnJS(handleSwipeAction)('superlike');
      } else {
        translateX.value = withSpring(0, { damping: 20, stiffness: 200 });
        translateY.value = withSpring(0, { damping: 20, stiffness: 200 });
        rotation.value = withSpring(0, { damping: 20, stiffness: 200 });
      }
    });

  const trackProfileView = (viewedId: string, viewerId: string) => {
    StorageService.addProfileView(viewedId, viewerId).catch(createErrorHandler('RoommatesScreen', 'addProfileView'));
  };

  const tap = Gesture.Tap()
    .maxDuration(250)
    .onEnd((_e, success) => {
      if (!success) return;
      runOnJS(setShowProfileDetail)(true);
    });

  const composedGesture = Gesture.Exclusive(pan, tap);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    fetchMyProfileRow().then(({ data }) => {
      if (cancelled || !data) return;
      const pref = (data as any).gender_filter_opt_in === true && (data as any).household_gender_preference ? String((data as any).household_gender_preference) : 'any';
      setGenderPref(pref);
    });
    return () => { cancelled = true; };
  }, [user?.id]);

  const handleGenderPrefChange = useCallback(async (next: string) => {
    setGenderPref(next);
    if (!user?.id) return;
    await supabase.from('profiles').update(withGenderOptIn({ household_gender_preference: next }) as any).eq('user_id', user.id);
  }, [user?.id]);

  const handleApplyFilters = async (newFilters: MatchFilters) => {
    setMatchFilters(newFilters);
    setShowFilterSheet(false);
    await saveFilters(newFilters);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const handleRemoveFilterChip = async (key: string) => {
    const updated = removeFilterChip(matchFilters, key);
    setMatchFilters(updated);
    await saveFilters(updated);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const handleRelaxFilters = async () => {
    setMatchFilters({ ...DEFAULT_FILTERS });
    await saveFilters({ ...DEFAULT_FILTERS });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const activeFilterChips = getActiveFilterChips(matchFilters);

  const handleCityChange = (city: string | null) => {
    setActiveCity(city);
    setCurrentPhotoIndex(0);
    setShowCityPicker(false);
    setShowCityPrompt(false);
  };


  const renderCitySelector = () => (
    <View style={styles.citySelectorRow}>
      <CityPillButton activeCity={activeCity} activeSubArea={activeSubArea} onPress={() => setShowCityPicker(true)} />
      <Pressable
        style={[styles.filterIconButton, getActiveFilterCount(matchFilters) > 0 ? { borderColor: palette.coral } : null]}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setShowFilterSheet(true);
        }}
      >
        <Feather name="sliders" size={18} color={getActiveFilterCount(matchFilters) > 0 ? palette.coral : '#FFFFFF'} />
        {getActiveFilterCount(matchFilters) > 0 ? (
          <View style={styles.filterBadge}>
            <ThemedText style={styles.filterBadgeText}>{getActiveFilterCount(matchFilters)}</ThemedText>
          </View>
        ) : null}
      </Pressable>
    </View>
  );

  const renderBoostModal = () => (
    <Modal visible={showBoostModal} animationType="slide" transparent onRequestClose={() => setShowBoostModal(false)}>
      <Pressable style={[styles.modalOverlay, { justifyContent: 'flex-end', padding: 0 }]} onPress={() => setShowBoostModal(false)}>
        <View style={styles.boostSheet} onStartShouldSetResponder={() => true}>
          <View style={styles.boostSheetHandle} />
          {(() => {
            const plan = user?.subscription?.plan || 'basic';
            const boostCheck = canBoost();
            const duration = getBoostDuration(plan);
            const boostActive = user?.boostData?.isBoosted && user?.boostData?.boostExpiresAt && !isBoostExpired(String(user.boostData.boostExpiresAt));

            const handleBoostConfirm = async (paid?: boolean) => {
              setProcessingBoost(true);
              const selectedOption = RENTER_BOOST_OPTIONS.find(o => o.id === selectedBoostTierId)!;
              const freeDuration = plan === 'elite' ? 24 : plan === 'plus' ? 12 : 6;
              const result = paid
                ? await purchaseBoost(selectedOption.price, selectedOption.durationHours)
                : await activateBoost(freeDuration);
              setProcessingBoost(false);
              if (result.success) {
                setShowBoostModal(false);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              } else {
                showAlert({ title: 'Cannot Boost', message: result.message, variant: 'warning' });
              }
            };

            if (boostActive) {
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
                  <Pressable style={styles.boostSheetDismiss} onPress={() => setShowBoostModal(false)}>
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
                  <Pressable style={styles.boostSheetDismiss} onPress={() => setShowBoostModal(false)}>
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
                  <Pressable style={styles.boostSheetDismiss} onPress={() => setShowBoostModal(false)}>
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
                    <Text style={[styles.boostSheetCtaText, { color: '#000' }]}>{processingBoost ? 'Activating...' : 'Activate Boost'}</Text>
                  </LinearGradient>
                </Pressable>
                <Pressable style={styles.boostSheetDismiss} onPress={() => setShowBoostModal(false)}>
                  <Text style={styles.boostSheetDismissText}>Cancel</Text>
                </Pressable>
              </>
            );
          })()}
        </View>
      </Pressable>
    </Modal>
  );

  const isProfileBoosted = !!(user?.boostData?.isBoosted && user?.boostData?.boostExpiresAt && !isBoostExpired(String(user.boostData.boostExpiresAt)));

  if (showCityPrompt && !activeCity) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
      {deckLoopNote ? (
        <View pointerEvents="none" style={styles.deckLoopNote} testID="native-roommate-deck-loop-note">
          <Text style={styles.deckLoopNoteText}>{DECK_LOOP_NOTE}</Text>
        </View>
      ) : null}
        <AppHeader title="Roommates" role="renter" hideSeparator />
        <View style={styles.emptyState}>
          <Feather name="map-pin" size={64} color="#ff4d4d" />
          <ThemedText style={[Typography.h2, styles.emptyTitle, { color: theme.text }]}>
            Where are you looking?
          </ThemedText>
          <ThemedText style={[Typography.body, { color: theme.textSecondary, textAlign: 'center', marginBottom: Spacing.xl }]}>
            Pick a city to start finding roommates near you
          </ThemedText>
          <Pressable
            style={[styles.resetButton, { backgroundColor: '#ff4d4d' }]}
            onPress={() => setShowCityPicker(true)}
          >
            <Feather name="map-pin" size={20} color="#FFFFFF" />
            <ThemedText style={[Typography.body, { color: theme.text, marginLeft: Spacing.sm, fontWeight: '600' }]}>
              Choose a City
            </ThemedText>
          </Pressable>
        </View>
        <CityPickerModal
          visible={showCityPicker}
          activeCity={activeCity}
          activeSubArea={activeSubArea}
          recentCities={recentCities}
          onCitySelect={handleCityChange}
          onSubAreaSelect={setActiveSubArea}
          onClose={() => setShowCityPicker(false)}
        />
      </View>
    );
  }

  // Auto-loop the native swipe deck (Dec 28 2026) once the renter reaches the end.
  const nativeLoopArmed = useRef(true);
  // CTO-230: stored order of the current restart (null = first pass, best-match ranking). Kept across refocus/refetch
  // and Undo so a pass never reshuffles; a new restart gets a new random order.
  const nativeRestartOrderRef = useRef<string[] | null>(null);
  const nativeLastSwipedRef = useRef<string | null>(null);
  const nativeRestartRestart = (eligible: { id: string }[], previousIds: readonly string[] | null) => {
    const next = shuffleDeckRestart(eligible, { previousIds, lastSwipedId: nativeLastSwipedRef.current });
    nativeRestartOrderRef.current = next.map((c) => c.id);
    return next;
  };
  useEffect(() => {
    if (isLoading) return;
    if (profiles.length === 0) return;
    if (currentIndex < profiles.length) { nativeLoopArmed.current = true; return; }
    if (!nativeLoopArmed.current) return;
    const loop = deckLoopCandidates(profiles, {
      passedIds: nativePassedIds,
      likedIds: nativeLikedIds,
      blockedIds: nativeBlockedIds,
    });
    if (!loop.length) return;
    nativeLoopArmed.current = false;
    // CTO-230: every restart is a new random order.
    setProfiles(nativeRestartRestart(loop, profiles.map((p) => p.id)) as typeof profiles);
    setCurrentIndex(0);
    setCurrentPhotoIndex(0);
    setDeckLoopNote(true);
  }, [isLoading, profiles, currentIndex, nativePassedIds, nativeLikedIds, nativeBlockedIds]);

  useEffect(() => {
    if (!deckLoopNote) return;
    const t = setTimeout(() => setDeckLoopNote(false), 3200);
    return () => clearTimeout(t);
  }, [deckLoopNote]);

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <AppHeader title="Roommates" role="renter" hideSeparator />
        {roommatesEmbedded ? null : renderCitySelector()} {/* CTO-168: no duplicate city row under the D3 Filters strip */}
        <View style={styles.emptyState}>
          <Feather name="loader" size={64} color="rgba(255,255,255,0.35)" />
          <ThemedText style={[Typography.h2, styles.emptyTitle, { color: theme.text }]}>Loading...</ThemedText>
        </View>
        <CityPickerModal
          visible={showCityPicker}
          activeCity={activeCity}
          activeSubArea={activeSubArea}
          recentCities={recentCities}
          onCitySelect={handleCityChange}
          onSubAreaSelect={setActiveSubArea}
          onClose={() => setShowCityPicker(false)}
        />
      </View>
    );
  }

  const lowProfileCount = profiles.length > 0 && profiles.length <= 2 && activeCity;

  if (!currentProfile) {
    return (
      <View style={[styles.container, { backgroundColor: theme.background }]}>
        <AppHeader
          title="Roommates"
          role="renter"
          hideSeparator
          rightActions={
            <>
              <HeaderIconButton
                icon="trending-up"
                onPress={() => {
                  if (user?.boostData?.isBoosted && user?.boostData?.boostExpiresAt && !isBoostExpired(String(user.boostData.boostExpiresAt))) {
                    setBoostTimeLabel(getBoostTimeRemaining(user.boostData.boostExpiresAt));
                  }
                  setShowBoostModal(true);
                }}
                color={isProfileBoosted ? '#111111' : undefined}
                active={isProfileBoosted}
                activeColor="#111111"
              />
              <HeaderIconButton
                icon="bell"
                onPress={() => (navigation as any).navigate('ActivityFeed')}
                badge={unreadFeedCount > 0}
              />
            </>
          }
        />
        {roommatesEmbedded ? null : renderCitySelector()} {/* CTO-168: no duplicate city row under the D3 Filters strip */}
        <AIInsightBanner
          onPress={() => (navigation as any).navigate('AIAssistant')}
          rightSwipeCount={rightSwipeCount}
          totalSwipeCount={totalSwipeCount}
        />
        <View style={styles.emptyState}>
          <Feather name={getActiveFilterCount(matchFilters) > 0 ? 'filter' : 'users'} size={64} color="rgba(255,255,255,0.35)" />
          <ThemedText style={[Typography.h2, styles.emptyTitle, { color: theme.text }]}>
            {getActiveFilterCount(matchFilters) > 0
              ? 'No matches with these filters'
              : activeCity ? `No Profiles in ${activeCity}` : 'No More Profiles'}
          </ThemedText>
          <ThemedText style={[Typography.body, { color: theme.textSecondary, textAlign: 'center', marginBottom: Spacing.xl }]}>
            {getActiveFilterCount(matchFilters) > 0
              ? `${unfilteredCount} roommate${unfilteredCount !== 1 ? 's' : ''} available — try relaxing your filters`
              : activeCity
                ? 'Try browsing All Cities or switch to a different city'
                : "No roommates to show right now"}
          </ThemedText>
          {getActiveFilterCount(matchFilters) > 0 ? (
            <Pressable
              style={[styles.resetButton, { backgroundColor: palette.coral }]}
              onPress={handleRelaxFilters}
            >
              <Feather name="x-circle" size={20} color="#FFFFFF" />
              <ThemedText style={[Typography.body, { color: theme.text, marginLeft: Spacing.sm, fontWeight: '600' }]}>
                Relax Filters
              </ThemedText>
            </Pressable>
          ) : null}
          <Pressable
            style={[styles.resetButton, { backgroundColor: '#ff4d4d', marginTop: getActiveFilterCount(matchFilters) > 0 ? Spacing.sm : 0 }]}
            onPress={resetSwipeHistory}
          >
            <Feather name="refresh-cw" size={20} color="#FFFFFF" />
            <ThemedText style={[Typography.body, { color: theme.text, marginLeft: Spacing.sm, fontWeight: '600' }]}>
              Start Over
            </ThemedText>
          </Pressable>
        </View>
        <CityPickerModal
          visible={showCityPicker}
          activeCity={activeCity}
          activeSubArea={activeSubArea}
          recentCities={recentCities}
          onCitySelect={handleCityChange}
          onSubAreaSelect={setActiveSubArea}
          onClose={() => setShowCityPicker(false)}
        />
        <RoommateFilterSheet
        genderPref={genderPref}
        onGenderPrefChange={handleGenderPrefChange}
        userId={user?.id}
        onSelfGenderSaved={(gender) => applyLocalProfileData({ gender })}
          visible={showFilterSheet}
          onClose={() => setShowFilterSheet(false)}
          onApply={handleApplyFilters}
          currentFilters={matchFilters}
          allProfiles={unfilteredProfiles}
          userPlan="free_renter"
        />
        <PaywallSheet
          visible={showPaywall}
          featureName="AI Match Assistant"
          requiredPlan="plus"
          role="renter"
          onUpgrade={() => { setShowPaywall(false); (navigation as any).navigate('Plans'); }}
          onDismiss={() => setShowPaywall(false)}
        />
        {renderBoostModal()}
        <QuickMatchQuestionPrompt surface="roommates" />
      </View>
    );
  }

  const handleUpgradeToPaid = () => {
    setShowPaywall(false);
    (navigation as any).navigate('Plans');
  };


  

  const handlePurchaseUndoPass = async () => {
    // The app has no in-app checkout for the 24-Hour Pass / message credits: they are not sold in the iOS app. Button disabled and unwired.
    return;
  };

  const handleMessageClick = async () => {
    if (!currentProfile || !user) return;
    const matches = await StorageService.getMatches();
    const hasMatch = matches.some(m =>
      (m.userId1 === user.id && m.userId2 === currentProfile.id) ||
      (m.userId2 === user.id && m.userId1 === currentProfile.id)
    );
    if (hasMatch) {
      handleSendDirectMessage(false);
    } else {
      const coldCheck = await canSendColdMessage();
      if (!coldCheck.canSend) {
        await showAlert({ title: 'Daily limit reached', message: "You've sent today's new-conversation messages. You can send more tomorrow.", variant: 'warning' });
        return;
      }
      handleSendDirectMessage(true);
    }
  };

  const handleSendDirectMessage = async (isCold: boolean) => {
    if (!currentProfile || !user) return;
    
    const conversations = await StorageService.getConversations();
    let existingConversation = conversations.find(c =>
      c.participant.id === currentProfile.id
    );

    let conversationId: string;
    
    if (existingConversation) {
      conversationId = existingConversation.id;
    } else {
      const storedMatches = await StorageService.getMatches();
      const thisMatch = storedMatches.find(m =>
        (m.userId1 === user.id && m.userId2 === currentProfile.id) ||
        (m.userId2 === user.id && m.userId1 === currentProfile.id)
      );

      conversationId = thisMatch
        ? `conv_${thisMatch.id}`
        : `conv-cold-${currentProfile.id}`;

      const compatibility = compatibilityMap.get(currentProfile.id) ?? 50;
      const systemText = isCold
        ? `You sent a direct message request to ${currentProfile.name}.`
        : `You matched with ${currentProfile.name}! Say hello.`;

      const systemMessage = {
        id: `msg-sys-${Date.now()}`,
        senderId: 'system',
        text: systemText,
        content: systemText,
        timestamp: new Date().toISOString(),
        read: true,
      };

      const newConversation: any = {
        id: conversationId,
        participant: {
          id: currentProfile.id,
          name: currentProfile.name,
          photo: currentProfile.photos?.[0] || currentProfile.profilePicture || '',
          online: false,
        },
        lastMessage: isCold ? 'Direct message request sent' : 'You matched! Say hello.',
        lastMessageTime: new Date(),
        timestamp: new Date().toISOString(),
        unreadCount: 0,
        unread: 0,
        messages: [systemMessage],
        matchType: isCold ? 'cold' : 'mutual',
        compatibilityScore: compatibility,
        createdAt: new Date().toISOString(),
      };
      await StorageService.addOrUpdateConversation(newConversation);

      await StorageService.addNotification({
        id: `notif_msg_${Date.now()}`,
        userId: currentProfile.id,
        type: isCold ? 'cold_message' : 'new_match_message',
        title: isCold ? 'New Message Request' : 'New Match!',
        body: `${user.name} wants to chat with you`,
        isRead: false,
        createdAt: new Date().toISOString(),
        data: {
          conversationId,
          fromUserId: user.id,
          fromUserName: user.name,
          fromUserPhoto: user.profilePicture,
        },
      });
    }

    const profileForChat = currentProfile;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    const tabNavigation = (navigation as any).getParent();
    if (tabNavigation) {
      tabNavigation.navigate('Messages', { screen: 'MessagesList' });
      setTimeout(() => {
        tabNavigation.navigate('Messages', {
          screen: 'Chat',
          params: {
            conversationId,
            otherUser: profileForChat,
          },
        });
      }, 50);
    }
  };


  const photosArray = Array.isArray(currentProfile.photos) ? currentProfile.photos : currentProfile.photos ? [currentProfile.photos] : [];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {roommatesEmbedded ? (
        <View testID="native-discover-roommates-chrome">
          <NativeDiscoverFilterStrip
            count={activeFilterChips.length}
            onOpenFilters={() => setShowFilterSheet(true)}
            chips={[]}
          />
        </View>
      ) : (
      <AppHeader
        title="Roommates"
        role="renter"
        hideSeparator
        rightActions={
          <>
            <HeaderIconButton
              icon="trending-up"
              onPress={() => {
                if (user?.boostData?.isBoosted && user?.boostData?.boostExpiresAt && !isBoostExpired(String(user.boostData.boostExpiresAt))) {
                  setBoostTimeLabel(getBoostTimeRemaining(user.boostData.boostExpiresAt));
                }
                setShowBoostModal(true);
              }}
              color={isProfileBoosted ? '#111111' : undefined}
              active={isProfileBoosted}
              activeColor="#111111"
            />
            <HeaderIconButton
              icon="bell"
              onPress={() => (navigation as any).navigate('ActivityFeed')}
              badge={unreadFeedCount > 0}
            />
          </>
        }
      />
      )}

      {roommatesEmbedded ? null : renderCitySelector()} {/* CTO-168: no duplicate city row under the D3 Filters strip */}

      {profileCompletion < 100 && !bannerDismissed ? (
        <Pressable
          style={styles.completionBannerWrap}
          onPress={() => (navigation as any).navigate('Profile', { screen: 'ProfileQuestionnaire' })}
        >
          <View style={styles.completionBannerLeft}>
            <ThemedText style={styles.completionBannerTitle}>
              Complete your profile — {profileCompletion}% done
            </ThemedText>
            <View style={styles.completionBarTrack}>
              <LinearGradient
                colors={['#E8444A', '#B7232A']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[styles.completionBarFill, { width: `${Math.max(profileCompletion, 5)}%` }]}
              />
            </View>
          </View>
          <Pressable
            style={styles.completionDismissBtn}
            hitSlop={8}
            onPress={(e) => {
              e.stopPropagation();
              setBannerDismissed(true);
            }}
          >
            <Feather name="x" size={14} color="rgba(255,255,255,0.35)" />
          </Pressable>
        </Pressable>
      ) : null}

      {/* Paid renter plans: Plus daily swipes left / Elite unlimited (renders nothing while the switch is OFF). */}
      <RenterSwipeCounter compact />

      {activeFilterChips.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterChipsRow}
          contentContainerStyle={styles.filterChipsContent}
        >
          {activeFilterChips.map(chip => (
            <Pressable
              key={chip.key}
              style={styles.filterChipDismissible}
              onPress={() => handleRemoveFilterChip(chip.key)}
            >
              <ThemedText style={styles.filterChipDismissibleText}>{chip.label}</ThemedText>
              <Feather name="x" size={12} color="rgba(255,255,255,0.6)" />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <AIInsightBanner
        onPress={() => (navigation as any).navigate('AIAssistant')}
        rightSwipeCount={rightSwipeCount}
        totalSwipeCount={totalSwipeCount}
      />

      <AIGroupSuggestionCard
        onAccepted={() => {}}
        onDismissed={() => {}}
      />


      {canSeeAIMatch && bestMatch ? (
        <Animated.View entering={FadeInDown.duration(400)} style={styles.bestMatchBanner}>
          <LinearGradient
            colors={[theme.card, theme.border]}
            style={styles.bestMatchCard}
          >
            <View style={styles.bestMatchHeader}>
              <Feather name="zap" size={14} color={palette.coral} />
              <ThemedText style={styles.bestMatchLabel}>YOUR BEST MATCH TODAY</ThemedText>
            </View>
            <View style={styles.bestMatchContent}>
              <Image
                source={{ uri: bestMatch.profile.profile?.photos?.[0] || bestMatch.profile.avatar_url }}
                style={styles.bestMatchAvatar}
              />
              <View style={styles.bestMatchInfo}>
                <ThemedText style={styles.bestMatchName}>
                  {displayNameOf(bestMatch.profile, '')}
                </ThemedText>
                <ThemedText style={styles.bestMatchReason}>{bestMatch.reason}</ThemedText>
              </View>
              <View style={styles.bestMatchScoreWrap}>
                <ThemedText style={styles.bestMatchScoreNum}>{bestMatch.score}%</ThemedText>
                <ThemedText style={styles.bestMatchScoreLabel}>match</ThemedText>
              </View>
            </View>
            <Pressable
              style={styles.findInDeckBtn}
              onPress={() => {
                if (highlightedProfileId) {
                  const idx = profiles.findIndex(p => p.id === highlightedProfileId);
                  if (idx >= 0 && idx !== currentIndex) {
                    setCurrentIndex(idx);
                    setCurrentPhotoIndex(0);
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  } else {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                    showAlert({ title: 'Not in Deck', message: 'This person may not be in your current deck. Try adjusting your filters or city.' });
                  }
                }
              }}
            >
              <ThemedText style={styles.findInDeckText}>Find in deck</ThemedText>
              <Feather name="arrow-right" size={14} color={palette.coral} />
            </Pressable>
          </LinearGradient>
        </Animated.View>
      ) : !canSeeAIMatch ? (
        <Pressable
          onPress={() => setShowPaywall(true)}
          style={styles.lockedBestMatchBanner}
        >
          <Feather name="star" size={16} color="#C62F28" />
          <ThemedText style={styles.lockedBestMatchText}>
            Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.
          </ThemedText>
        </Pressable>
      ) : null}

      {lowProfileCount ? (
        <View style={styles.lowProfileBanner}>
          <Feather name="info" size={14} color="#FFD700" />
          <ThemedText style={styles.lowProfileBannerText}>
            Not many roommates here yet — be the first!
          </ThemedText>
        </View>
      ) : null}


      {(() => {
        // Smart ranking signals in motion: real scorer reasons from the deck row (_match.why), Fair Housing filtered.
        const row: any = (currentProfile as any)?._deckRow;
        const sig = extractSmartMatchSignals(row?._match ? { why: [...(row._match.why?.reasons ?? []), ...(row._match.optInReasons ?? [])] } : null, 'roommate', 2);
        if (!currentProfile) return null;
        return (
          <View style={nativeSwipeStyles.hud} testID="native-roommate-smart-hud">
            <Text style={nativeSwipeStyles.hudRank}>Smart ranked · {Math.min(currentIndex + 1, profiles.length)} of {profiles.length}</Text>
            {sig.length ? (
              <View style={nativeSwipeStyles.hudSignals}>
                {sig.map((t) => (
                  <View key={t} style={nativeSwipeStyles.pill}><Text style={nativeSwipeStyles.pillText} numberOfLines={1}>{t}</Text></View>
                ))}
              </View>
            ) : null}
          </View>
        );
      })()}

      <View style={styles.cardArea}>
        {pendingQuestion && questionInjectedAtIndex === currentIndex ? (
          <View style={[styles.card, { zIndex: 1, justifyContent: 'center' }]}>
          <View style={styles.cardClip}>
            <AIQuestionCard
              question={pendingQuestion}
              onAnswer={handleQuestionAnswer}
              onSkip={handleQuestionSkip}
            />
          </View>
          </View>
        ) : (
        <>
        {nextProfile ? (
          <Animated.View style={[styles.card, { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 0, pointerEvents: 'none' }, nextPeekStyle]} testID="native-roommate-next-peek">
          <View style={styles.cardClip}>
            <Image source={{ uri: (Array.isArray(nextProfile.photos) ? nextProfile.photos : nextProfile.photos ? [nextProfile.photos] : [])[0] }} resizeMode="cover" style={styles.cardImage} />
            <LinearGradient
              colors={['transparent', 'rgba(0,0,0,0.7)', 'rgba(0,0,0,0.95)']}
              locations={[0, 0.4, 1]}
              style={[styles.cardGradient, { pointerEvents: 'none' }]}
            />
            <View style={styles.cardInfo}>
              <ThemedText style={[styles.cardName, { color: '#FFFFFF' }]}>{nameWithAge(nextProfile.name, renterAgeForViewer(user as any, nextProfile as any))}</ThemedText>
            </View>
          </View>
          </Animated.View>
        ) : null}
        <GestureDetector gesture={composedGesture}>
          <Animated.View
            ref={roommatesTour.setRef('swipeCard')}
            collapsable={false}
            style={[
            styles.card,
            animatedCardStyle,
            { zIndex: 1 },
            isBoosted ? styles.cardBoostedGlow : null,
            user?.receivedSuperLikes?.some((sl: { superLikerId: string }) => sl.superLikerId === currentProfile.id) ? styles.cardSuperInterestGlow : null,
            highlightedProfileId && currentProfile.id === highlightedProfileId ? styles.cardHighlightedGlow : null,
          ]}>
          <View style={styles.cardClip}>
            <Image source={{ uri: photosArray[currentPhotoIndex] || photosArray[0] }} resizeMode="cover" style={styles.cardImage} />
            {photosArray.length > 1 ? (
              <View style={styles.photoTapZones} pointerEvents="box-none">
                <Pressable
                  style={styles.photoTapLeft}
                  onPress={() => {
                    if (currentPhotoIndex > 0) {
                      setCurrentPhotoIndex(currentPhotoIndex - 1);
                    }
                  }}
                />
                <Pressable
                  style={styles.photoTapRight}
                  onPress={() => {
                    if (currentPhotoIndex < photosArray.length - 1) {
                      setCurrentPhotoIndex(currentPhotoIndex + 1);
                    }
                  }}
                />
              </View>
            ) : null}

            <Animated.View pointerEvents="none" style={[nativeSwipeStyles.stamp, nativeSwipeStyles.stampRight, connectStampStyle]} testID="native-roommate-stamp-connect">
              <Text style={[nativeSwipeStyles.stampText, { color: '#0F7A3D' }]}>CONNECT</Text>
            </Animated.View>
            <Animated.View pointerEvents="none" style={[nativeSwipeStyles.stamp, nativeSwipeStyles.stampLeft, passStampStyle]} testID="native-roommate-stamp-pass">
              <Text style={[nativeSwipeStyles.stampText, { color: '#4B5563' }]}>PASS</Text>
            </Animated.View>
            <LinearGradient
              colors={['transparent', 'rgba(0,0,0,0.7)', 'rgba(0,0,0,0.95)']}
              locations={[0, 0.4, 1]}
              style={[styles.cardGradient, { pointerEvents: 'none' }]}
            />

            {photosArray.length > 1 ? (
              <View style={styles.photoDots}>
                {photosArray.map((_, idx) => (
                  <View key={`dot-${idx}`} style={[styles.photoDotBar, idx === currentPhotoIndex ? styles.photoDotBarActive : null]} />
                ))}
              </View>
            ) : null}

            {(() => {
              // Match % on the front of the native swipe card (Dec 28 2026), color-coded; "New" when confidence < 0.3.
              const score = Math.round(Number(currentProfile.compatibility ?? 50));
              const conf = (currentProfile as any).matchConfidence;
              const known = typeof conf === 'number' ? conf >= 0.3 : true;
              const tone = !known
                ? { bg: '#FFF0EE', fg: '#C62F28' }
                : score >= 80 ? { bg: '#3ECF8E', fg: '#111111' }
                : score >= 65 ? { bg: '#FFB000', fg: '#111111' }
                : score >= 50 ? { bg: '#FB923C', fg: '#111111' }
                : { bg: '#e74c3c', fg: '#FFFFFF' };
              return (
                <View style={[styles.cardMatchPill, { backgroundColor: tone.bg }]} pointerEvents="none" testID="native-roommate-match">
                  {known ? <Feather name="heart" size={13} color={tone.fg} /> : null}
                  <ThemedText style={[styles.cardMatchPillText, { color: tone.fg }]} accessibilityLabel={known ? undefined : 'Not enough profile answers to score yet'}>
                    {known ? score + '% Match' : 'New'}
                  </ThemedText>
                </View>
              );
            })()}

            {photosArray.length > 1 ? (
              <View style={styles.photoCountPill} pointerEvents="none" testID="native-roommate-photo-count">
                <Text style={styles.photoCountPillText}>{Math.min(currentPhotoIndex, photosArray.length - 1) + 1}/{photosArray.length}</Text>
              </View>
            ) : null}

            {user?.receivedSuperLikes?.some((sl: { superLikerId: string }) => sl.superLikerId === currentProfile.id) ? (
              <View style={styles.superInterestCardBadge}>
                <LinearGradient colors={['#4A90E2', '#1a5fc4']} style={{ width: 28, height: 28, borderRadius: 14, justifyContent: 'center', alignItems: 'center' }}>
                  <Feather name="star" size={14} color="#fff" />
                </LinearGradient>
              </View>
            ) : null}

            {isBoosted ? (
              <View style={{ position: 'absolute', top: 48, left: 12, zIndex: 10 }} pointerEvents="none">
                <BoostedBadge msLeft={boostMsLeft((currentProfile as any)?.profileBoostEndsAt ?? (isBoostActive ? String(currentProfileUser?.boostData?.boostExpiresAt) : null))} />
              </View>
            ) : null}

            <View style={styles.cardInfo}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
                <ThemedText style={[styles.cardName, { color: '#FFFFFF' }]} numberOfLines={1}>
                  {nameWithAge(currentProfile.name, renterAgeForViewer(user as any, currentProfile as any))}
                </ThemedText>
                <PlanBadge plan={subscriptionPlan} size={16} />
                <VerificationBadgesFor userId={currentProfile.id} compact tone="dark" />
                {getVerificationLevel(currentProfile.verification) >= 2 ? (
                  <View style={styles.verifiedCheckCard}>
                    <Feather name="check-circle" size={16} color="#15803D" />
                  </View>
                ) : null}
                {(currentProfile as any).references?.length > 0 ? (
                  <View style={styles.refBadgeCard}>
                    <Feather name="star" size={12} color="#FFD700" />
                    <ThemedText style={styles.refBadgeText}>{(currentProfile as any).references.length}</ThemedText>
                  </View>
                ) : null}
                {false && (currentProfile as any).background_check_status === 'clear' ? (
                  <View style={styles.bgBadgeCard}>
                    <Feather name="shield" size={12} color="#22c55e" />
                  </View>
                ) : null}
              </View>
              {(currentProfile as any).instagram_verified ? (
                <InstagramBadge verified={true} />
              ) : null}
              {user?.receivedSuperLikes?.some((sl: { superLikerId: string }) => sl.superLikerId === currentProfile.id) ? (
                <ThemedText style={styles.superInterestCardLabel}>Sent you a Super message</ThemedText>
              ) : null}
              <ThemedText style={styles.cardJob} numberOfLines={1}>
                {(currentProfile as any).whatIDo ? `What I do: ${(currentProfile as any).whatIDo}` : ''}{(currentProfile as any).whatIDo && currentProfile.preferences?.location ? ' \u00B7 ' : ''}{currentProfile.preferences?.location || ''}
              </ThemedText>
              {(currentProfile as any).genderLabel ? (
                <ThemedText style={styles.cardJob} numberOfLines={1}>{(currentProfile as any).genderLabel}</ThemedText>
              ) : null}
              {(currentProfile as any).alsoHosting ? (
                <View style={styles.alsoHostingTag} accessibilityLabel="Also hosting a place" testID="deck-also-hosting">
                  <Feather name="home" size={10} color="#fff" />
                  <Text style={styles.alsoHostingText}>Also hosting</Text>
                </View>
              ) : null}
              <ThemedText style={styles.cardBio} numberOfLines={2}>
                {currentProfile.bio}
              </ThemedText>
              {(() => {
                // Dec 27 (Errol): show more about the person on the native roommate card (move-in + lifestyle).
                const cp: any = currentProfile;
                const pd: any = cp.profileData || {};
                const bits: string[] = [];
                const mv = cp.moveInDate || cp.preferences?.moveInDate || pd.move_in_date;
                if (mv) { const label = formatRoommateMoveIn(mv); if (label) bits.push(label); }
                const add = (label: string, v: any) => { if (v === null || v === undefined || v === '') return; const t = typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v).replace(/_/g, ' '); bits.push(label + ': ' + t.charAt(0).toUpperCase() + t.slice(1)); };
                { const w = cleanlinessWord(pd.cleanliness ?? cp.lifestyle?.cleanliness); if (w) bits.push(w); }
                { const w = noiseWord(pd.noise_tolerance ?? cp.lifestyle?.noiseTolerance); if (w) bits.push(w); }
                add('Sleep', pd.sleep_schedule);
                add('Smoking', pd.smoking ?? cp.lifestyle?.smoking);
                add('Pets', pd.pets_okay ?? pd.pets ?? cp.lifestyle?.pets);
                add('Guests', pd.guest_policy ?? pd.guests);
                if (!bits.length) return null;
                return (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }} testID="native-roommate-lifestyle">
                    {bits.slice(0, 6).map((b) => (
                      <View key={b} style={styles.tagDark}><ThemedText style={styles.tagDarkText}>{b}</ThemedText></View>
                    ))}
                  </View>
                );
              })()}
              {currentProfile.ideal_roommate_text ? (
                <ThemedText style={styles.piLookingFor} numberOfLines={1}>
                  {'\u03C0'} Looking for: {currentProfile.ideal_roommate_text}
                </ThemedText>
              ) : null}
              <View style={styles.cardTags}>
                {currentProfile.budget ? (
                  <View style={styles.tagDark}>
                    <Feather name="dollar-sign" size={12} color="rgba(255,255,255,0.85)" />
                    <ThemedText style={styles.tagDarkText}>${currentProfile.budget}/mo</ThemedText>
                  </View>
                ) : null}
                {getWorkStyleTag(currentProfile.profileData?.preferences?.workLocation) ? (
                  <View style={styles.tagDark}>
                    <Feather name="briefcase" size={12} color="rgba(255,255,255,0.85)" />
                    <ThemedText style={styles.tagDarkText}>{getWorkStyleTag(currentProfile.profileData?.preferences?.workLocation)}</ThemedText>
                  </View>
                ) : null}
                {currentProfile.preferred_neighborhoods?.length > 0 ? (
                  <View style={styles.tagDark}>
                    <Feather name="map-pin" size={12} color="rgba(255,255,255,0.85)" />
                    <ThemedText style={styles.tagDarkText} numberOfLines={1}>{currentProfile.preferred_neighborhoods.slice(0, 2).join(', ')}</ThemedText>
                  </View>
                ) : currentProfile.preferences?.location ? (
                  <View style={styles.tagDark}>
                    <Feather name="map-pin" size={12} color="rgba(255,255,255,0.85)" />
                    <ThemedText style={styles.tagDarkText} numberOfLines={1}>{currentProfile.preferences.location}</ThemedText>
                  </View>
                ) : null}
                {renterLimits.hasPiDeckReranking && piBoostedIds.has(currentProfile.id) ? (
                  <View style={styles.piPickBadge}>
                    <Feather name="cpu" size={10} color="#C62F28" />
                    <ThemedText style={styles.piPickText}>{'\u03C0'} Pi Pick</ThemedText>
                  </View>
                ) : null}
                <Pressable
                  style={styles.whyMatchButton}
                  onPress={() => setShowWhyModal(true)}
                >
                  <ThemedText style={styles.whyMatchText}>Why?</ThemedText>
                  <Feather name="cpu" size={12} color="#C62F28" />
                </Pressable>
                <Pressable
                  style={styles.askAIPill}
                  onPress={() => {
                    setAskAboutTarget({
                      id: currentProfile.id,
                      name: currentProfile.name,
                      compatibility: currentProfile.compatibility,
                      entryPoint: 'swipe_card',
                    });
                    setAskAboutVisible(true);
                  }}
                >
                  <Feather name="cpu" size={12} color="#C62F28" />
                  <ThemedText style={[styles.askAIPillText, { color: '#C62F28' }]}>Ask Pi</ThemedText>
                </Pressable>
              </View>
              {(() => {
                const cardInsights = user ? generateAlgorithmicInsights(user, currentProfile) : [];
                const topInsight = selectCardInsight(cardInsights);
                return topInsight ? (
                  <View style={{ paddingHorizontal: 16, marginTop: -2 }}>
                    <InsightChip insight={topInsight} compact lines={2} />
                  </View>
                ) : null;
              })()}
              {(() => {
                const rawMyTags = user?.profileData?.interests;
                const myTags: string[] = Array.isArray(rawMyTags) ? rawMyTags : [];
                const rawTheirTags = (currentProfile.profileData?.interests) || (currentProfile as any).interests;
                const theirTags: string[] = Array.isArray(rawTheirTags) ? rawTheirTags : [];
                const shared = myTags.filter(t => theirTags.includes(t)).slice(0, 3);
                if (shared.length === 0) return null;
                return (
                  <View style={{ marginTop: 6 }}>
                    <ThemedText style={{ fontSize: 14, color: theme.textSecondary, marginBottom: 3 }}>You both</ThemedText>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {shared.map(tagId => (
                        <View key={tagId} style={{ backgroundColor: 'rgba(255,107,91,0.15)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 }}>
                          <ThemedText style={{ fontSize: 14, color: palette.coral, fontWeight: '600' }}>{getTagLabel(tagId)}</ThemedText>
                        </View>
                      ))}
                    </View>
                  </View>
                );
              })()}
              {piCardLoading ? (
                <View style={styles.piSummaryRow}>
                  <Feather name="cpu" size={11} color="#C62F28" />
                  <View style={styles.piSummarySkeleton}>
                    <View style={[styles.piSkeletonBar, { width: '70%' }]} />
                  </View>
                </View>
              ) : piCardSummary ? (
                <View style={styles.piSummaryRow}>
                  <Feather name="cpu" size={11} color="#C62F28" />
                  <ThemedText style={styles.piSummaryText} numberOfLines={2}>
                    {'\u03C0'} Pi's Take: {humanizePiRefTokens(piCardSummary, currentProfile?.name)}
                  </ThemedText>
                </View>
              ) : null}
              {suggestedListingForPair ? (
                <Pressable
                  style={styles.pairListingSuggestion}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    (navigation as any).navigate('Explore', {
                      highlightListingId: suggestedListingForPair.listing.id,
                    });
                  }}
                >
                  <View style={styles.pairListingHeader}>
                    <Feather name="home" size={11} color={palette.coral} />
                    <Text style={styles.pairListingHeaderText}>
                      Perfect listing for you two
                    </Text>
                    {suggestedListingForPair.isBoosted ? (
                      <BoostedBadge msLeft={suggestedListingForPair.listing.listingBoost?.expiresAt ? new Date(suggestedListingForPair.listing.listingBoost.expiresAt).getTime() - Date.now() : null} />
                    ) : null}
                  </View>
                  <View style={styles.pairListingContent}>
                    {suggestedListingForPair.listing.photos?.[0] ? (
                      <Image
                        source={{ uri: suggestedListingForPair.listing.photos[0] }}
                        style={styles.pairListingThumb}
                      />
                    ) : (
                      <View style={[styles.pairListingThumb, { backgroundColor: theme.borderLight, justifyContent: 'center', alignItems: 'center' }]}>
                        <Feather name="home" size={16} color="#666" />
                      </View>
                    )}
                    <View style={styles.pairListingInfo}>
                      <Text style={[styles.pairListingTitle, { color: '#FFFFFF' }]} numberOfLines={1}>
                        {suggestedListingForPair.listing.bedrooms}BR in {suggestedListingForPair.listing.neighborhood || suggestedListingForPair.listing.city}
                      </Text>
                      <Text style={[styles.pairListingPrice, { color: 'rgba(255,255,255,0.8)' }]}>
                        ${suggestedListingForPair.perPersonRent.toLocaleString()}/person
                      </Text>
                    </View>
                    <Feather name="chevron-right" size={14} color="rgba(255,255,255,0.3)" />
                  </View>
                </Pressable>
              ) : false ? (
                <Pressable
                  style={[styles.pairListingSuggestion, { opacity: 0.5 }]}
                  onPress={() => setShowPaywall(true)}
                >
                  <View style={styles.pairListingHeader}>
                    <Feather name="lock" size={11} color="rgba(255,255,255,0.3)" />
                    <Text style={[styles.pairListingHeaderText, { color: theme.textSecondary }]}>
                      Listing suggestion for you two
                    </Text>
                    <PlanBadgeInline plan="Plus" locked />
                  </View>
                </Pressable>
              ) : null}
            </View>
          </View>
          </Animated.View>
        </GestureDetector>

        <Pressable
          style={styles.flagBtn}
          onPress={() => setShowReportBlockModal(true)}
          accessibilityRole="button"
          accessibilityLabel="Report or block"
        >
          <Feather name="flag" size={14} color="rgba(255,255,255,0.7)" />
        </Pressable>
        </>
        )}
      </View>

      {/* Single 4-button swipe action bar on iOS + Android (Dec 28 2026, Errol): Undo · Pass · Super · Connect */}
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: 22, paddingVertical: 10 }} testID="native-roommate-actions" ref={roommatesTour.setRef('matchInsights')} collapsable={false}>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Pressable onPress={handleUndo} disabled={!lastSwipedProfile} accessibilityRole="button" accessibilityLabel="Undo last swipe" accessibilityState={{ disabled: !lastSwipedProfile }} testID="native-roommate-undo" style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: theme.card || '#FFFFFF', borderWidth: 1.5, borderColor: '#E8D9A8', alignItems: 'center', justifyContent: 'center', opacity: lastSwipedProfile ? 1 : 0.45 }}>
            <Feather name="rotate-ccw" size={20} color="#B8860B" />
          </Pressable>
          <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textSecondary }}>Undo</Text>
        </View>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Pressable onPress={() => handleSwipeAction('nope')} accessibilityRole="button" accessibilityLabel="Pass" testID="native-roommate-pass" style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: theme.card || '#FFFFFF', borderWidth: 1.5, borderColor: '#E5E7EB', alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="x" size={26} color={theme.text || '#111111'} />
          </Pressable>
          <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textSecondary }}>Pass</Text>
        </View>
        <Animated.View style={[{ alignItems: 'center', gap: 6 }, superInterestBtnStyle]} ref={roommatesTour.setRef('superLike')} collapsable={false}>
          <Pressable onPress={handleSuperInterest} accessibilityRole="button" accessibilityLabel="Super" testID="native-roommate-superlike" style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center', opacity: getSuperInterestCount() === 0 && !BETA_MODE && user?.subscription?.plan !== 'elite' ? 0.4 : 1 }}>
            <SuperStarIcon size={26} />
            {getSuperInterestCount() === 0 && !BETA_MODE && user?.subscription?.plan !== 'elite' ? (
              <View style={styles.superInterestLockBadge}>
                <Feather name="lock" size={10} color="#fff" />
              </View>
            ) : null}
          </Pressable>
          <Text style={{ fontSize: 14, fontWeight: '700', color: '#111111' }}>Super</Text>
        </Animated.View>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Pressable onPress={() => handleSwipeAction('like')} accessibilityRole="button" accessibilityLabel="Connect" testID="native-roommate-connect" style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="heart" size={28} color="#111111" />
          </Pressable>
          <Text style={{ fontSize: 14, fontWeight: '700', color: theme.textSecondary }}>Connect</Text>
        </View>
      </View>
      <Text testID="super-explainer" style={{ fontSize: 14, lineHeight: 20, color: '#4B5563', textAlign: 'center', paddingHorizontal: 16, paddingBottom: 6 }}>{SUPER_EXPLAINER}</Text>

      <MatchCelebrationModal
        visible={showMatch}
        currentUserPhoto={user?.profilePicture}
        currentUserName={user?.name}
        currentUserPlan={user?.subscription?.plan}
        matchedUserPhoto={matchedProfileData?.profile?.photos?.[0]}
        matchedUserName={matchedProfileData?.profile?.name}
        matchedUserPlan={matchedProfileData?.profile ? profileUsers.get(matchedProfileData.profile.id)?.subscription?.plan : undefined}
        compatibility={matchedProfileData?.compatibility}
        matchedUserInstagramVerified={matchedProfileData?.profile?.instagram_verified}
        matchedUserInstagramHandle={matchedProfileData?.profile?.instagram_handle}
        viewerHasPremium
        onSendMessage={async () => {
          const profile = matchedProfileData?.profile;
          setShowMatch(false);
          setMatchedProfileData(null);

          if (profile) {
            const conversations = await StorageService.getConversations();
            let existingConversation = conversations.find(c =>
              c.participant.id === profile.id
            );

            let conversationId: string;

            if (existingConversation) {
              conversationId = existingConversation.id;
            } else {
              const storedMatches = await StorageService.getMatches();
              const thisMatch = storedMatches.find(m =>
                (m.userId1 === user?.id && m.userId2 === profile.id) ||
                (m.userId2 === user?.id && m.userId1 === profile.id)
              );
              conversationId = thisMatch
                ? `conv_${thisMatch.id}`
                : `conv-match-${profile.id}`;

              const compatibility = compatibilityMap.get(profile.id) ?? 50;
              const systemText = `You matched with ${profile.name}! Say hello.`;
              const systemMessage = {
                id: `msg-sys-${Date.now()}`,
                senderId: 'system',
                text: systemText,
                content: systemText,
                timestamp: new Date().toISOString(),
                read: true,
              };

              const newConversation = {
                id: conversationId,
                participant: {
                  id: profile.id,
                  name: profile.name,
                  photo: profile.photos?.[0] || '',
                  online: false,
                },
                lastMessage: 'You matched! Say hello.',
                lastMessageTime: new Date(),
                timestamp: new Date().toISOString(),
                unreadCount: 0,
                unread: 0,
                messages: [systemMessage],
                matchType: (thisMatch?.matchType || 'mutual') as 'mutual' | 'super_interest' | 'cold',
                compatibilityScore: compatibility,
                createdAt: new Date().toISOString(),
              };
              await StorageService.addOrUpdateConversation(newConversation);

              await StorageService.addNotification({
                id: `notif_match_msg_${Date.now()}`,
                userId: profile.id,
                type: 'new_match_message',
                title: 'New Match!',
                body: `${user?.name} wants to chat with you`,
                isRead: false,
                createdAt: new Date().toISOString(),
                data: {
                  conversationId,
                  fromUserId: user?.id,
                  fromUserName: user?.name,
                  fromUserPhoto: user?.profilePicture,
                },
              });
            }

            const tabNavigation = (navigation as any).getParent();
            if (tabNavigation) {
              tabNavigation.navigate('Messages', { screen: 'MessagesList' });
              setTimeout(() => {
                tabNavigation.navigate('Messages', {
                  screen: 'Chat',
                  params: {
                    conversationId,
                    otherUser: profile,
                  },
                });
              }, 50);
            }
          }
        }}
        onKeepSwiping={() => {
          setShowMatch(false);
          setMatchedProfileData(null);
        }}
        showInviteToGroup={!!userOpenGroup}
        onInviteToGroup={handleInviteToGroup}
        onAskAI={() => {
          const p = matchedProfileData?.profile;
          if (p) {
            setAskAboutTarget({
              id: p.id,
              name: p.name,
              compatibility: matchedProfileData?.compatibility,
              entryPoint: 'match_screen',
            });
            setAskAboutVisible(true);
          }
        }}
      />

      <PaywallSheet
        visible={showPaywall}
        featureName="AI Match Assistant"
        requiredPlan="plus"
        role="renter"
        onUpgrade={handleUpgradeToPaid}
        onDismiss={() => setShowPaywall(false)}
      />

      <Modal
        visible={showSwipeLimitModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSwipeLimitModal(false)}
      >
        <Pressable style={styles.swipeLimitOverlay} onPress={() => { setShowSwipeLimitModal(false); setSwipeUpgradePrompt(null); }}>
          <View onStartShouldSetResponder={() => true}>
            {swipeUpgradePrompt ? (
              <SmartUpgradePrompt
                data={swipeUpgradePrompt}
                variant="card"
                onUpgrade={() => {
                  setShowSwipeLimitModal(false);
                  setSwipeUpgradePrompt(null);
                  (navigation as any).navigate('Plans');
                }}
                onDismiss={() => {
                  setShowSwipeLimitModal(false);
                  setSwipeUpgradePrompt(null);
                }}
              />
            ) : null}
          </View>
        </Pressable>
      </Modal>

      <Modal visible={showFirstSessionPrompt} transparent animationType="fade" onRequestClose={async () => {
        setShowFirstSessionPrompt(false);
        await AsyncStorage.setItem(PROFILE_PROMPT_DISMISS_KEY, new Date().toISOString());
      }}>
        <View style={styles.firstSessionOverlay}>
          <View style={styles.firstSessionCard}>
            <Pressable
              style={styles.firstSessionCloseBtn}
              onPress={async () => {
                setShowFirstSessionPrompt(false);
                await AsyncStorage.setItem(PROFILE_PROMPT_DISMISS_KEY, new Date().toISOString());
              }}
            >
              <Feather name="x" size={20} color={theme.text} />
            </Pressable>
            <View style={styles.firstSessionIconWrap}>
              <Feather name="user-check" size={36} color={palette.coral} />
            </View>
            <ThemedText style={styles.firstSessionTitle}>Let's set up your profile</ThemedText>
            <ThemedText style={styles.firstSessionSub}>
              A complete profile helps us find your best matches. It only takes a minute.
            </ThemedText>
            <Pressable
              style={styles.firstSessionPrimary}
              onPress={async () => {
                setShowFirstSessionPrompt(false);
                await AsyncStorage.setItem(PROFILE_PROMPT_KEY, 'true');
                (navigation as any).navigate('Profile', { screen: 'ProfileQuestionnaire' });
              }}
            >
              <LinearGradient
                colors={[palette.coral, '#e83a2a']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.firstSessionPrimaryGrad}
              >
                <ThemedText style={styles.firstSessionPrimaryText}>Get started</ThemedText>
                <Feather name="arrow-right" size={16} color="#FFFFFF" />
              </LinearGradient>
            </Pressable>
          </View>
        </View>
      </Modal>

      {renderBoostModal()}

      <Modal
        visible={showUndoUpgradeModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowUndoUpgradeModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.vipModalContainer, { backgroundColor: theme.backgroundSecondary }]}>
            <View style={[styles.vipModalHeader, { backgroundColor: theme.warning }]}>
              <Feather name="rotate-ccw" size={32} color="#FFFFFF" />
            </View>
            
            <View style={styles.vipModalContent}>
              <ThemedText style={[Typography.h2, { textAlign: 'center', marginBottom: Spacing.sm }]}>
                {user?.subscription?.plan === 'plus' ? 'Undo is part of Elite' : 'Undo Swipe'}
              </ThemedText>
              <ThemedText style={[Typography.body, { textAlign: 'center', color: theme.textSecondary, marginBottom: Spacing.xl }]}>
                {user?.subscription?.plan === 'plus' 
                  ? 'Undo on your last swipe is part of Rhome Elite.'
                  : 'Take back your last swipe and get a second chance!'}
              </ThemedText>
              
              {user?.subscription?.plan === 'plus' ? (
                <View style={styles.vipFeaturesList}>
                  <View style={styles.vipFeatureItem}>
                    <Feather name="info" size={20} color={theme.info} />
                    <ThemedText style={[Typography.body, { marginLeft: Spacing.md, flex: 1 }]}>
                      Rhome Plus does not include undo
                    </ThemedText>
                  </View>
                  <View style={styles.vipFeatureItem}>
                    <Feather name="zap" size={20} color={theme.warning} />
                    <ThemedText style={[Typography.body, { marginLeft: Spacing.md, flex: 1 }]}>
                      Elite includes undo on your last swipe
                    </ThemedText>
                  </View>
                </View>
              ) : (
                <>
                  <View style={[styles.priceCard, { backgroundColor: theme.backgroundDefault, borderColor: theme.border, marginBottom: Spacing.lg }]}>
                    <ThemedText style={[Typography.h3, { marginBottom: Spacing.xs }]}>
                      24-Hour Pass
                    </ThemedText>
                    <ThemedText style={[Typography.h1, { color: theme.warning, marginBottom: Spacing.xs }]}>
                      $2.99
                    </ThemedText>
                    <ThemedText style={[Typography.caption, { color: theme.textSecondary }]}>
                      One-time charge, not a subscription
                    </ThemedText>
                  </View>
                  
                  <View style={styles.vipFeaturesList}>
                    <View style={styles.vipFeatureItem}>
                      <Feather name="check-circle" size={20} color={theme.success} />
                      <ThemedText style={[Typography.body, { marginLeft: Spacing.md, flex: 1 }]}>
                        Unlimited undos for 24 hours
                      </ThemedText>
                    </View>
                    <View style={styles.vipFeatureItem}>
                      <Feather name="check-circle" size={20} color={theme.success} />
                      <ThemedText style={[Typography.body, { marginLeft: Spacing.md, flex: 1 }]}>
                        5 Super messages and up to 20 new conversations without matching
                      </ThemedText>
                    </View>
                  </View>
                </>
              )}
            </View>
            
            <View style={styles.vipModalActions}>
              {user?.subscription?.plan !== 'plus' ? (
                <>
                  <Pressable
                    style={[styles.vipModalButton, { backgroundColor: theme.warning, opacity: 0.5 }]}
                    disabled
                    accessibilityState={{ disabled: true }}
                    accessibilityRole="button"
                    accessibilityLabel="Not available in the app yet"
                  >
                    <ThemedText style={[Typography.h3, { color: theme.text }]}>
                      Not available in the app yet
                    </ThemedText>
                  </Pressable>
              {/* CTO-69: removed the dead "Optional upgrades" button (it opened a Settings route that does not exist on native). */}
                </>
              ) : null}
              <Pressable
                style={[styles.vipModalButtonSecondary, { borderColor: theme.border }]}
                onPress={() => setShowUndoUpgradeModal(false)}
              >
                <ThemedText style={[Typography.body, { color: theme.textSecondary }]}>
                  Maybe Later
                </ThemedText>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>


      <Modal
        visible={showSuperLikeUpgradeModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowSuperLikeUpgradeModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.vipModalContainer, { backgroundColor: theme.backgroundSecondary }]}>
            <View style={[styles.vipModalHeader, { backgroundColor: theme.info }]}>
              <Feather name="star" size={32} color="#FFFFFF" />
            </View>
            
            <View style={styles.vipModalContent}>
              <ThemedText style={[Typography.h2, { textAlign: 'center', marginBottom: Spacing.sm }]}>
                Optional upgrades
              </ThemedText>
              <ThemedText style={[Typography.body, { textAlign: 'center', color: theme.textSecondary, marginBottom: Spacing.xl }]}>
                {canSuperLike().message}
              </ThemedText>
              
              <View style={styles.vipFeaturesList}>
                <View style={styles.vipFeatureItem}>
                  <Feather name="star" size={20} color={theme.info} />
                  <ThemedText style={[Typography.body, { marginLeft: Spacing.md, flex: 1 }]}>
                    Free: {SUPER_INTEREST_FREE.freePerMonth} Super messages a month
                  </ThemedText>
                </View>
                <View style={styles.vipFeatureItem}>
                  <Feather name="star" size={20} color={theme.info} />
                  <ThemedText style={[Typography.body, { marginLeft: Spacing.md, flex: 1 }]}>
                    Plus: {SUPER_INTEREST_FREE.plusPerMonth} Super messages a month
                  </ThemedText>
                </View>
                <View style={styles.vipFeatureItem}>
                  <Feather name="star" size={20} color={theme.info} />
                  <ThemedText style={[Typography.body, { marginLeft: Spacing.md, flex: 1 }]}>
                    Elite: {SUPER_INTEREST_FREE.elitePerMonth} Super messages a month
                  </ThemedText>
                </View>
              </View>
            </View>
            
            <View style={styles.vipModalActions}>
              <Pressable
                style={[styles.vipCancelButton, { borderColor: theme.border }]}
                onPress={() => setShowSuperLikeUpgradeModal(false)}
              >
                <ThemedText style={[Typography.h3, { color: theme.textSecondary }]}>
                  Maybe Later
                </ThemedText>
              </Pressable>
              {monetization.superInterestLive ? (
              <Pressable
                style={[styles.vipUpgradeButton, { backgroundColor: theme.info }]}
                onPress={() => {
                  setShowSuperLikeUpgradeModal(false);
                  // CTO-69: 'Subscription' is not a route; Plans is where Super message packs are.
                  (navigation as any).navigate('Plans');
                }}
              >
                <ThemedText style={[Typography.h3, { color: theme.text }]}>
                  Upgrade
                </ThemedText>
              </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>

      {showSuperInterestFlash ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 998, pointerEvents: 'none' }}>
          <LinearGradient colors={['rgba(74,144,226,0.3)', 'rgba(26,95,196,0.1)', 'transparent']} style={{ flex: 1 }} />
        </View>
      ) : null}

      {showSuperInterestConfirm ? (
        <View style={{ position: 'absolute', top: 80, alignSelf: 'center', backgroundColor: 'rgba(74,144,226,0.95)', paddingHorizontal: 24, paddingVertical: 14, borderRadius: 20, zIndex: 999, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Feather name="star" size={16} color="#fff" />
          <ThemedText style={{ color: theme.text, fontWeight: '700', fontSize: 16 }}>Super message Sent!</ThemedText>
        </View>
      ) : null}

      <Modal
        visible={showSuperInterestUpsell}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowSuperInterestUpsell(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.vipModalContainer, { backgroundColor: theme.backgroundSecondary }]}>
            <Pressable style={{ position: 'absolute', top: 16, right: 16, zIndex: 10 }} onPress={() => setShowSuperInterestUpsell(false)}>
              <Feather name="x" size={22} color={theme.textSecondary} />
            </Pressable>
            <View style={[styles.vipModalHeader, { backgroundColor: '#4A90E2' }]}>
              <Feather name="star" size={36} color="#FFFFFF" />
            </View>
            <View style={styles.vipModalContent}>
              <ThemedText style={[Typography.h2, { textAlign: 'center', marginBottom: Spacing.sm }]}>
                You're out of Super messages
              </ThemedText>
              <ThemedText style={[Typography.body, { textAlign: 'center', color: theme.textSecondary, marginBottom: Spacing.xl }]}>
                Stand out instantly — your profile gets highlighted on their card and they're notified right away
              </ThemedText>
            </View>
            <View style={styles.vipModalActions}>
              {monetization.superInterestLive ? (
              <>
              <Pressable
                style={[styles.vipUpgradeButton, { backgroundColor: '#4A90E2', marginBottom: Spacing.sm, opacity: 0.5 }]}
                disabled
                accessibilityState={{ disabled: true }}
                accessibilityRole="button"
                accessibilityLabel="Not available in the app yet"
              >
                <ThemedText style={[Typography.h3, { color: theme.text }]}>
                  Super message packs: {NATIVE_BUY_NOTE}
                </ThemedText>
              </Pressable>
              <ThemedText style={[Typography.caption, { textAlign: 'center', color: theme.textSecondary, marginBottom: Spacing.md }]}>
                Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.
              </ThemedText>
              <Pressable
                style={[styles.vipUpgradeButton, { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: palette.coral, marginBottom: Spacing.sm }]}
                onPress={() => {
                  setShowSuperInterestUpsell(false);
                  (navigation as any).navigate('Plans');
                }}
              >
                <ThemedText style={[Typography.h3, { color: palette.coral }]}>
                  Get more with Plus
                </ThemedText>
              </Pressable>
              </>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>

      {currentProfile ? (
        <ReportBlockModal
          visible={showReportBlockModal}
          onClose={() => setShowReportBlockModal(false)}
          userName={currentProfile.name}
          onReport={async (reason) => {
            await reportUser(currentProfile.id, reason);
          }}
          onBlock={async () => {
            await blockUser(currentProfile.id);
            setNativeBlockedIds((prev) => { const next = new Set(prev); next.add(currentProfile.id); return next; });
            setShowReportBlockModal(false);
            await loadProfiles();
          }}
        />
      ) : null}

      <Modal
        visible={showProfileDetail}
        animationType="slide"
        transparent={false}
        onRequestClose={() => { setShowProfileDetail(false); setShowPhotoGrid(false); }}
      >
        <View style={{ flex: 1, backgroundColor: D3D.canvas }}>
          {(() => {
            const photosArray = Array.isArray(currentProfile.photos)
              ? currentProfile.photos
              : currentProfile.photos
                ? [currentProfile.photos]
                : [];
            const matchScore = currentProfile.compatibility ?? 50;
            const detailedScore = user ? calculateDetailedCompatibility(user, currentProfile) : null;
            const verifyLevel = getVerificationLevel(currentProfile.verification);
            const heroW = Math.max(200, pdWidth - 24);
            const heroH = 372;
            const hoods: string[] = Array.isArray(currentProfile.preferred_neighborhoods) ? currentProfile.preferred_neighborhoods.filter(Boolean) : [];
            const hoodPill = hoods.length > 0 ? hoods[0] : (currentProfile.preferences?.location || '');
            const trainsRaw: any = (currentProfile as any).preferred_trains || (currentProfile as any)._deckRow?.profile?.preferred_trains || (currentProfile as any).profileData?.preferredTrains || (currentProfile as any).requiredTrainLines || [];
            const trains: string[] = Array.from(new Set((Array.isArray(trainsRaw) ? trainsRaw : String(trainsRaw || '').split(/[,\s]+/)).map((t: any) => String(t || '').trim().toUpperCase()).filter(Boolean)));
            const safePhotoIndex = Math.min(currentPhotoIndex, Math.max(0, photosArray.length - 1));
            const stepPhoto = (delta: number) => {
              if (photosArray.length < 2) return;
              const next = (safePhotoIndex + delta + photosArray.length) % photosArray.length;
              setCurrentPhotoIndex(next);
              pdPhotoRef.current?.scrollTo({ x: next * heroW, animated: true });
            };
            const closeDetail = () => { setShowProfileDetail(false); setShowPhotoGrid(false); };
            const shareProfile = async () => {
              try {
                const { Share } = require('react-native');
                await Share.share({ message: (currentProfile.name || 'Roommate') + ' on Rhome: https://rhomeapp.io/roommate/' + currentProfile.id });
              } catch { /* dismissed */ }
            };
            const showInsights = !!(detailedScore && matchScore >= 50);
            const budgetText = '$' + currentProfile.budget + '/mo';
            const moveInText = currentProfile.preferences?.moveInDate ? formatMoveInDate(currentProfile.preferences.moveInDate) : 'ASAP';

            const whyAskRow = (
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                  {true ? ( // CTO-65: match breakdown is free for renters
                    <Pressable
                      style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        paddingVertical: 11, minHeight: 44,
                        borderRadius: 12,
                        backgroundColor: D3D.card,
                        borderWidth: 1,
                        borderColor: D3D.border,
                      }}
                      onPress={() => setShowWhyModal(true)}
                    >
                      <Feather name="zap" size={14} color="#C62F28" />
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#C62F28' }}>
                        Why this match?
                      </Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        paddingVertical: 11, minHeight: 44,
                        borderRadius: 999,
                        backgroundColor: '#FFE9E6',
                        borderWidth: 1,
                        borderColor: '#FF5A4A',
                      }}
                      onPress={() => {
                        setShowProfileDetail(false);
                        setShowPhotoGrid(false);
                        setTimeout(() => (navigation as any).navigate('Plans'), 200);
                      }}
                    >
                      <Feather name="lock" size={13} color="#C62F28" />
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#C62F28' }}>
                        Why this match?
                      </Text>
                    </Pressable>
                  )}

                  <Pressable
                    style={{
                      flex: 1,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      paddingVertical: 11, minHeight: 44,
                      borderRadius: 999,
                      backgroundColor: '#FFE9E6',
                      borderWidth: 1,
                      borderColor: '#FF5A4A',
                    }}
                    onPress={() => {
                      setShowProfileDetail(false);
                      setShowPhotoGrid(false);
                      setTimeout(() => {
                        setAskAboutTarget({
                          id: currentProfile.id,
                          name: currentProfile.name,
                          compatibility: currentProfile.compatibility,
                          entryPoint: 'match_screen',
                        });
                        setAskAboutVisible(true);
                      }, 300);
                    }}
                  >
                    <Feather name="cpu" size={14} color="#C62F28" />
                    <Text style={{ fontSize: 14, fontWeight: '700', color: '#C62F28' }}>
                      Ask Pi about {currentProfile.name?.split(' ')[0] || 'them'}
                    </Text>
                  </Pressable>
              </View>
            );

            return (
              <>
                <View style={[nd.topBar, { paddingTop: insets.top }]} testID="native-roommate-detail-topbar">
                  <View style={nd.topBarRow}>
                    <Pressable style={nd.iconBtn} onPress={closeDetail} accessibilityRole="button" accessibilityLabel="Close profile" hitSlop={4}>
                      <Feather name="arrow-left" size={20} color={D3D.ink} />
                    </Pressable>
                    <Text style={nd.topTitle} numberOfLines={1}>Roommate profile</Text>
                    <Pressable style={nd.iconBtn} onPress={shareProfile} accessibilityRole="button" accessibilityLabel="Share profile">
                      <Feather name="share" size={18} color={D3D.ink} />
                    </Pressable>
                    <Pressable style={nd.iconBtn} onPress={() => setDetailReportOpen(true)} accessibilityRole="button" accessibilityLabel="More options, report or block" testID="native-roommate-detail-overflow">
                      <Feather name="more-horizontal" size={20} color={D3D.ink} />
                    </Pressable>
                  </View>
                </View>

                <ScrollView
                  style={{ flex: 1 }}
                  contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 24, gap: 12 }}
                  showsVerticalScrollIndicator={false}
                >
                  {/* R1 photo language: black ROOMMATE pill, frosted neighborhood pill, 44px arrows, dots, 1/N counter. */}
                  <View style={nd.heroShadow}>
                    <View style={nd.heroClip}>
                      <ScrollView
                        ref={pdPhotoRef}
                        horizontal
                        pagingEnabled
                        nestedScrollEnabled
                        showsHorizontalScrollIndicator={false}
                        contentOffset={{ x: safePhotoIndex * heroW, y: 0 }}
                        onMomentumScrollEnd={(e) => {
                          const idx = Math.round(e.nativeEvent.contentOffset.x / heroW);
                          setCurrentPhotoIndex(idx);
                        }}
                        onScrollEndDrag={(e) => {
                          // Keeps dots + counter in sync when a swipe settles without momentum.
                          const idx = Math.round(e.nativeEvent.contentOffset.x / heroW);
                          if (idx !== currentPhotoIndex && idx >= 0 && idx < Math.max(1, photosArray.length)) setCurrentPhotoIndex(idx);
                        }}
                      >
                        {photosArray.length > 0 ? photosArray.map((uri, i) => (
                          <View key={i} style={{ width: heroW, height: heroH, overflow: 'hidden' }}>
                            {/* Top-weighted portrait crop so faces stay framed (RN has no object-position). */}
                            <Image
                              source={{ uri }}
                              style={{ width: heroW, height: Math.round(heroH * 1.25), position: 'absolute', top: 0, left: 0 }}
                              resizeMode="cover"
                            />
                          </View>
                        )) : (
                          <View style={{ width: heroW, height: heroH, backgroundColor: D3D.fallback, alignItems: 'center', justifyContent: 'center' }}>
                            <Feather name="user" size={64} color={D3D.ink2} />
                          </View>
                        )}
                      </ScrollView>

                      <View style={nd.heroTopLeft} pointerEvents="none">
                        <View style={nd.rmPill}><Text style={nd.rmPillText}>ROOMMATE</Text></View>
                      </View>
                      {hoodPill ? (
                        <View style={nd.heroTopRight} pointerEvents="none">
                          <View style={nd.hoodPill}><Text style={nd.hoodPillText} numberOfLines={1}>{String(hoodPill).toUpperCase()}</Text></View>
                        </View>
                      ) : null}

                      {photosArray.length > 1 ? (
                        <>
                          <Pressable style={[nd.arrow, { left: 10 }]} onPress={() => stepPhoto(-1)} accessibilityRole="button" accessibilityLabel="Previous photo">
                            <Feather name="chevron-left" size={22} color="#111111" />
                          </Pressable>
                          <Pressable style={[nd.arrow, { right: 10 }]} onPress={() => stepPhoto(1)} accessibilityRole="button" accessibilityLabel="Next photo">
                            <Feather name="chevron-right" size={22} color="#111111" />
                          </Pressable>
                          <View style={nd.dots} pointerEvents="none">
                            {photosArray.map((_, i) => (
                              <View key={i} style={[nd.dot, i === safePhotoIndex && nd.dotActive]} />
                            ))}
                          </View>
                          <View style={nd.counter} pointerEvents="none">
                            <Text style={nd.counterText}>{safePhotoIndex + 1}/{photosArray.length}</Text>
                          </View>
                          <Pressable
                            style={nd.gridBtn}
                            accessibilityRole="button"
                            accessibilityLabel="View all photos"
                            onPress={() => {
                              setPhotoGridIndex(currentPhotoIndex);
                              setShowPhotoGrid(true);
                            }}
                          >
                            <Feather name="grid" size={13} color="#FFFFFF" />
                            <Text style={nd.gridBtnText}>{photosArray.length} photos</Text>
                          </Pressable>
                        </>
                      ) : null}
                    </View>
                  </View>

                  {/* Identity card: name, match badge, budget, neighborhood, What I do, verification, zodiac, gender, move-in. */}
                  <View style={nd.card} testID="native-roommate-detail-identity">
                    <View style={nd.idTopRow}>
                      <Text style={nd.name}>{nameWithAge(currentProfile.name, renterAgeForViewer(user as any, currentProfile as any))}</Text>
                      <View style={[nd.matchBadge, { backgroundColor: nativeDetailMatchTone(matchScore, (currentProfile as any).matchConfidence).bg }]} testID="native-roommate-detail-match">
                        <Feather name="heart" size={13} color={nativeDetailMatchTone(matchScore, (currentProfile as any).matchConfidence).fg} />
                        <Text style={[nd.matchBadgeText, { color: nativeDetailMatchTone(matchScore, (currentProfile as any).matchConfidence).fg }]}>
                          {typeof (currentProfile as any).matchConfidence === 'number' && (currentProfile as any).matchConfidence < 0.3 ? 'New' : <>{matchScore}% Match</>}
                        </Text>
                      </View>
                    </View>
                    {currentProfile.budget ? <Text style={nd.idBudget}>{budgetText}</Text> : null}
                    <View style={nd.idLine}>
                      {hoodPill ? <Text style={nd.idHood}>{String(hoodPill).toUpperCase()}</Text> : null}
                      {(currentProfile as any).whatIDo ? (
                        <View style={nd.idItem}>
                          <Feather name="briefcase" size={14} color={D3D.ink2} />
                          <Text style={nd.idItemText}>What I do: {(currentProfile as any).whatIDo}</Text>
                        </View>
                      ) : null}
                      {verifyLevel > 0 ? (
                        <View style={nd.idItem}>
                          <Feather name="check-circle" size={14} color="#15803D" />
                          <Text style={[nd.idItemText, { fontWeight: '700' }]}>
                            {verifyLevel >= 3 ? 'Fully Verified' : verifyLevel >= 2 ? 'Verified' : 'Partial'}
                          </Text>
                        </View>
                      ) : null}
                      {currentProfile.zodiacSign ? (
                        <View style={nd.zodiacPill}>
                          <Text style={nd.zodiacText}>{currentProfile.zodiacSign}</Text>
                        </View>
                      ) : null}
                      {(currentProfile as any).genderLabel ? (
                        <View style={nd.zodiacPill}>
                          <Text style={nd.zodiacText}>{(currentProfile as any).genderLabel}</Text>
                        </View>
                      ) : null}
                      <View style={nd.idItem}>
                        <Feather name="calendar" size={14} color={D3D.ink2} />
                        <Text style={nd.idItemText}>Move-in {moveInText}</Text>
                      </View>
                    </View>
                  </View>

                  <View style={nd.statStrip}>
                    {[
                      { icon: 'dollar-sign' as const, label: 'Budget', value: budgetText },
                      { icon: 'map-pin' as const, label: 'Location', value: hoods.length > 0 ? hoods.join(', ') : (currentProfile.preferences?.location ?? 'Flexible') },
                      { icon: 'calendar' as const, label: 'Move-in', value: moveInText },
                      { icon: 'home' as const, label: 'Rooms', value: (currentProfile.preferences?.bedrooms ?? 1) + ' bd' },
                    ].map((stat, i) => (
                      <View key={i} style={[nd.stat, i > 0 && nd.statBorder]}>
                        <Feather name={stat.icon} size={16} color="#C62F28" />
                        <Text style={nd.statValue}>{stat.value}</Text>
                        <Text style={nd.statLabel}>{stat.label}</Text>
                      </View>
                    ))}
                  </View>

                  {currentProfile.bio ? (
                    <View style={nd.card}>
                      <Text style={nd.sectionTitle}>About</Text>
                      <Text style={[nd.bioText, { marginTop: 8 }]}>{currentProfile.bio}</Text>
                    </View>
                  ) : null}

                  {currentProfile.profileData?.profileNote ? (
                    <View style={nd.card}>
                      <View style={nd.ownWords}>
                        <Text style={nd.ownWordsLabel}>IN THEIR OWN WORDS</Text>
                        <Text style={nd.ownWordsText}>"{currentProfile.profileData.profileNote}"</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 }}>
                          <Feather name="eye" size={13} color={D3D.ink2} />
                          <Text style={{ color: D3D.ink2, fontSize: 14 }}>
                            Written by {currentProfile.name?.split(' ')[0]}
                          </Text>
                        </View>
                      </View>
                    </View>
                  ) : null}

                  {currentProfile.ideal_roommate_text ? (
                    <View style={nd.card}>
                      <View style={nd.piWant}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                          <Text style={{ color: D3D.concern, fontSize: 14, fontWeight: '700', letterSpacing: 0.5 }}>
                            {'\u03C0'} Looking for...
                          </Text>
                        </View>
                        <Text style={{ color: D3D.ink, fontSize: 14, lineHeight: 21, fontStyle: 'italic' }}>
                          "{currentProfile.ideal_roommate_text}"
                        </Text>
                      </View>
                    </View>
                  ) : null}

                  <View style={nd.card}>
                    <Text style={nd.sectionTitle}>Lifestyle</Text>
                    <View style={nd.lifeGrid}>
                      {([
                        {
                          icon: 'star' as const,
                          value: getCleanlinessLabel(currentProfile.lifestyle?.cleanliness),
                          sub: (() => {
                            const v = currentProfile.lifestyle?.cleanliness ?? 3;
                            if (v >= 4.5) return 'Keeps shared spaces spotless';
                            if (v >= 3.5) return 'Tidies up regularly';
                            if (v >= 2.5) return 'Moderately tidy';
                            if (v >= 1.5) return 'Relaxed about mess';
                            return 'Very laid-back about cleanliness';
                          })(),
                          color: palette.coral,
                        },
                        {
                          icon: 'users' as const,
                          value: getSocialLevelLabel(currentProfile.lifestyle?.socialLevel),
                          sub: (() => {
                            const v = currentProfile.lifestyle?.socialLevel ?? 3;
                            if (v >= 4.5) return 'Loves having people over';
                            if (v >= 3.5) return 'Enjoys socializing at home';
                            if (v >= 2.5) return 'Balanced — social but values quiet time';
                            if (v >= 1.5) return 'Prefers a quieter home';
                            return 'Needs a very quiet environment';
                          })(),
                          color: palette.coral,
                        },
                        {
                          icon: 'briefcase' as const,
                          value: getWorkScheduleLabel(currentProfile.lifestyle?.workSchedule),
                          sub: (() => {
                            const s = currentProfile.lifestyle?.workSchedule;
                            if (s === 'wfh' || s === 'wfh_fulltime' || s === 'remote') return 'Home most of the day';
                            if (s === 'office' || s === 'office_fulltime') return 'Out of the apartment 9\u20135';
                            if (s === 'hybrid') return 'Mix of home and office days';
                            if (s === 'night_shift') return 'Works nights — sleeps during the day';
                            if (s === 'irregular') return 'Varied schedule — hours change often';
                            if (s === 'student') return 'On campus most days';
                            if (s === 'freelance') return 'Works from home on flexible hours';
                            return 'Schedule varies';
                          })(),
                          color: palette.coral,
                        },
                        currentProfile.lifestyle?.pets
                          ? { icon: 'heart' as const, value: 'Has Pets', sub: 'Will bring a pet to the apartment', color: '#f39c12' }
                          : null,
                        currentProfile.lifestyle?.smoking
                          ? { icon: 'wind' as const, value: 'Smoking OK', sub: 'Open to smoking in shared spaces', color: theme.textSecondary }
                          : { icon: 'x' as const, value: 'No Smoking', sub: 'Prefers a smoke-free home', color: theme.textSecondary },
                        currentProfile.preferences?.privateBathroom
                          ? { icon: 'droplet' as const, value: 'Needs Private Bath', sub: 'Requires their own bathroom', color: palette.coral }
                          : null,
                      ] as (null | { icon: any; value: string; sub: string; color: string })[])
                        .filter(Boolean)
                        .map((tag, i) => (
                          <View key={i} style={nd.lifeCell}>
                            <View style={{
                              width: 32, height: 32, borderRadius: 10,
                              backgroundColor: '#FFF0EE',
                              alignItems: 'center', justifyContent: 'center',
                              marginTop: 1,
                            }}>
                              <Feather name={tag!.icon} size={14} color="#C62F28" />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={{ fontSize: 14, fontWeight: '700', color: D3D.ink }}>
                                {tag!.value}
                              </Text>
                              <Text style={{ fontSize: 14, color: D3D.ink2, marginTop: 2 }}>
                                {tag!.sub}
                              </Text>
                            </View>
                          </View>
                        ))}
                    </View>
                  </View>

                  {(hoods.length > 0 || trains.length > 0) ? (
                    <View style={nd.card} testID="native-roommate-detail-neighborhoods">
                      <Text style={nd.sectionTitle}>{trains.length > 0 ? 'Target neighborhoods & trains' : 'Target neighborhoods'}</Text>
                      {hoods.length > 0 ? (
                        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 10 }}>
                          <Feather name="map-pin" size={15} color="#C62F28" />
                          <Text style={{ flex: 1, fontSize: 15, fontWeight: '600', color: D3D.ink }}>Wants: {hoods.join(', ')}</Text>
                        </View>
                      ) : null}
                      {trains.length > 0 ? (
                        <View style={{ marginTop: 10 }}>
                          <SubwayBullets lines={trains} commuteText={hoods.length > 0 ? 'Trains near ' + hoods[0] : undefined} mode={D3D.dark ? 'dark' : 'light'} />
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  {/* Pi Match Insights */}
                  <View style={nd.piShadow} testID="native-roommate-detail-insights">
                    <View style={nd.piClip}>
                      {showInsights ? (
                        <>
                          <View style={nd.piHead}>
                            <View style={nd.piMark}><Text style={nd.piMarkText}>{'\u03C0'}</Text></View>
                            <Text style={nd.piTitle}>Match Insights</Text>
                            <View style={{ flex: 1 }} />
                            <Text style={nd.piScore}>{matchScore}%</Text>
                          </View>
                          <MatchInsights score={detailedScore!} />
                        </>
                      ) : null}
                      <View style={{ paddingHorizontal: 16, paddingBottom: 16, paddingTop: showInsights ? 0 : 4 }}>
                        {whyAskRow}
                      </View>
                    </View>
                  </View>

                  {(() => {
                    const rawProfileTags = (currentProfile.profileData?.interests) || (currentProfile as any).interests;
                    const profileTags: string[] = Array.isArray(rawProfileTags) ? rawProfileTags : [];
                    const rawMyTags2 = user?.profileData?.interests;
                    const myTags: string[] = Array.isArray(rawMyTags2) ? rawMyTags2 : [];
                    const myTagSet = new Set(myTags);
                    if (profileTags.length === 0) return null;
                    return (
                      <View style={nd.card}>
                        <Text style={[nd.sectionTitle, { marginBottom: 10 }]}>Interests</Text>
                        {Object.entries(INTEREST_TAGS).map(([catKey, cat]) => {
                          const catTags = cat.tags.filter(t => profileTags.includes(t.id));
                          if (catTags.length === 0) return null;
                          return (
                            <View key={catKey} style={{ marginBottom: 12 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                                <Feather name={cat.icon as any} size={14} color={D3D.ink2} />
                                <Text style={{ fontSize: 14, color: D3D.ink2, fontWeight: '600' }}>{cat.label}</Text>
                              </View>
                              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                                {catTags.map(tag => {
                                  const isShared = myTagSet.has(tag.id);
                                  return (
                                    <View key={tag.id} style={{
                                      flexDirection: 'row', alignItems: 'center',
                                      paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12,
                                      backgroundColor: isShared ? '#FFF0EE' : D3D.chip,
                                      borderWidth: 1,
                                      borderColor: isShared ? '#FFD2CC' : D3D.border,
                                    }}>
                                      {isShared ? <Feather name="heart" size={12} color="#C62F28" /> : null}
                                      <Text style={{ fontSize: 14, fontWeight: isShared ? '700' : '500', color: isShared ? '#C62F28' : D3D.ink }}>
                                        {tag.label}
                                      </Text>
                                    </View>
                                  );
                                })}
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    );
                  })()}

                  {user && currentProfile.zodiacSign && (user as any).zodiacShowOptIn && (user as any).zodiacCountOptIn && user.zodiacSign && (BETA_MODE || user.subscription?.plan === 'plus' || user.subscription?.plan === 'elite') ? (
                    <View style={nd.card}>
                      <Text style={nd.sectionTitle}>Zodiac Compatibility</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 8 }}>
                        <Text style={{ fontSize: 22, marginRight: 8 }}>
                          {getZodiacSymbol(user.zodiacSign)}
                        </Text>
                        <Feather name="heart" size={16} color={palette.coral} />
                        <Text style={{ fontSize: 22, marginLeft: 8 }}>
                          {getZodiacSymbol(currentProfile.zodiacSign)}
                        </Text>
                      </View>
                      <Text style={nd.bioText}>
                        {getZodiacCompatibilityLevel(user.zodiacSign, currentProfile.zodiacSign)}
                      </Text>
                    </View>
                  ) : null}
                </ScrollView>

                {/* Docked Pass / I'm Interested / Message bar above the safe area (same actions and order as live). */}
                <View style={[nd.dock, { paddingBottom: Math.max(14, insets.bottom + 6) }]} testID="native-roommate-detail-dock">
                  <Pressable
                    style={nd.dockCircle}
                    accessibilityRole="button"
                    accessibilityLabel="Pass"
                    onPress={() => {
                      setShowProfileDetail(false);
                      setShowPhotoGrid(false);
                      handleSwipeAction('nope');
                    }}
                  >
                    <Feather name="x" size={22} color={D3D.ink} />
                  </Pressable>

                  <Pressable
                    style={nd.dockInterested}
                    accessibilityRole="button"
                    accessibilityLabel="I'm Interested"
                    onPress={() => {
                      setShowProfileDetail(false);
                      setShowPhotoGrid(false);
                      handleSwipeAction('like');
                    }}
                  >
                    <Feather name="heart" size={18} color="#111111" />
                    <Text style={nd.dockInterestedText}>I'm Interested</Text>
                  </Pressable>

                  <Pressable
                    style={nd.dockCircle}
                    accessibilityRole="button"
                    accessibilityLabel="Message"
                    onPress={async () => {
                      if (!currentProfile || !user) return;
                      const matches = await StorageService.getMatches();
                      const hasMatch = matches.some(m =>
                        (m.userId1 === user.id && m.userId2 === currentProfile.id) ||
                        (m.userId2 === user.id && m.userId1 === currentProfile.id)
                      );
                      if (hasMatch) {
                        setShowProfileDetail(false);
                        setShowPhotoGrid(false);
                        setTimeout(() => handleSendDirectMessage(false), 200);
                      } else {
                        const coldCheck = await canSendColdMessage();
                        if (!coldCheck.canSend) {
                          await showAlert({ title: 'Daily limit reached', message: "You've sent today's new-conversation messages. You can send more tomorrow.", variant: 'warning' });
                          return;
                        }
                        setShowProfileDetail(false);
                        setShowPhotoGrid(false);
                        setTimeout(() => handleSendDirectMessage(true), 200);
                      }
                    }}
                  >
                    <Feather name="message-circle" size={22} color={D3D.ink} />
                  </Pressable>
                </View>

                <ReportBlockModal
                  visible={detailReportOpen}
                  onClose={() => setDetailReportOpen(false)}
                  userName={currentProfile.name}
                  onReport={async (reason) => {
                    await reportUser(currentProfile.id, reason);
                  }}
                  onBlock={async () => {
                    await blockUser(currentProfile.id);
                    setNativeBlockedIds((prev) => { const next = new Set(prev); next.add(currentProfile.id); return next; });
                    setDetailReportOpen(false);
                    closeDetail();
                    await loadProfiles();
                  }}
                />
              </>
            );
          })()}
        </View>
      </Modal>

      <Modal
        visible={showPhotoGrid}
        animationType="fade"
        transparent={false}
        onRequestClose={() => setShowPhotoGrid(false)}
      >
        <View style={{ flex: 1, backgroundColor: D3D.canvas }}>
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
            paddingTop: Math.max(16, insets.top + 8),
            paddingBottom: 12,
          }}>
            <Text style={{ color: D3D.ink, fontSize: 16, fontWeight: '700' }}>
              {currentProfile?.name?.split(' ')[0]}'s Photos
            </Text>
            <Pressable
              onPress={() => setShowPhotoGrid(false)}
              style={{
                width: 44, height: 44, borderRadius: 22,
                backgroundColor: D3D.card,
                borderWidth: 1,
                borderColor: D3D.border,
                alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Feather name="x" size={18} color={D3D.ink} />
            </Pressable>
          </View>

          {(() => {
            const gridPhotos = Array.isArray(currentProfile?.photos)
              ? currentProfile.photos
              : currentProfile?.photos
              ? [currentProfile.photos]
              : [];

            if (gridPhotos.length === 0) {
              return (
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: D3D.ink2, fontSize: 14 }}>No photos available</Text>
                </View>
              );
            }

            return (
              <>
                <View
                  style={{ width: '100%', height: 340, marginBottom: 12 }}
                  testID="native-roommate-photo-grid-hero"
                  onTouchStart={(e) => {
                    const t = e.nativeEvent;
                    gridSwipeStart.current = { x: t.pageX, y: t.pageY };
                  }}
                  onTouchEnd={(e) => {
                    const start = gridSwipeStart.current;
                    gridSwipeStart.current = null;
                    if (!start || gridPhotos.length < 2) return;
                    const t = e.nativeEvent;
                    const step = photoSwipeStep(t.pageX - start.x, t.pageY - start.y);
                    if (step) setPhotoGridIndex((i) => (i + step + gridPhotos.length) % gridPhotos.length);
                  }}
                  onTouchCancel={() => { gridSwipeStart.current = null; }}
                >
                  <Image
                    source={{ uri: gridPhotos[photoGridIndex] || '' }}
                    style={{ width: '100%', height: '100%' }}
                    resizeMode="cover"
                  />
                  <View style={{
                    position: 'absolute',
                    bottom: 10,
                    right: 12,
                    backgroundColor: 'rgba(0,0,0,0.55)',
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: 12,
                  }}>
                    <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>
                      {photoGridIndex + 1} / {gridPhotos.length}
                    </Text>
                  </View>
                </View>

                <ScrollView contentContainerStyle={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: 3,
                  paddingHorizontal: 3,
                }}>
                  {gridPhotos.map((uri: string, i: number) => (
                    <Pressable
                      key={i}
                      onPress={() => setPhotoGridIndex(i)}
                      style={{
                        width: '32.5%',
                        aspectRatio: 1,
                        borderRadius: 4,
                        overflow: 'hidden',
                        borderWidth: photoGridIndex === i ? 2 : 0,
                        borderColor: palette.coral,
                      }}
                    >
                      <Image
                        source={{ uri }}
                        style={{ width: '100%', height: '100%' }}
                        resizeMode="cover"
                      />
                    </Pressable>
                  ))}
                </ScrollView>
              </>
            );
          })()}
        </View>
      </Modal>

      <CityPickerModal
        visible={showCityPicker}
        activeCity={activeCity}
        activeSubArea={activeSubArea}
        recentCities={recentCities}
        onCitySelect={handleCityChange}
        onSubAreaSelect={setActiveSubArea}
        onClose={() => setShowCityPicker(false)}
      />

      <RoommateFilterSheet
        visible={showFilterSheet}
        onClose={() => setShowFilterSheet(false)}
        onApply={handleApplyFilters}
        currentFilters={matchFilters}
        allProfiles={unfilteredProfiles}
        userPlan={user?.subscription?.plan || 'basic'}
        onUpgradePress={() => { setShowFilterSheet(false); setTimeout(() => (renterAccess.gated ? requestRenterPaywall('advanced_filters') : setShowPaywall(true)), 300); }}
      />

      {currentProfile ? (
        <WhyThisMatchModal
          visible={showWhyModal}
          profileId={currentProfile.id}
          profileName={currentProfile.name}
          compatibilityScore={currentProfile.compatibility ?? 50}
          onClose={() => setShowWhyModal(false)}
        />
      ) : null}

      {askAboutTarget ? (
        <AskAboutPersonModal
          visible={askAboutVisible}
          onClose={() => {
            setAskAboutVisible(false);
            setTimeout(() => setAskAboutTarget(null), 300);
          }}
          targetProfileId={askAboutTarget.id}
          targetName={askAboutTarget.name}
          targetAge={askAboutTarget.age}
          entryPoint={askAboutTarget.entryPoint}
          compatibilityScore={askAboutTarget.compatibility}
        />
      ) : null}

      <RhomeAISheet
        visible={showAISheet}
        onDismiss={() => {
          setShowAISheet(false);
          setAiSheetContext('match');
        }}
        screenContext={aiSheetContext}
        contextData={{
          match: {
            currentProfile: profiles[currentIndex] || undefined,
            rightSwipeCount,
            leftSwipeCount: totalSwipeCount - rightSwipeCount,
          },
        }}
        onNavigate={(screen, params) => {
          if (screen === 'ProfileQuestionnaire') {
            (navigation as any).navigate('Profile', { screen: 'ProfileQuestionnaire', params });
          } else {
            (navigation as any).navigate(screen, params);
          }
        }}
      />
      <CoachMarkOverlay
        steps={roommatesTour.tourSteps}
        visible={roommatesTour.showTour}
        onComplete={roommatesTour.completeTour}
      />
      {gateModalMounted && gateModalShown ? (
        <FeatureGateModal
          visible={!!gateModal}
          onClose={() => setGateModal(null)}
          onCompleteProfile={() => { setGateModal(null); (navigation as any).navigate('Profile', { screen: 'ProfileQuestionnaire' }); }}
          featureName={gateModalShown.feature}
          requiredTier={gateModalShown.requiredTier}
          currentTier={gateStatus.tier}
          nextItems={getItemsForTier(user, gateModalShown.requiredTier)}
        />
      ) : null}
      <QuickMatchQuestionPrompt surface="roommates" />
    
      <SuperMessageComposerModal
        visible={superComposerOpen && Boolean(currentProfile)}
        onClose={() => setSuperComposerOpen(false)}
        recipientUserId={currentProfile?.id ?? null}
        recipientName={currentProfile?.name ?? ''}
        recipientAvatar={currentProfile?.photos?.[0] ?? null}
        chargingEnabled={monFlags.superMessageChargingEnabled}
        onSent={(res) => {
          if (res.delivered) {
            showAlert({ title: 'Super message', message: SUPER_MESSAGE_COPY.sentToast(res.dailyRemaining ?? 0, res.dailyLimit ?? 5) });
            setCurrentIndex((i) => i + 1);
          } else {
            showAlert({ title: 'Super message', message: SUPER_MESSAGE_COPY.undeliveredReturned });
          }
        }}
      />
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 8,
    zIndex: 10,
  },
  navIconBtn: {
    width: 42,
    height: 42,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navIconBtnInner: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  citySelectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  filterIconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: palette.coral,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
  },
  filterChipsRow: {
    flexGrow: 0,
    flexShrink: 0,
  },
  filterChipsContent: {
    paddingHorizontal: 20,
    paddingBottom: 6,
    gap: 6,
  },
  filterChipDismissible: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    backgroundColor: 'rgba(255,107,91,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.3)',
  },
  filterChipDismissibleText: {
    fontSize: 14,
    fontWeight: '500',
    color: palette.coral,
  },
  lowProfileBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: BorderRadius.lg,
    backgroundColor: 'rgba(255,215,0,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.2)',
  },
  lowProfileBannerText: {
    flex: 1,
    fontSize: 14,
    color: '#FFD700',
    fontWeight: '500',
  },
  cardArea: {
    flex: 1,
    paddingHorizontal: 16,
    gap: 12,
    overflow: 'hidden',
    maxWidth: MAX_CARD_WIDTH + 32,
    alignSelf: 'center',
    width: '100%',
  },
  card: {
    flex: 1,
    borderRadius: 24,
    backgroundColor: theme.card,
  },
  // Wave 1 D3 P2: inner clip frame keeps rounded photo corners while the outer card keeps its Android elevation shadow.
  cardClip: {
    flex: 1,
    borderRadius: 24,
    overflow: 'hidden',
  },
  cardBoostedGlow: {
    shadowColor: palette.coral,
    shadowOpacity: 0.6,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
    borderWidth: 2,
    borderColor: 'rgba(255,107,91,0.4)',
  },
  cardHighlightedGlow: {
    borderWidth: 2,
    borderColor: 'rgba(255,107,91,0.5)',
    shadowColor: palette.coral,
    shadowOpacity: 0.4,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  cardGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '65%',
  },
  flagBtn: {
    position: 'absolute',
    top: 10,
    // Dec 25 2026: moved to the top-right. On the left it covered the start of the name on tall cards ("Liam B." -> "am B.").
    right: 14,
    zIndex: 10,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderWidth: 1,
    borderColor: theme.border,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 20,
  },
  deckLoopNote: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 96,
    zIndex: 40,
    alignItems: 'center',
  },
  deckLoopNoteText: {
    overflow: 'hidden',
    backgroundColor: 'rgba(17,17,17,0.88)',
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    textAlign: 'center',
  },
  cardMatchPill: {
    position: 'absolute',
    left: 14,
    top: 14,
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    zIndex: 12,
  },
  cardMatchPillText: {
    fontSize: 15,
    fontWeight: '800',
  },
  photoCountPill: {
    position: 'absolute',
    top: 30,
    right: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(17,17,17,0.62)',
    zIndex: 10,
  },
  photoCountPillText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  photoDots: {
    position: 'absolute',
    top: 14,
    left: 60,
    right: 60,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 5,
    zIndex: 10,
  },
  photoTapZones: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: '40%' as any,
    flexDirection: 'row' as const,
    zIndex: 5,
  },
  photoTapLeft: {
    flex: 1,
  },
  photoTapRight: {
    flex: 1,
  },
  photoDotBar: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  photoDotBarActive: {
    backgroundColor: 'rgba(255,255,255,0.9)',
  },
  onlineIndicatorContainer: {
    position: 'absolute',
    top: 14,
    right: 60,
    zIndex: 3,
  },
  onlineIndicator: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  boostedBadge: {
    position: 'absolute',
    top: 14,
    right: 14,
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(255,107,91,0.85)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    zIndex: 10,
  },
  boostedBadgeText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  cardInfo: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 18,
    paddingTop: 24,
  },
  verifiedCheckCard: {
    marginLeft: 6,
    backgroundColor: 'rgba(37, 99, 235, 0.2)',
    borderRadius: 10,
    padding: 2,
  },
  refBadgeCard: {
    marginLeft: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255,215,0,0.15)',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  refBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFD700',
  },
  bgBadgeCard: {
    marginLeft: 5,
    backgroundColor: 'rgba(34,197,94,0.15)',
    borderRadius: 10,
    padding: 3,
  },
  cardName: {
    fontSize: 26,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
    lineHeight: 30,
    marginBottom: 3,
    flexShrink: 1,
    textShadowColor: 'rgba(0,0,0,0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  alsoHostingTag: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, backgroundColor: 'rgba(123,94,167,0.92)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, marginTop: 4 },
  alsoHostingText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  cardJob: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 8,
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  cardBio: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.92)',
    lineHeight: 19,
    marginBottom: 12,
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  cardTags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  tagDark: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  tagDarkText: {
    fontSize: 14,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.85)',
  },
  tagMatch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 107, 91, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 91, 0.4)',
  },
  tagMatchText: {
    fontSize: 14,
    fontWeight: '600',
    color: palette.coral,
  },
  piLookingFor: {
    fontSize: 14,
    color: '#C62F28',
    fontStyle: 'italic',
    marginTop: 4,
    marginBottom: 2,
  },
  piSummaryRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 2,
  },
  piSummaryText: {
    fontSize: 14,
    color: theme.textSecondary,
    flex: 1,
    lineHeight: 17,
    fontStyle: 'italic',
  },
  piSummarySkeleton: {
    flex: 1,
    height: 14,
    justifyContent: 'center',
  },
  piSkeletonBar: {
    height: 10,
    backgroundColor: 'rgba(255,90,74,0.15)',
    borderRadius: 5,
  },
  piPickBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FFE9E6',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: '#FF5A4A',
  },
  piPickText: {
    color: '#C62F28',
    fontSize: 14,
    fontWeight: '700',
  },
  whyMatchButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFE9E6',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#FF5A4A',
  },
  whyMatchText: {
    color: '#C62F28',
    fontSize: 14,
    fontWeight: '600',
  },
  askAIPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFE9E6',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#FF5A4A',
  },
  askAIPillText: {
    color: palette.coral,
    fontSize: 14,
    fontWeight: '600',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingVertical: 8,
    paddingBottom: 90,
  },
  actionBtnSm: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2.5,
    backgroundColor: 'transparent',
  },
  actionBtnMd: {
    width: 58,
    height: 58,
    borderRadius: 29,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2.5,
    backgroundColor: 'transparent',
  },
  actionBtnLg: {
    width: 66,
    height: 66,
    borderRadius: 33,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2.5,
    backgroundColor: 'transparent',
  },
  actionUndo: {
    borderColor: theme.border,
    backgroundColor: theme.surface1,
  },
  actionPass: {
    borderColor: '#ff4d4d',
    backgroundColor: 'rgba(255,77,77,0.08)',
  },
  actionMsg: {
    borderColor: '#ff6b8a',
    backgroundColor: 'rgba(255,107,138,0.08)',
  },
  actionStar: {
    borderColor: '#5b8cff',
    backgroundColor: 'rgba(91,140,255,0.08)',
  },
  actionBtnSuperInterest: {
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: '#4A90E2',
    shadowOpacity: 0.5,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
    elevation: 8,
  },
  actionBtnSuperInterestGradient: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  superInterestLockBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardSuperInterestGlow: {
    borderWidth: 2,
    borderColor: '#4A90E2',
    shadowColor: '#4A90E2',
    shadowOpacity: 0.6,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  superInterestCardBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
    overflow: 'hidden',
  },
  superInterestCardLabel: {
    fontSize: 14,
    color: '#4A90E2',
    fontWeight: '600',
    marginTop: 2,
  },
  actionLike: {
    borderColor: '#2ecc71',
    backgroundColor: 'rgba(46,204,113,0.08)',
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xxl,
  },
  emptyTitle: {
    marginTop: Spacing.xl,
    marginBottom: Spacing.sm,
  },
  resetButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    borderRadius: BorderRadius.full,
  },
  matchOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255,107,107,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  vipModalContainer: {
    width: '100%',
    maxWidth: 400,
    borderRadius: BorderRadius.large,
    overflow: 'hidden',
  },
  vipModalHeader: {
    padding: Spacing.xxl,
    alignItems: 'center',
  },
  vipModalContent: {
    padding: Spacing.xl,
  },
  vipFeaturesList: {
    gap: Spacing.md,
  },
  vipFeatureItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  vipModalActions: {
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  vipModalButton: {
    paddingVertical: Spacing.lg,
    borderRadius: BorderRadius.medium,
    alignItems: 'center',
  },
  vipModalButtonSecondary: {
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.medium,
    alignItems: 'center',
    borderWidth: 1,
  },
  vipCancelButton: {
    paddingVertical: Spacing.lg,
    borderRadius: BorderRadius.medium,
    alignItems: 'center',
    borderWidth: 1,
  },
  vipUpgradeButton: {
    paddingVertical: Spacing.lg,
    borderRadius: BorderRadius.medium,
    alignItems: 'center',
  },
  priceCard: {
    padding: Spacing.xl,
    borderRadius: BorderRadius.medium,
    alignItems: 'center',
    marginBottom: Spacing.xl,
    borderWidth: 1,
  },
  pdPhotoWrap: {
    position: 'relative',
    width: '100%',
    height: 320,
    overflow: 'hidden',
  },
  pdPhoto: {
    width: SCREEN_WIDTH,
    height: 320,
  },
  pdPhotoGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 18,
    paddingBottom: 18,
    paddingTop: 80,
    gap: 6,
  },
  pdMatchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 5,
    marginBottom: 4,
  },
  pdMatchText: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.text,
  },
  pdName: {
    fontSize: 26,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -0.5,
  },
  pdSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  pdOccupation: {
    fontSize: 14,
    color: theme.textSecondary,
    fontWeight: '500',
  },
  pdVerifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(46,204,113,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(46,204,113,0.3)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pdVerifiedText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#2ecc71',
  },
  pdZodiacPill: {
    backgroundColor: 'rgba(255,176,0,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255,176,0,0.35)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pdZodiacText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#c084fc',
  },
  pdDots: {
    position: 'absolute',
    bottom: 70,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 5,
  },
  pdDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  pdDotActive: {
    backgroundColor: '#fff',
    width: 18,
  },
  pdCloseBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdStatStrip: {
    flexDirection: 'row',
    backgroundColor: theme.card,
    marginHorizontal: 18,
    marginTop: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
    overflow: 'hidden',
  },
  pdStat: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    gap: 4,
  },
  pdStatBorder: {
    borderRightWidth: 1,
    borderRightColor: theme.borderSubtle,
  },
  pdStatValue: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
    textAlign: 'center',
  },
  pdStatLabel: {
    fontSize: 14,
    color: theme.textFaint,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  pdSection: {
    paddingHorizontal: 18,
    marginTop: 20,
    gap: 10,
  },
  pdSectionLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.textFaint,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  pdCard: {
    backgroundColor: theme.card,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
  },
  pdBioText: {
    fontSize: 14,
    color: theme.textMuted,
    lineHeight: 22,
  },
  pdPillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pdLifestylePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  pdLifestylePillText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
  },
  pdActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: theme.borderSubtle,
    backgroundColor: theme.background,
    gap: 14,
  },
  pdActionPass: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.border,
  },
  pdActionInterested: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: palette.coral,
    borderRadius: 16,
    paddingVertical: 15,
  },
  pdActionInterestedText: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: 0.2,
  },
  pdActionMessage: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.border,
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
    alignSelf: 'center' as const,
    marginBottom: 20,
  },
  boostSheetHeader: {
    alignItems: 'center' as const,
    marginBottom: 20,
  },
  boostSheetIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'transparent',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginBottom: 14,
  },
  boostSheetTitle: {
    fontSize: 19,
    fontWeight: '800' as const,
    color: theme.text,
    textAlign: 'center' as const,
    marginBottom: 6,
  },
  boostSheetDesc: {
    fontSize: 14,
    color: theme.textSecondary,
    textAlign: 'center' as const,
    lineHeight: 19,
  },
  boostSheetNote: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center' as const,
    marginBottom: 16,
  },
  boostSheetPriceRow: {
    alignItems: 'center' as const,
    marginBottom: 18,
    paddingVertical: 14,
    backgroundColor: theme.surface1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
  },
  boostSheetPrice: {
    fontSize: 26,
    fontWeight: '800' as const,
    color: palette.coral,
    marginBottom: 2,
  },
  boostSheetPriceSub: {
    fontSize: 14,
    color: theme.textFaint,
  },
  boostSheetCta: {
    borderRadius: 14,
    overflow: 'hidden' as const,
    marginBottom: 10,
  },
  boostSheetCtaGrad: {
    height: 50,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: 14,
  },
  boostSheetCtaText: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: theme.text,
  },
  boostSheetDismiss: {
    height: 44,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  boostSheetDismissText: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: theme.textFaint,
  },
  boostTierRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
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
    fontWeight: '700' as const,
    color: theme.text,
  },
  boostTierSub: {
    fontSize: 14,
    color: theme.textFaint,
    marginTop: 3,
  },
  boostTierPrice: {
    fontSize: 16,
    fontWeight: '800' as const,
    color: palette.coral,
  },
  boostTierBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  boostTierBadgeText: {
    fontSize: 14,
    fontWeight: '800' as const,
    color: theme.text,
  },
  bestMatchBanner: {
    marginHorizontal: Spacing.md,
    marginBottom: 8,
  },
  bestMatchCard: {
    borderRadius: 16,
    padding: 14,
  },
  bestMatchHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    marginBottom: 10,
  },
  bestMatchLabel: {
    fontSize: 14,
    fontWeight: '800' as const,
    color: palette.coral,
    letterSpacing: 1,
  },
  bestMatchContent: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
  },
  bestMatchAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.borderLight,
  },
  bestMatchInfo: {
    flex: 1,
  },
  bestMatchName: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: theme.text,
  },
  bestMatchReason: {
    fontSize: 14,
    color: theme.textSecondary,
    marginTop: 2,
  },
  bestMatchScoreWrap: {
    alignItems: 'center' as const,
  },
  bestMatchScoreNum: {
    fontSize: 22,
    fontWeight: '800' as const,
    color: palette.coral,
  },
  bestMatchScoreLabel: {
    fontSize: 14,
    color: theme.textSecondary,
    fontWeight: '600' as const,
  },
  findInDeckBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    marginTop: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,107,91,0.1)',
  },
  findInDeckText: {
    fontSize: 14,
    fontWeight: '700' as const,
    color: palette.coral,
  },
  lockedBestMatchBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    marginHorizontal: Spacing.md,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: theme.card,
    borderRadius: 12,
  },
  lockedBestMatchText: {
    fontSize: 14,
    color: theme.textSecondary,
    flex: 1,
  },
  completionBannerWrap: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    marginHorizontal: Spacing.md,
    marginBottom: 10,
    paddingVertical: 14,
    paddingLeft: 16,
    paddingRight: 36,
    backgroundColor: 'rgba(232, 68, 74, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(232, 68, 74, 0.35)',
    borderRadius: 14,
  },
  completionBannerLeft: {
    flex: 1,
    gap: 8,
  },
  completionBannerTitle: {
    fontSize: 14,
    fontWeight: '700' as const,
    color: theme.text,
  },
  completionBarTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.surface3,
    overflow: 'hidden' as const,
  },
  completionBarFill: {
    height: '100%' as any,
    borderRadius: 2,
  },
  completionDismissBtn: {
    position: 'absolute' as const,
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  firstSessionOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    paddingHorizontal: 32,
  },
  firstSessionCard: {
    width: '100%' as any,
    backgroundColor: theme.card,
    borderRadius: 24,
    paddingVertical: 40,
    paddingHorizontal: 28,
    alignItems: 'center' as const,
  },
  firstSessionCloseBtn: {
    position: 'absolute' as const,
    top: 14,
    right: 14,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.surface3,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    zIndex: 1,
  },
  firstSessionIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(255,107,91,0.12)',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginBottom: 20,
  },
  firstSessionTitle: {
    fontSize: 22,
    fontWeight: '800' as const,
    color: theme.text,
    marginBottom: 8,
    textAlign: 'center' as const,
  },
  firstSessionSub: {
    fontSize: 14,
    color: theme.textSecondary,
    textAlign: 'center' as const,
    lineHeight: 21,
    marginBottom: 28,
  },
  firstSessionPrimary: {
    width: '100%' as any,
    marginBottom: 14,
  },
  firstSessionPrimaryGrad: {
    height: 52,
    borderRadius: 16,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
  },
  firstSessionPrimaryText: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: theme.text,
  },
  swipeLimitOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.88)',
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    paddingHorizontal: 32,
  },
  swipeLimitCard: {
    width: '100%' as any,
    backgroundColor: theme.card,
    borderRadius: 24,
    paddingVertical: 36,
    paddingHorizontal: 28,
    alignItems: 'center' as const,
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.15)',
  },
  swipeLimitIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255,107,91,0.12)',
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    marginBottom: 16,
  },
  swipeLimitTitle: {
    fontSize: 20,
    fontWeight: '700' as const,
    color: theme.text,
    textAlign: 'center' as const,
    marginBottom: 8,
  },
  swipeLimitMessage: {
    fontSize: 14,
    color: theme.textMuted,
    textAlign: 'center' as const,
    lineHeight: 20,
    marginBottom: 8,
  },
  swipeLimitTimer: {
    fontSize: 14,
    color: palette.coral,
    fontWeight: '600' as const,
    marginBottom: 24,
  },
  swipeLimitUpgradeBtn: {
    width: '100%' as any,
    height: 52,
    borderRadius: 16,
    backgroundColor: palette.coral,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    marginBottom: 12,
  },
  swipeLimitUpgradeBtnText: {
    fontSize: 16,
    fontWeight: '700' as const,
    color: theme.text,
  },
  swipeLimitDismissBtn: {
    paddingVertical: 10,
  },
  swipeLimitDismissText: {
    fontSize: 14,
    color: theme.textFaint,
    fontWeight: '500' as const,
  },
  pairListingSuggestion: {
    marginTop: 10,
    backgroundColor: 'rgba(255, 107, 91, 0.08)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 91, 0.15)',
    padding: 10,
  },
  pairListingHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    marginBottom: 6,
  },
  pairListingHeaderText: {
    fontSize: 14,
    fontWeight: '700' as const,
    color: 'rgba(255, 107, 91, 0.7)',
    textTransform: 'uppercase' as const,
    letterSpacing: 0.5,
    flex: 1,
  },
  pairListingPromoted: {
    height: 16,
    paddingHorizontal: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(96, 165, 250, 0.15)',
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 3,
  },
  pairListingPromotedText: { color: '#60a5fa', fontSize: 14, fontWeight: '800' as const },
  pairListingContent: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  pairListingThumb: {
    width: 40,
    height: 40,
    borderRadius: 8,
  },
  pairListingInfo: {
    flex: 1,
  },
  pairListingTitle: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: theme.text,
  },
  pairListingPrice: {
    fontSize: 14,
    color: theme.textSecondary,
    marginTop: 1,
  },
});

/** Paid renter plans: 'roommate_swipe' gate (blur); unchanged while RENTER_PAYWALL_ENABLED is OFF. */

/** Color-coded roommate detail match pill (Dec 28 2026). "New" is handled by the caller when confidence < 0.3. */
function nativeDetailMatchTone(score: number, confidence?: number): { bg: string; fg: string } {
  if (typeof confidence === 'number' && confidence < 0.3) return { bg: '#FFF0EE', fg: '#C62F28' };
  if (score >= 80) return { bg: '#3ECF8E', fg: '#111111' };
  if (score >= 65) return { bg: '#FFB000', fg: '#111111' };
  if (score >= 50) return { bg: '#FB923C', fg: '#111111' };
  return { bg: '#FF5A4A', fg: '#111111' };
}

export const RoommatesScreen = Platform.OS === 'web' ? RoommatesScreenInner : withRenterGate(RoommatesScreenInner, 'roommate_swipe', 'blur');

const nativeSwipeStyles = StyleSheet.create({
  stamp: { position: 'absolute', top: 28, zIndex: 5, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 3, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.92)' },
  stampRight: { left: 18, borderColor: '#0F7A3D', transform: [{ rotate: '-12deg' }] },
  stampLeft: { right: 18, borderColor: '#4B5563', transform: [{ rotate: '12deg' }] },
  stampText: { fontSize: 22, fontWeight: '800', letterSpacing: 1 },
  hud: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 6, gap: 6, maxWidth: 560, width: '100%', alignSelf: 'center' },
  hudRank: { fontSize: 14, fontWeight: '700', color: '#111111' },
  hudSignals: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { backgroundColor: '#FFF5F4', borderWidth: 1, borderColor: '#FFD9D4', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, maxWidth: '100%' },
  pillText: { fontSize: 14, fontWeight: '600', color: '#111111' },
});


// Roommate Detail D3 tap-through (Dec 27 2026), matching the locked R1 Clean Profile card, on native iOS + Android.
// Dark mode keeps dark surfaces (native Light / Dark / System preference); coral always carries #111111 ink.
const roommateDetailD3 = (isDark: boolean, theme: any) => isDark ? {
  dark: true,
  canvas: theme.background,
  card: theme.card,
  border: theme.borderSubtle || 'rgba(255,255,255,0.12)',
  ink: theme.text,
  ink2: theme.textSecondary,
  fallback: theme.card,
  chip: 'rgba(255,255,255,0.08)',
  green: '#5FD6A0',
  greenBg: 'rgba(62,207,142,0.16)',
  concern: '#FFC266',
} : {
  dark: false,
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  border: '#E4E6EB',
  ink: '#111111',
  ink2: '#4A4F55',
  fallback: '#E4E6EB',
  chip: '#F5F6F8',
  green: '#0F6B3F',
  greenBg: '#E7F6EE',
  concern: '#7A4100',
};

const createDetailD3Styles = (d: ReturnType<typeof roommateDetailD3>) => StyleSheet.create({
  topBar: { backgroundColor: d.card, borderBottomWidth: 1, borderBottomColor: d.border },
  topBarRow: { height: 48, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8 },
  topTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700', color: d.ink },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: d.card, borderWidth: 1, borderColor: d.border },
  // Android: elevation lives on the outer wrapper (no overflow hidden); clipping lives on the inner view.
  heroShadow: {
    borderRadius: 16, backgroundColor: d.fallback,
    ...Platform.select({
      android: { elevation: 2 },
      ios: { shadowColor: '#111111', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
      default: {},
    }),
  },
  heroClip: { height: 372, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: d.border, backgroundColor: d.fallback },
  heroTopLeft: { position: 'absolute', top: 12, left: 12 },
  heroTopRight: { position: 'absolute', top: 12, right: 12, maxWidth: '60%' },
  rmPill: { minHeight: 28, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 999, backgroundColor: '#111111' },
  rmPillText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', letterSpacing: 0.6 },
  hoodPill: { minHeight: 28, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.93)' },
  hoodPillText: { color: '#111111', fontSize: 14, fontWeight: '700', letterSpacing: 0.4 },
  arrow: { position: 'absolute', top: '50%', marginTop: -22, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center' },
  dots: { position: 'absolute', bottom: 14, left: 0, right: 0, flexDirection: 'row', gap: 6, justifyContent: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.55)' },
  dotActive: { backgroundColor: '#FFFFFF', width: 18 },
  counter: { position: 'absolute', bottom: 10, right: 10, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(17,17,17,0.78)' },
  counterText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  gridBtn: { position: 'absolute', bottom: 10, left: 10, minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(17,17,17,0.78)' },
  gridBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  card: {
    backgroundColor: d.card, borderRadius: 16, borderWidth: 1, borderColor: d.border, padding: 16,
    ...Platform.select({
      android: { elevation: 2 },
      ios: { shadowColor: '#111111', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
      default: {},
    }),
  },
  idTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  name: { fontSize: 24, fontWeight: '800', color: d.ink, letterSpacing: -0.3, flexShrink: 1 },
  matchBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: d.greenBg },
  matchBadgeText: { fontSize: 14, fontWeight: '800', color: d.green },
  idBudget: { marginTop: 6, fontSize: 18, fontWeight: '800', color: d.ink },
  idLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 12, rowGap: 6, marginTop: 8 },
  idHood: { fontSize: 14, fontWeight: '800', color: d.dark ? '#FF8A80' : '#C62F28', letterSpacing: 0.4 },
  idItem: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  idItemText: { fontSize: 14, color: d.ink2, flexShrink: 1 },
  zodiacPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, backgroundColor: '#FFF8EB', borderWidth: 1, borderColor: '#F3D9A4' },
  zodiacText: { fontSize: 14, fontWeight: '700', color: '#7A4100' },
  statStrip: {
    flexDirection: 'row', backgroundColor: d.card, borderRadius: 16, borderWidth: 1, borderColor: d.border,
    ...Platform.select({ android: { elevation: 2 }, ios: { shadowColor: '#111111', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } }, default: {} }),
  },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 14, paddingHorizontal: 4, gap: 4 },
  statBorder: { borderLeftWidth: 1, borderLeftColor: d.border },
  statValue: { fontSize: 14, fontWeight: '700', color: d.ink, textAlign: 'center' },
  statLabel: { fontSize: 14, color: d.ink2, fontWeight: '500' },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: d.ink },
  bioText: { fontSize: 15, color: d.ink, lineHeight: 23 },
  ownWords: { padding: 14, backgroundColor: d.dark ? 'rgba(255,90,74,0.10)' : '#FFF6F5', borderRadius: 12, borderLeftWidth: 3, borderLeftColor: palette.coral },
  ownWordsLabel: { color: d.dark ? '#FF8A80' : '#C62F28', fontSize: 14, fontWeight: '700', letterSpacing: 0.5, marginBottom: 6 },
  ownWordsText: { color: d.ink, fontSize: 14, lineHeight: 21, fontStyle: 'italic' },
  piWant: { padding: 14, backgroundColor: d.dark ? 'rgba(255,90,74,0.10)' : '#FFF1EF', borderRadius: 12, borderLeftWidth: 3, borderLeftColor: '#FF5A4A' },
  lifeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  lifeCell: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, flexBasis: '46%', flexGrow: 1, minWidth: 130, padding: 10, backgroundColor: d.dark ? 'rgba(255,255,255,0.04)' : '#FAFAFB', borderRadius: 12, borderWidth: 1, borderColor: d.border },
  piShadow: {
    borderRadius: 16, backgroundColor: d.card,
    ...Platform.select({ android: { elevation: 2 }, ios: { shadowColor: '#111111', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } }, default: {} }),
  },
  piClip: { borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: d.border, backgroundColor: d.card },
  piHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#FFF1EF', borderBottomWidth: 1, borderBottomColor: '#FF5A4A' },
  piMark: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' },
  piMarkText: { fontSize: 18, fontWeight: '800', color: '#C62F28' },
  piTitle: { fontSize: 14, fontWeight: '800', color: '#111111', letterSpacing: 0.8, textTransform: 'uppercase' },
  piScore: { fontSize: 18, fontWeight: '800', color: '#111111' },
  dock: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 10, borderTopWidth: 1, borderTopColor: d.border, backgroundColor: d.card },
  dockCircle: { width: 50, height: 50, borderRadius: 25, backgroundColor: d.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: d.border },
  dockInterested: { flex: 1, minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: palette.coral, borderRadius: 14, paddingVertical: 14 },
  dockInterestedText: { fontSize: 16, fontWeight: '800', color: '#111111', letterSpacing: 0.2 },
});
