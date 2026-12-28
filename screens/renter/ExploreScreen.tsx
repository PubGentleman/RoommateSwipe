import MoveBasicsNudge from '../../components/MoveBasicsNudge';
import { getSessionHiddenListingIds, hideListingForSession, subscribeSessionHiddenListings } from '../../utils/hiddenListingsSession';
import { getGroupRoomsNeeded } from '../../utils/groupUtils';
import { listingPassesLeaseFilter } from '../../supabase/functions/_shared/matching/listingFit';
import { getSavedListingIds, saveListing, unsaveListing } from '../../services/savedListingService';
import { DepositLine } from '../../components/DepositRow';
import { stripDepositLines } from '../../utils/money';
import { sendListingInterest } from '../../services/listingInterestService';
import { startListingInquiry } from '../../services/listingInquiryService';
import { sendMessage as sendSupabaseMessage } from '../../services/messageService';
import { BETA_MODE } from '../../constants/betaConfig';
import { conversationIdForMatch, chatParamsForMatch } from '../../utils/chatRoute';
import { RENTER_INTEREST_CARDS_SELECT, mapRemoteInterestCard, formatRenterBudgetSnapshot, shouldShowUpgradeBanner, isLocalInterestConvId } from '../../utils/inquiryChatSync';
import { roomKindOf, leaseKindOf } from '../../utils/listingKinds';
import { useKeepMountedWhileClosing, useLastPresent } from '../../hooks/useKeepMountedWhileClosing';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, FlatList, Modal, TextInput, ScrollView, Switch, ActivityIndicator, KeyboardAvoidingView, Platform, Dimensions, useWindowDimensions } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { ListingPhoto, firstListingPhoto } from '../../components/ListingPhoto';
import { PricePickerPair, STANDARD_MAX_VALUE } from '../../components/PricePicker';
import Animated, { useSharedValue, useAnimatedScrollHandler, useAnimatedStyle, interpolate, Extrapolation } from 'react-native-reanimated';
import { Feather } from '../../components/VectorIcons';
import { Feather as ExpoFeather } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { FitWithHostRow } from '../../components/HostMatchScore';
import { useMyApartmentFit } from '../../hooks/useMyApartmentFit';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { ThemedText } from '../../components/ThemedText';
import { ThemedView } from '../../components/ThemedView';
import { WalkScoreBadge } from '../../components/WalkScoreBadge';
import { InterestConfirmationModal } from '../../components/InterestConfirmationModal';
import { PaywallSheet } from '../../components/PaywallSheet';
import { LockedFeatureOverlay, PlanBadgeInline } from '../../components/LockedFeatureOverlay';
import { normalizeRenterPlan, getRenterPlanLimits } from '../../constants/renterPlanLimits';
import { getPlanLimits, type HostPlan } from '../../constants/planLimits';
import { useTheme } from '../../hooks/useTheme';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { recordPiBrowseContext } from '../../utils/piStarterPrompts';
import { useCityContext } from '../../contexts/CityContext';
import { recordInBrowseCity } from '../../constants/launchCities';
import { Colors, Spacing, BorderRadius, Typography } from '../../constants/theme';
import { StorageService } from '../../utils/storage';
import { getListing, getListings, mapListingToProperty, recordListingView } from '../../services/listingService';
import { trackListingView, trackListingSave, trackInterestSent, trackSearchFilter, trackNeighborhoodSearch } from '../../utils/demandTracking';
import { getDiscoverableGroupsForListing } from '../../services/groupService';
import { getUserPreformedGroup, addToShortlist } from '../../services/preformedGroupService';
import { Property, PropertyFilter, AdvancedPropertyFilter, User, RoommateProfile, InterestCard, Conversation, Group } from '../../types/models';
import AdvancedFilterSheet from '../../components/AdvancedFilterSheet';
import { SearchModeSwitcherPill } from '../../components/SearchModeSwitcherPill';
import { MarketplaceGridCard } from '../../components/MarketplaceGridCard';
import { CardPhotoCarousel } from '../../components/CardPhotoCarousel';
import { CardHostRow } from '../../components/CardHostRow';
import { ApartmentCardPhotoActions } from '../../components/ApartmentCardPhotoActions';
import { ApartmentCardActionBar } from '../../components/ApartmentCardActionBar';
import { ApartmentCardMetaBadges } from '../../components/ApartmentCardMetaBadges';
import { fetchListingHostPreviews, hostKeyOf } from '../../services/listingHostPreviewService';
import { fetchListingInterestCounts, fetchMyInterestedListingIds } from '../../services/listingInterestCountService';
import type { CardHostIdentity } from '../../utils/cardHostIdentity';
import { listingCardFactChips } from '../../utils/cardFacts';
import {
  formatUpfrontCostTag,
  formatFreshnessBadge,
  extractDealbreakers,
  dedupeFactChips,
  formatPerPersonSplit,
  optimisticInterestCount,
  shareListing,
} from '../../utils/apartmentCardMeta';
import { ListingTypeTag, SubwayBullets } from '../../components/ui/DirectionACard';
import { PiBadge, PI_POWERED_LABEL } from '../../components/ui/PiBadge';
import { getListingTypeTagLabel } from '../../theme/rhomeTokens';
import { apartmentDetailD3 } from '../../components/listingDetail/apartmentDetailD3';
import { PlaceWithMyGroupCard } from '../../components/PlaceWithMyGroupCard';
import {
  NATIVE_D3_TOKENS,
  computeMarketplaceGridLayout,
  getVisibleMarketplacePills,
  matchesMarketplaceSearchQuery,
  buildPlaceWithMyGroupSummary,
  type MarketplaceModeKey,
} from '../../utils/nativeMarketplaceLayout';
import {
  getGroupVotes,
  setGroupVote,
  groupShortlistFromTallies,
  type VoteTally,
} from '../../services/groupFeaturesService';
import { markMatchesSeen, SavedSearchFilters } from '../../services/savedSearchService';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { formatMoveInDate, calculateCompatibility, getMatchQualityColor, getGenderSymbol, formatLocation } from '../../utils/matchingAlgorithm';
import { generateRecommendations, RecommendationSection } from '../../utils/recommendationEngine';
import RecommendationSectionComponent from '../../components/RecommendationSection';
import { calculateListingMatchScore, ListingMatchInput } from '../../utils/listingMatchScore';
import { getNeighborhoodsByCity, getAllCities, NEIGHBORHOODS } from '../../utils/locationData';
import { fetchAreaInfo, formatNearestAmenity, AreaInfo, NearbyAmenity } from '../../services/neighborhoodService';
import { getZodiacSymbol } from '../../utils/zodiacUtils';
import { getBoostRotationIndex } from '../../utils/boostRotation';
import { getTransitLinesForListing, parseTransitStop } from '../../utils/transitLineParser';
import { useMyTransit } from '../../hooks/useMyTransit';
import { transitForCard } from '../../utils/transitFit';
import { initImpressionTracking, stopImpressionTracking, trackImpression, flushImpressions } from '../../services/boostImpressionService';
import { getAgentsWithCriticalStatus } from '../../services/responseTrackingService';
import { shouldShowMatchScore, getHostBadgeLabel, getHostBadgeColor, getHostBadgeIcon } from '../../utils/hostTypeUtils';
import type { HostType } from '../../utils/hostTypeUtils';
import InteractiveMapView from '../../components/InteractiveMapView';
import { RhomeAISheet } from '../../components/RhomeAISheet';
import { PiAskListingBreakdown } from '../../components/pi/PiAskListingBreakdown';
import { SortedByFitBar, FitReasonLine } from '../../components/pi/SortedByFitBar';
import { sortListingsByFit, sortedByFitInputsFromProfile, sortedByFitListingOf, type SortedByFitInputs } from '../../utils/sortedByFit';
import { fetchMyProfileRow as fetchMyProfileRowForFit } from '../../lib/publicColumns';
import { RhomeLogo } from '../../components/RhomeLogo';
import { AppHeader, HeaderIconButton } from '../../components/AppHeader';
import { NativeDiscoverFilterStrip, useNativeDiscoverSearch } from '../../components/NativeDiscoverChrome';
import { placesMapToggleChip } from '../../utils/placesMapToggle';
import { useDiscoverEmbedded } from '../../contexts/DiscoverEmbedContext';
import { useFeedBadge } from '../../contexts/FeedBadgeContext';
import { AIFloatingButton } from '../../components/AIFloatingButton';
import { NeighborhoodAISheet } from '../../components/NeighborhoodAISheet';
import { PropertyReviewsScreen } from '../shared/PropertyReviewsScreen';
import { WriteReviewSheet } from '../../components/WriteReviewSheet';
import { HostReviewsScreen } from '../shared/HostReviewsScreen';
import CompatibilityBreakdownSheet from '../../components/CompatibilityBreakdownSheet';
import InsightChip from '../../components/InsightChip';
import InsightStack from '../../components/InsightStack';
import { generateAlgorithmicInsights, selectCardInsight } from '../../services/quickInsightService';
import { getReviewSummary, submitReview, checkReviewEligibility, ReviewSummary } from '../../services/reviewService';
import { ReportBlockModal } from '../../components/ReportBlockModal';
import { InquiryModal } from '../../components/InquiryModal';
import { VisitRequestModal } from '../../components/VisitRequestModal';
import { submitDetailedReport, blockUser as blockUserRemote } from '../../services/moderationService';
import ForYouCard from '../../components/ForYouCard';
import { getForYouListings, trackListingInteraction, getForYouLimit, RecommendedListing } from '../../services/recommendationService';

import { useNotificationContext } from '../../contexts/NotificationContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { shouldShowRoommateFeatures } from '../../utils/renterIntentUtils';
import {
  ALL_AMENITIES,
  AMENITY_CATEGORIES,
  AmenityCategory,
  normalizeLegacyAmenity,
  amenityDisplayLabel,
  amenityIcon,
} from '../../constants/amenities';
import { HostBadge } from '../../components/HostBadge';
import { useHostBadge, BADGE_CONFIG, HostBadgeType } from '../../hooks/useHostBadge';
import CoachMarkOverlay from '../../components/CoachMark';
import { displayNameOf } from '../../utils/displayName';
import { getProfileGateStatus, getItemsForTier, ProfileTier } from '../../utils/profileGate';
import FeatureGateModal from '../../components/FeatureGateModal';
import { useTourSetup } from '../../hooks/useTourSetup';
import { TOUR_CONTENT } from '../../constants/tourSteps';
import { createErrorHandler } from '../../utils/errorLogger';
import ApartmentInquirySheet from '../../components/wholeApartment/ApartmentInquirySheet';
import { LIGHT as WA_LIGHT, DARK as WA_DARK, Btn as WABtn } from '../../components/wholeApartment/ui';
import RoomsList from '../../components/rooms/RoomsList';
import RoomInterestSheet from '../../components/rooms/RoomInterestSheet';
import ApplicationDraftSheet from '../../components/ApplicationDraftSheet';
import { canShowApplicationDraft } from '../../utils/applicationDraft';
import { ROOMS_FOR_RENT_ENABLED } from '../../constants/roomsForRentFlag';
import { fetchRoomsForListings, fetchMyRoomInterests } from '../../services/listingRoomsService';
import { roomsCardPrice, anyRoomInBudget, openRooms } from '../../utils/roomsForRent';
import { isWholeRenterProfile, isWholeUnit, shouldShowGroupFeatures, listingEligibleForGroup } from '../../utils/wholeApartment';
import { palette } from '../../constants/tokens';
const ACCENT = palette.coral;

const AnimatedFlatList = Animated.createAnimatedComponent(FlatList);

const QUICK_FILTERS = [
  { key: 'under2k', label: 'Under $2k', icon: 'dollar-sign' as const },
  { key: 'petFriendly', label: 'Pet Friendly', icon: 'heart' as const },
  // CTO-64: Lease/Sublet live only in LEASE_TYPE_CHIPS (they were shown twice).
  { key: 'noFee', label: 'No Fee', icon: 'slash' as const },
  { key: 'availableNow', label: 'Available Now', icon: 'clock' as const },
];

const LISTING_TYPE_CHIPS: { key: string; label: string; icon: 'user' | 'users' | 'home' | 'file-text' | 'clock' }[] = [
  { key: 'entire', label: 'Entire Unit', icon: 'home' },
  { key: 'room', label: 'Private Room', icon: 'user' },
  { key: 'shared_room', label: 'Shared Room', icon: 'users' },
];

const LEASE_TYPE_CHIPS: { key: string; label: string; icon: 'file-text' | 'clock' }[] = [
  { key: 'lease', label: 'Lease', icon: 'file-text' },
  { key: 'sublet', label: 'Sublet', icon: 'clock' },
];

const LISTING_TYPE_OPTIONS = [
  { key: 'any' as const, icon: 'grid' as const, label: 'Any Type' },
  { key: 'entire' as const, icon: 'home' as const, label: 'Entire Unit' },
  { key: 'room' as const, icon: 'user' as const, label: 'Private Room' },
  { key: 'shared_room' as const, icon: 'users' as const, label: 'Shared Room' },
  { key: 'sublet' as const, icon: 'clock' as const, label: 'Sublet' },
];

const AVATAR_GRADIENTS: [string, string][] = [
  ['#C62F28', '#9A241E'],
  ['#7A4B00', '#5C3800'],
  [palette.coral, '#e83a2a'],
  ['#2ecc71', '#1aa355'],
  ['#ffd700', '#ff9500'],
  [palette.amber, palette.amberText],
];

const getInitials = (name: string) => {
  const parts = name.split(' ');
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.substring(0, 2).toUpperCase();
};

const getAvatarGradient = (id: string): [string, string] => {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = ((hash << 5) - hash) + id.charCodeAt(i);
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
};

import WebExploreScreen from '../web/WebExploreScreen';
import { nameWithAge, liveInHostAgeForListing } from '../../utils/ageDisplay';
import { isStrictEntireApartmentSeeker, shouldShowListingCompatibility, NYC_POPULAR_LOCATIONS } from '../../utils/exploreFilters';
export const ExploreScreen = () => {
  if (Platform.OS === 'web') return <WebExploreScreen />;
  const { theme, isDark } = useTheme();
  const styles = createStyles(theme);
  const webStyles = createWebStyles(theme);
  const { user, canSendInterest, canSendSuperInterest, canViewListing, useListingView, blockUser: blockUserLocal } = useAuth();
  // The renter's own preferred lines + private work/study place (never shown to others, never sent to AI): for "About X min to work" on cards and the fit score.
  const myTransit = useMyTransit();
  const navigation = useNavigation();
  // The renter's own apartment fit (computed on the device from their own needs; hosts never see it). No AI.
  const myFit = useMyApartmentFit();
  const openFitPrefs = useCallback(() => { try { (navigation as any).navigate('Profile', { screen: 'ApartmentPreferences' }); } catch { /* no-op */ } }, [navigation]);
  const route = useRoute<any>();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isWebDesktop = Platform.OS === 'web' && windowWidth >= 1024;
  const { unreadFeedCount } = useFeedBadge();
  const { refreshUnreadCount } = useNotificationContext();
  const { alert: showAlert, confirm } = useConfirm();
  const [properties, setProperties] = useState<Property[]>([]);
  const [filteredProperties, setFilteredProperties] = useState<Property[]>([]);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<Set<AmenityCategory>>(new Set(['unit_features']));
  const [filters, setFilters] = useState<AdvancedPropertyFilter>({});
  // Explore "Sorted by Fit" (CTO-61): renter-controlled sort over 5 neutral inputs; never hides a listing.
  const [fitSortOn, setFitSortOn] = useState(false);
  const [fitInputs, setFitInputs] = useState<SortedByFitInputs>({ budgetMax: null });
  useEffect(() => {
    if (!user?.id) return;
    fetchMyProfileRowForFit().then(({ data }) => {
      setFitInputs((cur) => ({ ...sortedByFitInputsFromProfile(data, { maxCommuteMin: myTransit.maxCommuteMin ?? null }), weights: cur.weights }));
    }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, myTransit.maxCommuteMin]);
  useEffect(() => {
    if ((route.params as any)?.piSortByFit) {
      setFitSortOn(true);
      try { (navigation as any).setParams({ piSortByFit: undefined }); } catch { /* ignore */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(route.params as any)?.piSortByFit]);
  useEffect(() => {
    if (filters.sortBy === 'fit') setFitSortOn(true);
    else if (filters.sortBy && filters.sortBy !== 'relevance') setFitSortOn(false);
  }, [filters.sortBy]);
  const fitRanked = useMemo(() => {
    if (!fitSortOn) return null;
    return sortListingsByFit(filteredProperties, fitInputs, (p: any) => ({
      ...sortedByFitListingOf(p),
      commuteMin: (() => { try { return transitForCard({ coordinates: p.coordinates, neighborhood: p.neighborhood, transitInfo: p.transitInfo }, myTransit).commuteMin ?? null; } catch { return null; } })(),
    }));
  }, [fitSortOn, filteredProperties, fitInputs, myTransit]);
  const fitReasonById = useMemo(() => new Map((fitRanked ?? []).map((r) => [String(r.item.id), r])), [fitRanked]);
  // Apartment Detail D3: listings hidden from the detail screen stay hidden in this feed for the session.
  const [hiddenListingIds, setHiddenListingIds] = useState<Set<string>>(() => new Set(getSessionHiddenListingIds()));
  useEffect(() => subscribeSessionHiddenListings(() => setHiddenListingIds((prev) => new Set([...prev, ...getSessionHiddenListingIds()]))), []);
  // Apartment Detail D3 (Dec 27 2026): top-bar overflow menu + hero pager control.
  const [detailMenuOpen, setDetailMenuOpen] = useState(false);
  const detailPhotoRef = useRef<ScrollView>(null);
  const { width: detailWinWidth } = useWindowDimensions();
  const [interestCountsById, setInterestCountsById] = useState<Record<string, number>>({});
  const [myInterestedIds, setMyInterestedIds] = useState<Set<string>>(() => new Set());
  const hideListing = useCallback((id: string) => {
    hideListingForSession(id);
    setHiddenListingIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);
  const displayProperties = useMemo(() => {
    const base = fitRanked ? fitRanked.map((r) => r.item) : filteredProperties;
    return hiddenListingIds.size ? base.filter((p) => !hiddenListingIds.has(p.id)) : base;
  }, [fitRanked, filteredProperties, hiddenListingIds]);
  const [tempFilters, setTempFilters] = useState<AdvancedPropertyFilter>({});
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  // CTO-145: renter-side Application Draft Helper (prefill-only).
  const [draftSheetOpen, setDraftSheetOpen] = useState(false);
  const [criticalAgentIds, setCriticalAgentIds] = useState<string[]>([]);
  const [showPropertyDetail, setShowPropertyDetail] = useState(false);
  // Pi intelligent starter pills: remember coarse browse context (listing kind + neighborhood only).
  useEffect(() => {
    if (!showPropertyDetail || !selectedProperty) return;
    const sp: any = selectedProperty;
    recordPiBrowseContext(user?.id, { topic: 'listing', whole: isWholeUnit(sp), neighborhood: sp.neighborhood ?? null }).catch(() => { /* ignore */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPropertyDetail, selectedProperty?.id]);
  const [hostReviewsTarget, setHostReviewsTarget] = useState<{ id: string; name: string } | null>(null);
  const hostReviewsMounted = useKeepMountedWhileClosing(!!hostReviewsTarget);
  const hostReviewsShown = useLastPresent(hostReviewsTarget);
  const [showNeighborhoodSheet, setShowNeighborhoodSheet] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [showMatchBreakdown, setShowMatchBreakdown] = useState(false);
  const [viewMode, setViewMode] = useState<'all' | 'saved' | 'forYou'>('all');
  const exploreTour = useTourSetup('explore', TOUR_CONTENT.explore);
  const [recommendations, setRecommendations] = useState<RecommendationSection[]>([]);
  const [forYouListings, setForYouListings] = useState<RecommendedListing[]>([]);
  const [forYouLoading, setForYouLoading] = useState(false);
  const [gateModal, setGateModal] = useState<{ visible: boolean; feature: string; requiredTier: ProfileTier } | null>(null);
  const gateModalMounted = useKeepMountedWhileClosing(!!gateModal);
  const gateModalShown = useLastPresent(gateModal);
  const gateStatus = useMemo(() => getProfileGateStatus(user), [user]);
  // Errol (Dec 27): default back to the rich original single-column app listing card (list); grid stays available via the toggle.
  const [displayMode, setDisplayMode] = useState<'grid' | 'list' | 'map'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const nativeDiscoverSearch = useNativeDiscoverSearch();
  const discoverEmbedded = useDiscoverEmbedded();
  useEffect(() => { if (discoverEmbedded) setSearchQuery(nativeDiscoverSearch.q); }, [nativeDiscoverSearch.q, discoverEmbedded]);
  const [groupTallies, setGroupTallies] = useState<Record<string, VoteTally>>({});
  const [groupShortlistedIds, setGroupShortlistedIds] = useState<Set<string>>(new Set());
  const [myGroupShortlistedIds, setMyGroupShortlistedIds] = useState<Set<string>>(new Set());
  const [shortlistBusyIds, setShortlistBusyIds] = useState<Set<string>>(new Set());
  const gridLayout = useMemo(() => computeMarketplaceGridLayout(windowWidth), [windowWidth]);
  const [showLocationSheet, setShowLocationSheet] = useState(false);
  const [selectedNeighborhood, setSelectedNeighborhood] = useState<string | null>(null);
  const { activeCity, activeSubArea, recentCities, setActiveCity, setActiveSubArea } = useCityContext();
  const [hostProfiles, setHostProfiles] = useState<Map<string, User>>(new Map());
  // Card host rows (Dec 27 2026): public host fields only (name, avatar, type, verified, rating).
  const [hostCardById, setHostCardById] = useState<Record<string, CardHostIdentity>>({});

  useEffect(() => {
    if (!user?.id) {
      setMyInterestedIds(new Set());
      return;
    }
    let cancelled = false;
    fetchMyInterestedListingIds(user.id).then((ids) => {
      if (!cancelled) setMyInterestedIds(ids);
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [user?.id]);

  useEffect(() => {
    const ids = properties.map((p) => p.id).filter(Boolean);
    if (!ids.length) return;
    let cancelled = false;
    fetchListingInterestCounts(ids).then((counts) => {
      if (!cancelled && Object.keys(counts).length) {
        setInterestCountsById((prev) => ({ ...prev, ...counts }));
      }
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [properties]);
  const [interestMap, setInterestMap] = useState<Map<string, InterestCard>>(new Map());
  const [discoverableGroups, setDiscoverableGroups] = useState<Map<string, number>>(new Map());
  const [showUnifiedInterestSheet, setShowUnifiedInterestSheet] = useState(false);
  // CTO-55: whole-apartment renters on a whole-unit listing get the tour request / message sheet (draft 161).
  const [aptSheetFor, setAptSheetFor] = useState<Property | null>(null);
  // Keep conditionally-mounted sheets alive until their Modal has dismissed (prevents a stuck invisible layer on iOS
  // that swallows bottom tab-bar taps).
  const aptSheetMounted = useKeepMountedWhileClosing(!!aptSheetFor);
  const aptSheetShown = useLastPresent(aptSheetFor);
  // Rooms for rent (flag ROOMS_FOR_RENT_ENABLED): room picker sheet + my picked rooms on the open listing.
  const [roomSheet, setRoomSheet] = useState<{ roomId: string | null } | null>(null);
  const roomSheetMounted = useKeepMountedWhileClosing(!!roomSheet);
  const roomSheetShown = useLastPresent(roomSheet);
  const [myRoomIds, setMyRoomIds] = useState<string[]>([]);
  const [showInterestConfirmation, setShowInterestConfirmation] = useState(false);
  const [sendingInterest, setSendingInterest] = useState(false);
  const [isSuperInterest, setIsSuperInterest] = useState(false);
  const [confirmationWasSuper, setConfirmationWasSuper] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [paywallFeature, setPaywallFeature] = useState('');
  const [paywallPlan, setPaywallPlan] = useState<'plus' | 'elite'>('plus');
  const [activeQuickFilters, setActiveQuickFilters] = useState<Set<string>>(new Set());
  const [filterLoading, setFilterLoading] = useState(false);
  const intentPref = user?.profileData?.listing_type_preference;
  const searchType = user?.profileData?.apartment_search_type;
  const isEntireApartmentSeeker = isStrictEntireApartmentSeeker(intentPref, searchType);
  const [listingTypeFilter, setListingTypeFilter] = useState<string[]>(() => {
    if (intentPref === 'room') return ['room'];
    if (intentPref === 'entire_apartment') return ['entire'];
    return [];
  });
  const [leaseTypeFilter, setLeaseTypeFilter] = useState<string[]>([]);
  const [listingsCursor, setListingsCursor] = useState<string | null>(null);
  const [hasMoreListings, setHasMoreListings] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const LISTINGS_PAGE_SIZE = 20;
  const [showAISheet, setShowAISheet] = useState(false);
  const [interestNote, setInterestNote] = useState('');
  const [userGroups, setUserGroups] = useState<Group[]>([]);
  const [showGroupPickerModal, setShowGroupPickerModal] = useState(false);
  const [showReviewsModal, setShowReviewsModal] = useState(false);
  const [showWriteReview, setShowWriteReview] = useState(false);
  const [canReviewListing, setCanReviewListing] = useState(false);
  const [reviewEligibilityLoaded, setReviewEligibilityLoaded] = useState(false);
  const [reviewSummaryCache, setReviewSummaryCache] = useState<Map<string, ReviewSummary>>(new Map());
  const [detailReviewSummary, setDetailReviewSummary] = useState<ReviewSummary | null>(null);
  const [locationSearchQuery, setLocationSearchQuery] = useState('');
  const [locationSearchResults, setLocationSearchResults] = useState<Array<{ label: string; city: string; neighborhood: string | null; type: 'city' | 'neighborhood' | 'zip' }>>([]);
  const [isGeocodingZip, setIsGeocodingZip] = useState(false);
  const [areaInfo, setAreaInfo] = useState<AreaInfo | null>(null);
  const [areaInfoLoading, setAreaInfoLoading] = useState(false);
  const [areaInfoError, setAreaInfoError] = useState(false);
  const [areaInfoListingId, setAreaInfoListingId] = useState<string | null>(null);
  const [showListingReport, setShowListingReport] = useState(false);
  const [showHostReport, setShowHostReport] = useState(false);
  const [showInquiryModal, setShowInquiryModal] = useState(false);
  const [showTourModal, setShowTourModal] = useState(false);
  const [areaDetailModal, setAreaDetailModal] = useState<{
    visible: boolean;
    category: 'transit' | 'restaurants' | 'grocery' | 'laundry' | 'parks' | null;
  }>({ visible: false, category: null });
  const [profileNudgeDismissed, setProfileNudgeDismissed] = useState(false);

  const profileCompletion = useMemo(() => {
    if (!user) return 0;
    let filled = 0;
    const total = 6; // birthday and occupation are not profile-completeness items
    if (user.photos?.length > 0) filled++;
    if (user.profileData?.bio) filled++;
    if (user.profileData?.preferences?.sleepSchedule) filled++;
    if (user.profileData?.preferences?.cleanliness) filled++;
    if (user.profileData?.interests?.length > 0) filled++;
    if (user.profileData?.budget || user.profileData?.budgetMax) filled++;
    return Math.round((filled / total) * 100);
  }, [user]);

  const [measuredHeaderHeight, setMeasuredHeaderHeight] = useState(260);
  const collapsibleHeightSV = useSharedValue(260);
  const exploreScrollY = useSharedValue(0);
  const exploreScrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => { exploreScrollY.value = event.contentOffset.y; },
  });
  // Visual polish 1227: the header always stays in normal flow at its full content height. The old scroll-linked
  // maxHeight collapse clipped the lower rows (filter chips) on iOS while the content kept painting, so the listings
  // list started too high and covered the chips in hit-testing. No maxHeight / overflow clipping is applied now.
  const collapsibleAnimStyle = useAnimatedStyle(() => {
    return { opacity: 1 };
  });
  const eligibleGroups = userGroups.filter(g => {
    if (g.type !== 'roommate' && g.type) return false;
    if ((g as any).listingId) return false;
    const details = (g as any)?._memberDetails || [];
    const activeNonHost = details.filter((m: any) => !m.is_host && (m.status === 'active' || !m.status));
    const memberCount = activeNonHost.length || (Array.isArray(g.members) ? g.members.length : 0);
    if (memberCount < 1) return false;
    const hasCoupleOrMultiple = memberCount >= 2 || activeNonHost.some((m: any) => m.is_couple);
    return hasCoupleOrMultiple;
  });

  useEffect(() => {
    let cancelled = false;

    const loadAll = async () => {
      try {
        await loadProperties();
        if (!cancelled) {
          Promise.all([
            loadSavedProperties(),
            loadHostProfiles(),
            loadUserGroups(),
          ]).catch(createErrorHandler('ExploreScreen', 'loadSecondaryData'));
        }
      } catch (e) {
        console.warn('[Explore] Load error:', e);
      }
    };

    loadAll();
    return () => { cancelled = true; };
  }, [activeCity]);

  useEffect(() => {
    const newPref = user?.profileData?.listing_type_preference;
    if (newPref === 'room') setListingTypeFilter(['room']);
    else if (newPref === 'entire_apartment') setListingTypeFilter(['entire']);
    else setListingTypeFilter([]);
  }, [user?.profileData?.listing_type_preference]);

  const activeMarketplaceGroup = useMemo(() => {
    return (
      userGroups.find((g) => (!g.type || g.type === 'roommate') && !(g as any).listingId) ||
      userGroups[0] ||
      null
    );
  }, [userGroups]);

  useEffect(() => {
    let alive = true;
    const gid = activeMarketplaceGroup?.id;
    const uid = user?.id;
    if (!gid || !uid) {
      setGroupTallies({});
      setGroupShortlistedIds(new Set());
      setMyGroupShortlistedIds(new Set());
      return;
    }
    getGroupVotes(gid, uid)
      .then((tallies) => {
        if (!alive) return;
        setGroupTallies(tallies);
        const { group, mine } = groupShortlistFromTallies(tallies);
        setGroupShortlistedIds(group);
        setMyGroupShortlistedIds(mine);
      })
      .catch(() => {
        /* keep prior shortlist state on transient error */
      });
    return () => { alive = false; };
  }, [activeMarketplaceGroup?.id, user?.id]);

  const toggleGroupShortlist = useCallback(async (listingId: string) => {
    const gid = activeMarketplaceGroup?.id;
    const uid = user?.id;
    if (!gid || !uid) {
      (navigation as any).getParent()?.navigate('Groups');
      return;
    }
    if (shortlistBusyIds.has(listingId)) return;
    if (groupShortlistedIds.has(listingId) && !myGroupShortlistedIds.has(listingId)) {
      return;
    }
    const removing = myGroupShortlistedIds.has(listingId);
    setShortlistBusyIds((prev) => new Set(prev).add(listingId));
    try {
      await setGroupVote(gid, listingId, uid, removing ? null : 'yes');
      setGroupShortlistedIds((prev) => {
        const next = new Set(prev);
        if (removing) next.delete(listingId);
        else next.add(listingId);
        return next;
      });
      setMyGroupShortlistedIds((prev) => {
        const next = new Set(prev);
        if (removing) next.delete(listingId);
        else next.add(listingId);
        return next;
      });
      setGroupTallies((prev) => {
        const cur = prev[listingId] || { yes: 0, maybe: 0, no: 0, mine: null };
        const nextYes = Math.max(0, cur.yes + (removing ? -1 : 1));
        return { ...prev, [listingId]: { ...cur, yes: nextYes, mine: removing ? null : 'yes' } };
      });
    } catch {
      /* non-fatal */
    } finally {
      setShortlistBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(listingId);
        return next;
      });
    }
  }, [activeMarketplaceGroup?.id, user?.id, shortlistBusyIds, groupShortlistedIds, myGroupShortlistedIds, navigation]);

  const listingNeighborhoodById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of properties) {
      if (p.id && p.neighborhood) map[p.id] = p.neighborhood;
    }
    return map;
  }, [properties]);

  const placeWithMyGroupSummary = useMemo(() => buildPlaceWithMyGroupSummary({
    activeGroupId: activeMarketplaceGroup?.id ?? null,
    shortlistedCount: groupShortlistedIds.size,
    tallies: groupTallies,
    memberDetails: (activeMarketplaceGroup as any)?._memberDetails,
    listingNeighborhoodById,
  }), [activeMarketplaceGroup, groupShortlistedIds.size, groupTallies, listingNeighborhoodById]);

  const handleOpenGroupsFromMarketplace = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const parent = (navigation as any).getParent?.();
      if (parent) parent.navigate('Groups');
      else (navigation as any).navigate('Groups');
    } catch {
      /* no-op */
    }
  }, [navigation]);

  useEffect(() => {
    applyFilters();
  }, [properties, filters, viewMode, activeCity, activeSubArea, selectedNeighborhood, searchQuery, activeQuickFilters, listingTypeFilter, leaseTypeFilter]);

  useEffect(() => {
    if (viewMode === 'saved') {
      applyFilters();
    }
  }, [saved]);

  useEffect(() => {
    let cancelled = false;
    if (filteredProperties.length > 0 && user) {
      generateRecommendations(filteredProperties, user)
        .then(result => { if (!cancelled) setRecommendations(result); })
        .catch(() => { if (!cancelled) setRecommendations([]); });
    } else {
      setRecommendations([]);
    }
    return () => { cancelled = true; };
  }, [filteredProperties, user?.id]);

  useEffect(() => {
    if (!showPropertyDetail || !selectedProperty) {
      return;
    }

    if (!selectedProperty.coordinates) {
      setAreaInfo(null);
      setAreaInfoLoading(false);
      setAreaInfoError(false);
      setAreaInfoListingId(selectedProperty.id);
      setAreaDetailModal({ visible: false, category: null });
      return;
    }

    if (selectedProperty.id === areaInfoListingId) return;

    let cancelled = false;
    const listingId = selectedProperty.id;
    setAreaInfoLoading(true);
    setAreaInfoError(false);
    setAreaInfo(null);
    setAreaInfoListingId(listingId);

    fetchAreaInfo(selectedProperty.coordinates.lat, selectedProperty.coordinates.lng)
      .then(result => {
        if (cancelled) return;
        if (result) {
          setAreaInfo(result);
        } else {
          setAreaInfoError(true);
        }
        setAreaInfoLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setAreaInfoError(true);
        setAreaInfoLoading(false);
      });

    return () => { cancelled = true; };
  }, [showPropertyDetail, selectedProperty?.id]);

  const loadSeqRef = React.useRef(0);
  const loadProperties = async (cursor?: string | null) => {
    const reqSeq = cursor ? loadSeqRef.current : ++loadSeqRef.current;
    try {
      if (!cursor) {
        setIsLoading(true);
        setError(null);
      }

      let usedSupabase = false;
      let fetchFailed = false;
      const runFetch = () =>
        Promise.race([
          getListings({ ...(activeCity ? { city: activeCity } : {}), cursor: cursor || undefined, pageSize: LISTINGS_PAGE_SIZE, excludeHostId: user?.id }),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 12000)),
        ]);

      let result: any = null;
      try {
        result = await runFetch();
        if (!result && !cursor) {
          // One automatic retry on slow cold start / transient timeout before falling back.
          result = await runFetch();
        }
      } catch (supabaseErr) {
        fetchFailed = true;
        console.warn('Supabase getListings failed:', supabaseErr);
      }

      // Drop stale out-of-order responses from an earlier city/refresh request.
      if (!cursor && reqSeq !== loadSeqRef.current) return;

      if (result && Array.isArray(result.data)) {
        if (result.data.length > 0 || cursor) {
          const mapped: Property[] = result.data
            .map((l: any) => mapListingToProperty(l))
            .filter((p: Property) => p.hostId !== user?.id);

          setHasMoreListings(result.hasMore);
          if (result.data.length > 0) {
            setListingsCursor(result.data[result.data.length - 1].created_at);
          }

          if (ROOMS_FOR_RENT_ENABLED) {
            const roomListingIds = mapped.filter((p) => p.openRoomsCount != null).map((p) => p.id);
            if (roomListingIds.length) {
              fetchRoomsForListings(roomListingIds)
                .then((byId) => {
                  if (!Object.keys(byId).length) return;
                  setProperties((prev) => prev.map((p) => (byId[p.id] ? { ...p, rooms: byId[p.id] } : p)));
                })
                .catch(createErrorHandler('ExploreScreen', 'fetchRoomsForListings'));
            }
          }

          if (cursor) {
            setProperties(prev => [...prev, ...mapped]);
          } else {
            setProperties(mapped);
          }
          fetchListingHostPreviews(result.data)
            .then((hosts) => {
              const byListing: Record<string, CardHostIdentity> = {};
              result.data.forEach((r: any) => { const k = hostKeyOf(r); if (k && hosts[k]) byListing[String(r.id)] = hosts[k]; });
              setHostCardById((prev) => (cursor ? { ...prev, ...byListing } : byListing));
            })
            .catch(() => { /* host row is optional */ });
          setError(null);
          setIsLoading(false);
          usedSupabase = true;
          if (!cursor) {
            loadDiscoverableGroups(mapped);
            getAgentsWithCriticalStatus().then(setCriticalAgentIds).catch(createErrorHandler('ExploreScreen', 'getAgentsWithCriticalStatus'));
          }
        } else {
          // Server explicitly returned 0 active listings.
          setProperties([]);
          setHasMoreListings(false);
          setError(null);
          setIsLoading(false);
          usedSupabase = true;
        }
      } else if (!cursor) {
        fetchFailed = true;
      }

      if (!usedSupabase && !cursor) {
        const localProperties = (await StorageService.getProperties())
          .filter((p: Property) => p.hostId !== user?.id);
        if (localProperties.length > 0) {
          setProperties(localProperties);
          setHasMoreListings(false);
        } else if (fetchFailed) {
          setError('Could not load listings right now. Pull down or tap Retry.');
        }
        setIsLoading(false);
      }
    } catch (err) {
      if (!cursor && reqSeq !== loadSeqRef.current) return;
      setError('Failed to load properties');
      console.error('Error loading properties:', err);
      setIsLoading(false);
    }
  };

  useEffect(() => {
    const anyModalOpen = showPropertyDetail || showFilterModal || showTourModal || showUnifiedInterestSheet || showInterestConfirmation || showLocationSheet || showNeighborhoodSheet || showAISheet;
    if (!isLoading && !anyModalOpen && filteredProperties.length > 0 && exploreTour.shouldShowTour) {
      exploreTour.startTour();
    }
  }, [isLoading, filteredProperties.length, exploreTour.shouldShowTour, showPropertyDetail, showFilterModal, showTourModal, showUnifiedInterestSheet, showInterestConfirmation, showLocationSheet, showNeighborhoodSheet, showAISheet]);

  useEffect(() => {
    if (selectedProperty && showPropertyDetail) {
      getReviewSummary(selectedProperty.id).then(setDetailReviewSummary).catch(createErrorHandler('ExploreScreen', 'getReviewSummary'));

      if (user?.id) {
        setReviewEligibilityLoaded(false);
        setCanReviewListing(false);
        const propertyIdAtRequest = selectedProperty.id;
        checkReviewEligibility(user.id, selectedProperty.id)
          .then(({ eligible }) => {
            if (propertyIdAtRequest !== selectedProperty?.id) return;
            setCanReviewListing(eligible);
            setReviewEligibilityLoaded(true);
          })
          .catch(() => {
            if (propertyIdAtRequest !== selectedProperty?.id) return;
            setCanReviewListing(false);
            setReviewEligibilityLoaded(true);
          });
      } else {
        setCanReviewListing(false);
        setReviewEligibilityLoaded(true);
      }
    } else {
      setDetailReviewSummary(null);
      setCanReviewListing(false);
      setReviewEligibilityLoaded(false);
    }
  }, [selectedProperty?.id, showPropertyDetail]);

  const handleWriteReviewSubmit = async (data: { rating: number; reviewText: string; tags: string[] }) => {
    if (!user || !selectedProperty) return;
    const result = await submitReview({
      listingId: selectedProperty.id,
      reviewerId: user.id,
      rating: data.rating,
      reviewText: data.reviewText,
      tags: data.tags,
    });
    if (result.success) {
      setShowWriteReview(false);
      getReviewSummary(selectedProperty.id).then(setDetailReviewSummary).catch(createErrorHandler('ExploreScreen', 'getReviewSummary'));
      await showAlert({ title: 'Review Submitted', message: 'Thank you for your review!' });
    } else {
      await showAlert({ title: 'Error', message: result.error || 'Could not submit review.' });
    }
  };

  const loadDiscoverableGroups = async (props: Property[]) => {
    const map = new Map<string, number>();
    await Promise.all(
      props.slice(0, 30).map(async (p) => {
        try {
          const groups = await getDiscoverableGroupsForListing(p.id);
          if (groups.length > 0) {
            const totalMembers = groups.reduce((s, g) => s + g.memberCount, 0);
            map.set(p.id, totalMembers);
          }
        } catch {}
      })
    );
    if (map.size > 0) setDiscoverableGroups(map);
  };

  const loadSavedProperties = async () => {
    if (!user?.id) return;
    try {
      // CTO-64: Saved is the server list (saved_listings, same as web) merged with anything saved on this phone before.
      const localIds = await StorageService.getSavedProperties(user.id);
      let serverIds: string[] = [];
      try { serverIds = await getSavedListingIds(user.id); } catch { /* offline: local only */ }
      const localOnly = localIds.filter((id) => !serverIds.includes(id));
      for (const id of localOnly) { try { await saveListing(user.id, id); } catch { /* retried next load */ } }
      setSaved(new Set([...serverIds, ...localIds]));
    } catch (err) {
      console.error('Error loading saved properties:', err);
    }
  };

  const loadHostProfiles = async () => {
    try {
      const users = await StorageService.getUsers();
      const profileMap = new Map<string, User>();
      users.forEach(u => {
        if (u.role === 'host') {
          profileMap.set(u.id, u);
        }
      });
      setHostProfiles(profileMap);
    } catch (err) {
      console.error('Error loading host profiles:', err);
    }

    try {
      const result = await Promise.race([
        supabase
          .from('users')
          .select('id, display_name, avatar_url, host_type, company_name, agency_name, license_verified, license_number, bio, host_avg_rating, host_review_count, age')
          .eq('role', 'host'),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
      ]);
      const supaUsers = result && typeof result === 'object' && 'data' in result ? (result as any).data : null;

      if (supaUsers && supaUsers.length > 0) {
        const profileMap = new Map<string, User>();
        supaUsers.forEach((u: any) => {
          const mapped: Partial<User> = {
            id: u.id,
            name: displayNameOf(u, 'Host'),
            profilePicture: u.avatar_url,
            hostType: u.host_type,
            age: u.age ?? undefined,
            companyName: u.company_name,
            agencyName: u.agency_name,
            licenseVerified: u.license_verified,
            licenseNumber: u.license_number,
            unitsManaged: u.units_managed,
            hostAvgRating: u.host_avg_rating || 0,
            hostReviewCount: u.host_review_count || 0,
            role: 'host',
            profileData: { bio: u.bio || '' },
          };
          profileMap.set(u.id, mapped as User);
        });
        setHostProfiles(profileMap);
      }
    } catch (err) {
      console.warn('[ExploreScreen] Supabase host profiles sync skipped:', err);
    }
  };

  const loadUserGroups = async () => {
    try {
      if (!user?.id) { setUserGroups([]); return; }
      const { getMyGroups } = await import('../../services/groupService');
      const supabaseGroups = await getMyGroups(user!.id, 'roommate');
      if (supabaseGroups && supabaseGroups.length > 0) {
        const mapped = supabaseGroups.map((g: any) => {
          const activeMembers = (g.members || []).filter((m: any) => m.status === 'active' || !m.status);
          return {
            id: g.id,
            name: g.name,
            type: 'roommate',
            members: activeMembers.map((m: any) => m.user_id),
            _memberDetails: activeMembers,
            listingId: g.listing_id || null,
            maxMembers: g.max_members || 4,
            createdBy: g.created_by,
          };
        });
        setUserGroups(mapped as any);
        return;
      }
    } catch {}
    try {
      const groups = await StorageService.getGroups();
      if (!user?.id) { setUserGroups([]); return; }
      const mine = groups.filter(g => g.createdBy === user.id);
      setUserGroups(mine);
    } catch {
      setUserGroups([]);
    }
  };

  const handleInquireAsGroup = async (group: Group) => {
    setShowGroupPickerModal(false);
    setShowPropertyDetail(false);
    if (!selectedProperty || !user) return;

    try {
      const { createListingInquiryGroup } = await import('../../services/groupService');
      await createListingInquiryGroup(
        user!.id,
        selectedProperty.id,
        selectedProperty.hostId,
        selectedProperty.address || selectedProperty.title,
        group.id,
        group.name
      );
      await showAlert({
        title: 'Inquiry Sent!',
        message: `Your group "${group.name}" has sent an inquiry for ${selectedProperty.title}.`,
        variant: 'success',
      });
      await loadInterestCards();
    } catch (err) {
      await showAlert({ title: 'Error', message: 'Could not send group inquiry. Try again.', variant: 'warning' });
    }
  };

  const loadInterestCards = useCallback(async () => {
    if (!user?.id) return;
    try {
      const map = new Map<string, InterestCard>();
      const localCards = await StorageService.getInterestCardsForRenter(user.id);
      localCards.forEach(c => map.set(c.propertyId, c));
      try {
        const { data: remoteCards } = await supabase
          .from('interest_cards')
          .select(RENTER_INTEREST_CARDS_SELECT)
          .eq('sender_id', user.id)
          .order('created_at', { ascending: false })
          .limit(200);
        (remoteCards || []).forEach((r: any) => {
          const mapped = mapRemoteInterestCard(r, user, map.get(r?.listing_id));
          if (mapped) map.set(mapped.propertyId, mapped);
        });
      } catch (_remoteErr) {
        // Offline/RLS fallback keeps local cards.
      }
      setInterestMap(map);
    } catch (err) {
      console.error('Error loading interest cards:', err);
    }
  }, [user?.id]);

  useEffect(() => {
    if (user?.id) {
      initImpressionTracking(user.id);
    }
    return () => {
      flushImpressions();
      stopImpressionTracking();
    };
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      loadInterestCards();
      loadUserGroups();
      if (properties.length === 0 && !isLoading) {
        loadProperties();
      }
      return () => {
        setShowPropertyDetail(false);
      };
    }, [loadInterestCards, properties.length, isLoading])
  );

  useEffect(() => {
    const viewListingId = route.params?.viewListingId;
    if (!viewListingId) return;
    const listing = properties.find(p => p.id === viewListingId);
    if (listing) {
      setSelectedProperty(listing);
      setPhotoIndex(0);
      setShowPropertyDetail(true);
      navigation.setParams({ viewListingId: undefined } as any);
      return;
    }
    // Deep link to a listing outside the current page/city: fetch directly by ID.
    let cancelled = false;
    getListing(viewListingId)
      .then((row: any) => {
        if (cancelled) return;
        if (row) {
          setSelectedProperty(mapListingToProperty(row));
          setPhotoIndex(0);
          setShowPropertyDetail(true);
        }
        navigation.setParams({ viewListingId: undefined } as any);
      })
      .catch(() => {
        if (!cancelled) navigation.setParams({ viewListingId: undefined } as any);
      });
    return () => { cancelled = true; };
  }, [route.params?.viewListingId, properties]);

  // CTO-69: other screens open Explore on the Saved view (Profile "Saved" stat used a route that doesn't exist).
  useEffect(() => {
    const vm = (route.params as any)?.viewMode;
    if (vm === 'saved' || vm === 'all') {
      setViewMode(vm);
      navigation.setParams({ viewMode: undefined } as any);
    }
  }, [(route.params as any)?.viewMode]);

  useEffect(() => {
    const applySavedFilters = (route.params as any)?.applySavedFilters;
    const savedSearchId = (route.params as any)?.savedSearchId;
    if (applySavedFilters) {
      const newFilters: AdvancedPropertyFilter = { ...applySavedFilters };
      setFilters(newFilters);
      if (newFilters.listingTypes) setListingTypeFilter(newFilters.listingTypes);
      navigation.setParams({ applySavedFilters: undefined, savedSearchId: undefined } as any);
      if (savedSearchId) {
        markMatchesSeen(savedSearchId, []).catch(createErrorHandler('ExploreScreen', 'markMatchesSeen'));
      }
    }
  }, [(route.params as any)?.applySavedFilters]);


  useEffect(() => {
    if (selectedProperty?.id) {
      recordListingView(user!.id, selectedProperty.id);
      trackListingView({
        id: selectedProperty.id,
        city: selectedProperty.city,
        neighborhood: selectedProperty.neighborhood,
        zip_code: selectedProperty.zip_code,
        bedrooms: selectedProperty.bedrooms,
        rent: selectedProperty.price,
      });
    }
  }, [selectedProperty?.id]);

  const getPropertyCompatibility = (property: Property): number => {
    if (!property.hostProfileId || !user) return 0;
    const hostUser = hostProfiles.get(property.hostProfileId);
    if (!hostUser) return 0;
    const hostProfile = getUserAsRoommateProfile(hostUser);
    if (!hostProfile) return 0;
    return calculateCompatibility(user, hostProfile);
  };

  // Rooms for rent: rooms on the open listing (room rows arrive after the list loads, so read the live copy).
  const detailRooms = useMemo(() => {
    if (!ROOMS_FOR_RENT_ENABLED || !selectedProperty) return [];
    return properties.find((p) => p.id === selectedProperty.id)?.rooms ?? selectedProperty.rooms ?? [];
  }, [properties, selectedProperty]);
  const detailFit = selectedProperty && detailRooms.length ? myFit.fitFor({ ...selectedProperty, rooms: detailRooms }) : null;
  const detailBestRoomId = detailFit && detailFit.status === 'ok' ? detailFit.bestRoomId ?? null : null;
  useEffect(() => {
    setMyRoomIds([]);
    if (!ROOMS_FOR_RENT_ENABLED || !user?.id || !selectedProperty?.id || !detailRooms.length) return;
    let cancelled = false;
    fetchMyRoomInterests(selectedProperty.id, user.id)
      .then((ids) => { if (!cancelled) setMyRoomIds(ids); })
      .catch(createErrorHandler('ExploreScreen', 'fetchMyRoomInterests'));
    return () => { cancelled = true; };
  }, [selectedProperty?.id, user?.id, detailRooms.length]);

  const handleInterestPress = useCallback(async (property?: Property) => {
    // Guard: a Pressable passes its press event as the first argument. Only treat a real listing (with an id) as the target,
    // otherwise the event replaced selectedProperty and the detail screen broke ($undefined/mo, placeholder image).
    const explicit = property && typeof (property as any).id === 'string' ? property : undefined;
    const target = explicit || selectedProperty;
    if (!user || !target) return;
    if (explicit) setSelectedProperty(explicit);
    const result = await canSendInterest();
    if (!result.canSend) {
      // CTO-55: no paywall for renters. Only a signed-out user lands here.
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      await showAlert({ title: 'Please sign in again', message: result.reason || 'Please try again.', variant: 'warning' });
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (isWholeRenterProfile((user as any)?.profileData) && isWholeUnit(target as any)) {
      setAptSheetFor(target);
      return;
    }
    if (ROOMS_FOR_RENT_ENABLED) {
      const tRooms = properties.find((p) => p.id === target.id)?.rooms ?? target.rooms ?? [];
      if (tRooms.length && openRooms(tRooms).length) {
        const fit = myFit.fitFor({ ...target, rooms: tRooms });
        setRoomSheet({ roomId: fit && fit.status === 'ok' ? fit.bestRoomId ?? null : null });
        return;
      }
    }
    setInterestNote('');
    setShowUnifiedInterestSheet(true);
  }, [user, selectedProperty, canSendInterest, showAlert, properties, myFit]);

  const handleSendUnifiedInterest = async (note: string) => {
    if (!user || !selectedProperty) return;
    setSendingInterest(true);
    try {
      const interestId = `interest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const budgetRange = formatRenterBudgetSnapshot(user.profileData);
      const moveIn = user.profileData?.preferences?.moveInDate || 'Flexible';
      const compatibility = getPropertyCompatibility(selectedProperty);
      const tags: string[] = [];
      if (user.profileData?.preferences?.cleanliness === 'very_tidy') tags.push('Clean');
      if (user.profileData?.preferences?.smoking === 'no') tags.push('Non-Smoker');
      if (user.profileData?.preferences?.pets === 'have_pets' || user.profileData?.preferences?.pets === 'open_to_pets') tags.push('Pet Friendly');
      if (user.profileData?.preferences?.sleepSchedule === 'early_sleeper') tags.push('Early Bird');
      if (user.profileData?.preferences?.sleepSchedule === 'late_sleeper') tags.push('Night Owl');
      if (user.profileData?.preferences?.workLocation === 'wfh_fulltime') tags.push('Remote Worker');

      const effectiveHostId = selectedProperty.assigned_agent_id || selectedProperty.hostId;
      const agentProfile = effectiveHostId !== selectedProperty.hostId
        ? hostProfiles.get(effectiveHostId)
        : null;
      const effectiveHostName = agentProfile?.name || selectedProperty.hostName || 'Host';
      const effectiveHostPhoto = agentProfile?.profilePicture || (selectedProperty.hostProfileId ? hostProfiles.get(selectedProperty.hostProfileId)?.profilePicture : undefined) || '';

      const interestRecord: InterestCard = {
        id: interestId,
        renterId: user.id,
        renterName: user.name,
        renterPhoto: user.profilePicture || '',
        hostId: effectiveHostId,
        propertyId: selectedProperty.id,
        propertyTitle: selectedProperty.title,
        compatibilityScore: compatibility,
        budgetRange,
        moveInDate: moveIn,
        lifestyleTags: tags.length > 0 ? tags : ['Flexible'],
        personalNote: note,
        status: 'pending',
        isSuperInterest,
        createdAt: new Date().toISOString(),
      };
      // Phone check Dec 7 2026: send the interest to the server (the host's Inquiries read interest_cards). It used to be
      // kept only on this phone, with an insert that always failed.
      const sent = await sendListingInterest({
        renterId: user.id,
        hostId: effectiveHostId,
        listingId: selectedProperty.id,
        listingTitle: selectedProperty.title,
        note,
        compatibilityScore: compatibility,
        budgetRange,
        moveInDate: moveIn,
        lifestyleTags: tags.length > 0 ? tags : ['Flexible'],
        superInterest: isSuperInterest,
      });
      if (!sent.ok) {
        await showAlert({
          title: sent.outOfCredits ? 'No Super Interests left' : 'Could not send',
          message: sent.message,
          variant: 'warning',
        });
        return;
      }
      interestRecord.id = sent.cardId;
      supabase.functions.invoke('send-push-notification', {
        body: {
          userId: effectiveHostId,
          type: 'interest_received',
          title: isSuperInterest ? 'Super Interest!' : 'New interest in your listing',
          body: 'Open Rhome to see who is interested',
          data: { listingId: selectedProperty.id },
        },
      }).catch(() => {});
      await StorageService.addInterestCard(interestRecord);
      trackInterestSent({
        id: selectedProperty.id,
        city: selectedProperty.city,
        zip_code: selectedProperty.zip_code,
        bedrooms: selectedProperty.bedrooms,
        rent: selectedProperty.price,
      });

      // Create/reuse a real Supabase cold-inquiry match row so messaging syncs across iOS & web.
      // RLS private.is_listing_host checks listings.host_id, so prefer selectedProperty.hostId.
      const matchHostId = selectedProperty.hostId || effectiveHostId;
      let syncedMatchId: string | null = null;
      try {
        syncedMatchId = await startListingInquiry(user.id, matchHostId, selectedProperty.id);
      } catch (matchErr) {
        console.warn('[Explore] startListingInquiry failed:', matchErr);
      }

      const trimmedNote = (note || '').trim();
      let sentNoteMsg: any = null;
      if (syncedMatchId && trimmedNote && !sent.alreadySent) {
        try {
          sentNoteMsg = await sendSupabaseMessage(user.id, syncedMatchId, trimmedNote);
        } catch (msgErr) {
          console.warn('[Explore] Initial inquiry note failed to send to Supabase:', msgErr);
        }
      }

      const conversationId = syncedMatchId ? conversationIdForMatch(syncedMatchId) : `conv-interest-${sent.cardId || interestId}`;
      const systemMessageText = isSuperInterest
        ? 'You sent a Super Interest. The host will see this at the top of their list.'
        : 'You expressed interest in this listing. Waiting for the host to respond.';
      const initialMessages: Conversation['messages'] = [{
        id: `msg-${Date.now()}`,
        senderId: 'system',
        text: systemMessageText,
        content: systemMessageText,
        timestamp: new Date().toISOString(),
        read: true,
      }];
      if (sentNoteMsg) {
        initialMessages.push({
          id: sentNoteMsg.id,
          senderId: sentNoteMsg.sender_id,
          text: sentNoteMsg.content,
          content: sentNoteMsg.content,
          timestamp: sentNoteMsg.created_at,
          read: false,
        });
      }
      const conversation: Conversation = {
        id: conversationId,
        ...(syncedMatchId ? { matchId: syncedMatchId, matchType: 'cold' as const } : {}),
        participant: {
          id: matchHostId,
          name: effectiveHostName,
          photo: effectiveHostPhoto,
          online: false,
        },
        lastMessage: sentNoteMsg?.content || (isSuperInterest ? 'Super Interest sent' : 'Interest sent — awaiting response'),
        timestamp: sentNoteMsg?.created_at || new Date().toISOString(),
        unread: 0,
        messages: initialMessages,
        isInquiryThread: true,
        isSuperInterest,
        inquiryStatus: 'pending',
        inquiryId: sent.cardId || interestId,
        listingId: selectedProperty.id,
        listingTitle: selectedProperty.title,
        listingPhoto: selectedProperty.photos?.[0] || '',
        listingPrice: selectedProperty.price,
        hostName: effectiveHostName,
        hostId: matchHostId,
        propertyId: selectedProperty.id,
        isSoloInquiry: true,
      };
      if (syncedMatchId) {
        const allConvs = await StorageService.getConversations();
        const cleaned = allConvs.filter(
          (c) => !(isLocalInterestConvId(c.id) && (c.hostId === matchHostId || c.participant?.id === matchHostId))
        );
        const existingIdx = cleaned.findIndex((c) => c.id === conversationId);
        if (existingIdx >= 0) {
          cleaned[existingIdx] = { ...cleaned[existingIdx], ...conversation };
        } else {
          cleaned.push(conversation);
        }
        await StorageService.setConversations(cleaned);
      } else {
        await StorageService.addOrUpdateConversation(conversation);
      }

      await StorageService.addNotification({
        id: `notif_interest_${Date.now()}`,
        userId: effectiveHostId,
        type: 'interest_received',
        title: isSuperInterest ? 'Super Interest!' : 'New Interest!',
        body: `${user.name} is interested in ${selectedProperty.title}`,
        isRead: false,
        createdAt: new Date().toISOString(),
        data: {
          interestCardId: interestId,
          propertyId: selectedProperty.id,
          fromUserId: user.id,
          fromUserName: user.name,
          fromUserPhoto: user.profilePicture,
        },
      });

      await StorageService.addInterestCard(interestRecord);
      const alreadySent = myInterestedIds.has(selectedProperty.id) || interestMap.has(selectedProperty.id);
      setInterestMap(prev => {
        const next = new Map(prev);
        next.set(selectedProperty.id, interestRecord);
        return next;
      });
      setMyInterestedIds((prev) => {
        if (prev.has(selectedProperty.id)) return prev;
        const next = new Set(prev);
        next.add(selectedProperty.id);
        return next;
      });
      if (!alreadySent) {
        setInterestCountsById((prev) => ({
          ...prev,
          [selectedProperty.id]: optimisticInterestCount(prev[selectedProperty.id], false),
        }));
      }
      await refreshUnreadCount();
      setShowUnifiedInterestSheet(false);
      setConfirmationWasSuper(isSuperInterest);
      // Inline overlay inside showPropertyDetail needs no Modal dismiss delay; feed-card Modal keeps guard.
      if (showPropertyDetail) {
        setShowInterestConfirmation(true);
      } else {
        setTimeout(() => setShowInterestConfirmation(true), 400);
      }
      loadInterestCards().catch(() => {});
    } catch (err) {
      await showAlert({ title: 'Error', message: 'Failed to send. Please try again.', variant: 'warning' });
    } finally {
      setSendingInterest(false);
      setIsSuperInterest(false);
    }
  };

  const getUserAsRoommateProfile = (user: User): RoommateProfile | null => {
    if (!user.profileData) return null;
    
    const profile = user.profileData;
    return {
      id: user.id,
      name: user.name,
      age: user.age || 25,
      bio: profile.bio || '',
      occupation: '',
      budget: profile.budget || 0,
      photos: user.profilePicture ? [user.profilePicture] : [],
      gender: profile.gender || 'other',
      lifestyle: {
        cleanliness: profile.preferences?.cleanliness ? cleanlinessToNumber(profile.preferences.cleanliness) : 5,
        socialLevel: 5,
        workSchedule: profile.preferences?.workLocation || '',
        pets: profile.preferences?.pets === 'have_pets',
        smoking: profile.preferences?.smoking === 'yes',
      },
      preferences: {
        location: profile.neighborhood || profile.location || '',
        moveInDate: profile.preferences?.moveInDate || '',
        bedrooms: profile.preferences?.bedrooms || 1,
      },
    };
  };

  const cleanlinessToNumber = (cleanliness: string): number => {
    const map: Record<string, number> = {
      very_clean: 5,
      clean: 4,
      moderate: 3,
      relaxed: 2,
      very_relaxed: 1,
    };
    return map[cleanliness] || 5;
  };

  const handleLocationSearch = useCallback(async (query: string) => {
    setLocationSearchQuery(query);
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      setLocationSearchResults([]);
      return;
    }

    const results: Array<{ label: string; city: string; neighborhood: string | null; type: 'city' | 'neighborhood' | 'zip' }> = [];

    const allCities = getAllCities();
    allCities.forEach(city => {
      if (city.toLowerCase().includes(trimmed)) {
        results.push({ label: city, city, neighborhood: null, type: 'city' });
      }
    });

    Object.entries(NEIGHBORHOODS).forEach(([name, data]) => {
      if (name.toLowerCase().includes(trimmed)) {
        results.push({ label: `${name}, ${data.city}`, city: data.city, neighborhood: name, type: 'neighborhood' });
      }
    });

    if (/^\d{5}$/.test(trimmed)) {
      setIsGeocodingZip(true);
      try {
        const geocoded = await Location.geocodeAsync(trimmed);
        if (geocoded.length > 0) {
          const { latitude, longitude } = geocoded[0];
          const reverseResult = await Location.reverseGeocodeAsync({ latitude, longitude });
          if (reverseResult.length > 0) {
            const place = reverseResult[0];
            const cityName = place.city || place.subregion || '';
            if (cityName) {
              results.unshift({ label: `${trimmed} - ${cityName}`, city: cityName, neighborhood: null, type: 'zip' });
            }
          }
        }
      } catch {}
      setIsGeocodingZip(false);
    }

    setLocationSearchResults(results.slice(0, 10));
  }, []);

  const selectLocationResult = useCallback((result: { label: string; city: string; neighborhood: string | null; type: 'city' | 'neighborhood' | 'zip' }) => {
    setActiveCity(result.city);
    setSelectedNeighborhood(result.neighborhood);
    setActiveSubArea(null);
    setLocationSearchQuery('');
    setLocationSearchResults([]);
    setShowLocationSheet(false);
    trackNeighborhoodSearch(result.city, result.neighborhood || undefined);
  }, [setActiveCity, setActiveSubArea]);

  const propertyToMatchInput = (property: Property): ListingMatchInput => {
    const now = new Date();
    const created = (property as any).createdAt ? new Date((property as any).createdAt) : now;
    const daysListed = Math.floor((now.getTime() - created.getTime()) / (1000 * 60 * 60 * 24));
    return {
      price: property.price || 0,
      bedrooms: property.bedrooms || 0,
      neighborhood: property.neighborhood || (property as any).area,
      city: property.city,
      amenities: property.amenities || [],
      roomType: property.roomType || (property as any).room_type,
      availableFrom: (property as any).availableFrom || (property as any).available_from,
      averageRating: (property as any).averageRating || (property as any).average_rating,
      reviewCount: (property as any).reviewCount || (property as any).review_count,
      hostBadge: (property as any).hostBadge || (property as any).host_badge || null,
      hostResponseRate: (property as any).hostResponseRate,
      daysListed,
      photoCount: (property as any).images?.length || property.photos?.length || 0,
      coordinates: (property as any).coordinates,
      petPolicy: (property as any).petPolicy ?? (property as any).pet_policy ?? null,
      homePetKinds: (property as any).homePetKinds ?? (property as any).home_pet_kinds ?? null,
    };
  };

  const applyFilters = () => {
    setFilterLoading(true);
    let filtered = [...properties];

    const blockedIds = new Set(user?.blockedUsers || []);
    if (blockedIds.size > 0) {
      filtered = filtered.filter(p => !blockedIds.has(p.hostId));
    }

    filtered = filtered.filter(p => p.available);

    if (isEntireApartmentSeeker) {
      filtered = filtered.filter(p => {
        const rt = (p.roomType || p.listing_type || p.type || '').toLowerCase();
        return ['entire', 'entire_unit', 'entire_apartment'].includes(rt);
      });
    }

    if (viewMode === 'saved') {
      filtered = filtered.filter(p => saved.has(p.id));
    }

    if (activeCity) {
      if (activeSubArea) {
        const { getNeighborhoodsBySubArea } = require('../../utils/locationData');
        const subAreaNeighborhoods = getNeighborhoodsBySubArea(activeCity, activeSubArea);
        filtered = filtered.filter(p =>
          recordInBrowseCity(p.city, activeCity) && (
            subAreaNeighborhoods.length === 0 ||
            subAreaNeighborhoods.some((n: string) =>
              p.neighborhood?.toLowerCase().includes(n.toLowerCase()) ||
              p.address?.toLowerCase().includes(n.toLowerCase()) ||
              p.title?.toLowerCase().includes(n.toLowerCase())
            )
          )
        );
      } else {
        filtered = filtered.filter(p => recordInBrowseCity(p.city, activeCity));
      }
    }

    if (selectedNeighborhood) {
      filtered = filtered.filter(p =>
        p.neighborhood?.toLowerCase().includes(selectedNeighborhood.toLowerCase()) ||
        p.address?.toLowerCase().includes(selectedNeighborhood.toLowerCase()) ||
        p.title?.toLowerCase().includes(selectedNeighborhood.toLowerCase())
      );
    }

    if (searchQuery.trim().length > 0) {
      filtered = filtered.filter((p) => matchesMarketplaceSearchQuery(p, searchQuery));
    }

    if (filters.minPrice !== undefined) {
      // Rooms for rent: a listing fits when any open room fits (not the whole-unit total).
      filtered = filtered.filter(p => (ROOMS_FOR_RENT_ENABLED && p.rooms?.length) ? anyRoomInBudget(p.rooms, filters.minPrice, null) : p.price >= filters.minPrice!);
    }
    if (filters.maxPrice !== undefined) {
      filtered = filtered.filter(p => (ROOMS_FOR_RENT_ENABLED && p.rooms?.length) ? anyRoomInBudget(p.rooms, null, filters.maxPrice) : p.price <= filters.maxPrice!);
    }
    if (filters.minBedrooms !== undefined) {
      filtered = filtered.filter(p => p.bedrooms >= filters.minBedrooms!);
    }
    if (filters.minBathrooms !== undefined) {
      filtered = filtered.filter(p => p.bathrooms >= filters.minBathrooms!);
    }
    if (filters.amenities && filters.amenities.length > 0) {
      filtered = filtered.filter(p => {
        const raw = Array.isArray(p.amenities) ? p.amenities : [];
        const listingAmenityIds = raw.map(a => normalizeLegacyAmenity(a)).filter(Boolean);
        return filters.amenities!.every(filterId =>
          listingAmenityIds.includes(filterId)
        );
      }
      );
    }

    if (listingTypeFilter.length > 0) {
      // One set of kinds (utils/listingKinds.ts): 'Shared Room' used to match nothing and web 'private' rooms were missed.
      filtered = filtered.filter(p => listingTypeFilter.some(type =>
        type === 'sublet' ? leaseKindOf((p as any).propertyType) === 'sublet' : roomKindOf(p as any) === type));
    }

    if (leaseTypeFilter.length > 0) {
      filtered = filtered.filter(p => leaseTypeFilter.includes(leaseKindOf((p as any).propertyType)));
    }

    if (activeQuickFilters.has('under2k')) {
      filtered = filtered.filter(p => {
        // Rooms for rent: a listing priced room by room matches when ANY open room is $2,000 or less (not the total).
        if (ROOMS_FOR_RENT_ENABLED && p.rooms?.length) return anyRoomInBudget(p.rooms, null, 2000);
        const price = p.price ?? (p as any).rent ?? (p as any).monthly_price ?? 0;
        return price <= 2000;
      });
    }
    if (activeQuickFilters.has('petFriendly')) {
      filtered = filtered.filter(p =>
        p.amenities?.some(a => a.toLowerCase().includes('pet')) ||
        (p as any).petFriendly === true ||
        (p as any).pet_friendly === true ||
        (p as any).pets_allowed === true
      );
    }
    if (activeQuickFilters.has('noFee')) {
      filtered = filtered.filter(p => {
        const amenityIds = (p.amenities || []).map(a => normalizeLegacyAmenity(a));
        return amenityIds.includes('no_fee') || (p as any).noFee === true || (p as any).no_fee === true;
      });
    }
    if (activeQuickFilters.has('availableNow')) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      filtered = filtered.filter(p => {
        if (!p.availableDate) return p.available === true;
        const availDate = new Date(p.availableDate);
        availDate.setHours(0, 0, 0, 0);
        return availDate <= today;
      });
    }
    if (activeQuickFilters.has('lease')) {
      filtered = filtered.filter(p => {
        const pt = ((p as any).propertyType || '').toLowerCase();
        return pt === 'lease' || pt === '';
      });
    }
    if (activeQuickFilters.has('sublet')) {
      filtered = filtered.filter(p => {
        const pt = ((p as any).propertyType || '').toLowerCase();
        return pt === 'sublet';
      });
    }

    if (filters.roomType && filters.roomType !== 'any') {
      filtered = filtered.filter(p => roomKindOf(p as any) === filters.roomType);
    }

    if (filters.leaseType && filters.leaseType !== 'any') {
      filtered = filtered.filter(p => {
        const pt = ((p as any).propertyType || '').toLowerCase();
        return pt === filters.leaseType;
      });
    }

    if (filters.leaseLengths && filters.leaseLengths.length > 0) {
      // Hides only listings that clearly offer none of the wanted lengths; no lease info = kept.
      filtered = filtered.filter(p => listingPassesLeaseFilter({ leaseTermsOffered: (p as any).leaseTermsOffered, leaseTerm: (p as any).leaseTerm ?? (p as any).lease_term }, filters.leaseLengths));
    }

    if (filters.hostType && filters.hostType !== 'any') {
      filtered = filtered.filter(p => {
        const host = p.hostProfileId ? hostProfiles.get(p.hostProfileId) : null;
        const ht = (host as any)?.hostType || p.hostType || 'individual';
        return ht === filters.hostType;
      });
    }

    // Legal (Nov 30 2026): no filter on badges. The old "Verified hosts only" filter keyed on host_badge
    // (a rating badge, not a check), so it was removed; filters.verifiedHostOnly is ignored.

    if (filters.minHostRating) {
      filtered = filtered.filter(p => (p.average_rating || 0) >= filters.minHostRating!);
    }

    if (filters.hostLivesIn !== null && filters.hostLivesIn !== undefined) {
      filtered = filtered.filter(p => (p as any).hostLivesIn === filters.hostLivesIn);
    }

    if (filters.minRating) {
      filtered = filtered.filter(p => (p.average_rating || 0) >= filters.minRating!);
    }

    if (filters.availableNow) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      filtered = filtered.filter(p => {
        if (!p.availableDate) return p.available === true;
        const ad = new Date(p.availableDate);
        ad.setHours(0, 0, 0, 0);
        return ad <= today;
      });
    } else if (filters.moveInDateStart || filters.moveInDateEnd) {
      filtered = filtered.filter(p => {
        if (!p.availableDate) return true;
        const avail = new Date(p.availableDate).getTime();
        if (filters.moveInDateStart && avail < new Date(filters.moveInDateStart).getTime()) return false;
        if (filters.moveInDateEnd && avail > new Date(filters.moveInDateEnd).getTime()) return false;
        return true;
      });
    }

    if (filters.petFriendly) {
      filtered = filtered.filter(p =>
        p.amenities?.some(a => a.toLowerCase().includes('pet')) ||
        (p as any).petFriendly === true || (p as any).pet_friendly === true || (p as any).pets_allowed === true
      );
    }

    if (filters.noFee) {
      filtered = filtered.filter(p => {
        const ids = (p.amenities || []).map(a => normalizeLegacyAmenity(a));
        return ids.includes('no_fee') || (p as any).noFee === true || (p as any).no_fee === true;
      });
    }

    if (filters.furnished) {
      filtered = filtered.filter(p =>
        p.amenities?.some(a => a.toLowerCase().includes('furnish')) || (p as any).furnished === true
      );
    }

    if (filters.utilitiesIncluded) {
      filtered = filtered.filter(p =>
        p.amenities?.some(a => a.toLowerCase().includes('utilit')) || (p as any).utilitiesIncluded === true
      );
    }

    if (filters.transitLines && filters.transitLines.length > 0) {
      filtered = filtered.filter(p => {
        const stops = (p as any).transitInfo?.stops;
        if (!stops) return false;
        return stops.some((stop: any) => {
          const lines: string[] = stop.lines || stop.routes || [];
          return filters.transitLines!.some(l => lines.includes(l));
        });
      });
    }

    if (filters.maxWalkToTransitMin) {
      filtered = filtered.filter(p => {
        const stops = (p as any).transitInfo?.stops;
        if (!stops) return false;
        return stops.some((stop: any) =>
          (stop.walkMinutes || (stop.distanceMiles || 1) * 20) <= filters.maxWalkToTransitMin!
        );
      });
    }

    const PLACEMENT_PRIORITY: Record<string, number> = { featured: 4, top: 3, priority: 2, standard: 1 };
    const getHostPlanPriority = (property: Property) => {
      const host = property.hostProfileId ? hostProfiles.get(property.hostProfileId) : null;
      if (!host) return 0;
      const plan = (host as any).hostSubscription?.plan || (host as any).hostPlan || 'free';
      const limits = getPlanLimits(plan as HostPlan);
      return PLACEMENT_PRIORITY[limits.listingPlacement] || 1;
    };

    // Only the server-written listing columns count (mapped into listingBoost); no client-side purchase fallback.
    const isPropertyBoosted = (property: Property) =>
      !!(property.listingBoost?.isActive && new Date(property.listingBoost.expiresAt) > new Date());

    const isFeaturedBoosted = (property: Property) => {
      return isPropertyBoosted(property) && property.listingBoost?.includesFeaturedBadge === true;
    };

    const allBoostedIds = filtered.filter(p => isPropertyBoosted(p)).map(p => p.id);

    filtered.sort((a, b) => {
      const aFeatured = isFeaturedBoosted(a);
      const bFeatured = isFeaturedBoosted(b);
      if (aFeatured && !bFeatured) return -1;
      if (!aFeatured && bFeatured) return 1;

      if (aFeatured && bFeatured && user && allBoostedIds.length > 1) {
        const rotA = getBoostRotationIndex(a.id, allBoostedIds, user.id);
        const rotB = getBoostRotationIndex(b.id, allBoostedIds, user.id);
        if (rotA !== rotB) return rotA - rotB;
      }

      const aBoosted = isPropertyBoosted(a) && !aFeatured;
      const bBoosted = isPropertyBoosted(b) && !bFeatured;
      if (aBoosted && !bBoosted) return -1;
      if (!aBoosted && bBoosted) return 1;

      if (aBoosted && bBoosted && user && allBoostedIds.length > 1) {
        const rotA = getBoostRotationIndex(a.id, allBoostedIds, user.id);
        const rotB = getBoostRotationIndex(b.id, allBoostedIds, user.id);
        if (rotA !== rotB) return rotA - rotB;
      }

      const planA = getHostPlanPriority(a);
      const planB = getHostPlanPriority(b);
      if (planA !== planB) return planB - planA;

      if (user) {
        const listingA = propertyToMatchInput(a);
        const listingB = propertyToMatchInput(b);

        let roommateCompA: number | undefined;
        let roommateCompB: number | undefined;

        const searchType = (user as any).apartmentSearchType || (user as any).apartment_search_type;
        if (searchType === 'with_roommates' || searchType === 'have_group') {
          const hostA = a.hostProfileId ? hostProfiles.get(a.hostProfileId) : null;
          const hostB = b.hostProfileId ? hostProfiles.get(b.hostProfileId) : null;
          const profileA = hostA ? getUserAsRoommateProfile(hostA) : null;
          const profileB = hostB ? getUserAsRoommateProfile(hostB) : null;
          roommateCompA = profileA ? calculateCompatibility(user, profileA) : undefined;
          roommateCompB = profileB ? calculateCompatibility(user, profileB) : undefined;
        }

        const scoreA = calculateListingMatchScore(user, listingA, roommateCompA, myTransit.any ? myTransit : undefined);
        const scoreB = calculateListingMatchScore(user, listingB, roommateCompB, myTransit.any ? myTransit : undefined);
        return scoreB - scoreA;
      }

      const createdA = (a as any).createdAt ? new Date((a as any).createdAt).getTime() : 0;
      const createdB = (b as any).createdAt ? new Date((b as any).createdAt).getTime() : 0;
      return createdB - createdA;
    });

    if (filters.sortBy && filters.sortBy !== 'relevance') {
      filtered.sort((a, b) => {
        switch (filters.sortBy) {
          case 'price_low': return (a.price || 0) - (b.price || 0);
          case 'price_high': return (b.price || 0) - (a.price || 0);
          case 'newest': return (new Date((b as any).createdAt || 0).getTime()) - (new Date((a as any).createdAt || 0).getTime());
          case 'rating': return (b.average_rating || 0) - (a.average_rating || 0);
          default: return 0;
        }
      });
    }

    const seen = new Set<string>();
    const deduped = filtered.filter(p => {
      if (seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });

    const boosted = deduped.filter(p => isPropertyBoosted(p) || isFeaturedBoosted(p));
    const organic = deduped.filter(p => !isPropertyBoosted(p) && !isFeaturedBoosted(p));

    const interleaved: Property[] = [];
    let boostIdx = 0;
    let organicIdx = 0;

    for (let i = 0; organicIdx < organic.length || boostIdx < boosted.length; i++) {
      if ((i + 1) % 3 === 0 && boostIdx < boosted.length) {
        interleaved.push(boosted[boostIdx]);
        boostIdx++;
      } else if (organicIdx < organic.length) {
        interleaved.push(organic[organicIdx]);
        organicIdx++;
      } else if (boostIdx < boosted.length) {
        interleaved.push(boosted[boostIdx]);
        boostIdx++;
      }
    }

    const finalSeen = new Set<string>();
    const finalFeed = interleaved.filter(p => {
      if (finalSeen.has(p.id)) return false;
      finalSeen.add(p.id);
      return true;
    });

    setFilteredProperties(finalFeed);
    setFilterLoading(false);
  };

  const renterPlan = normalizeRenterPlan(user?.subscription?.plan);
  const renterLimits = getRenterPlanLimits(renterPlan);

  const loadForYou = useCallback(async () => {
    if (!user?.id) return;
    setForYouLoading(true);
    try {
      const results = await getForYouListings(user.id, user, 50);
      setForYouListings(results);
    } catch (err) {
      console.error('Failed to load recommendations:', err);
    } finally {
      setForYouLoading(false);
    }
  }, [user?.id, renterPlan]);

  useEffect(() => {
    if (viewMode === 'forYou' && user?.id && forYouListings.length === 0) {
      loadForYou();
    }
  }, [viewMode]);

  const handleForYouListingPress = useCallback((listing: Property) => {
    const viewCheck = canViewListing();
    if (!viewCheck.canView) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setPaywallFeature('Unlimited Listing Views');
      setPaywallPlan('plus');
      setShowPaywall(true);
      return;
    }
    useListingView();

    if (user?.id) {
      trackListingInteraction(user.id, listing.id, 'view', {
        source: 'for_you',
        listingSnapshot: {
          price: listing.price,
          bedrooms: listing.bedrooms,
          neighborhood: listing.neighborhood,
          amenities: listing.amenities,
          listing_type: listing.listingType,
        },
      });
    }

    setSelectedProperty(listing);
    setPhotoIndex(0);
    setShowPropertyDetail(true);
  }, [user?.id]);

  const handleFilterPress = () => {
    setShowFilterModal(true);
  };

  const handleApplyAdvancedFilters = (newFilters: AdvancedPropertyFilter) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (newFilters.listingTypes) {
      setListingTypeFilter(newFilters.listingTypes);
    }
    setFilters(newFilters);
    trackSearchFilter({
      city: activeCity || undefined,
      neighborhood: selectedNeighborhood || undefined,
      priceMin: newFilters.minPrice,
      priceMax: newFilters.maxPrice,
      bedrooms: newFilters.minBedrooms,
      amenities: newFilters.amenities,
    });
  };

  const handleClearFilters = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setTempFilters({});
    setFilters({});
    setListingTypeFilter([]);
    setShowFilterModal(false);
  };

  const removeAdvancedFilter = (key: keyof AdvancedPropertyFilter) => {
    setFilters(prev => {
      const next = { ...prev };
      delete next[key];
      if (key === 'moveInDateStart') delete next.moveInDateEnd;
      if (key === 'moveInDateEnd') delete next.moveInDateStart;
      return next;
    });
  };

  const advancedFilterChips = useMemo(() => {
    const chips: { label: string; key: keyof AdvancedPropertyFilter }[] = [];
    if (filters.maxPrice) chips.push({ label: `Under $${(filters.maxPrice / 1000).toFixed(1)}k`, key: 'maxPrice' });
    if (filters.minPrice) chips.push({ label: `$${(filters.minPrice / 1000).toFixed(1)}k+`, key: 'minPrice' });
    if (filters.minBedrooms !== undefined) chips.push({ label: `${filters.minBedrooms === 0 ? 'Studio' : filters.minBedrooms + '+ BR'}`, key: 'minBedrooms' });
    if (filters.transitLines?.length) chips.push({ label: `${filters.transitLines.join(', ')} train`, key: 'transitLines' });
    if (filters.maxWalkToTransitMin) chips.push({ label: `${filters.maxWalkToTransitMin} min walk`, key: 'maxWalkToTransitMin' });
    if (filters.roomType && filters.roomType !== 'any') chips.push({ label: filters.roomType === 'room' ? 'Room' : filters.roomType === 'shared_room' ? 'Shared' : 'Entire', key: 'roomType' });
    if (filters.leaseType && filters.leaseType !== 'any') chips.push({ label: filters.leaseType.charAt(0).toUpperCase() + filters.leaseType.slice(1), key: 'leaseType' });
    if (filters.hostType && filters.hostType !== 'any') chips.push({ label: filters.hostType.charAt(0).toUpperCase() + filters.hostType.slice(1) + ' host', key: 'hostType' });
    if (filters.verifiedHostOnly) chips.push({ label: 'Verified hosts', key: 'verifiedHostOnly' });
    if (filters.minHostRating) chips.push({ label: `${filters.minHostRating}+ host rating`, key: 'minHostRating' });
    if (filters.minRating) chips.push({ label: `${filters.minRating}+ rating`, key: 'minRating' });
    if (filters.hostLivesIn === true) chips.push({ label: 'Host lives in', key: 'hostLivesIn' });
    if (filters.petFriendly) chips.push({ label: 'Pet Friendly', key: 'petFriendly' });
    if (filters.noFee) chips.push({ label: 'No Fee', key: 'noFee' });
    if (filters.furnished) chips.push({ label: 'Furnished', key: 'furnished' });
    if (filters.utilitiesIncluded) chips.push({ label: 'Utilities Incl.', key: 'utilitiesIncluded' });
    if (filters.availableNow) chips.push({ label: 'Available Now', key: 'availableNow' });
    if (filters.moveInDateStart || filters.moveInDateEnd) chips.push({ label: 'Move-in date', key: 'moveInDateStart' });
    if (filters.sortBy && filters.sortBy !== 'relevance') chips.push({ label: filters.sortBy === 'fit' ? 'Sort: Sorted by Fit' : `Sort: ${filters.sortBy.replace('_', ' ')}`, key: 'sortBy' });
    return chips;
  }, [filters]);

  const toggleAmenity = (amenity: string) => {
    const current = tempFilters.amenities || [];
    const updated = current.includes(amenity)
      ? current.filter(a => a !== amenity)
      : [...current, amenity];
    setTempFilters({ ...tempFilters, amenities: updated });
  };

  const hasActiveFilters = () => {
    const hasModalFilters = Object.keys(filters).length > 0 && Object.values(filters).some(v => 
      v !== undefined && (Array.isArray(v) ? v.length > 0 : true)
    );
    return hasModalFilters || listingTypeFilter.length > 0;
  };


  const toggleSave = useCallback(async (id: string) => {
    if (!user?.id) return;

    if (!gateStatus.canSave) {
      setGateModal({ visible: true, feature: 'Saving Listings', requiredTier: 'silver' });
      return;
    }
    
    const wasSaved = saved.has(id);
    
    const newSaved = new Set(saved);
    if (wasSaved) {
      newSaved.delete(id);
      trackListingInteraction(user.id, id, 'unsave', {
        source: viewMode === 'forYou' ? 'for_you' : 'explore',
      });
    } else {
      newSaved.add(id);
      const prop = properties.find(p => p.id === id) || forYouListings.find(f => f.listing.id === id)?.listing;
      if (prop) {
        trackListingSave({
          id: prop.id,
          city: prop.city,
          neighborhood: prop.neighborhood,
          zip_code: prop.zip_code,
          bedrooms: prop.bedrooms,
          rent: prop.price,
        });
        trackListingInteraction(user.id, id, 'save', {
          source: viewMode === 'forYou' ? 'for_you' : 'explore',
          listingSnapshot: {
            price: prop.price,
            bedrooms: prop.bedrooms,
            neighborhood: prop.neighborhood,
            amenities: (prop as any).amenities,
            listing_type: prop.listingType,
          },
        });
      }
    }
    setSaved(newSaved);

    try {
      if (wasSaved) {
        await unsaveListing(user.id, id);
        await StorageService.unsaveProperty(user.id, id);
      } else {
        await saveListing(user.id, id);
        await StorageService.saveProperty(user.id, id);
        const searchType = user.profileData?.apartment_search_type;
        if (searchType === 'have_group') {
          try {
            const myGroup = await getUserPreformedGroup(user!.id);
            if (myGroup) {
              await addToShortlist(user!.id, myGroup.id, id);
              try {
                const { likeListingForGroup } = await import('../../services/groupService');
                await likeListingForGroup(user!.id, myGroup.id, id);
              } catch {}
            }
          } catch (shortlistErr) {
            console.warn('Could not add to group shortlist:', shortlistErr);
          }
        }
      }
    } catch (err) {
      console.error('Error toggling save:', err);
      const rollbackSaved = new Set(newSaved);
      if (wasSaved) {
        rollbackSaved.add(id);
      } else {
        rollbackSaved.delete(id);
      }
      setSaved(rollbackSaved);
    }
  }, [user, gateStatus.canSave, saved, viewMode, properties, forYouListings]);

  const toggleQuickFilter = useCallback((key: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setActiveQuickFilters(prev => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        if (key === 'lease') next.delete('sublet');
        if (key === 'sublet') next.delete('lease');
        next.add(key);
      }
      return next;
    });
  }, []);

  const handleListingTypeChip = useCallback((type: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setListingTypeFilter(prev => {
      if (prev.includes(type)) {
        return prev.filter(t => t !== type);
      }
      return [...prev, type];
    });
  }, []);

  const handleLeaseTypeChip = useCallback((type: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setLeaseTypeFilter(prev => {
      if (prev.includes(type)) {
        return prev.filter(t => t !== type);
      }
      return [...prev, type];
    });
  }, []);

  const isBasic = renterPlan === 'free';


  const renderProperty = useCallback(({ item, index }: { item: Property; index: number }) => {
    const hostUser = item.hostProfileId ? hostProfiles.get(item.hostProfileId) : null;
    const hostProfile = hostUser ? getUserAsRoommateProfile(hostUser) : null;
    const compatibility = hostProfile && user ? calculateCompatibility(user, hostProfile) : null;
    const hostName = hostUser?.name || item.hostName || 'Host';
    const hostInitials = getInitials(hostName);
    const avatarGradient = getAvatarGradient(item.hostProfileId || item.id);
    const isPetFriendly = item.amenities?.some(a => a.toLowerCase().includes('pet'));
    const laundryType = item.amenities?.find(a =>
      a.toLowerCase().includes('in-unit') || a.toLowerCase().includes('in unit') ||
      a.toLowerCase().includes('washer') || a.toLowerCase().includes('dryer')
    )
      ? 'In-unit'
      : item.amenities?.find(a =>
          a.toLowerCase().includes('in-building') || a.toLowerCase().includes('laundry room') ||
          a.toLowerCase().includes('shared laundry') || a.toLowerCase() === 'laundry'
        )
        ? 'Laundry'
        : null;
    const itemHostType: HostType = (item.hostType || hostUser?.hostType || 'individual') as HostType;
    const showMatch = shouldShowMatchScore(itemHostType) && shouldShowListingCompatibility(item);

    const isBoostedActive = item.listingBoost?.isActive && new Date(item.listingBoost.expiresAt) > new Date();
    const boostType = isBoostedActive ? (item.listingBoost as any)?.boostType as 'quick' | 'standard' | 'extended' | undefined : undefined;

    return (
      <Pressable
        ref={index === 0 ? exploreTour.setRef('listingCard') : undefined}
        onLayout={() => {
          trackImpression(item.id, 'card_view', { boostType, section: 'main_feed' });
        }}
        style={[
          styles.propCard,
          isBoostedActive ? {
            borderWidth: 1,
            borderColor: item.listingBoost?.includesFeaturedBadge
              ? 'rgba(255, 215, 0, 0.3)'
              : 'rgba(96, 165, 250, 0.25)',
          } : null,
        ]}
        accessibilityLabel={`${item.title}, $${item.price?.toLocaleString()} per month, ${item.bedrooms} bedroom${item.bedrooms !== 1 ? 's' : ''}`}
        {...(Platform.OS !== 'web' ? { accessibilityRole: 'button' } : {})}
        onPress={() => {
          const viewCheck = canViewListing();
          if (!viewCheck.canView) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            setPaywallFeature('Unlimited Listing Views');
            setPaywallPlan('plus');
            setShowPaywall(true);
            return;
          }
          trackImpression(item.id, 'detail_view', { boostType, section: 'main_feed' });
          useListingView();
          setSelectedProperty(item);
          setPhotoIndex(0);
          setShowPropertyDetail(true);
        }}
      >
        {/* Wave 1 D3 P2: inner clip frame so Android elevation on the outer card is not clipped by overflow:'hidden'. */}
        <View style={styles.propCardClip}>
        <View style={styles.cardPhoto}>
          <CardPhotoCarousel
            photos={item.photos}
            fallbackPhoto={(item as any).images?.[0]}
            style={styles.photoBg}
            placeholder={<ListingPhoto photos={item.photos} uri={(item as any).images?.[0]} style={styles.photoBg} accessibilityLabel={`Photo of ${item.title}`} />}
            accessibilityLabel={`Photo of ${item.title}`}
            testID={`explore-card-photos-${item.id}`}
          />
          <LinearGradient
            colors={['transparent', 'rgba(0,0,0,0.88)']}
            style={styles.photoGradient}
            pointerEvents="none"
          />
          <View style={styles.photoTags}>
            {item.propertyType ? (
              <View style={item.propertyType === 'lease' ? styles.tagLease : styles.tagSublet}>
                <Text style={styles.tagText}>{item.propertyType.toUpperCase()}</Text>
              </View>
            ) : null}
            <View style={item.roomType === 'entire' ? styles.tagEntire : styles.tagRoom}>
              <Text style={[styles.tagText]}>
                {item.roomType === 'entire' ? 'ENTIRE UNIT' : item.roomType === 'shared_room' ? 'SHARED ROOM' : 'PRIVATE ROOM'}
              </Text>
            </View>
            {item.featured ? (
              <View style={styles.tagFeatured}>
                <Feather name="star" size={9} color="#1a1200" />
                <Text style={[styles.tagText, { color: '#1a1200', marginLeft: 3 }]}>FEATURED</Text>
              </View>
            ) : null}
            {!item.featured &&
             item.listingBoost?.isActive &&
             item.listingBoost?.includesFeaturedBadge &&
             new Date(item.listingBoost.expiresAt) > new Date() ? (
              <View style={styles.boostFeaturedBadge}>
                <Feather name="star" size={9} color="#1a1200" />
                {/* Paid boost: always say it is boosted, not just "featured". */}
                <Text style={[styles.tagText, { color: '#1a1200', marginLeft: 3 }]}>BOOSTED · FEATURED</Text>
              </View>
            ) : null}
            {!item.featured &&
             item.listingBoost?.isActive &&
             !item.listingBoost?.includesFeaturedBadge &&
             new Date(item.listingBoost.expiresAt) > new Date() ? (
              <View style={styles.quickBoostBadge}>
                <Feather name="zap" size={9} color="#111111" />
                <Text style={[styles.tagText, { color: '#111111', marginLeft: 2 }]}>BOOSTED</Text>
              </View>
            ) : null}
            {item.listingBoost?.isActive &&
             item.listingBoost?.includesTopPicks &&
             new Date(item.listingBoost.expiresAt) > new Date() ? (
              <View style={{
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: palette.amber,
                paddingHorizontal: 7,
                paddingVertical: 3,
                borderRadius: 5,
                gap: 3,
              }}>
                <Feather name="award" size={9} color="#fff" />
                <Text style={[styles.tagText, { color: theme.text }]}>BOOSTED · TOP PICK</Text>
              </View>
            ) : null}
          </View>
          <ApartmentCardPhotoActions
            listingId={item.id}
            title={item.title}
            neighborhood={item.neighborhood}
            priceLabel={(ROOMS_FOR_RENT_ENABLED && roomsCardPrice(item)) || `$${item.price.toLocaleString()}/mo`}
            onHide={() => hideListing(item.id)}
            hideTestID={`explore-card-hide-${item.id}`}
            shareTestID={`explore-card-share-${item.id}`}
          />
          <View style={styles.photoBottom}>
            <View style={styles.priceOverlay}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                <Text style={styles.priceText} testID={`native-card-price-${item.id}`}>{(ROOMS_FOR_RENT_ENABLED && roomsCardPrice(item)) || `$${item.price.toLocaleString()}/mo`}</Text>
                {(() => {
                  const split = formatPerPersonSplit({
                    monthlyRent: item.price,
                    bedrooms: item.bedrooms,
                    bedroomsNum: item.bedroomsNum,
                    roomType: item.roomType,
                    roomTypeRaw: item.roomTypeRaw,
                    listingType: item.listing_type,
                    perRoomPrice: Boolean(ROOMS_FOR_RENT_ENABLED && roomsCardPrice(item)),
                  });
                  if (!split) return null;
                  return (
                    <View
                      style={{ backgroundColor: '#FFF0EE', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}
                      testID={`native-card-per-person-${item.id}`}
                    >
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#C62F28' }}>{split.label}</Text>
                    </View>
                  );
                })()}
              </View>
              <Text style={styles.propNameText} numberOfLines={1}>{item.title}</Text>
            </View>
            {showMatch && compatibility !== null ? (
              <View style={styles.matchScoreBadge}>
                <Feather name="heart" size={9} color="#ff8878" />
                <Text style={styles.matchScoreText}>{compatibility}% match</Text>
              </View>
            ) : null}
            {!showMatch ? (
              <View style={[styles.matchScoreBadge, { backgroundColor: getHostBadgeColor(itemHostType) + '25', borderColor: getHostBadgeColor(itemHostType) + '50' }]}>
                <Feather name={getHostBadgeIcon(itemHostType)} size={9} color={getHostBadgeColor(itemHostType)} />
                <Text style={[styles.matchScoreText, { color: getHostBadgeColor(itemHostType) }]}>{getHostBadgeLabel(itemHostType)}</Text>
              </View>
            ) : null}
            {item.average_rating && item.review_count ? (
              <View style={styles.ratingBadge}>
                <Feather name="star" size={10} color="#FFD700" />
                <Text style={styles.ratingBadgeText}>{item.average_rating.toFixed(1)}</Text>
                <Text style={styles.ratingBadgeCount}>({item.review_count})</Text>
              </View>
            ) : null}
            {item.host_badge ? (
              <HostBadge badge={item.host_badge} size="small" />
            ) : (item.average_rating || 0) >= 4.8 && (item.review_count || 0) >= 10 ? (
              <HostBadge badge="rhome_select" size="small" />
            ) : null}
            {item.assigned_agent_id && criticalAgentIds.includes(item.assigned_agent_id) ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(245,158,11,0.15)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(245,158,11,0.3)' }}>
                <Feather name="clock" size={9} color="#F59E0B" />
                <Text style={{ color: '#F59E0B', fontSize: 14, fontWeight: '700', letterSpacing: 0.3 }}>Response Delayed</Text>
              </View>
            ) : null}
          </View>
        </View>
        <View style={styles.cardDetails}>
          <FitWithHostRow listing={item} fit={myFit.fitFor(item)} compact ink={theme.text} muted={theme.textSecondary} onPressPrompt={openFitPrefs} />
          {fitSortOn && fitReasonById.get(String(item.id)) ? <FitReasonLine reason={fitReasonById.get(String(item.id))!.reason} score={fitReasonById.get(String(item.id))!.score} /> : null}
          <View style={styles.detailsRow}>
            <View style={styles.detailChips}>
              <View style={styles.detailChip}>
                <Feather name="home" size={13} color={theme.textSecondary} />
                <Text style={styles.detailChipText}>{item.bedrooms} bd{item.rooms_available && item.rooms_available < item.bedrooms ? ` · ${item.rooms_available} avail` : ''}{(item.roomType === 'room' || item.roomType === 'shared_room') ? ' total' : ''}</Text>
              </View>
              <View style={styles.detailChip}>
                <Feather name="droplet" size={13} color={theme.textSecondary} />
                <Text style={styles.detailChipText}>{item.bathrooms} ba{(item.roomType === 'room' || item.roomType === 'shared_room') ? ' shared' : ''}</Text>
              </View>
              {item.sqft ? (
                <View style={styles.detailChip}>
                  <Feather name="maximize" size={13} color={theme.textSecondary} />
                  <Text style={styles.detailChipText}>{item.sqft.toLocaleString()} sqft</Text>
                </View>
              ) : null}
            </View>
            {item.available ? (
              <View style={styles.availBadge}>
                <Text style={styles.availBadgeText}>Available now</Text>
              </View>
            ) : item.availableDate ? (
              <View style={[styles.availBadge, { borderColor: 'rgba(255,165,0,0.4)' }]}>
                <Text style={[styles.availBadgeText, { color: '#FFA500' }]}>
                  {formatMoveInDate(item.availableDate.toString())}
                </Text>
              </View>
            ) : null}
            {(() => {
              // Lease / utilities / furnished snapshot (Dec 27 2026), same chips as web cards.
              const snap = listingCardFactChips({ leaseTerm: item.leaseTerm, leaseTermsOffered: item.leaseTermsOffered, amenities: item.amenities }, 3)
                .filter((c) => c === 'Month-to-month' || /-mo lease$/.test(c) || c === 'Utilities incl.' || c === 'Furnished');
              return snap.map((c) => (
                <View key={'snap-' + c} style={styles.availBadge} testID={`explore-card-snapshot-${item.id}`}>
                  <Text style={styles.availBadgeText}>{c}</Text>
                </View>
              ));
            })()}
            {(() => {
              const metaInput = {
                monthlyRent: item.price,
                depositMode: item.depositMode,
                securityDeposit: item.securityDeposit,
                noFee: (item as any).noFee ?? (item as any).no_fee,
                brokerFee: (item as any).brokerFee ?? (item as any).broker_fee,
                createdAt: item.createdAt,
                amenities: item.amenities,
                privateBath: (item as any).privateBath ?? (item as any).privateBathroom,
                petsAllowed: (item as any).petsAllowed,
                petPolicy: item.petPolicy,
                rooms: item.rooms,
              };
              const upfront = formatUpfrontCostTag(metaInput);
              const dealbreakers = extractDealbreakers(metaInput, 3);
              const rawExtra: string[] = [];
              const dishwasher = item.amenities?.find(a => a.toLowerCase().includes('dishwasher'));
              if (dishwasher) rawExtra.push('Dishwasher');
              const gym = item.amenities?.find(a => a.toLowerCase().includes('gym') || a.toLowerCase().includes('fitness'));
              if (gym) rawExtra.push('Gym');
              const shown = dedupeFactChips(rawExtra, dealbreakers, upfront).slice(0, 2);
              return shown.map((tag, idx) => (
                <View key={idx} style={styles.availBadge}>
                  <Text style={styles.availBadgeText}>{tag}</Text>
                </View>
              ));
            })()}
          </View>
          {(() => {
            const metaInput = {
              monthlyRent: item.price,
              depositMode: item.depositMode,
              securityDeposit: item.securityDeposit,
              noFee: (item as any).noFee ?? (item as any).no_fee,
              brokerFee: (item as any).brokerFee ?? (item as any).broker_fee,
              createdAt: item.createdAt,
              amenities: item.amenities,
              privateBath: (item as any).privateBath ?? (item as any).privateBathroom,
              petsAllowed: (item as any).petsAllowed,
              petPolicy: item.petPolicy,
              rooms: item.rooms,
            };
            const upfront = formatUpfrontCostTag(metaInput);
            const freshness = formatFreshnessBadge(item.createdAt);
            const dealbreakers = extractDealbreakers(metaInput, 3);
            const liveCount = interestCountsById[item.id] ?? (item as any).interestCount ?? 0;
            return (
              <ApartmentCardMetaBadges
                upfrontCostTag={upfront}
                freshnessBadge={freshness}
                interestCount={liveCount}
                dealbreakers={dealbreakers}
                isDark={isDark}
                testIDPrefix={`explore-meta-${item.id}`}
              />
            );
          })()}
          <View style={styles.locationRow2}>
            <Feather name="map-pin" size={12} color="rgba(255,107,91,0.55)" />
            <Text style={styles.locationText}>{formatLocation(item)}</Text>
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                setSelectedProperty(item);
                setShowNeighborhoodSheet(true);
              }}
              style={styles.areaInfoPill}
              accessibilityLabel="View area info"
              {...(Platform.OS !== 'web' ? { accessibilityRole: 'button' } : {})}
            >
              <Feather name="cpu" size={11} color={palette.coral} />
              <Text style={styles.areaInfoPillText}>Area info</Text>
            </Pressable>
          </View>
          {(() => {
            const allLines = getTransitLinesForListing(item.transitInfo, item.neighborhood);
            if (allLines.length === 0) return null;
            const displayLines = allLines.slice(0, 8);
            const extraCount = allLines.length - displayLines.length;
            const tc = transitForCard({ coordinates: (item as any).coordinates, neighborhood: item.neighborhood, transitInfo: item.transitInfo }, myTransit);
            const closestStop = tc.view?.stop;
            return (
              <View style={{ gap: 3 }}>
              <View style={styles.transitRow}>
                <Feather name="navigation" size={11} color={theme.textSecondary} />
                {displayLines.map((line) => (
                  <View
                    key={line.line}
                    style={[styles.transitLineBadge, { backgroundColor: line.color }, (myTransit.preferredLines || []).includes(line.line) ? { borderWidth: 2, borderColor: palette.coral } : null]}
                  >
                    <Text style={[styles.transitLineText, { color: line.textColor }]}>
                      {line.line}
                    </Text>
                  </View>
                ))}
                {extraCount > 0 ? (
                  <Text style={styles.transitExtraText}>+{extraCount}</Text>
                ) : null}
                {closestStop ? (
                  <Text style={styles.transitDistanceText} numberOfLines={1}>
                    {closestStop.name} · {closestStop.walkMin} min walk
                  </Text>
                ) : null}
              </View>
              {tc.commuteMin ? (
                <Text style={styles.transitDistanceText} accessibilityLabel="Estimated commute to your work or school">
                  About {Math.round(tc.commuteMin)} min to work{tc.commuteApprox ? ' (area estimate)' : ''}
                </Text>
              ) : null}
              </View>
            );
          })()}
          <Pressable
            onPress={(e) => {
              e.stopPropagation?.();
              const hId = item.hostProfileId || (item as any).hostId;
              if (hId) {
                (navigation as any).navigate('HostPublicProfile', {
                  hostId: hId,
                  hostName: itemHostType === 'company' && hostUser?.companyName ? hostUser.companyName : hostName,
                  hostType: itemHostType || 'individual',
                });
              }
            }}
            accessibilityLabel={`View host profile: ${itemHostType === 'company' && hostUser?.companyName ? hostUser.companyName : hostName}`}
            {...(Platform.OS !== 'web' ? { accessibilityRole: 'button' } : {})}
          >
            <View style={styles.hostRow}>
              <LinearGradient colors={avatarGradient} style={styles.hostAvatar}>
                <Text style={styles.hostAvatarText}>{hostInitials}</Text>
              </LinearGradient>
              <View style={styles.hostInfo}>
                <View style={styles.hostNameRow}>
                  <Text style={styles.hostName}>
                    {itemHostType === 'company' && hostUser?.companyName
                      ? hostUser.companyName
                      : nameWithAge(`${hostName.split(' ')[0]}${hostName.split(' ')[1]?.[0] ? ` ${hostName.split(' ')[1][0]}.` : ''}`, liveInHostAgeForListing({ ...(item as any), hostType: itemHostType }, hostUser as any))}
                  </Text>
                  {hostUser?.licenseVerificationStatus === 'verified' ? (
                    <View style={styles.verifiedHostBadge}>
                      <Feather name="shield" size={10} color="#3ECF8E" />
                      <Text style={styles.verifiedHostText}>Verified Agent</Text>
                    </View>
                  ) : hostUser?.licenseVerificationStatus === 'manual_review' || hostUser?.licenseVerificationStatus === 'pending' ? (
                    <View style={[styles.verifiedHostBadge, { backgroundColor: 'rgba(245,158,11,0.15)', borderColor: 'rgba(245,158,11,0.3)' }]}>
                      <Feather name="clock" size={10} color="#F59E0B" />
                      <Text style={[styles.verifiedHostText, { color: '#F59E0B' }]}>Pending</Text>
                    </View>
                  ) : hostUser?.verifiedBusiness || ((hostUser as any)?.hostSubscription?.plan && (hostUser as any).hostSubscription.plan !== 'free' && (hostUser as any).hostSubscription.plan !== 'none') || (hostUser?.hostPlan && hostUser.hostPlan !== 'free' && hostUser.hostPlan !== 'none') ? (
                    <View style={styles.verifiedHostBadge}>
                      <Feather name="shield" size={10} color="#3ECF8E" />
                      <Text style={styles.verifiedHostText}>Verified</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.hostStatus}>
                  {itemHostType === 'company'
                    ? `${hostUser?.unitsManaged ?? 1} units managed`
                    : itemHostType === 'agent'
                      ? (() => {
                          const parts: string[] = [];
                          if (hostUser?.agencyName) parts.push(hostUser.agencyName);
                          const count = hostUser?.unitsManaged ?? 1;
                          parts.push(`${count} ${count === 1 ? 'listing' : 'listings'}`);
                          return parts.join(' · ');
                        })()
                      : (() => {
                          const count = hostUser?.unitsManaged ?? 1;
                          return `Host · ${count} ${count === 1 ? 'listing' : 'listings'}`;
                        })()}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {hostUser?.hostReviewCount && hostUser.hostReviewCount > 0 ? (
                  <View style={[styles.respBadge, { backgroundColor: 'rgba(255,176,0,0.12)', borderColor: 'rgba(255,176,0,0.25)' }]}>
                    <Feather name="star" size={9} color={palette.amber} />
                    <Text style={[styles.respBadgeText, { color: palette.amber }]}>{hostUser.hostAvgRating}</Text>
                  </View>
                ) : null}
                {(hostUser?.licenseVerified || hostUser?.verifiedBusiness || (hostUser?.hostPlan && hostUser.hostPlan !== 'free' && hostUser.hostPlan !== 'none') || itemHostType === 'company' || itemHostType === 'agent') ? (
                  <View style={styles.respBadge}>
                    <Text style={styles.respBadgeText}>Fast reply</Text>
                  </View>
                ) : null}
                <Feather name="chevron-right" size={14} color={theme.textSecondary} />
              </View>
            </View>
          </Pressable>
          {discoverableGroups.has(item.id) && shouldShowGroupFeatures(user) && listingEligibleForGroup(item as any) ? (
            <Pressable
              style={styles.groupDiscoveryBadge}
              onPress={(e) => {
                e.stopPropagation?.();
                (navigation as any).navigate('Messages', {
                  screen: 'ListingGroups',
                  params: { listingId: item.id },
                });
              }}
              accessibilityLabel={`${discoverableGroups.get(item.id)} ${discoverableGroups.get(item.id) === 1 ? 'person' : 'people'} forming a group for this listing`}
              {...(Platform.OS !== 'web' ? { accessibilityRole: 'button' } : {})}
            >
              <Feather name="users" size={12} color={palette.coral} />
              <Text style={styles.groupDiscoveryText}>
                {discoverableGroups.get(item.id)} {discoverableGroups.get(item.id) === 1 ? 'person' : 'people'} forming a group
              </Text>
            </Pressable>
          ) : null}
          {!isBasic ? (
            <ApartmentCardActionBar
              saved={saved.has(item.id)}
              interested={myInterestedIds.has(item.id) || interestMap.has(item.id)}
              isDark={isDark}
              onSave={() => toggleSave(item.id)}
              onInterested={() => {
                setIsSuperInterest(false);
                handleInterestPress(item);
              }}
              onSuper={() => {
                setIsSuperInterest(true);
                handleInterestPress(item);
              }}
              saveTestID={`explore-card-save-${item.id}`}
              interestedTestID={`explore-card-interested-${item.id}`}
              superTestID={`explore-card-super-${item.id}`}
            />
          ) : shouldShowUpgradeBanner(isBasic, BETA_MODE) && (index % 4 === 3) ? (
            <View style={styles.premiumRow}>
              <Feather name="lock" size={13} color="rgba(255,215,0,0.6)" />
              <Text style={styles.premiumText}>Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.</Text>
            </View>
          ) : null}
        </View>
        </View>
      </Pressable>
    );
  }, [hostProfiles, user, saved, exploreTour, isBasic, discoverableGroups, criticalAgentIds, navigation, toggleSave, handleInterestPress, canViewListing, useListingView, myFit, openFitPrefs, hideListing, myInterestedIds, interestMap, interestCountsById, isDark]);

  const handleLoadMoreListings = useCallback(async () => {
    if (loadingMore || !hasMoreListings || !listingsCursor) return;
    setLoadingMore(true);
    try {
      await loadProperties(listingsCursor);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMoreListings, listingsCursor]);

  if (error) {
    return (
      <View style={[styles.container, { backgroundColor: theme.backgroundRoot }]}>
        <View style={styles.emptyState}>
          <Feather name="alert-circle" size={64} color={theme.error} />
          <ThemedText style={[Typography.h2, { marginTop: Spacing.xl }]}>{error}</ThemedText>
          <Pressable
            style={[styles.retryButton, { backgroundColor: theme.primary, marginTop: Spacing.xl }]}
            onPress={loadProperties}
            accessibilityLabel="Retry loading properties"
            accessibilityRole="button"
          >
            <Feather name="refresh-cw" size={20} color={theme.text} />
            <ThemedText style={[Typography.body, { color: theme.text, marginLeft: Spacing.sm, fontWeight: '600' }]}>
              Retry
            </ThemedText>
          </Pressable>
        </View>
      </View>
    );
  }

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.backgroundRoot }]}>
        <View style={styles.emptyState}>
          <Feather name="loader" size={64} color={theme.textSecondary} />
          <ThemedText style={[Typography.h2, { marginTop: Spacing.xl }]}>Loading properties...</ThemedText>
        </View>
      </View>
    );
  }

  const renderGridProperty = useCallback(({ item }: { item: Property; index: number }) => {
    const isSavedItem = saved.has(item.id);
    const rankedScore = fitReasonById.get(String(item.id))?.score ?? null;
    const localFitRes = myFit.enabled ? myFit.fitFor(item) : null;
    const localFit = localFitRes && localFitRes.status === 'ok' ? localFitRes.score : null;
    const fitScore = typeof rankedScore === 'number' ? rankedScore : (typeof localFit === 'number' ? localFit : null);

    const openDetail = () => {
      const viewCheck = canViewListing();
      if (!viewCheck.canView) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        setPaywallFeature('Unlimited Listing Views');
        setPaywallPlan('plus');
        setShowPaywall(true);
        return;
      }
      trackImpression(item.id, 'detail_view', { section: 'main_feed' });
      useListingView();
      setSelectedProperty(item);
      setPhotoIndex(0);
      setShowPropertyDetail(true);
    };

    return (
      <MarketplaceGridCard
        item={hostCardById[item.id] ? ({ ...item, hostCard: hostCardById[item.id] } as Property) : item}
        cardWidth={gridLayout.cardWidth}
        photoHeight={gridLayout.photoHeight}
        isSaved={isSavedItem}
        isShortlisted={groupShortlistedIds.has(item.id)}
        canShortlist={Boolean(activeMarketplaceGroup?.id) && !isEntireApartmentSeeker}
        shortlistBusy={shortlistBusyIds.has(item.id)}
        fitScore={fitScore}
        onPress={openDetail}
        onSavePress={() => { toggleSave(item.id); }}
        onHidePress={() => { hideListing(item.id); }}
        onInterestedPress={() => { setIsSuperInterest(false); handleInterestPress(item); }}
        onSuperPress={() => { setIsSuperInterest(true); handleInterestPress(item); }}
        isInterested={myInterestedIds.has(item.id) || interestMap.has(item.id)}
        interestCount={interestCountsById[item.id] ?? (item as any).interestCount ?? 0}
        onPiPress={openDetail}
        onShortlistPress={() => { void toggleGroupShortlist(item.id); }}
        isDark={isDark}
      />
    );
  }, [
    saved,
    fitReasonById,
    myFit,
    canViewListing,
    useListingView,
    gridLayout.cardWidth,
    gridLayout.photoHeight,
    groupShortlistedIds,
    activeMarketplaceGroup?.id,
    isEntireApartmentSeeker,
    shortlistBusyIds,
    toggleSave,
    toggleGroupShortlist,
    isDark,
    hostCardById,
    hideListing,
    handleInterestPress,
    myInterestedIds,
    interestMap,
    interestCountsById,
  ]);

  const activeMarketplaceMode: MarketplaceModeKey =
    viewMode === 'saved'
      ? 'saved'
      : fitSortOn
        ? 'pi'
        : listingTypeFilter.length === 1 && listingTypeFilter[0] === 'room'
          ? 'rooms'
          : listingTypeFilter.length === 1 && listingTypeFilter[0] === 'entire'
            ? 'whole'
            : 'all';

  const handleSelectMarketplaceMode = useCallback((mode: MarketplaceModeKey) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (mode === 'saved') {
      setViewMode('saved');
      return;
    }
    setViewMode('all');
    if (mode === 'all') {
      setListingTypeFilter([]);
      setFitSortOn(false);
    } else if (mode === 'rooms') {
      setListingTypeFilter(['room']);
      setFitSortOn(false);
    } else if (mode === 'whole') {
      setListingTypeFilter(['entire']);
      setFitSortOn(false);
    } else if (mode === 'pi') {
      setFitSortOn(true);
    }
  }, []);

  const AREA_MODAL_CONFIG: Record<string, {
    title: string;
    icon: string;
    emptyText: string;
    items: NearbyAmenity[];
  }> = areaInfo ? {
    transit: {
      title: 'Nearby Transit',
      icon: 'navigation',
      emptyText: 'No transit stops found nearby.',
      items: areaInfo.transit,
    },
    restaurants: {
      title: 'Restaurants & Cafes',
      icon: 'coffee',
      emptyText: 'No restaurants found nearby.',
      items: areaInfo.restaurants,
    },
    grocery: {
      title: 'Grocery Stores',
      icon: 'shopping-bag',
      emptyText: 'No grocery stores found nearby.',
      items: areaInfo.grocery,
    },
    laundry: {
      title: 'Laundromats',
      icon: 'briefcase',
      emptyText: 'No laundromats found nearby.',
      items: areaInfo.laundry,
    },
    parks: {
      title: 'Parks',
      icon: 'sun',
      emptyText: 'No parks found nearby.',
      items: areaInfo.parks,
    },
  } : {};

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {discoverEmbedded ? null : (<AppHeader
        title="Explore"
        role="renter"
        hideSeparator
        rightActions={
          <>
            <AIFloatingButton onPress={() => (navigation as any).navigate('Roommates', { screen: 'AIAssistant' })} position="inline" />
            <HeaderIconButton
              icon="bell"
              onPress={() => (navigation as any).navigate('ActivityFeed')}
              badge={unreadFeedCount > 0}
            />
            <HeaderIconButton
              icon="calendar"
              onPress={() => (navigation as any).getParent()?.navigate('Events', { screen: 'EventsMain' })}
            />
            {!isWebDesktop ? (
              <>
                <HeaderIconButton
                  icon={displayMode === 'grid' ? 'list' : 'grid'}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setDisplayMode(displayMode === 'grid' ? 'list' : 'grid');
                  }}
                  active={displayMode === 'grid'}
                />
                <View ref={exploreTour.setRef('mapToggle')} collapsable={false}>
                  <HeaderIconButton
                    icon={displayMode === 'map' ? 'grid' : 'map'}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setDisplayMode(displayMode === 'map' ? 'grid' : 'map');
                    }}
                    active={displayMode === 'map'}
                  />
                </View>
              </>
            ) : null}
            {user?.role === 'renter' ? <SearchModeSwitcherPill variant="compact" /> : null}
            <View ref={exploreTour.setRef('filter')} collapsable={false}>
              <HeaderIconButton
                icon="sliders"
                onPress={handleFilterPress}
                badge={hasActiveFilters()}
                active={hasActiveFilters()}
              />
            </View>
          </>
        }
      />)}
      <MoveBasicsNudge
        onPress={() => (navigation as any).navigate('Main', { screen: 'Profile', params: { screen: 'ProfileQuestionnaire', params: { missingSteps: ['moveBasics'] } } })}
        colors={{ ink: theme.text, muted: theme.textSecondary, primary: palette.coral, onPrimary: '#FFFFFF', bg: isDark ? 'rgba(255,107,107,0.10)' : '#FFF7F5', line: isDark ? 'rgba(255,107,107,0.35)' : '#FFD9D2' }}
      />
      {discoverEmbedded ? (
        <View testID="native-discover-explore-chrome">
          <NativeDiscoverFilterStrip
            count={hasActiveFilters() ? 1 : 0}
            onOpenFilters={handleFilterPress}
            pinned={placesMapToggleChip(displayMode, (mode) => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              if (mode === 'map' && viewMode === 'forYou') setViewMode('all');
              setDisplayMode(mode);
            })}
            chips={[
              // CTO-168 (Errol): All / Rooms / Whole Apts first, right next to Filters. Whole-apartment seekers only see Whole Apts.
              ...getVisibleMarketplacePills(isEntireApartmentSeeker)
                .filter((pill) => pill.key === 'all' || pill.key === 'rooms' || pill.key === 'whole')
                .map((pill) => ({ key: 'scope-' + pill.key, label: pill.label, active: activeMarketplaceMode === pill.key, plain: true, onPress: () => handleSelectMarketplaceMode(pill.key) })),
              { key: 'neighborhood', label: selectedNeighborhood || 'Neighborhood', active: !!selectedNeighborhood, onPress: () => setShowLocationSheet(true) },
              { key: 'budget', label: 'Budget', onPress: handleFilterPress },
              { key: 'movein', label: 'Move-in', onPress: handleFilterPress },
            ]}
          />
        </View>
      ) : null}
      {discoverEmbedded ? null : (<Animated.View style={[collapsibleAnimStyle, { zIndex: 5, elevation: 5, flexShrink: 0, backgroundColor: theme.background }]} testID="explore-collapsible-header">
        <View
          onLayout={(e) => {
            const h = Math.ceil(e.nativeEvent.layout.height);
            if (h > 100 && Math.abs(h - measuredHeaderHeight) > 4) {
              setMeasuredHeaderHeight(h);
              collapsibleHeightSV.value = h;
            }
          }}
          style={isWebDesktop ? { maxWidth: 1200, width: '100%', alignSelf: 'center' } : null}
        >
        <View
          style={{
            backgroundColor: isDark ? theme.headerBackground : NATIVE_D3_TOKENS.surface,
            paddingHorizontal: 12,
            paddingTop: 6,
            paddingBottom: 10,
            borderBottomWidth: 1,
            borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : NATIVE_D3_TOKENS.hairline,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <View
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: isDark ? '#262626' : NATIVE_D3_TOKENS.canvas,
                borderRadius: NATIVE_D3_TOKENS.pillRadius,
                paddingHorizontal: 14,
                minHeight: 42,
                gap: 8,
              }}
              testID="marketplace-search-bar"
            >
              <Feather name="search" size={16} color={theme.textSecondary} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search NYC rooms"
                placeholderTextColor={theme.textSecondary}
                style={{
                  flex: 1,
                  fontSize: 16,
                  color: theme.text,
                  paddingVertical: 8,
                }}
                returnKeyType="search"
                accessibilityLabel="Search NYC rooms, neighborhoods, or listings"
                testID="marketplace-search-input"
              />
              {searchQuery.length > 0 ? (
                <Pressable
                  onPress={() => setSearchQuery('')}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                >
                  <Feather name="x" size={16} color={theme.textSecondary} />
                </Pressable>
              ) : null}
            </View>
            <Pressable
              onPress={() => setShowLocationSheet(true)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                backgroundColor: isDark ? '#262626' : NATIVE_D3_TOKENS.canvas,
                borderRadius: NATIVE_D3_TOKENS.pillRadius,
                paddingHorizontal: 11,
                minHeight: 42,
              }}
              accessibilityLabel={`Location: ${activeCity || 'Select your location'}${selectedNeighborhood ? ', ' + selectedNeighborhood : ''}`}
              accessibilityRole="button"
              testID="marketplace-location-pill"
            >
              <Feather name="map-pin" size={14} color={NATIVE_D3_TOKENS.coralText} />
              <Text style={{ fontSize: 14, fontWeight: '600', color: theme.text, maxWidth: 84 }} numberOfLines={1}>
                {selectedNeighborhood || activeCity || 'NYC'}
              </Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, flexShrink: 0 }}
          contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6, gap: 8, alignItems: 'center' }}
          testID="marketplace-mode-pills"
        >
          {getVisibleMarketplacePills(isEntireApartmentSeeker).map((pill) => {
            const active = activeMarketplaceMode === pill.key;
            const isPi = pill.key === 'pi';
            const bg = active
              ? (isPi ? NATIVE_D3_TOKENS.piAmber : NATIVE_D3_TOKENS.coral)
              : (isDark ? '#1A1A1A' : NATIVE_D3_TOKENS.surface);
            const fg = active
              ? (isPi ? NATIVE_D3_TOKENS.onPiAmber : NATIVE_D3_TOKENS.onCoral)
              : theme.text;
            return (
              <Pressable
                key={pill.key}
                onPress={() => handleSelectMarketplaceMode(pill.key)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  backgroundColor: bg,
                  borderRadius: NATIVE_D3_TOKENS.pillRadius,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  minHeight: 36,
                  borderWidth: active ? 0 : 1,
                  borderColor: isDark ? '#2E2E2E' : NATIVE_D3_TOKENS.hairline,
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={pill.key === 'saved' && saved.size > 0 ? `Saved, ${saved.size} items` : pill.label}
                testID={`marketplace-pill-${pill.key}`}
              >
                {isPi ? (
                  <Text style={{ fontSize: 14, fontWeight: '900', color: active ? NATIVE_D3_TOKENS.onPiAmber : NATIVE_D3_TOKENS.piAmberText }}>π</Text>
                ) : null}
                <Text style={{ fontSize: 14, fontWeight: '700', color: fg }}>
                  {pill.label}
                </Text>
                {pill.key === 'saved' && saved.size > 0 ? (
                  <Text style={{ fontSize: 14, fontWeight: '800', color: active ? NATIVE_D3_TOKENS.onCoral : NATIVE_D3_TOKENS.coralText }}>
                    {saved.size}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>

        <SortedByFitBar
          active={fitSortOn}
          onSelect={setFitSortOn}
          inputs={fitInputs}
          onChangeInputs={setFitInputs}
          resultCount={displayProperties.length}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScrollView}
          contentContainerStyle={styles.chipScrollContent}
        >
          {/* CTO-64: room-type chips are hidden for whole-apartment renters; Lease/Sublet once, for everyone. */}
          {!isEntireApartmentSeeker ? LISTING_TYPE_CHIPS.map(t => {
            const active = listingTypeFilter.includes(t.key);
            return (
              <Pressable key={t.key} style={active ? styles.chipSelected : styles.chipUnselected} onPress={() => handleListingTypeChip(t.key)} accessibilityLabel={t.label + ' filter' + (active ? ', selected' : '')} accessibilityRole="button">
                <Feather name={t.icon} size={11} color={active ? '#fff' : theme.textFaint} />
                <Text style={active ? styles.chipSelectedText : styles.chipUnselectedText}>{t.label}</Text>
              </Pressable>
            );
          }) : null}
          {LEASE_TYPE_CHIPS.map(t => {
            const active = leaseTypeFilter.includes(t.key);
            return (
              <Pressable key={t.key} style={active ? styles.chipSelected : styles.chipUnselected} onPress={() => handleLeaseTypeChip(t.key)} accessibilityLabel={t.label + ' filter' + (active ? ', selected' : '')} accessibilityRole="button">
                <Feather name={t.icon} size={11} color={active ? '#fff' : theme.textFaint} />
                <Text style={active ? styles.chipSelectedText : styles.chipUnselectedText}>{t.label}</Text>
              </Pressable>
            );
          })}
          {QUICK_FILTERS.map(f => {
            const active = activeQuickFilters.has(f.key);
            return (
              <Pressable key={f.key} style={active ? styles.chipSelected : styles.chipUnselected} onPress={() => toggleQuickFilter(f.key)} accessibilityLabel={`${f.label} filter${active ? ', selected' : ''}`} accessibilityRole="button">
                {f.icon ? <Feather name={f.icon} size={10} color={active ? '#fff' : theme.textFaint} /> : null}
                <Text style={active ? styles.chipSelectedText : styles.chipUnselectedText}>{f.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        </View>
      </Animated.View>)}
      <View style={[{ flex: 1, zIndex: 1 }, isWebDesktop ? { flexDirection: 'row', maxWidth: 1200, width: '100%', alignSelf: 'center' } : null]}>
      {isWebDesktop ? (
        <>
        <View style={webStyles.listPane}>
          {advancedFilterChips.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.activeChipBar}
              contentContainerStyle={styles.activeChipBarContent}
            >
              {advancedFilterChips.map((chip) => (
                <View key={chip.key} style={styles.activeChip}>
                  <Text style={styles.activeChipText}>{chip.label}</Text>
                  <Pressable onPress={() => removeAdvancedFilter(chip.key)} hitSlop={6} accessibilityLabel={`Remove ${chip.label} filter`} accessibilityRole="button">
                    <Feather name="x-circle" size={14} color={palette.amber} />
                  </Pressable>
                </View>
              ))}
              <Pressable style={styles.clearAllChip} onPress={handleClearFilters} accessibilityLabel="Clear all filters" accessibilityRole="button">
                <Text style={styles.clearAllText}>Clear all</Text>
              </Pressable>
            </ScrollView>
          ) : null}
          <View style={webStyles.listPaneHeader}>
            <Text style={webStyles.listPaneCount}>{filteredProperties.length} listing{filteredProperties.length !== 1 ? 's' : ''}</Text>
          </View>
          {viewMode === 'forYou' ? (
            forYouLoading ? (
              <View style={styles.forYouLoadingContainer}>
                <ActivityIndicator size="large" color={palette.amber} />
                <Text style={styles.forYouLoadingText}>Finding your best matches...</Text>
              </View>
            ) : forYouListings.length > 0 ? (
              <FlatList
                data={forYouListings}
                keyExtractor={(item) => item.listing.id}
                numColumns={2}
                key="forYou-web-2col"
                columnWrapperStyle={webStyles.columnWrapper}
                contentContainerStyle={[styles.list, { paddingBottom: 100, paddingTop: Spacing.sm }]}
                showsVerticalScrollIndicator={false}
                renderItem={({ item, index }) => {
                  const limit = getForYouLimit(renterPlan);
                  if (index >= limit) return null;
                  return (
                    <View style={webStyles.gridItem}>
                      <ForYouCard
                        item={item}
                        onPress={() => handleForYouListingPress(item.listing)}
                        onSave={() => toggleSave(item.listing.id)}
                        isSaved={saved.has(item.listing.id)}
                      />
                    </View>
                  );
                }}
              />
            ) : (
              <View style={styles.emptyStateInline}>
                <Feather name="zap" size={64} color={theme.textSecondary} />
                <ThemedText style={[Typography.h2, { marginTop: Spacing.xl, textAlign: 'center' }]}>No Recommendations Yet</ThemedText>
              </View>
            )
          ) : (
            <FlatList
              data={displayProperties}
              renderItem={(props) => (
                <View style={webStyles.gridItem}>
                  {renderProperty(props as any)}
                </View>
              )}
              keyExtractor={(item: any, index: number) => `${item.id}-${index}`}
              numColumns={2}
              key="explore-web-2col"
              columnWrapperStyle={webStyles.columnWrapper}
              contentContainerStyle={[styles.list, { paddingBottom: 100, paddingTop: Spacing.sm }]}
              showsVerticalScrollIndicator={false}
              onEndReached={handleLoadMoreListings}
              onEndReachedThreshold={0.5}
              ListFooterComponent={loadingMore ? (
                <View style={{ padding: 16, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color={theme.primary} />
                </View>
              ) : null}
              ListEmptyComponent={
                isLoading ? (
                  <View style={{ padding: 40, alignItems: 'center' }}>
                    <ActivityIndicator size="large" color={theme.primary} />
                  </View>
                ) : (
                  <View style={styles.emptyStateInline}>
                    <Feather name="search" size={64} color={theme.textSecondary} />
                    <ThemedText style={[Typography.h2, { marginTop: Spacing.xl, textAlign: 'center' }]}>No listings found</ThemedText>
                    <ThemedText style={[Typography.body, { color: theme.textSecondary, marginTop: Spacing.sm, textAlign: 'center' }]}>Try adjusting your filters</ThemedText>
                  </View>
                )
              }
            />
          )}
        </View>
        <View style={webStyles.mapPane}>
          <InteractiveMapView
            properties={filteredProperties}
            savedPropertyIds={saved}
            hostProfiles={hostProfiles}
            currentUser={user || null}
            onPropertySelect={(property) => {
              const viewCheck = canViewListing();
              if (!viewCheck.canView) {
                setPaywallFeature('Unlimited Listing Views');
                setPaywallPlan('plus');
                setShowPaywall(true);
                return;
              }
              useListingView();
              setSelectedProperty(property);
              setPhotoIndex(0);
              setShowPropertyDetail(true);
            }}
            onSaveToggle={toggleSave}
            activeFilters={filters}
            bottomInset={0}
          />
        </View>
        </>
      ) : (
      <>
      {advancedFilterChips.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.activeChipBar}
          contentContainerStyle={styles.activeChipBarContent}
        >
          {advancedFilterChips.map((chip) => (
            <View key={chip.key} style={styles.activeChip}>
              <Text style={styles.activeChipText}>{chip.label}</Text>
              <Pressable onPress={() => removeAdvancedFilter(chip.key)} hitSlop={6} accessibilityLabel={`Remove ${chip.label} filter`} accessibilityRole="button">
                <Feather name="x-circle" size={14} color={palette.amber} />
              </Pressable>
            </View>
          ))}
          <Pressable style={styles.clearAllChip} onPress={handleClearFilters} accessibilityLabel="Clear all filters" accessibilityRole="button">
            <Text style={styles.clearAllText}>Clear all</Text>
          </Pressable>
        </ScrollView>
      ) : null}
      {viewMode === 'forYou' ? (
        forYouLoading ? (
          <View style={styles.forYouLoadingContainer}>
            <ActivityIndicator size="large" color={palette.amber} />
            <Text style={styles.forYouLoadingText}>Finding your best matches...</Text>
          </View>
        ) : forYouListings.length > 0 ? (
          <FlatList
            data={forYouListings}
            keyExtractor={(item) => item.listing.id}
            contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 100, paddingTop: Spacing.lg }]}
            showsVerticalScrollIndicator={false}
            renderItem={({ item, index }) => {
              const limit = getForYouLimit(renterPlan);
              if (index >= limit) {
                return (
                  <View key={`locked-${index}`} style={styles.forYouLockedCard}>
                    <View style={styles.forYouLockedOverlay}>
                      <Feather name="lock" size={24} color={palette.amber} />
                      <Text style={styles.forYouLockedTitle}>Upgrade to see more</Text>
                      <Text style={styles.forYouLockedSubtitle}>Get personalized recommendations with Plus</Text>
                      <Pressable
                        style={styles.forYouUpgradeButton}
                        onPress={() => { setPaywallFeature('Unlimited For You Recommendations'); setPaywallPlan('plus'); setShowPaywall(true); }}
                        accessibilityLabel="View plans to unlock more recommendations"
                        accessibilityRole="button"
                      >
                        <Text style={styles.forYouUpgradeText}>View Plans</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              }
              return (
                <ForYouCard
                  item={item}
                  onPress={() => handleForYouListingPress(item.listing)}
                  onSave={() => toggleSave(item.listing.id)}
                  isSaved={saved.has(item.listing.id)}
                />
              );
            }}
            ListHeaderComponent={() => (
              <View style={styles.forYouHeader}>
                <LinearGradient colors={['rgba(108,92,231,0.15)', 'transparent']} style={styles.forYouHeaderGradient}>
                  <Feather name="zap" size={20} color={palette.amber} />
                  <Text style={styles.forYouHeaderTitle}>Picked for you</Text>
                  <Text style={styles.forYouHeaderSubtitle}>Based on your browsing patterns and preferences</Text>
                </LinearGradient>
              </View>
            )}
            ListEmptyComponent={
              <View style={styles.emptyStateInline}>
                <Feather name="zap" size={64} color={theme.textSecondary} />
                <ThemedText style={[Typography.h2, { marginTop: Spacing.xl, textAlign: 'center' }]}>
                  No Recommendations Yet
                </ThemedText>
                <ThemedText style={[Typography.body, { color: theme.textSecondary, marginTop: Spacing.sm, textAlign: 'center' }]}>
                  Browse and save listings to get personalized recommendations
                </ThemedText>
              </View>
            }
          />
        ) : (
          <View style={styles.emptyStateInline}>
            <Feather name="zap" size={64} color={theme.textSecondary} />
            <ThemedText style={[Typography.h2, { marginTop: Spacing.xl, textAlign: 'center' }]}>
              No Recommendations Yet
            </ThemedText>
            <ThemedText style={[Typography.body, { color: theme.textSecondary, marginTop: Spacing.sm, textAlign: 'center' }]}>
              Browse and save listings to get personalized recommendations
            </ThemedText>
          </View>
        )
      ) : displayMode === 'map' ? (
        <InteractiveMapView
          properties={filteredProperties}
          savedPropertyIds={saved}
          hostProfiles={hostProfiles}
          currentUser={user || null}
          onPropertySelect={(property) => {
            const viewCheck = canViewListing();
            if (!viewCheck.canView) {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
              setPaywallFeature('Unlimited Listing Views');
              setPaywallPlan('plus');
              setShowPaywall(true);
              return;
            }
            useListingView();
            setSelectedProperty(property);
            setPhotoIndex(0);
            setShowPropertyDetail(true);
          }}
          onSaveToggle={toggleSave}
          activeFilters={filters}
          bottomInset={insets.bottom}
        />
      ) : (
        <AnimatedFlatList
          key={displayMode === 'grid' ? `marketplace-grid-${gridLayout.numColumns}` : 'marketplace-list-1'}
          numColumns={displayMode === 'grid' ? gridLayout.numColumns : 1}
          columnWrapperStyle={displayMode === 'grid' ? { gap: gridLayout.columnGap, paddingHorizontal: gridLayout.paddingHorizontal, marginBottom: gridLayout.rowGap } : undefined}
          data={displayProperties}
          renderItem={(displayMode === 'grid' ? renderGridProperty : renderProperty) as any}
          keyExtractor={(item: any, index: number) => `${item.id}-${index}`}
          contentContainerStyle={[
            displayMode === 'grid' ? { paddingTop: 6 } : styles.list,
            { paddingBottom: insets.bottom + 100 },
          ]}
          showsVerticalScrollIndicator={false}
          onScroll={exploreScrollHandler}
          scrollEventThrottle={16}
          onEndReached={handleLoadMoreListings}
          onEndReachedThreshold={0.5}
          ListFooterComponent={loadingMore ? (
            <View style={{ padding: 16, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={theme.primary} />
            </View>
          ) : null}
          ListHeaderComponent={() => {
            if (filterLoading) {
              return (
                <View style={{ padding: 16, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color={theme.primary} />
                  <Text style={{ marginTop: 8, color: theme.textSecondary, fontSize: 14 }}>Updating results...</Text>
                </View>
              );
            }
            // CTO-159: hidden only for solo whole-apartment renters; have_group (2+ people) keeps the group card.
            const showPlaceWithGroup = shouldShowGroupFeatures(user) && viewMode !== 'saved';
            const showProfileNudge = user && profileCompletion < 60 && !profileNudgeDismissed && viewMode !== 'saved';
            const showRecommendations = viewMode === 'all' && displayMode === 'list' && recommendations.length > 0;
            if (!showPlaceWithGroup && !showProfileNudge && !showRecommendations) return null;
            return (
              <View>
                {showPlaceWithGroup ? (
                  <PlaceWithMyGroupCard
                    summary={placeWithMyGroupSummary}
                    onActionPress={handleOpenGroupsFromMarketplace}
                    isDark={isDark}
                  />
                ) : null}
                {showProfileNudge ? (
                  <Pressable
                    onPress={() => (navigation as any).navigate('Profile', { screen: 'ProfileQuestionnaire' })}
                    style={{
                      backgroundColor: theme.card,
                      borderRadius: 16,
                      padding: 16,
                      marginHorizontal: 16,
                      marginBottom: 12,
                      borderWidth: 1,
                      borderColor: 'rgba(255,107,91,0.2)',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                    }}
                    accessibilityLabel={`Complete your profile, ${profileCompletion}% done`}
                    accessibilityRole="button"
                  >
                    <View style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      backgroundColor: 'rgba(255,107,91,0.12)',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                      <Feather name="user-plus" size={20} color={palette.coral} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
                        Complete your profile
                      </Text>
                      <Text style={{ color: theme.textSecondary, fontSize: 14, marginTop: 2 }}>
                        Get better matches and more responses
                      </Text>
                    </View>
                    <View style={{
                      backgroundColor: palette.coral,
                      borderRadius: 8,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                    }}>
                      <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>{profileCompletion}%</Text>
                    </View>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation?.();
                        setProfileNudgeDismissed(true);
                      }}
                      hitSlop={12}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        backgroundColor: 'rgba(255,107,91,0.18)',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginLeft: 4,
                      }}
                      accessibilityLabel="Dismiss profile completion nudge"
                      accessibilityRole="button"
                    >
                      <Feather name="x" size={16} color={palette.coral} />
                    </Pressable>
                  </Pressable>
                ) : null}
                {showRecommendations ? (
                  <View style={{ marginTop: 16 }}>
                    {recommendations.map((section) => (
                      <RecommendationSectionComponent
                        key={section.id}
                        section={section}
                        onListingPress={(listing) => {
                          const viewCheck = canViewListing();
                          if (!viewCheck.canView) {
                            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                            setPaywallFeature('Unlimited Listing Views');
                            setPaywallPlan('plus');
                            setShowPaywall(true);
                            return;
                          }
                          useListingView();
                          setSelectedProperty(listing);
                          setPhotoIndex(0);
                          setShowPropertyDetail(true);
                        }}
                      />
                    ))}
                    <View style={{ height: 1, backgroundColor: theme.surface2, marginHorizontal: 16, marginBottom: 16 }} />
                  </View>
                ) : null}
              </View>
            );
          }}
          ListEmptyComponent={
            filterLoading ? null : (
              <View style={styles.emptyStateInline}>
                <Feather name={viewMode === 'saved' ? 'heart' : 'search'} size={64} color={theme.textSecondary} />
                <ThemedText style={[Typography.h2, { marginTop: Spacing.xl, textAlign: 'center' }]}>
                  {viewMode === 'saved' ? 'No Saved Properties' : 'No listings found'}
                </ThemedText>
                <ThemedText style={[Typography.body, { color: theme.textSecondary, marginTop: Spacing.sm, textAlign: 'center' }]}>
                  {viewMode === 'saved'
                    ? 'Save properties by tapping the heart icon'
                    : 'Try adjusting your filters or expanding your search area.'}
                </ThemedText>
              </View>
            )
          }
        />
      )}
      </>
      )}
      </View>

      <AdvancedFilterSheet
        visible={showFilterModal}
        filters={filters}
        onApply={handleApplyAdvancedFilters}
        onClose={() => setShowFilterModal(false)}
        resultCount={filteredProperties.length}
      />

      <PaywallSheet
        visible={showPaywall}
        featureName={paywallFeature}
        requiredPlan={paywallPlan}
        role="renter"
        onUpgrade={() => {
          setShowPaywall(false);
          (navigation as any).navigate('Plans');
        }}
        onDismiss={() => setShowPaywall(false)}
      />

      {!(showPropertyDetail && selectedProperty != null) && aptSheetMounted && aptSheetShown ? (
        <ApartmentInquirySheet
          visible={!!aptSheetFor}
          listingId={aptSheetShown.id}
          listingTitle={aptSheetShown.title}
          p={isDark ? WA_DARK : WA_LIGHT}
          onClose={() => setAptSheetFor(null)}
          onSent={async (r) => {
            setAptSheetFor(null);
            await showAlert({
              title: r.kind === 'tour' ? 'Tour request sent' : 'Message sent',
              message: 'The host will see it in their inbox. Track it in Messages, My apartments.',
            });
          }}
        />
      ) : null}

      {!(showPropertyDetail && selectedProperty != null) && ROOMS_FOR_RENT_ENABLED && roomSheetMounted && roomSheetShown && selectedProperty && user ? (
        <RoomInterestSheet
          p={isDark ? WA_DARK : WA_LIGHT}
          visible={!!roomSheet}
          onClose={() => setRoomSheet(null)}
          userId={user.id}
          listing={{ id: selectedProperty.id, hostId: selectedProperty.hostId, title: selectedProperty.title }}
          rooms={detailRooms}
          initialRoomId={roomSheetShown.roomId}
          onSent={(r) => {
            setRoomSheet(null);
            setMyRoomIds(r.roomIds);
            showAlert({ title: r.alreadySent ? 'Room choice updated' : 'Interest sent', message: r.alreadySent ? 'The host already has your interest and now sees your room choice.' : r.forGroup ? 'Sent for your group. The host can see which rooms you want.' : 'The host can see which room you want.', variant: 'success' });
          }}
        />
      ) : null}

      {(() => {
        const isDetailModalOpen = showPropertyDetail && selectedProperty != null;
        if (isDetailModalOpen) return null;
        return (
          <Modal
            visible={showUnifiedInterestSheet}
            animationType="slide"
            transparent
            onRequestClose={() => { setShowUnifiedInterestSheet(false); setIsSuperInterest(false); }}
          >
<KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
        <Pressable
          style={styles.inquireModalOverlay}
          onPress={() => { setShowUnifiedInterestSheet(false); setIsSuperInterest(false); }}
          accessibilityLabel="Close interest sheet"
          accessibilityRole="button"
        >
          <View style={styles.inquireSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.inquireSheetHandle} />
            {isSuperInterest ? (
              <View style={styles.superInterestSheetBadge}>
                <Text style={styles.superInterestSheetBadgeText}>Super Interest</Text>
              </View>
            ) : null}
            <Text style={styles.inquireSheetTitle}>
              {isSuperInterest ? 'Send Super Interest' : "I'm Interested"}
            </Text>
            <Text style={styles.inquireSheetDesc}>
              Your profile info will be shared with the host
            </Text>
            {selectedProperty ? (
              <View style={styles.renterSnapshotCard}>
                <View style={styles.renterSnapshotRow}>
                  <View style={styles.renterSnapshotItem}>
                    <Feather name="dollar-sign" size={13} color={theme.textSecondary} />
                    <Text style={styles.renterSnapshotLabel}>Budget</Text>
                    <Text style={styles.renterSnapshotValue}>
                      {formatRenterBudgetSnapshot(user?.profileData)}
                    </Text>
                  </View>
                  <View style={styles.renterSnapshotDivider} />
                  <View style={styles.renterSnapshotItem}>
                    <Feather name="calendar" size={13} color={theme.textSecondary} />
                    <Text style={styles.renterSnapshotLabel}>Move-in</Text>
                    <Text style={styles.renterSnapshotValue}>
                      {user?.profileData?.preferences?.moveInDate || 'Flexible'}
                    </Text>
                  </View>
                  {shouldShowListingCompatibility(selectedProperty) && shouldShowMatchScore((selectedProperty.hostType || 'individual') as HostType) ? (
                    <>
                      <View style={styles.renterSnapshotDivider} />
                      <View style={styles.renterSnapshotItem}>
                        <Feather name="percent" size={13} color={theme.textSecondary} />
                        <Text style={styles.renterSnapshotLabel}>Match</Text>
                        <Text style={styles.renterSnapshotValue}>
                          {getPropertyCompatibility(selectedProperty)}%
                        </Text>
                      </View>
                    </>
                  ) : null}
                </View>
              </View>
            ) : null}
            <TextInput
              style={styles.inquireNoteInput}
              placeholder="Add a note to the host... (optional)"
              placeholderTextColor={theme.surface3}
              value={interestNote}
              onChangeText={(t) => setInterestNote(t.slice(0, 150))}
              multiline
              maxLength={150}
              blurOnSubmit
              returnKeyType="done"
              accessibilityLabel="Add a note to the host"
              accessibilityRole="text"
            />
            <Text style={styles.charCount}>{interestNote?.length || 0}/150</Text>
            <Pressable
              style={[
                styles.inquireSendBtn,
                { opacity: sendingInterest ? 0.6 : 1 },
                isSuperInterest ? { backgroundColor: '#FFD700' } : null,
              ]}
              onPress={() => handleSendUnifiedInterest(interestNote || '')}
              disabled={sendingInterest}
              accessibilityLabel={sendingInterest ? 'Sending interest' : isSuperInterest ? 'Send Super Interest' : 'Send Interest'}
              accessibilityRole="button"
            >
              <LinearGradient
                colors={isSuperInterest ? ['#FFD700', '#FFA500'] : [ACCENT, '#e83a2a']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.inquireSendBtnGrad}
              >
                <Text style={[styles.inquireSendBtnText, isSuperInterest ? { color: '#000' } : null]}>
                  {sendingInterest ? 'Sending...' : isSuperInterest ? 'Send Super Interest' : 'Send Interest'}
                </Text>
              </LinearGradient>
            </Pressable>
            <Pressable
              style={styles.inquireCancelBtn}
              onPress={() => { setShowUnifiedInterestSheet(false); setIsSuperInterest(false); }}
              accessibilityLabel="Cancel"
              accessibilityRole="button"
            >
              <Text style={styles.inquireCancelText}>Cancel</Text>
            </Pressable>
          </View>
        </Pressable>
        </KeyboardAvoidingView>
          </Modal>
        );
      })()}

      <Modal
        visible={showPropertyDetail && selectedProperty != null}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowPropertyDetail(false)}
      >
        <View style={styles.pdOverlay}>
          <View style={[styles.pdSheet, { backgroundColor: apartmentDetailD3(isDark).canvas, height: '100%', borderTopLeftRadius: 0, borderTopRightRadius: 0 }]}>

          {(() => {
            const aptD3 = apartmentDetailD3(isDark);
            const aptWhole = selectedProperty ? isWholeUnit(selectedProperty as any) : true;
            return (
              <View style={[aptD3Styles.topBar, { backgroundColor: aptD3.card, borderBottomColor: aptD3.border, paddingTop: insets.top }]} testID="apt-detail-native-topbar">
                <View style={aptD3Styles.topBarRow}>
                  <Pressable
                    onPress={() => { setDetailMenuOpen(false); setShowPropertyDetail(false); }}
                    style={[aptD3Styles.iconBtn, { backgroundColor: aptD3.card, borderColor: aptD3.border }]}
                    accessibilityLabel="Close listing detail"
                    accessibilityRole="button"
                    hitSlop={4}
                  >
                    <Feather name="arrow-left" size={20} color={aptD3.ink} />
                  </Pressable>
                  <Text style={[aptD3Styles.topTitle, { color: aptD3.ink }]} accessibilityRole="header">{aptWhole ? 'Apartment' : 'Room'}</Text>
                  <Pressable
                    onPress={() => {
                      if (!selectedProperty) return;
                      shareListing({ id: selectedProperty.id, title: selectedProperty.title, neighborhood: selectedProperty.neighborhood, priceLabel: `$${selectedProperty.price?.toLocaleString()}/mo` }).catch(() => {});
                    }}
                    style={[aptD3Styles.iconBtn, { backgroundColor: aptD3.card, borderColor: aptD3.border }]}
                    accessibilityLabel="Share listing"
                    accessibilityRole="button"
                  >
                    <ExpoFeather name="share-2" size={18} color={aptD3.ink} />
                  </Pressable>
                  <Pressable
                    onPress={() => setDetailMenuOpen((v) => !v)}
                    style={[aptD3Styles.iconBtn, { backgroundColor: aptD3.card, borderColor: aptD3.border }]}
                    accessibilityLabel="More options"
                    accessibilityRole="button"
                    accessibilityState={{ expanded: detailMenuOpen }}
                  >
                    <Feather name="more-horizontal" size={20} color={aptD3.ink} />
                  </Pressable>
                </View>
                {detailMenuOpen && selectedProperty ? (
                  <View style={[aptD3Styles.menu, { backgroundColor: aptD3.card, borderColor: aptD3.border, top: insets.top + 52 }]} testID="apt-detail-native-menu">
                    <Pressable
                      onPress={() => { setDetailMenuOpen(false); setShowListingReport(true); }}
                      style={aptD3Styles.menuItem}
                      accessibilityLabel="Report listing"
                      accessibilityRole="button"
                    >
                      <Feather name="flag" size={16} color={aptD3.ink} />
                      <Text style={[aptD3Styles.menuText, { color: aptD3.ink }]}>Report this listing</Text>
                    </Pressable>
                    {selectedProperty.hostProfileId ? (
                      <Pressable
                        onPress={() => { setDetailMenuOpen(false); setShowHostReport(true); }}
                        style={aptD3Styles.menuItem}
                        accessibilityLabel="Report this host"
                        accessibilityRole="button"
                      >
                        <Feather name="user-x" size={16} color={aptD3.ink} />
                        <Text style={[aptD3Styles.menuText, { color: aptD3.ink }]}>Report this host</Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      onPress={() => {
                        setDetailMenuOpen(false);
                        hideListingForSession(selectedProperty.id);
                        hideListing(selectedProperty.id);
                        setShowPropertyDetail(false);
                      }}
                      style={aptD3Styles.menuItem}
                      accessibilityLabel="Hide listing"
                      accessibilityRole="button"
                    >
                      <ExpoFeather name="eye-off" size={16} color={aptD3.ink} />
                      <Text style={[aptD3Styles.menuText, { color: aptD3.ink }]}>Hide listing</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            );
          })()}


            <View style={{ flex: 1 }}>
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={[styles.pdScrollContent, { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 32, gap: 12 }]}
              showsVerticalScrollIndicator={false}
            >
            {selectedProperty ? (() => {
              const rawPhotos: unknown[] = Array.isArray(selectedProperty.photos) && selectedProperty.photos.length > 0
                ? selectedProperty.photos
                : (Array.isArray((selectedProperty as any).images) ? (selectedProperty as any).images : []);
              const usablePhotos = rawPhotos.filter((u) => firstListingPhoto([u]) !== null) as string[];
              const photos: (string | null)[] = usablePhotos.length > 0 ? usablePhotos : [null];
              const aptD3 = apartmentDetailD3(isDark);
              const heroW = Math.max(200, detailWinWidth - 24);
              const heroH = 280;
              const safeIdx = Math.min(photoIndex, Math.max(0, photos.length - 1));
              const stepPhoto = (delta: number) => {
                if (photos.length < 2) return;
                const next = (safeIdx + delta + photos.length) % photos.length;
                setPhotoIndex(next);
                detailPhotoRef.current?.scrollTo({ x: next * heroW, animated: true });
              };
              const aptTypeTag = getListingTypeTagLabel((selectedProperty as any).roomTypeRaw || selectedProperty.roomType, isWholeUnit(selectedProperty as any));
              const aptFeatured = !!selectedProperty.featured || !!(selectedProperty.listingBoost?.isActive && new Date(selectedProperty.listingBoost.expiresAt) > new Date());

              return (
                <View style={[aptD3Styles.heroShadow, { backgroundColor: aptD3.fallback }]} testID="apt-detail-native-gallery">
                <View style={[aptD3Styles.heroClip, { height: heroH, borderColor: aptD3.border, backgroundColor: aptD3.fallback }]}>
                  <ScrollView
                    ref={detailPhotoRef}
                    horizontal
                    pagingEnabled
                    showsHorizontalScrollIndicator={false}
                    onScroll={(e) => {
                      const index = Math.round(e.nativeEvent.contentOffset.x / e.nativeEvent.layoutMeasurement.width);
                      setPhotoIndex(index);
                    }}
                    scrollEventThrottle={16}
                  >
                    {photos.map((photo: string | null, i: number) => (
                      <ListingPhoto
                        key={i}
                        uri={photo}
                        style={[styles.pdPhoto, { width: heroW, height: heroH }]}
                        resizeMode="cover"
                        iconSize={40}
                      />
                    ))}
                  </ScrollView>

                  {/* D3: only non-text controls and frosted pills sit on the photo; price/title/location moved to the white summary card. */}
                  <View style={aptD3Styles.heroTopLeft} pointerEvents="none">
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <ListingTypeTag label={aptTypeTag} variant="photoFrosted" />
                      {aptFeatured ? (
                        <View style={aptD3Styles.featuredPill}>
                          <Feather name="star" size={11} color="#111111" />
                          <Text style={aptD3Styles.featuredPillText}>FEATURED</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  <ApartmentCardPhotoActions
                    listingId={selectedProperty.id}
                    title={selectedProperty.title}
                    neighborhood={selectedProperty.neighborhood}
                    priceLabel={`$${selectedProperty.price?.toLocaleString()}/mo`}
                    onHide={() => {
                      hideListingForSession(selectedProperty.id);
                      hideListing(selectedProperty.id);
                      setShowPropertyDetail(false);
                    }}
                    shareTestID="apt-detail-native-share"
                    hideTestID="apt-detail-native-hide"
                  />

                  {photos.length > 1 ? (
                    <>
                      <Pressable onPress={() => stepPhoto(-1)} style={[aptD3Styles.arrow, { left: 10 }]} accessibilityRole="button" accessibilityLabel="Previous photo">
                        <Feather name="chevron-left" size={20} color="#111111" />
                      </Pressable>
                      <Pressable onPress={() => stepPhoto(1)} style={[aptD3Styles.arrow, { right: 10 }]} accessibilityRole="button" accessibilityLabel="Next photo">
                        <Feather name="chevron-right" size={20} color="#111111" />
                      </Pressable>
                      <View style={aptD3Styles.dots} pointerEvents="none">
                        {photos.map((_: string | null, i: number) => (
                          <View
                            key={i}
                            style={[styles.pdDot, i === photoIndex && styles.pdDotActive]}
                          />
                        ))}
                      </View>
                    </>
                  ) : null}
                  {usablePhotos.length > 0 ? (
                    <View style={aptD3Styles.counter} pointerEvents="none">
                      <Text style={aptD3Styles.counterText}>{safeIdx + 1}/{photos.length}</Text>
                    </View>
                  ) : null}
                  {usablePhotos.length > 1 ? (
                    <View style={aptD3Styles.gridBtn} pointerEvents="none">
                      <Feather name="grid" size={13} color="#FFFFFF" />
                      <Text style={aptD3Styles.gridBtnText}>{photos.length} photos</Text>
                    </View>
                  ) : null}

                  {/* Report flag, Save bookmark and Close stay reachable: Report in the top-bar menu + footer, Save in the docked bar, Close = top-bar back arrow. */}
                  <View style={aptD3Styles.legacyHiddenControls} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                    <Pressable
                      style={styles.pdFlagBtn}
                      onPress={() => setShowListingReport(true)}
                      hitSlop={8}
                      accessibilityLabel="Report listing"
                      accessibilityRole="button"
                    >
                      <Feather name="flag" size={16} color="#fff" />
                    </Pressable>
                    <Pressable
                      style={[styles.pdFlagBtn, saved.has(selectedProperty.id) && { backgroundColor: 'rgba(255,107,91,0.85)' }]}
                      onPress={() => { if (selectedProperty) toggleSave(selectedProperty.id); }}
                      hitSlop={8}
                      accessibilityLabel={saved.has(selectedProperty.id) ? 'Unsave listing' : 'Save listing'}
                      accessibilityRole="button"
                    >
                      <Feather name="bookmark" size={16} color={saved.has(selectedProperty.id) ? '#fff' : '#fff'} />
                    </Pressable>
                  </View>
                </View>
                </View>
              );
            })() : null}
              {selectedProperty ? (() => {

                const detailHostUser = selectedProperty.hostProfileId
                  ? hostProfiles.get(selectedProperty.hostProfileId)
                  : null;
                const detailHostPhoto = detailHostUser?.profilePicture;
                const detailHostType: HostType = (selectedProperty.hostType || detailHostUser?.hostType || 'individual') as HostType;
                const detailShowMatch = shouldShowMatchScore(detailHostType) && shouldShowListingCompatibility(selectedProperty);
                const detailHostProfile = detailHostUser ? getUserAsRoommateProfile(detailHostUser) : null;
                const detailCompatibility = detailHostProfile && user ? calculateCompatibility(user, detailHostProfile) : null;

                return (
                  <>
                  {/* Apartment Detail D3: white summary card (price, per-person split, title, specs, location, deal strip, deposit, About). */}
                  {(() => {
                    const aptD3 = apartmentDetailD3(isDark);
                    const aptPrice = (ROOMS_FOR_RENT_ENABLED && roomsCardPrice({ ...selectedProperty, rooms: detailRooms.length ? detailRooms : selectedProperty.rooms })) || (selectedProperty.price ? `$${selectedProperty.price.toLocaleString()}/mo` : 'Price on request');
                    const aptPerPerson = formatPerPersonSplit({
                      monthlyRent: selectedProperty.price,
                      bedroomsNum: (selectedProperty as any).bedroomsNum ?? selectedProperty.bedrooms,
                      roomType: selectedProperty.roomType,
                      roomTypeRaw: (selectedProperty as any).roomTypeRaw,
                      listingType: (selectedProperty as any).listing_type,
                    } as any);
                    const aptUpfront = formatUpfrontCostTag({
                      monthlyRent: selectedProperty.price,
                      price: selectedProperty.price,
                      depositMode: (selectedProperty as any).depositMode,
                      securityDeposit: (selectedProperty as any).securityDeposit,
                      description: selectedProperty.description,
                      amenities: selectedProperty.amenities,
                    } as any);
                    const aptFresh = formatFreshnessBadge((selectedProperty as any).createdAt);
                    const aptInterest = interestCountsById[selectedProperty.id] ?? (selectedProperty as any).interestCount ?? 0;
                    const aptTag = getListingTypeTagLabel((selectedProperty as any).roomTypeRaw || selectedProperty.roomType, isWholeUnit(selectedProperty as any));
                    const aptSpecs = [
                      selectedProperty.bedrooms != null ? (selectedProperty.bedrooms === 0 ? 'Studio' : `${selectedProperty.bedrooms}BR`) : null,
                      selectedProperty.bathrooms != null ? `${selectedProperty.bathrooms}BA` : null,
                      selectedProperty.sqft ? `${selectedProperty.sqft.toLocaleString()} sqft` : null,
                      selectedProperty.availableDate ? `Available ${formatMoveInDate(selectedProperty.availableDate.toString())}` : null,
                    ].filter(Boolean).join(' · ');
                    const aptDesc = stripDepositLines(selectedProperty.description);
                    return (
                      <View style={aptD3Styles.cardShadow}>
                      <View style={[aptD3Styles.card, { backgroundColor: aptD3.card, borderColor: aptD3.border }]} testID="apt-detail-native-summary">
                        <View style={aptD3Styles.priceRow}>
                          <Text style={[aptD3Styles.price, { color: aptD3.ink }]}>{aptPrice}</Text>
                          {selectedProperty.neighborhood ? <Text style={[aptD3Styles.priceHood, { color: aptD3.ink2 }]} numberOfLines={1}>· {selectedProperty.neighborhood}</Text> : null}
                          {aptPerPerson ? (
                            <View style={[aptD3Styles.perPersonPill, { backgroundColor: aptD3.softCoral }]}>
                              <Text style={[aptD3Styles.perPersonText, { color: aptD3.link }]}>{aptPerPerson.label}</Text>
                            </View>
                          ) : null}
                        </View>
                        <Text style={[aptD3Styles.title, { color: aptD3.ink }]} accessibilityRole="header">{selectedProperty.title}</Text>
                        {aptSpecs ? <Text style={[aptD3Styles.specs, { color: aptD3.ink2 }]}>{aptSpecs}</Text> : null}
                        <View style={aptD3Styles.locRow}>
                          <Feather name="map-pin" size={15} color={aptD3.muted} />
                          <Text style={[aptD3Styles.locText, { color: aptD3.ink2 }]}>{formatLocation(selectedProperty)}</Text>
                          <ListingTypeTag label={aptTag} mode={isDark ? 'dark' : 'light'} />
                          {selectedProperty.hostLivesIn ? <Text style={[aptD3Styles.specs, { color: aptD3.muted, marginTop: 0 }]}>Host lives here</Text> : null}
                        </View>
                        {(aptUpfront || aptFresh || aptInterest > 0) ? (
                          <View style={{ marginTop: 10 }}>
                            <ApartmentCardMetaBadges upfrontCostTag={aptUpfront} freshnessBadge={aptFresh} interestCount={aptInterest} isDark={isDark} testIDPrefix="apt-detail-native-meta" />
                          </View>
                        ) : null}
                        <DepositLine property={selectedProperty} color={aptD3.ink2} />
                        {aptDesc ? (
                          <View style={[aptD3Styles.aboutInline, { borderTopColor: aptD3.hairline }]}>
                            <Text style={[aptD3Styles.cardTitle, { color: aptD3.ink }]}>About this listing</Text>
                            <Text style={[styles.pdDescriptionText, { color: aptD3.ink2 }]}>{aptDesc}</Text>
                          </View>
                        ) : null}
                      </View>
                      </View>
                    );
                  })()}

                    <View style={styles.pdStatStrip}>
                      <View style={styles.pdStat}>
                        <Feather name="home" size={15} color={palette.coral} />
                        <Text style={styles.pdStatValue}>{selectedProperty.bedrooms}</Text>
                        <Text style={styles.pdStatLabel}>Bed{selectedProperty.bedrooms !== 1 ? 's' : ''}</Text>
                      </View>
                      <View style={styles.pdStatDivider} />
                      <View style={styles.pdStat}>
                        <Feather name="droplet" size={15} color={palette.coral} />
                        <Text style={styles.pdStatValue}>{selectedProperty.bathrooms}</Text>
                        <Text style={styles.pdStatLabel}>Bath{selectedProperty.bathrooms !== 1 ? 's' : ''}</Text>
                      </View>
                      <View style={styles.pdStatDivider} />
                      <View style={styles.pdStat}>
                        <Feather name="maximize" size={15} color={palette.coral} />
                        <Text style={styles.pdStatValue}>{selectedProperty.sqft?.toLocaleString()}</Text>
                        <Text style={styles.pdStatLabel}>sqft</Text>
                      </View>
                      <View style={styles.pdStatDivider} />
                      <View style={styles.pdStat}>
                        <Feather name={selectedProperty.roomType === 'entire' ? 'key' : selectedProperty.roomType === 'shared_room' ? 'users' : 'user'} size={15} color={palette.coral} />
                        <Text style={[styles.pdStatValue, { fontSize: 14 }]} numberOfLines={1}>
                          {selectedProperty.roomType === 'entire' ? 'Entire' : selectedProperty.roomType === 'shared_room' ? 'Shared' : 'Room'}
                        </Text>
                        <Text style={styles.pdStatLabel}>Type</Text>
                      </View>
                    </View>

                    <View style={styles.pdHostCard}>
                      <Pressable
                        onPress={() => {
                          const hId = selectedProperty.hostProfileId || (selectedProperty as any).hostId;
                          if (hId) {
                            setShowPropertyDetail(false);
                            (navigation as any).navigate('HostPublicProfile', {
                              hostId: hId,
                              hostName: detailHostType === 'company' && detailHostUser?.companyName
                                ? detailHostUser.companyName
                                : selectedProperty.hostName || 'Host',
                              hostType: detailHostType || 'individual',
                            });
                          }
                        }}
                        accessibilityLabel={`View host profile: ${detailHostType === 'company' && detailHostUser?.companyName ? detailHostUser.companyName : selectedProperty.hostName || 'Host'}`}
                        accessibilityRole="button"
                      >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        {detailHostPhoto ? (
                          <Image source={{ uri: detailHostPhoto }} style={styles.pdHostAvatar} />
                        ) : (
                          <View style={[styles.pdHostAvatar, styles.pdHostAvatarFallback]}>
                            <Feather
                              name={detailHostType === 'company' ? 'briefcase' : detailHostType === 'agent' ? 'award' : 'user'}
                              size={20}
                              color={theme.textSecondary}
                            />
                          </View>
                        )}
                        <View style={{ flex: 1 }}>
                          <Text style={styles.pdHostLabel}>
                            {detailHostType === 'company' ? 'Property Management' : detailHostType === 'agent' ? 'Licensed Agent' : 'Host'}
                          </Text>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={styles.pdHostName}>
                              {detailHostType === 'company' && detailHostUser?.companyName
                                ? detailHostUser.companyName
                                : nameWithAge(selectedProperty.hostName || 'Host', liveInHostAgeForListing({ ...(selectedProperty as any), hostType: detailHostType }, detailHostUser as any))}
                            </Text>
                            <Feather name="chevron-right" size={14} color={theme.textSecondary} />
                          </View>
                          {detailHostType === 'agent' && detailHostUser?.companyName ? (
                            <Text style={styles.pdHostMeta}>{detailHostUser.companyName}</Text>
                          ) : detailHostType === 'company' && detailHostUser?.unitsManaged ? (
                            <Text style={styles.pdHostMeta}>{detailHostUser.unitsManaged} units managed</Text>
                          ) : detailHostType === 'agent' && detailHostUser?.agencyName ? (
                            <Text style={styles.pdHostMeta}>{detailHostUser.agencyName}</Text>
                          ) : null}
                          {detailHostType === 'agent' && detailHostUser?.licenseVerified ? (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                              <Feather name="check-circle" size={10} color="#C62F28" />
                              <Text style={{ fontSize: 14, fontWeight: '700', color: '#C62F28' }}>Verified Agent</Text>
                            </View>
                          ) : null}
                          {(detailHostUser?.hostAvgRating || detailHostUser?.hostReviewCount) ? (
                            <Pressable
                              onPress={() => {
                                const hId = selectedProperty.hostProfileId || (selectedProperty as any).hostId || '';
                                if (hId) setHostReviewsTarget({ id: hId, name: selectedProperty.hostName || 'Host' });
                              }}
                              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}
                              accessibilityLabel={`Host reviews: ${detailHostUser?.hostAvgRating} rating, ${detailHostUser?.hostReviewCount} reviews`}
                              accessibilityRole="button"
                            >
                              <Feather name="star" size={10} color={palette.amber} />
                              <Text style={{ fontSize: 14, fontWeight: '700', color: palette.amber }}>
                                {detailHostUser.hostAvgRating} ({detailHostUser.hostReviewCount} review{detailHostUser.hostReviewCount !== 1 ? 's' : ''})
                              </Text>
                              <Feather name="chevron-right" size={10} color={palette.amber} />
                            </Pressable>
                          ) : null}
                        </View>
                        {detailHostType !== 'individual' ? (
                          <View style={[styles.pdHostBadge, { backgroundColor: getHostBadgeColor(detailHostType) + '20', borderColor: getHostBadgeColor(detailHostType) + '40' }]}>
                            <Feather name={getHostBadgeIcon(detailHostType)} size={10} color={getHostBadgeColor(detailHostType)} />
                            <Text style={[styles.pdHostBadgeText, { color: getHostBadgeColor(detailHostType) }]}>
                              {getHostBadgeLabel(detailHostType)}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      </Pressable>

                      {(detailHostType === 'agent' || detailHostType === 'company') ? (
                        <View style={styles.pdAgentDetails}>
                          {detailHostType === 'agent' && selectedProperty.hostName ? (
                            <View style={styles.pdAgentDetailRow}>
                              <Feather name="user" size={13} color={theme.textSecondary} />
                              <Text style={styles.pdAgentDetailLabel}>Full Name</Text>
                              <Text style={styles.pdAgentDetailValue}>{selectedProperty.hostName}</Text>
                            </View>
                          ) : null}
                          {detailHostType === 'agent' && detailHostUser?.companyName ? (
                            <View style={styles.pdAgentDetailRow}>
                              <Feather name="briefcase" size={13} color={theme.textSecondary} />
                              <Text style={styles.pdAgentDetailLabel}>Company</Text>
                              <Text style={styles.pdAgentDetailValue}>{detailHostUser.companyName}</Text>
                            </View>
                          ) : detailHostType === 'agent' && detailHostUser?.agencyName ? (
                            <View style={styles.pdAgentDetailRow}>
                              <Feather name="briefcase" size={13} color={theme.textSecondary} />
                              <Text style={styles.pdAgentDetailLabel}>Agency</Text>
                              <Text style={styles.pdAgentDetailValue}>{detailHostUser.agencyName}</Text>
                            </View>
                          ) : null}
                          {detailHostUser?.licenseNumber ? (
                            <View style={styles.pdAgentDetailRow}>
                              <Feather name="file-text" size={13} color={theme.textSecondary} />
                              <Text style={styles.pdAgentDetailLabel}>License #</Text>
                              <Text style={styles.pdAgentDetailValue}>{detailHostUser.licenseNumber}</Text>
                              {detailHostUser?.licenseVerified ? (
                                <View style={styles.pdAgentVerifiedPill}>
                                  <Feather name="check" size={9} color="#fff" />
                                </View>
                              ) : null}
                            </View>
                          ) : null}
                          {detailHostType === 'company' && detailHostUser?.unitsManaged ? (
                            <View style={styles.pdAgentDetailRow}>
                              <Feather name="home" size={13} color={theme.textSecondary} />
                              <Text style={styles.pdAgentDetailLabel}>Portfolio</Text>
                              <Text style={styles.pdAgentDetailValue}>{detailHostUser.unitsManaged} units managed</Text>
                            </View>
                          ) : null}
                          {detailHostUser?.profileData?.bio ? (
                            <View style={styles.pdAgentBioSection}>
                              <Text style={styles.pdAgentBioLabel}>About</Text>
                              <Text style={styles.pdAgentBioText} numberOfLines={4}>{detailHostUser.profileData.bio}</Text>
                            </View>
                          ) : null}
                          <Pressable
                            onPress={() => {
                              const hId = selectedProperty.hostProfileId || (selectedProperty as any).hostId;
                              if (hId) {
                                setShowPropertyDetail(false);
                                (navigation as any).navigate('HostPublicProfile', {
                                  hostId: hId,
                                  hostName: detailHostType === 'company' && detailHostUser?.companyName
                                    ? detailHostUser.companyName
                                    : selectedProperty.hostName || 'Host',
                                  hostType: detailHostType || 'individual',
                                });
                              }
                            }}
                            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, marginTop: 4 }}
                            accessibilityLabel="View full host profile"
                            accessibilityRole="button"
                          >
                            <Text style={{ fontSize: 14, fontWeight: '600', color: '#C62F28' }}>View Full Profile</Text>
                            <Feather name="chevron-right" size={13} color="#C62F28" />
                          </Pressable>
                        </View>
                      ) : null}
                      {selectedProperty.host_badge ? (
                        <HostBadge badge={selectedProperty.host_badge} size="large" />
                      ) : (selectedProperty.average_rating || 0) >= 4.8 && (selectedProperty.review_count || 0) >= 10 ? (
                        <HostBadge badge="rhome_select" size="large" />
                      ) : null}

                      {detailShowMatch && detailCompatibility !== null ? (
                        <Pressable
                          style={styles.pdMatchPill}
                          onPress={() => {
                            if (!renterLimits.hasMatchBreakdown) {
                              setPaywallFeature('Match Breakdown');
                              setPaywallPlan('elite');
                              setShowPaywall(true);
                            } else {
                              setShowMatchBreakdown(true);
                            }
                          }}
                          accessibilityLabel={`${detailCompatibility}% match, tap for breakdown`}
                          accessibilityRole="button"
                        >
                          <Feather name="heart" size={13} color={palette.coral} />
                          <Text style={styles.pdMatchPillText}>{detailCompatibility}% Match</Text>
                          {renterLimits.hasMatchBreakdown ? (
                            <Feather name="chevron-right" size={14} color={palette.coral} />
                          ) : (
                            <PlanBadgeInline plan="Elite" locked />
                          )}
                        </Pressable>
                      ) : null}

                      {detailShowMatch && detailHostProfile && user ? (
                        <View style={{ paddingHorizontal: 4 }}>
                          <InsightStack
                            insights={generateAlgorithmicInsights(user, detailHostProfile)}
                            maxVisible={renterLimits.hasMatchBreakdown ? 3 : 1}
                            onSeeAll={renterLimits.hasMatchBreakdown ? () => setShowMatchBreakdown(true) : undefined}
                            isPremium={renterLimits.hasMatchBreakdown}
                          />
                        </View>
                      ) : null}

                      {detailHostUser?.verifiedBusiness || ((detailHostUser as any)?.hostSubscription?.plan && (detailHostUser as any).hostSubscription.plan !== 'free' && (detailHostUser as any).hostSubscription.plan !== 'none') || (detailHostUser?.hostPlan && detailHostUser.hostPlan !== 'free' && detailHostUser.hostPlan !== 'none') ? (
                        <View style={styles.pdChipRow}>
                          <View style={styles.pdVerifiedChip}>
                            <Feather name="check-circle" size={11} color="#22C55E" />
                            <Text style={styles.pdVerifiedChipText}>Verified Business</Text>
                          </View>
                          {detailHostUser?.avgResponseHours !== undefined ? (
                            <View style={styles.pdResponseChip}>
                              <Feather name="clock" size={11} color={theme.textSecondary} />
                              <Text style={styles.pdResponseChipText}>
                                Responds in {detailHostUser.avgResponseHours < 1 ? '< 1hr' : `${Math.round(detailHostUser.avgResponseHours)}hrs`}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      ) : null}
                    </View>

                    {selectedProperty.hostProfileId ? (
                      <Pressable
                        onPress={() => setShowHostReport(true)}
                        style={{ alignSelf: 'flex-start', paddingVertical: 8 }}
                      >
                        <Text style={{ fontSize: 14, color: theme.surface3 }}>Report this host</Text>
                      </Pressable>
                    ) : null}

                    {ROOMS_FOR_RENT_ENABLED && detailRooms.length ? (
                      <View style={styles.pdSection} testID="native-rooms-for-rent">
                        <Text style={styles.pdSectionTitle}>Rooms for rent</Text>
                        <RoomsList p={isDark ? WA_DARK : WA_LIGHT} rooms={detailRooms} bestRoomId={detailBestRoomId} myRoomIds={myRoomIds} testIDPrefix="native-renter-rooms" />
                        {openRooms(detailRooms).length ? (
                          <View style={{ marginTop: 10 }}>
                            <WABtn p={isDark ? WA_DARK : WA_LIGHT} label={myRoomIds.length ? 'Change my room choice' : "I'm Interested in a room"} onPress={() => handleInterestPress()} testID="native-rooms-interest" />
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    <DepositLine property={selectedProperty} color={theme.textSecondary} style={{ marginHorizontal: 4 }} />

                    {(() => {
                      const aptD3 = apartmentDetailD3(isDark);
                      return (
                        <View style={aptD3Styles.cardShadow}>
                        <View style={[aptD3Styles.card, aptD3Styles.piCard, { backgroundColor: aptD3.card }]} testID="apt-detail-native-pi">
                          <View style={[aptD3Styles.piHead, { backgroundColor: aptD3.piSurface }]}>
                            <PiBadge size={28} />
                            <Text style={[aptD3Styles.piTitle, { color: aptD3.ink }]}>How it fits you</Text>
                            <Text style={[aptD3Styles.piAttrib, { color: aptD3.piInk }]}>{PI_POWERED_LABEL}</Text>
                          </View>
                          <View style={aptD3Styles.piBody}>
                            <FitWithHostRow listing={selectedProperty} fit={myFit.fitFor(selectedProperty)} readable ink={aptD3.ink} muted={aptD3.muted} onPressPrompt={openFitPrefs} />
                            {user?.id ? (
                              <PiAskListingBreakdown listingId={selectedProperty.id} listing={selectedProperty} />
                            ) : null}
                          </View>
                        </View>
                        </View>
                      );
                    })()}

                    {stripDepositLines(selectedProperty.description) ? (
                      <View style={styles.pdSection}>
                        <Text style={styles.pdSectionTitle}>About</Text>
                        <Text style={styles.pdDescriptionText}>{stripDepositLines(selectedProperty.description)}</Text>
                      </View>
                    ) : null}

                    {selectedProperty.availableDate ? (
                      <View style={styles.pdAvailRow}>
                        <Feather name="calendar" size={14} color="#22C55E" />
                        <Text style={styles.pdAvailText}>
                          Available {formatMoveInDate(selectedProperty.availableDate.toString())}
                        </Text>
                      </View>
                    ) : null}

                    {selectedProperty.walkScore ? (
                      <View style={styles.pdSection}>
                        {(() => {
                          const userPlan = user?.subscription?.plan || 'basic';
                          const hasWalkScoreAccess = userPlan === 'plus' || userPlan === 'elite';
                          return hasWalkScoreAccess ? (
                            <View style={styles.pdWalkRow}>
                              <WalkScoreBadge score={selectedProperty.walkScore} size="large" />
                              <View style={{ flex: 1, marginLeft: 14 }}>
                                <Text style={styles.pdWalkLabel}>
                                  {selectedProperty.walkScore >= 90 ? "Walker's Paradise" :
                                   selectedProperty.walkScore >= 70 ? "Very Walkable" :
                                   selectedProperty.walkScore >= 50 ? "Somewhat Walkable" : "Car-Dependent"}
                                </Text>
                                <Text style={styles.pdWalkSub}>Daily errands do not require a car</Text>
                              </View>
                            </View>
                          ) : (
                            <Pressable
                              style={styles.pdWalkLock}
                              onPress={() => {
                                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                setShowPropertyDetail(false);
                                setPaywallFeature('Walk Score');
                                setPaywallPlan('plus');
                                setShowPaywall(true);
                              }}
                              accessibilityLabel="Unlock Walk Score"
                              accessibilityRole="button"
                            >
                              <Feather name="lock" size={16} color={theme.textSecondary} />
                              <View style={{ flex: 1, marginLeft: 10 }}>
                                <Text style={styles.pdWalkLabel}>Walk Score</Text>
                                <Text style={[styles.pdWalkSub, { color: palette.coral }]}>Optional upgrades</Text>
                              </View>
                            </Pressable>
                          );
                        })()}

                      </View>
                    ) : null}

                    {selectedProperty?.transitInfo?.stops && selectedProperty.transitInfo.stops.length > 0 ? (
                      <View style={styles.pdTransitSection}>
                        <View style={styles.pdTransitHeader}>
                          <Feather name="navigation" size={14} color={palette.coral} />
                          <Text style={styles.pdTransitTitle}>Nearby Transit</Text>
                        </View>
                        {selectedProperty.transitInfo.stops.slice(0, 4).map((stop, idx) => {
                          const parsed = parseTransitStop(stop);
                          return (
                            <View key={idx} style={styles.pdTransitStopRow}>
                              <View style={styles.pdTransitStopIcon}>
                                <Feather
                                  name={
                                    parsed.type === 'subway' ? 'disc' :
                                    parsed.type === 'bus' ? 'truck' :
                                    parsed.type === 'train' ? 'zap' :
                                    'navigation'
                                  }
                                  size={12}
                                  color={theme.textSecondary}
                                />
                              </View>
                              <View style={styles.pdTransitStopInfo}>
                                <Text style={styles.pdTransitStopName}>{parsed.name}</Text>
                                <View style={styles.pdTransitLinesRow}>
                                  {parsed.lines.map((line) => (
                                    <View
                                      key={line.line}
                                      style={[styles.pdTransitLineBadge, { backgroundColor: line.color }]}
                                    >
                                      <Text style={[styles.pdTransitLineText, { color: line.textColor }]}>
                                        {line.line}
                                      </Text>
                                    </View>
                                  ))}
                                  {parsed.lines.length === 0 ? (
                                    <View style={[styles.pdTransitLineBadge, { backgroundColor: '#444', width: parsed.type === 'subway' ? 20 : 'auto', paddingHorizontal: parsed.type === 'subway' ? 0 : 6 }]}>
                                      <Text style={[styles.pdTransitLineText, { color: theme.text }]}>
                                        {parsed.type === 'subway' ? 'S' : parsed.type === 'bus' ? 'BUS' : parsed.type.toUpperCase()}
                                      </Text>
                                    </View>
                                  ) : null}
                                </View>
                              </View>
                              <Text style={styles.pdTransitDistance}>
                                {parsed.distanceMiles < 0.1 ? '< 0.1' : parsed.distanceMiles} mi
                              </Text>
                            </View>
                          );
                        })}
                        {selectedProperty.transitInfo.manualOverride ? (
                          <View style={styles.pdTransitManual}>
                            <Feather name="info" size={11} color={theme.textSecondary} />
                            <Text style={styles.pdTransitManualText}>
                              {selectedProperty.transitInfo.manualOverride}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    ) : null}

                    <View style={styles.pdSection}>
                      <Text style={styles.pdSectionTitle}>Area Info</Text>
                      {areaInfoLoading ? (
                        <View style={styles.pdAreaInfoGrid}>
                          {[0, 1, 2, 3, 4].map(i => (
                            <View key={i} style={styles.pdAreaInfoCard}>
                              <View style={[styles.pdAreaInfoIconWrap, { backgroundColor: theme.surface1 }]} />
                              <View style={{ width: '60%', height: 14, backgroundColor: theme.surface2, borderRadius: 4, marginBottom: 6 }} />
                              <View style={{ width: '80%', height: 11, backgroundColor: theme.surface1, borderRadius: 4 }} />
                            </View>
                          ))}
                        </View>
                      ) : areaInfoError || !areaInfo ? (
                        <View style={styles.pdAreaInfoGrid}>
                          {[
                            { icon: 'navigation', label: 'Transit', text: 'Transit info unavailable' },
                            { icon: 'coffee', label: 'Restaurants', text: 'Restaurant info unavailable' },
                            { icon: 'shopping-bag', label: 'Grocery', text: 'Grocery info unavailable' },
                            { icon: 'briefcase', label: 'Laundromat', text: 'Laundry info unavailable' },
                            { icon: 'sun', label: 'Parks', text: 'Park info unavailable' },
                          ].map((card) => (
                            <View key={card.label} style={styles.pdAreaInfoCard}>
                              <View style={[styles.pdAreaInfoIconWrap, { opacity: 0.4 }]}>
                                <Feather name={card.icon as any} size={16} color={ACCENT} />
                              </View>
                              <Text style={styles.pdAreaInfoLabel}>{card.label}</Text>
                              <Text style={[styles.pdAreaInfoValue, { opacity: 0.5 }]}>{card.text}</Text>
                            </View>
                          ))}
                        </View>
                      ) : (
                        <View style={styles.pdAreaInfoGrid}>
                          <Pressable
                            style={styles.pdAreaInfoCard}
                            onPress={() => {
                              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                              setAreaDetailModal({ visible: true, category: 'transit' });
                            }}
                            accessibilityLabel={`Transit: ${areaInfo.transit.length > 0 ? `${areaInfo.transit.length} stops nearby` : 'None found nearby'}`}
                            accessibilityRole="button"
                          >
                            <View style={styles.pdAreaInfoIconWrap}>
                              <Feather name="navigation" size={16} color={ACCENT} />
                            </View>
                            <Text style={styles.pdAreaInfoLabel}>Transit</Text>
                            <Text style={styles.pdAreaInfoValue}>
                              {areaInfo.transit.length > 0
                                ? `${areaInfo.transit.length} stop${areaInfo.transit.length !== 1 ? 's' : ''} nearby`
                                : 'None found nearby'}
                            </Text>
                            {areaInfo.transit.length > 0 ? (
                              <Text style={styles.pdAreaInfoTapHint}>Tap to explore</Text>
                            ) : null}
                          </Pressable>
                          <Pressable
                            style={styles.pdAreaInfoCard}
                            onPress={() => {
                              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                              setAreaDetailModal({ visible: true, category: 'restaurants' });
                            }}
                            accessibilityLabel={`Restaurants: ${areaInfo.restaurants.length > 0 ? `${areaInfo.restaurants.length} nearby` : 'None found nearby'}`}
                            accessibilityRole="button"
                          >
                            <View style={styles.pdAreaInfoIconWrap}>
                              <Feather name="coffee" size={16} color={ACCENT} />
                            </View>
                            <Text style={styles.pdAreaInfoLabel}>Restaurants</Text>
                            <Text style={styles.pdAreaInfoValue}>
                              {areaInfo.restaurants.length > 0 ? `${areaInfo.restaurants.length} nearby` : 'None found nearby'}
                            </Text>
                            {areaInfo.restaurants.length > 0 ? (
                              <Text style={styles.pdAreaInfoTapHint}>Tap to explore</Text>
                            ) : null}
                          </Pressable>
                          <Pressable
                            style={styles.pdAreaInfoCard}
                            onPress={() => {
                              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                              setAreaDetailModal({ visible: true, category: 'grocery' });
                            }}
                            accessibilityLabel={`Grocery: ${formatNearestAmenity(areaInfo.grocery)}`}
                            accessibilityRole="button"
                          >
                            <View style={styles.pdAreaInfoIconWrap}>
                              <Feather name="shopping-bag" size={16} color={ACCENT} />
                            </View>
                            <Text style={styles.pdAreaInfoLabel}>Grocery</Text>
                            <Text style={styles.pdAreaInfoValue}>{formatNearestAmenity(areaInfo.grocery)}</Text>
                            {areaInfo.grocery.length > 0 ? (
                              <Text style={styles.pdAreaInfoTapHint}>Tap to explore</Text>
                            ) : null}
                          </Pressable>
                          <Pressable
                            style={styles.pdAreaInfoCard}
                            onPress={() => {
                              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                              setAreaDetailModal({ visible: true, category: 'laundry' });
                            }}
                            accessibilityLabel="Laundromat nearby"
                            accessibilityRole="button"
                          >
                            <View style={styles.pdAreaInfoIconWrap}>
                              <Feather name="briefcase" size={16} color={ACCENT} />
                            </View>
                            <Text style={styles.pdAreaInfoLabel}>Laundromat</Text>
                            <Text style={styles.pdAreaInfoValue}>
                              {selectedProperty.amenities?.some(a =>
                                a.toLowerCase().includes('laundry') && a.toLowerCase().includes('unit')
                              )
                                ? 'In building'
                                : formatNearestAmenity(areaInfo.laundry)}
                            </Text>
                            {areaInfo.laundry.length > 0 ? (
                              <Text style={styles.pdAreaInfoTapHint}>Tap to explore</Text>
                            ) : null}
                          </Pressable>
                          <Pressable
                            style={styles.pdAreaInfoCard}
                            onPress={() => {
                              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                              setAreaDetailModal({ visible: true, category: 'parks' });
                            }}
                            accessibilityLabel={`Parks: ${formatNearestAmenity(areaInfo.parks)}`}
                            accessibilityRole="button"
                          >
                            <View style={styles.pdAreaInfoIconWrap}>
                              <Feather name="sun" size={16} color={ACCENT} />
                            </View>
                            <Text style={styles.pdAreaInfoLabel}>Parks</Text>
                            <Text style={styles.pdAreaInfoValue}>{formatNearestAmenity(areaInfo.parks)}</Text>
                            {areaInfo.parks.length > 0 ? (
                              <Text style={styles.pdAreaInfoTapHint}>Tap to explore</Text>
                            ) : null}
                          </Pressable>
                        </View>
                      )}
                    </View>

                    <Pressable
                      onPress={() => setShowNeighborhoodSheet(true)}
                      style={styles.pdNeighborhoodBtn}
                      accessibilityLabel="Get detailed neighborhood insights"
                      accessibilityRole="button"
                    >
                      <Feather name="cpu" size={16} color={palette.coral} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.pdNeighborhoodBtnTitle}>
                          Get detailed neighborhood insights
                        </Text>
                        <Text style={styles.pdNeighborhoodBtnSub}>
                          Safety, walkability, transit, nearby spots
                        </Text>
                      </View>
                      <Feather name="chevron-right" size={16} color={theme.textSecondary} />
                    </Pressable>

                    {selectedProperty.amenities?.length > 0 ? (
                      <View style={styles.pdSection}>
                        <Text style={styles.pdSectionTitle}>Amenities</Text>
                        <View style={styles.pdAmenitiesWrap}>
                          {selectedProperty.amenities.map((amenity: string, index: number) => (
                            <View key={index} style={styles.pdAmenityChip}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Feather name={amenityIcon(amenity) as any} size={12} color={theme.primary} />
                                <Text style={styles.pdAmenityChipText}>{amenityDisplayLabel(amenity)}</Text>
                              </View>
                            </View>
                          ))}
                        </View>
                      </View>
                    ) : null}

                    {(selectedProperty.roomType === 'room' || selectedProperty.roomType === 'shared_room') &&
                     selectedProperty.existingRoommates?.filter((rm: any) => rm.onApp && rm.userId).length > 0 ? (
                      <View style={styles.pdSection}>
                        <Text style={styles.pdSectionTitle}>Roommates on App</Text>
                        {selectedProperty.existingRoommates.filter((rm: any) => rm.onApp && rm.userId).map((rm: any, idx: number) => {
                          const roommateUser = hostProfiles.get(rm.userId!);
                          return (
                            <View key={idx} style={styles.pdRoommateRow}>
                              {roommateUser?.profilePicture ? (
                                <Image source={{ uri: roommateUser.profilePicture }} style={styles.pdRoommateAvatar} />
                              ) : (
                                <View style={[styles.pdRoommateAvatar, { backgroundColor: theme.borderLight, justifyContent: 'center', alignItems: 'center' }]}>
                                  <Feather name="user" size={16} color={theme.textSecondary} />
                                </View>
                              )}
                              <Text style={styles.pdRoommateName}>{roommateUser?.name || 'User'}</Text>
                            </View>
                          );
                        })}
                      </View>
                    ) : null}

                    <View style={styles.pdSection}>
                      <View style={styles.pdReviewsHeader}>
                        <Text style={styles.pdSectionTitle}>Reviews</Text>
                        {detailReviewSummary && detailReviewSummary.reviewCount > 0 ? (
                          <View style={styles.pdReviewsSummaryBadge}>
                            <Feather name="star" size={14} color="#FFD700" />
                            <Text style={styles.pdReviewsAvg}>{detailReviewSummary.averageRating?.toFixed(1)}</Text>
                            <Text style={styles.pdReviewsCount}>({detailReviewSummary.reviewCount})</Text>
                          </View>
                        ) : null}
                      </View>

                      {detailReviewSummary && detailReviewSummary.reviewCount > 0 ? (
                        <Pressable
                          style={styles.pdReviewsBtn}
                          onPress={() => setShowReviewsModal(true)}
                          accessibilityLabel={`See all ${detailReviewSummary.reviewCount} reviews`}
                          accessibilityRole="button"
                        >
                          <Feather name="message-square" size={16} color={palette.coral} />
                          <Text style={styles.pdReviewsBtnText}>
                            See all {detailReviewSummary.reviewCount} review{detailReviewSummary.reviewCount !== 1 ? 's' : ''}
                          </Text>
                          <Feather name="chevron-right" size={16} color={theme.textSecondary} />
                        </Pressable>
                      ) : null}

                      {reviewEligibilityLoaded ? (
                        canReviewListing ? (
                          <Pressable
                            style={[styles.pdReviewsBtn, { marginTop: detailReviewSummary?.reviewCount ? 8 : 0 }]}
                            onPress={() => setShowWriteReview(true)}
                            accessibilityLabel={detailReviewSummary && detailReviewSummary.reviewCount > 0 ? 'Write a review' : 'Be the first to review'}
                            accessibilityRole="button"
                          >
                            <Feather name="edit-3" size={16} color={palette.coral} />
                            <Text style={styles.pdReviewsBtnText}>
                              {detailReviewSummary && detailReviewSummary.reviewCount > 0
                                ? 'Write a review'
                                : 'Be the first to review'}
                            </Text>
                            <Feather name="chevron-right" size={16} color={theme.textSecondary} />
                          </Pressable>
                        ) : (
                          detailReviewSummary?.reviewCount === 0 ? (
                            <View style={styles.pdReviewsLocked}>
                              <Feather name="lock" size={14} color={theme.textSecondary} />
                              <Text style={styles.pdReviewsLockedText}>
                                Reviews can only be left after a confirmed stay or showing
                              </Text>
                            </View>
                          ) : null
                        )
                      ) : null}
                    </View>

                    {(() => {
                      const nearbyListings = properties.filter(p =>
                        p.id !== selectedProperty.id &&
                        (p.neighborhood === selectedProperty.neighborhood || p.city === selectedProperty.city) &&
                        Math.abs((p.price || 0) - (selectedProperty.price || 0)) < (selectedProperty.price || 1) * 0.4
                      ).slice(0, 4);
                      if (nearbyListings.length === 0) return null;
                      return (
                        <View style={styles.pdSection}>
                          <Text style={styles.pdSectionTitle}>Similar Listings Nearby</Text>
                          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingRight: 8 }}>
                            {nearbyListings.map(nl => (
                              <Pressable
                                key={nl.id}
                                style={styles.pdNearbyCard}
                                onPress={() => {
                                  setSelectedProperty(nl);
                                  setPhotoIndex(0);
                                  setAreaInfoListingId(null);
                                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                                }}
                                accessibilityLabel={`Similar listing: ${nl.title}, $${nl.price?.toLocaleString()} per month`}
                                accessibilityRole="button"
                              >
                                <Image
                                  source={{ uri: firstListingPhoto(nl.photos) ?? undefined }}
                                  style={styles.pdNearbyPhoto}
                                  resizeMode="cover"
                                />
                                <View style={styles.pdNearbyInfo}>
                                  <Text style={styles.pdNearbyPrice}>${nl.price?.toLocaleString()}/mo</Text>
                                  <Text style={styles.pdNearbyTitle} numberOfLines={1}>{nl.title}</Text>
                                  <Text style={styles.pdNearbySub}>{nl.bedrooms}BR / {nl.bathrooms}BA</Text>
                                </View>
                              </Pressable>
                            ))}
                          </ScrollView>
                        </View>
                      );
                    })()}

                    <View style={aptD3Styles.cardShadow}>
                    <View style={[aptD3Styles.card, { backgroundColor: apartmentDetailD3(isDark).card, borderColor: apartmentDetailD3(isDark).border, padding: 16 }]} testID="apt-detail-native-more-ways">
                    <Text style={[aptD3Styles.cardTitle, { color: apartmentDetailD3(isDark).ink }]}>More ways to reach the host</Text>
                    <View style={[styles.pdQuickActions, { marginHorizontal: 0, marginTop: 0 }]}>
                      <Pressable
                        style={styles.pdQuickActionBtn}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setShowTourModal(true);
                        }}
                        accessibilityLabel="Schedule Tour"
                        accessibilityRole="button"
                      >
                        <Feather name="calendar" size={16} color={palette.coral} />
                        <Text style={styles.pdQuickActionText}>Schedule Tour</Text>
                      </Pressable>
                      <Pressable
                        style={styles.pdQuickActionBtn}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setShowInquiryModal(true);
                        }}
                        accessibilityLabel="Send Inquiry"
                        accessibilityRole="button"
                      >
                        <Feather name="mail" size={16} color={palette.coral} />
                        <Text style={styles.pdQuickActionText}>Send Inquiry</Text>
                      </Pressable>
                    </View>

                    </View>
                    </View>

                    {(() => {
                      const aptD3 = apartmentDetailD3(isDark);
                      const row = (icon: string, label: string, onPress: () => void, last = false, link = false) => (
                        <Pressable
                          key={label}
                          onPress={onPress}
                          style={[aptD3Styles.footerRow, { borderBottomColor: aptD3.hairline }, last ? { borderBottomWidth: 0 } : null]}
                          accessibilityRole={link ? 'link' : 'button'}
                          accessibilityLabel={label}
                        >
                          <ExpoFeather name={icon as any} size={16} color={link ? aptD3.link : aptD3.muted} />
                          <Text style={[aptD3Styles.footerText, { color: link ? aptD3.link : aptD3.ink }]}>{label}</Text>
                          <Feather name="chevron-right" size={16} color={aptD3.muted} />
                        </Pressable>
                      );
                      return (
                        <View style={aptD3Styles.cardShadow}>
                        <View style={[aptD3Styles.card, { backgroundColor: aptD3.card, borderColor: aptD3.border, paddingVertical: 4, paddingHorizontal: 16 }]} testID="apt-detail-native-footer-links">
                          {row('share-2', 'Share listing', () => { shareListing({ id: selectedProperty.id, title: selectedProperty.title, neighborhood: selectedProperty.neighborhood, priceLabel: `$${selectedProperty.price?.toLocaleString()}/mo` }).catch(() => {}); })}
                          {row('flag', 'Report this listing', () => setShowListingReport(true))}
                          {selectedProperty.hostProfileId ? row('user-x', 'Report this host', () => setShowHostReport(true)) : null}
                          {row('eye-off', 'Hide listing', () => { hideListingForSession(selectedProperty.id); hideListing(selectedProperty.id); setShowPropertyDetail(false); })}
                          {row('shield', 'Fair Housing', () => { try { (navigation as any).navigate('FairHousing'); } catch { /* no-op */ } }, true, true)}
                        </View>
                        </View>
                      );
                    })()}

                    <View style={{ height: 100 }} />
                  </>
                );
              })() : null}
            </ScrollView>

            {/* Single "Ask Pi" button renders inline via <PiAskListingBreakdown /> inside Listing Detail */}
            </View>

            {selectedProperty ? (
              <Modal visible={showReviewsModal} animationType="slide" presentationStyle="pageSheet">
                <PropertyReviewsScreen
                  listingId={selectedProperty.id}
                  listingTitle={selectedProperty.title}
                  hostId={selectedProperty.hostId || selectedProperty.hostProfileId || ''}
                  onClose={() => {
                    setShowReviewsModal(false);
                    getReviewSummary(selectedProperty.id).then(setDetailReviewSummary).catch(createErrorHandler('ExploreScreen', 'getReviewSummary'));
                  }}
                />
              </Modal>
            ) : null}

            <WriteReviewSheet
              visible={showWriteReview}
              onClose={() => setShowWriteReview(false)}
              onSubmit={handleWriteReviewSubmit}
            />

            {selectedProperty ? (() => {
              const interest = interestMap.get(selectedProperty.id);

              const openSyncedHostChat = async () => {
                if (!user?.id || !selectedProperty) return;
                const matchHostId = selectedProperty.hostId || selectedProperty.assigned_agent_id;
                if (!matchHostId) {
                  setShowPropertyDetail(false);
                  navigation.navigate('Messages' as never);
                  return;
                }
                try {
                  const matchId = await startListingInquiry(user.id, matchHostId, selectedProperty.id);
                  setShowPropertyDetail(false);
                  (navigation as any).navigate('Messages', {
                    screen: 'Chat',
                    params: chatParamsForMatch(matchId, matchHostId, selectedProperty.hostName || 'Host'),
                  });
                } catch (err) {
                  console.warn('[Explore] openSyncedHostChat failed:', err);
                  await showAlert({
                    title: 'Could not open chat',
                    message: 'Please try again from your Messages tab.',
                    variant: 'warning',
                  });
                }
              };

              if (interest?.status === 'pending') {
                return (
                  <View style={[styles.pdActionBar, aptD3Styles.dock, { backgroundColor: apartmentDetailD3(isDark).card, borderTopColor: apartmentDetailD3(isDark).border, paddingBottom: Math.max(insets.bottom + 10, 14) }]}>
                    <View style={[styles.pdActionStatusBadge, { flex: 1.2, borderColor: '#FFA500', backgroundColor: 'rgba(255,165,0,0.08)' }]}>
                      <Feather name="clock" size={16} color="#FFA500" />
                      <Text style={[styles.pdActionStatusText, { color: '#FFA500' }]}>Pending Response</Text>
                    </View>
                    <Pressable
                      style={[styles.pdActionPrimary, { flex: 1, backgroundColor: palette.coral }]}
                      onPress={openSyncedHostChat}
                      accessibilityLabel="Message host"
                      accessibilityRole="button"
                    >
                      <Feather name="message-circle" size={16} color="#fff" />
                      <Text style={styles.pdActionPrimaryText}>Message</Text>
                    </Pressable>
                  </View>
                );
              }
              if (interest?.status === 'accepted') {
                return (
                  <View style={[styles.pdActionBar, aptD3Styles.dock, { backgroundColor: apartmentDetailD3(isDark).card, borderTopColor: apartmentDetailD3(isDark).border, paddingBottom: Math.max(insets.bottom + 10, 14) }]}>
                    <Pressable
                      style={[styles.pdActionPrimary, { backgroundColor: '#22c55e' }]}
                      onPress={openSyncedHostChat}
                      accessibilityLabel="Accepted, chat now"
                      accessibilityRole="button"
                    >
                      <Feather name="message-circle" size={18} color="#fff" />
                      <Text style={styles.pdActionPrimaryText}>Accepted — Chat Now</Text>
                    </Pressable>
                  </View>
                );
              }
              if (interest?.status === 'passed') {
                return (
                  <View style={[styles.pdActionBar, aptD3Styles.dock, { backgroundColor: apartmentDetailD3(isDark).card, borderTopColor: apartmentDetailD3(isDark).border, paddingBottom: Math.max(insets.bottom + 10, 14) }]}>
                    <View style={[styles.pdActionStatusBadge, { borderColor: '#555', backgroundColor: 'rgba(100,100,100,0.08)' }]}>
                      <Feather name="x-circle" size={16} color="#666" />
                      <Text style={[styles.pdActionStatusText, { color: theme.textSecondary }]}>Passed</Text>
                    </View>
                  </View>
                );
              }

              return (
                <View style={[styles.pdActionBar, aptD3Styles.dock, { backgroundColor: apartmentDetailD3(isDark).card, borderTopColor: apartmentDetailD3(isDark).border, paddingBottom: Math.max(insets.bottom + 10, 14) }]} testID="apt-detail-native-dock">
                  {/* D3 dock: Save · Interested · Super (Group stays when the renter has eligible groups). */}
                  <Pressable
                    style={[aptD3Styles.dockBtn, { backgroundColor: saved.has(selectedProperty.id) ? apartmentDetailD3(isDark).softCoral : apartmentDetailD3(isDark).card, borderColor: saved.has(selectedProperty.id) ? '#FF5A4A' : '#D1D5DB' }]}
                    onPress={() => { if (selectedProperty) toggleSave(selectedProperty.id); }}
                    accessibilityLabel={saved.has(selectedProperty.id) ? 'Unsave listing' : 'Save listing'}
                    accessibilityRole="button"
                    accessibilityState={{ selected: saved.has(selectedProperty.id) }}
                    android_ripple={{ color: 'rgba(17,17,17,0.08)' }}
                    testID="apt-detail-native-dock-save"
                  >
                    <Feather name="bookmark" size={16} color={apartmentDetailD3(isDark).ink} />
                    <Text style={[aptD3Styles.dockBtnText, { color: apartmentDetailD3(isDark).ink }]}>{saved.has(selectedProperty.id) ? 'Saved' : 'Save'}</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.pdActionPrimary, aptD3Styles.dockBtn, { backgroundColor: isSuperInterest ? '#FFD700' : '#FF5A4A', borderColor: isSuperInterest ? '#FFD700' : '#FF5A4A', borderWidth: 1, flex: eligibleGroups.length > 0 ? 1.4 : 1.5 }]}
                    onPress={() => handleInterestPress()}
                    accessibilityLabel={isSuperInterest ? 'Send Super Interest' : "I'm Interested"}
                    accessibilityRole="button"
                    android_ripple={{ color: 'rgba(17,17,17,0.08)' }}
                    testID="apt-detail-native-dock-interested"
                  >
                    <Feather name={isSuperInterest ? 'star' : 'heart'} size={18} color="#111111" />
                    <Text style={[styles.pdActionPrimaryText, aptD3Styles.dockBtnText, { color: '#111111' }]}>
                      {isSuperInterest ? 'Super Interest' : 'Interested'}
                    </Text>
                    {canSendSuperInterest().canSend ? (
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          setIsSuperInterest(!isSuperInterest);
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        }}
                        style={[styles.pdSuperToggle, isSuperInterest ? { backgroundColor: 'rgba(0,0,0,0.15)' } : { backgroundColor: 'rgba(17,17,17,0.12)' }]}
                        accessibilityLabel={isSuperInterest ? 'Disable Super Interest' : 'Enable Super Interest'}
                        accessibilityRole="button"
                      >
                        <Feather name="star" size={13} color="#111111" />
                      </Pressable>
                    ) : null}
                  </Pressable>
                  <Pressable
                    style={[aptD3Styles.dockBtn, { backgroundColor: isSuperInterest ? '#FFD700' : apartmentDetailD3(isDark).superBg, borderColor: '#FFB000' }]}
                    onPress={() => {
                      setIsSuperInterest(true);
                      handleInterestPress();
                    }}
                    accessibilityLabel="Send Super Interest"
                    accessibilityRole="button"
                    android_ripple={{ color: 'rgba(17,17,17,0.08)' }}
                    testID="apt-detail-native-dock-super"
                  >
                    <Feather name="star" size={16} color="#111111" />
                    <Text style={[aptD3Styles.dockBtnText, { color: '#111111' }]}>Super</Text>
                  </Pressable>

                  {eligibleGroups.length > 0 && shouldShowRoommateFeatures(user?.profileData?.apartment_search_type) ? (() => {
                    const roomsAvail = selectedProperty?.rooms_available ?? selectedProperty?.bedrooms ?? null;
                    const firstGroup = eligibleGroups[0];
                    const memberDetails = (firstGroup as any)?._memberDetails || [];
                    const activeNonHost = memberDetails.filter((m: any) => !m.is_host);
                    const unitsNeeded = (activeNonHost.length ? getGroupRoomsNeeded(activeNonHost) : 0) || (Array.isArray(firstGroup.members) ? firstGroup.members.length : 0); // bugfix-batch-1222: a couple shares one room
                    const tooBig = roomsAvail != null && roomsAvail > 0 && unitsNeeded > roomsAvail;
                    const blocked = tooBig;

                    return (
                      <Pressable
                        style={[styles.pdActionSecondary, blocked ? { opacity: 0.45 } : undefined]}
                        accessibilityLabel="Send group inquiry"
                        accessibilityRole="button"
                        onPress={() => {
                          if (tooBig) {
                            showAlert({
                              title: 'Group Too Large',
                              message: `Your group needs ${unitsNeeded} room${unitsNeeded !== 1 ? 's' : ''} but this listing only has ${roomsAvail} available.`,
                              variant: 'warning',
                            });
                            return;
                          }
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          if (eligibleGroups.length === 1) {
                            confirm({
                              title: 'Send Group Inquiry?',
                              message: `Send inquiry to "${selectedProperty?.title}" on behalf of "${firstGroup.name}" (${unitsNeeded} room${unitsNeeded !== 1 ? 's' : ''} needed)?`,
                              confirmText: 'Send Inquiry',
                              cancelText: 'Cancel',
                            }).then((yes) => { if (yes) handleInquireAsGroup(firstGroup); });
                          } else {
                            setShowGroupPickerModal(true);
                          }
                        }}
                      >
                        <Feather name="users" size={17} color={blocked ? '#888' : palette.coral} />
                        <Text style={[styles.pdActionSecondaryText, blocked ? { color: '#888' } : undefined]}>Group</Text>
                      </Pressable>
                    );
                  })() : null}
                </View>
              );
            })() : null}

            {selectedProperty && canShowApplicationDraft({ viewer: user as any, listing: { hostId: selectedProperty.hostId, assignedAgentId: (selectedProperty as any).assigned_agent_id } }) ? (
              <Pressable
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setDraftSheetOpen(true); }}
                accessibilityRole="button"
                accessibilityLabel="Draft an intro"
                testID="native-application-draft"
                style={{ marginHorizontal: 16, marginBottom: 10, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: palette.coral, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 }}
              >
                <Feather name="file-text" size={16} color={palette.coral} />
                <Text style={{ color: palette.coral, fontWeight: '700' }}>Draft an intro</Text>
              </Pressable>
            ) : null}

            {shouldShowUpgradeBanner(isBasic, BETA_MODE) && selectedProperty ? (
              <Pressable
                style={styles.pdUpgradeBanner}
                onPress={() => {
                  setPaywallFeature('Unlimited Messaging');
                  setPaywallPlan('plus');
                  setShowPaywall(true);
                }}
                accessibilityLabel="Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99."
                accessibilityRole="button"
              >
                <Feather name="lock" size={14} color="#fff" />
                <Text style={styles.pdUpgradeBannerText}>
                  Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.
                </Text>
                <Feather name="chevron-right" size={16} color={theme.textMuted} />
              </Pressable>
            ) : null}

          </View>

          {/* In-modal overlays so iOS UIKit never drops stacked sibling <Modal> sheets */}
          {showUnifiedInterestSheet ? (
            <View style={[StyleSheet.absoluteFillObject, { zIndex: 100 }]}>
<KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
        <Pressable
          style={styles.inquireModalOverlay}
          onPress={() => { setShowUnifiedInterestSheet(false); setIsSuperInterest(false); }}
          accessibilityLabel="Close interest sheet"
          accessibilityRole="button"
        >
          <View style={styles.inquireSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.inquireSheetHandle} />
            {isSuperInterest ? (
              <View style={styles.superInterestSheetBadge}>
                <Text style={styles.superInterestSheetBadgeText}>Super Interest</Text>
              </View>
            ) : null}
            <Text style={styles.inquireSheetTitle}>
              {isSuperInterest ? 'Send Super Interest' : "I'm Interested"}
            </Text>
            <Text style={styles.inquireSheetDesc}>
              Your profile info will be shared with the host
            </Text>
            {selectedProperty ? (
              <View style={styles.renterSnapshotCard}>
                <View style={styles.renterSnapshotRow}>
                  <View style={styles.renterSnapshotItem}>
                    <Feather name="dollar-sign" size={13} color={theme.textSecondary} />
                    <Text style={styles.renterSnapshotLabel}>Budget</Text>
                    <Text style={styles.renterSnapshotValue}>
                      {formatRenterBudgetSnapshot(user?.profileData)}
                    </Text>
                  </View>
                  <View style={styles.renterSnapshotDivider} />
                  <View style={styles.renterSnapshotItem}>
                    <Feather name="calendar" size={13} color={theme.textSecondary} />
                    <Text style={styles.renterSnapshotLabel}>Move-in</Text>
                    <Text style={styles.renterSnapshotValue}>
                      {user?.profileData?.preferences?.moveInDate || 'Flexible'}
                    </Text>
                  </View>
                  {shouldShowListingCompatibility(selectedProperty) && shouldShowMatchScore((selectedProperty.hostType || 'individual') as HostType) ? (
                    <>
                      <View style={styles.renterSnapshotDivider} />
                      <View style={styles.renterSnapshotItem}>
                        <Feather name="percent" size={13} color={theme.textSecondary} />
                        <Text style={styles.renterSnapshotLabel}>Match</Text>
                        <Text style={styles.renterSnapshotValue}>
                          {getPropertyCompatibility(selectedProperty)}%
                        </Text>
                      </View>
                    </>
                  ) : null}
                </View>
              </View>
            ) : null}
            <TextInput
              style={styles.inquireNoteInput}
              placeholder="Add a note to the host... (optional)"
              placeholderTextColor={theme.surface3}
              value={interestNote}
              onChangeText={(t) => setInterestNote(t.slice(0, 150))}
              multiline
              maxLength={150}
              blurOnSubmit
              returnKeyType="done"
              accessibilityLabel="Add a note to the host"
              accessibilityRole="text"
            />
            <Text style={styles.charCount}>{interestNote?.length || 0}/150</Text>
            <Pressable
              style={[
                styles.inquireSendBtn,
                { opacity: sendingInterest ? 0.6 : 1 },
                isSuperInterest ? { backgroundColor: '#FFD700' } : null,
              ]}
              onPress={() => handleSendUnifiedInterest(interestNote || '')}
              disabled={sendingInterest}
              accessibilityLabel={sendingInterest ? 'Sending interest' : isSuperInterest ? 'Send Super Interest' : 'Send Interest'}
              accessibilityRole="button"
            >
              <LinearGradient
                colors={isSuperInterest ? ['#FFD700', '#FFA500'] : [ACCENT, '#e83a2a']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.inquireSendBtnGrad}
              >
                <Text style={[styles.inquireSendBtnText, isSuperInterest ? { color: '#000' } : null]}>
                  {sendingInterest ? 'Sending...' : isSuperInterest ? 'Send Super Interest' : 'Send Interest'}
                </Text>
              </LinearGradient>
            </Pressable>
            <Pressable
              style={styles.inquireCancelBtn}
              onPress={() => { setShowUnifiedInterestSheet(false); setIsSuperInterest(false); }}
              accessibilityLabel="Cancel"
              accessibilityRole="button"
            >
              <Text style={styles.inquireCancelText}>Cancel</Text>
            </Pressable>
          </View>
        </Pressable>
        </KeyboardAvoidingView>
            </View>
          ) : null}

          {draftSheetOpen && selectedProperty && user?.id ? (
            <ApplicationDraftSheet
              inline
              visible={draftSheetOpen}
              listing={{ id: selectedProperty.id, hostId: selectedProperty.hostId, title: selectedProperty.title }}
              renterId={user.id}
              p={isDark ? WA_DARK : WA_LIGHT}
              onClose={() => setDraftSheetOpen(false)}
              onSent={() => {
                setDraftSheetOpen(false);
                showAlert({ title: 'Intro sent', message: 'The host will see it in their inbox and in Messages.', variant: 'success' });
              }}
            />
          ) : null}

          {aptSheetMounted && aptSheetShown ? (
            <ApartmentInquirySheet
              inline
              visible={!!aptSheetFor}
              listingId={aptSheetShown.id}
              listingTitle={aptSheetShown.title}
              p={isDark ? WA_DARK : WA_LIGHT}
              onClose={() => setAptSheetFor(null)}
              onSent={async (r) => {
                setAptSheetFor(null);
                await showAlert({
                  title: r.kind === 'tour' ? 'Tour request sent' : 'Message sent',
                  message: 'The host will see it in their inbox. Track it in Messages, My apartments.',
                });
              }}
            />
          ) : null}

          {ROOMS_FOR_RENT_ENABLED && roomSheetMounted && roomSheetShown && selectedProperty && user ? (
            <RoomInterestSheet
              inline
              p={isDark ? WA_DARK : WA_LIGHT}
              visible={!!roomSheet}
              onClose={() => setRoomSheet(null)}
              userId={user.id}
              listing={{ id: selectedProperty.id, hostId: selectedProperty.hostId, title: selectedProperty.title }}
              rooms={detailRooms}
              initialRoomId={roomSheetShown.roomId}
              onSent={(r) => {
                setRoomSheet(null);
                setMyRoomIds(r.roomIds);
                showAlert({ title: r.alreadySent ? 'Room choice updated' : 'Interest sent', message: r.alreadySent ? 'The host already has your interest and now sees your room choice.' : r.forGroup ? 'Sent for your group. The host can see which rooms you want.' : 'The host can see which room you want.', variant: 'success' });
              }}
            />
          ) : null}

          <InterestConfirmationModal
            inline
            visible={showInterestConfirmation}
            onClose={() => setShowInterestConfirmation(false)}
            isSuperInterest={confirmationWasSuper}
          />
        </View>
      </Modal>

      {selectedProperty ? (
        <InquiryModal
          visible={showInquiryModal}
          onClose={() => setShowInquiryModal(false)}
          onSubmit={async (data) => {
            try {
              const interest = interestMap.get(selectedProperty.id);
              if (!interest) {
                handleInterestPress();
              }
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            } catch {}
          }}
          listingTitle={selectedProperty.title}
          listingPrice={selectedProperty.price}
          hasGroup={eligibleGroups.length > 0}
          groupName={eligibleGroups[0]?.name}
          groupSize={eligibleGroups[0]?.members?.length || 1}
        />
      ) : null}

      {selectedProperty ? (
        <VisitRequestModal
          visible={showTourModal}
          onClose={() => setShowTourModal(false)}
          onSubmit={async (data) => {
            try {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              setShowTourModal(false);
            } catch {}
          }}
          address={selectedProperty.address || formatLocation(selectedProperty)}
        />
      ) : null}

      <ReportBlockModal
        visible={showListingReport}
        onClose={() => setShowListingReport(false)}
        userName={selectedProperty?.hostName || 'Host'}
        type="listing"
        onReport={async (reason, evidenceUris) => {
          try { if (selectedProperty) await submitDetailedReport({ reporterId: user!.id, reportedId: selectedProperty.id, reportedType: 'listing', reason, evidenceUris }); } catch {}
        }}
        onBlock={async () => {
          try {
            if (selectedProperty?.hostProfileId) {
              await blockUserRemote(user!.id, selectedProperty.hostProfileId);
              await blockUserLocal(selectedProperty.hostProfileId);
              setShowPropertyDetail(false);
              setShowListingReport(false);
            }
          } catch {}
        }}
      />

      <ReportBlockModal
        visible={showHostReport}
        onClose={() => setShowHostReport(false)}
        userName={selectedProperty?.hostName || 'Host'}
        type="user"
        onReport={async (reason, evidenceUris) => {
          try {
            if (selectedProperty?.hostProfileId) await submitDetailedReport({ reporterId: user!.id, reportedId: selectedProperty.hostProfileId, reportedType: 'user', reason, evidenceUris });
          } catch {}
        }}
        onBlock={async () => {
          try {
            if (selectedProperty?.hostProfileId) {
              await blockUserRemote(user!.id, selectedProperty.hostProfileId);
              await blockUserLocal(selectedProperty.hostProfileId);
              setShowPropertyDetail(false);
              setShowHostReport(false);
            }
          } catch {}
        }}
      />

      <CompatibilityBreakdownSheet
        visible={showMatchBreakdown && selectedProperty != null && shouldShowListingCompatibility(selectedProperty)}
        onClose={() => setShowMatchBreakdown(false)}
        currentUser={user}
        targetProfile={(() => {
          if (!selectedProperty) return null;
          const bHostUser = selectedProperty.hostProfileId ? hostProfiles.get(selectedProperty.hostProfileId) : null;
          return bHostUser ? getUserAsRoommateProfile(bHostUser) : null;
        })()}
        userId={user?.id || ''}
        isPremium={renterLimits.hasMatchBreakdown}
      />

      <Modal
        visible={showLocationSheet}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => { setShowLocationSheet(false); setLocationSearchQuery(''); setLocationSearchResults([]); }}
      >
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: theme.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.locSheetHeader}>
            <Text style={styles.locSheetTitle}>Search Location</Text>
            <Pressable onPress={() => { setShowLocationSheet(false); setLocationSearchQuery(''); setLocationSearchResults([]); }} accessibilityLabel="Close location picker" accessibilityRole="button" style={styles.locSheetCloseBtn}>
              <Feather name="x" size={20} color={theme.textMuted} />
            </Pressable>
          </View>

          <View style={styles.locSearchInputWrap}>
            <Feather name="search" size={16} color={theme.textSecondary} />
            <TextInput
              style={styles.locSearchInput}
              placeholder="City, neighborhood, or zip code"
              placeholderTextColor={theme.surface3}
              value={locationSearchQuery}
              onChangeText={handleLocationSearch}
              autoFocus
              returnKeyType="search"
              autoCorrect={false}
              spellCheck={false}
              textContentType="none"
              accessibilityLabel="Search by city, neighborhood, or zip code"
              accessibilityRole="search"
            />
            {locationSearchQuery.length > 0 ? (
              <Pressable onPress={() => { setLocationSearchQuery(''); setLocationSearchResults([]); }} accessibilityLabel="Clear search" accessibilityRole="button">
                <Feather name="x" size={16} color={theme.textSecondary} />
              </Pressable>
            ) : null}
          </View>

          {isGeocodingZip ? (
            <View style={styles.locSearchLoading}>
              <ActivityIndicator size="small" color={ACCENT} />
              <Text style={styles.locSearchLoadingText}>Looking up zip code...</Text>
            </View>
          ) : null}

          <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
            {locationSearchResults.length > 0 ? (
              <>
                {locationSearchResults.map((result, idx) => (
                  <Pressable key={`${result.label}-${idx}`} style={styles.locSearchResult} onPress={() => selectLocationResult(result)} accessibilityLabel={`${result.label}, ${result.type === 'city' ? 'City' : result.type === 'zip' ? 'Zip Code' : 'Neighborhood'}`} accessibilityRole="button">
                    <Feather
                      name={result.type === 'city' ? 'map' : result.type === 'zip' ? 'hash' : 'map-pin'}
                      size={16}
                      color={ACCENT}
                    />
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={styles.locSearchResultLabel}>{result.label}</Text>
                      <Text style={styles.locSearchResultType}>
                        {result.type === 'city' ? 'City' : result.type === 'zip' ? 'Zip Code' : 'Neighborhood'}
                      </Text>
                    </View>
                    <Feather name="chevron-right" size={14} color={theme.textSecondary} />
                  </Pressable>
                ))}
              </>
            ) : locationSearchQuery.length === 0 ? (
              <View style={{ paddingHorizontal: 20 }}>
                <Text style={styles.locSheetSectionLabel}>Popular Cities</Text>
                <View style={styles.locNeighborhoodGrid}>
                  {NYC_POPULAR_LOCATIONS.map((loc) => {
                    const isSelected = loc.subArea
                      ? activeCity === loc.city && activeSubArea === loc.subArea
                      : activeCity === loc.city && !activeSubArea;
                    return (
                      <Pressable
                        key={loc.label}
                        style={[styles.locCityChip, isSelected && styles.locCityChipActive]}
                        onPress={() => {
                          setActiveCity(loc.city);
                          setActiveSubArea(loc.subArea);
                          setSelectedNeighborhood(null);
                          setLocationSearchQuery('');
                          setLocationSearchResults([]);
                          setShowLocationSheet(false);
                        }}
                        accessibilityLabel={`${loc.label}${isSelected ? ', selected' : ''}`}
                        accessibilityRole="button"
                      >
                        <Text style={[styles.locCityText, isSelected && styles.locCityTextActive]}>{loc.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                {activeCity ? (
                  <Pressable
                    style={styles.locClearBtn}
                    onPress={() => {
                      setActiveCity(null);
                      setSelectedNeighborhood(null);
                      setActiveSubArea(null);
                      setShowLocationSheet(false);
                    }}
                    accessibilityLabel="Clear location filter"
                    accessibilityRole="button"
                  >
                    <Feather name="x-circle" size={14} color={ACCENT} />
                    <Text style={styles.locClearBtnText}>Clear location filter</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : !isGeocodingZip ? (
              <View style={styles.locSearchEmpty}>
                <Feather name="search" size={24} color={theme.textSecondary} />
                <Text style={styles.locSearchEmptyText}>No results found</Text>
                <Text style={styles.locSearchEmptyHint}>Try a different city, neighborhood, or 5-digit zip code</Text>
              </View>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {!(showPropertyDetail && selectedProperty != null) ? (
        <InterestConfirmationModal
          visible={showInterestConfirmation}
          onClose={() => setShowInterestConfirmation(false)}
          isSuperInterest={confirmationWasSuper}
        />
      ) : null}
      <RhomeAISheet
        visible={showAISheet}
        onDismiss={() => setShowAISheet(false)}
        screenContext="explore"
        contextData={{
          explore: {
            budget: user?.profileData?.budget || 0,
            city: activeCity || undefined,
            totalListings: properties.length,
            filteredCount: filteredProperties.length,
            activeFilters: filters,
            onApplyFilters: (suggested) => {
              setFilters(prev => ({ ...prev, ...suggested }));
            },
          },
        }}
      />

      {(() => {
        const config = areaDetailModal.category
          ? AREA_MODAL_CONFIG[areaDetailModal.category]
          : null;

        return (
          <Modal
            visible={areaDetailModal.visible}
            transparent
            animationType="slide"
            onRequestClose={() => setAreaDetailModal({ visible: false, category: null })}
          >
            <Pressable
              style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' }}
              onPress={() => setAreaDetailModal({ visible: false, category: null })}
              accessibilityLabel="Close area details"
              accessibilityRole="button"
            />
            <View style={{
              backgroundColor: theme.card,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              paddingHorizontal: 20,
              paddingBottom: 40,
              maxHeight: '75%',
            }}>
              <View style={{
                width: 40, height: 4, borderRadius: 2,
                backgroundColor: theme.surface3,
                alignSelf: 'center', marginTop: 12, marginBottom: 20,
              }} />
              {config ? (
                <>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                    <View style={{
                      width: 32, height: 32, borderRadius: 16,
                      backgroundColor: 'rgba(255,77,77,0.15)',
                      alignItems: 'center', justifyContent: 'center',
                    }}>
                      <Feather name={config.icon as any} size={15} color={ACCENT} />
                    </View>
                    <Text style={{ fontSize: 18, fontWeight: '700', color: theme.text }}>
                      {config.title}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 14, color: theme.textSecondary, marginBottom: 20 }}>
                    {selectedProperty?.neighborhood
                      ? `${selectedProperty.neighborhood}, ${selectedProperty.city}`
                      : selectedProperty?.city}
                  </Text>
                  {config.items.length === 0 ? (
                    <Text style={{ color: theme.textSecondary, fontSize: 14, textAlign: 'center', paddingVertical: 40 }}>
                      {config.emptyText}
                    </Text>
                  ) : (
                    <ScrollView showsVerticalScrollIndicator={false}>
                      {config.items.map((place, index) => (
                        <View
                          key={index}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            paddingVertical: 12,
                            borderBottomWidth: 1,
                            borderBottomColor: theme.borderSubtle,
                            gap: 14,
                          }}
                        >
                          {place.photoUrl ? (
                            <Image
                              source={{ uri: place.photoUrl }}
                              style={{
                                width: 48, height: 48, borderRadius: 12,
                                backgroundColor: theme.surface2,
                              }}
                              resizeMode="cover"
                            />
                          ) : (
                            <View style={{
                              width: 48, height: 48, borderRadius: 12,
                              backgroundColor: 'rgba(255,77,77,0.12)',
                              alignItems: 'center', justifyContent: 'center',
                            }}>
                              <Text style={{
                                fontSize: 18, fontWeight: '700',
                                color: ACCENT, textTransform: 'uppercase',
                              }}>
                                {place.name?.charAt(0) || '?'}
                              </Text>
                            </View>
                          )}
                          <View style={{ flex: 1 }}>
                            <Text
                              style={{ fontSize: 14, fontWeight: '600', color: theme.text }}
                              numberOfLines={1}
                            >
                              {place.name}
                            </Text>
                            <Text style={{ fontSize: 14, color: theme.textFaint, marginTop: 2 }}>
                              {place.type}
                            </Text>
                          </View>
                          <Text style={{ fontSize: 14, fontWeight: '600', color: ACCENT }}>
                            {place.distanceMi} mi
                          </Text>
                        </View>
                      ))}
                    </ScrollView>
                  )}
                </>
              ) : null}
            </View>
          </Modal>
        );
      })()}

      {selectedProperty ? (
        <NeighborhoodAISheet
          visible={showNeighborhoodSheet}
          onClose={() => setShowNeighborhoodSheet(false)}
          listingId={selectedProperty.id}
          address={`${selectedProperty.address}, ${selectedProperty.city}, ${selectedProperty.state}`}
          neighborhood={selectedProperty.neighborhood}
          areaInfo={areaInfo}
        />
      ) : null}
      <Modal
        visible={showGroupPickerModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowGroupPickerModal(false)}
      >
        <Pressable style={styles.groupPickerOverlay} onPress={() => setShowGroupPickerModal(false)} accessibilityLabel="Close group picker" accessibilityRole="button">
          <View style={[styles.groupPickerSheet, { backgroundColor: theme.card }]} onStartShouldSetResponder={() => true}>
            <View style={styles.groupPickerHandle} />
            <ThemedText style={styles.groupPickerTitle}>Choose a Group</ThemedText>
            <ThemedText style={{ color: theme.textSecondary, fontSize: 14, textAlign: 'center', marginBottom: 16 }}>
              Select which group to inquire with
            </ThemedText>
            <ScrollView style={{ maxHeight: 300 }} showsVerticalScrollIndicator={false}>
              {eligibleGroups.map((g) => {
                const details = (g as any)?._memberDetails || [];
                const nonHost = details.filter((m: any) => !m.is_host);
                const memberCount = nonHost.length || (Array.isArray(g.members) ? g.members.length : 0);
                const couples = nonHost.filter((m: any) => m.is_couple).length;
                const singles = memberCount - couples;
                const roomsNeeded = (nonHost.length ? getGroupRoomsNeeded(nonHost) : 0) || memberCount;
                const roomsAvail = selectedProperty?.rooms_available ?? selectedProperty?.bedrooms ?? null;
                const tooBig = roomsAvail != null && roomsAvail > 0 && roomsNeeded > roomsAvail;
                const isBlocked = tooBig;

                return (
                  <Pressable
                    key={g.id}
                    style={[styles.groupPickerItem, { borderColor: theme.border }, isBlocked ? { opacity: 0.45 } : undefined]}
                    accessibilityLabel={`${g.name}, ${memberCount} ${memberCount === 1 ? 'member' : 'members'}${isBlocked ? ', unavailable' : ''}`}
                    accessibilityRole="button"
                    onPress={() => {
                      if (tooBig) {
                        showAlert({
                          title: 'Group Too Large',
                          message: `This group needs ${roomsNeeded} room${roomsNeeded !== 1 ? 's' : ''} but the listing only has ${roomsAvail} available.`,
                          variant: 'warning',
                        });
                        return;
                      }
                      confirm({
                        title: 'Send Group Inquiry?',
                        message: `Send inquiry to "${selectedProperty?.title}" on behalf of "${g.name}" (${roomsNeeded} room${roomsNeeded !== 1 ? 's' : ''} needed)?`,
                        confirmText: 'Send Inquiry',
                        cancelText: 'Cancel',
                      }).then((yes) => { if (yes) handleInquireAsGroup(g); });
                    }}
                  >
                    <View style={styles.groupPickerItemLeft}>
                      <View style={[styles.groupPickerIcon, { backgroundColor: isBlocked ? 'rgba(136,136,136,0.12)' : 'rgba(255,107,91,0.12)' }]}>
                        <Feather name="users" size={16} color={isBlocked ? '#888' : palette.coral} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <ThemedText style={{ fontWeight: '700', fontSize: 15 }}>{g.name}</ThemedText>
                        <ThemedText style={{ color: theme.textSecondary, fontSize: 14, marginTop: 2 }}>
                          {memberCount} {memberCount === 1 ? 'member' : 'members'}
                          {couples > 0 ? ` (${couples} couple${couples > 1 ? 's' : ''}, ${singles} single${singles !== 1 ? 's' : ''})` : ''}
                          {' · '}{roomsNeeded} room{roomsNeeded !== 1 ? 's' : ''} needed
                        </ThemedText>
                        {tooBig ? (
                          <ThemedText style={{ color: '#ef4444', fontSize: 14, marginTop: 2 }}>
                            Needs {roomsNeeded} rooms — listing has {roomsAvail}
                          </ThemedText>
                        ) : null}
                      </View>
                    </View>
                    <Feather name={isBlocked ? 'x-circle' : 'chevron-right'} size={18} color={isBlocked ? '#888' : theme.textSecondary} />
                  </Pressable>
                );
              })}
            </ScrollView>
            <Pressable
              style={[styles.groupPickerCancel, { borderColor: theme.border }]}
              onPress={() => setShowGroupPickerModal(false)}
              accessibilityLabel="Cancel"
              accessibilityRole="button"
            >
              <ThemedText style={{ color: theme.textSecondary, fontWeight: '600', fontSize: 15 }}>Cancel</ThemedText>
            </Pressable>
          </View>
        </Pressable>
      </Modal>

      {hostReviewsMounted && hostReviewsShown ? (
        <Modal visible={!!hostReviewsTarget} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setHostReviewsTarget(null)}>
          <HostReviewsScreen
            hostId={hostReviewsShown!.id}
            hostName={hostReviewsShown!.name}
            onClose={() => setHostReviewsTarget(null)}
          />
        </Modal>
      ) : null}

      <CoachMarkOverlay
        steps={exploreTour.tourSteps}
        visible={exploreTour.showTour}
        onComplete={exploreTour.completeTour}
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
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
  },
  exploreHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 10,
    gap: 10,
  },
  aiBtnWrap: {
    borderRadius: 20,
    overflow: 'hidden',
    flexShrink: 0,
  },
  aiBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
  },
  aiBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.text,
  },
  locationPickerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.surface2,
    borderRadius: 14,
    paddingHorizontal: 16,
    minHeight: 48,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: theme.surface3,
  },
  locationPickerText: {
    flex: 1,
  },
  locationCity: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
    lineHeight: 20,
  },
  locationNeighborhood: {
    fontSize: 14,
    color: theme.textFaint,
    fontWeight: '500',
    marginTop: 1,
  },
  headerIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerIconBtnActive: {
    backgroundColor: 'rgba(255,107,91,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.3)',
  },
  filterDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: ACCENT,
  },
  locSheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  locSheet: {
    backgroundColor: theme.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 40,
    maxHeight: '75%',
  },
  locSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
  },
  locSheetCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locSheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.surface3,
    alignSelf: 'center',
    marginTop: 12,
    marginBottom: 16,
  },
  locSheetTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.text,
    letterSpacing: -0.3,
  },
  locSheetSectionLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  locCityScroll: {
    paddingHorizontal: 20,
    paddingVertical: 4,
    gap: 8,
    marginBottom: 20,
  },
  locCityChip: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: theme.borderSubtle,
    borderWidth: 1,
    borderColor: theme.surface3,
  },
  locCityChipActive: {
    backgroundColor: palette.coral,
    borderColor: 'transparent',
  },
  locCityText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textSecondary,
  },
  locCityTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  locNeighborhoodGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 8,
    paddingBottom: 10,
  },
  locHoodChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.surface2,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  locHoodChipActive: {
    backgroundColor: palette.coral,
    borderColor: 'transparent',
  },
  locHoodChipAll: {
    borderColor: theme.surface3,
  },
  locHoodText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textSecondary,
  },
  locHoodTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  locSearchInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.borderSubtle,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginHorizontal: 20,
    marginBottom: 16,
    gap: 10,
  },
  locSearchInput: {
    flex: 1,
    color: theme.text,
    fontSize: 15,
    fontWeight: '500',
  },
  locSearchResult: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: theme.borderFaint,
  },
  locSearchResultLabel: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '600',
  },
  locSearchResultType: {
    color: theme.textSecondary,
    fontSize: 14,
    fontWeight: '500',
    marginTop: 2,
  },
  locSearchLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    gap: 10,
  },
  locSearchLoadingText: {
    color: theme.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  locSearchEmpty: {
    alignItems: 'center',
    paddingVertical: 40,
    gap: 8,
  },
  locSearchEmptyText: {
    color: theme.textSecondary,
    fontSize: 15,
    fontWeight: '600',
  },
  locSearchEmptyHint: {
    color: theme.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  locClearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    marginTop: 16,
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.3)',
    backgroundColor: 'rgba(255,107,91,0.08)',
  },
  locClearBtnText: {
    color: ACCENT,
    fontSize: 14,
    fontWeight: '600',
  },
  pdAreaInfoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  pdAreaInfoCard: {
    width: '47%' as any,
    backgroundColor: theme.surface1,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  pdAreaInfoIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(255,107,91,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  pdAreaInfoLabel: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 3,
  },
  pdAreaInfoValue: {
    color: theme.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  pdAreaInfoTapHint: {
    fontSize: 14,
    color: theme.textSecondary,
    marginTop: 4,
  },
  pdAreaInfoFallback: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
    gap: 10,
    backgroundColor: theme.surface3,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.borderFaint,
  },
  pdAreaInfoFallbackText: {
    color: theme.textSecondary,
    fontSize: 14,
    fontWeight: '500',
  },
  tabsRow: {
    flexDirection: 'row',
    marginHorizontal: 16,
    gap: 8,
    marginTop: 24,
    marginBottom: 8,
  },
  tabActive: {
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  tabInactive: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 14,
    backgroundColor: theme.borderFaint,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  tabGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 40,
    borderRadius: 14,
  },
  tabActiveText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  tabInactiveText: {
    color: theme.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  tabLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  savedBadge: {
    backgroundColor: palette.coral,
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  savedBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.text,
  },
  filterScrollView: {
    flexGrow: 0,
    marginBottom: 6,
  },
  chipScrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 6,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  chipSelected: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 30,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: palette.coral,
    borderWidth: 1,
    borderColor: 'transparent',
    gap: 5,
  },
  chipUnselected: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 30,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: theme.borderSubtle,
    borderWidth: 1,
    borderColor: theme.surface3,
    gap: 5,
  },
  chipSelectedText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  activeChipBar: {
    maxHeight: 36,
    marginBottom: 4,
  },
  activeChipBarContent: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  activeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(108,92,231,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(108,92,231,0.3)',
  },
  activeChipText: {
    color: palette.amber,
    fontSize: 14,
    fontWeight: '600',
  },
  clearAllChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
  },
  clearAllText: {
    color: palette.coral,
    fontSize: 14,
    fontWeight: '600',
  },
  chipUnselectedText: {
    color: theme.textFaint,
    fontSize: 14,
    fontWeight: '600',
  },
  list: {
    paddingHorizontal: 16,
  },
  propCard: {
    borderRadius: 16,
    backgroundColor: theme.card,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 4,
  },
  propCardClip: {
    width: '100%',
    borderRadius: 22,
    overflow: 'hidden',
  },
  cardPhoto: {
    height: 250,
    position: 'relative',
    overflow: 'hidden',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  photoBg: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  photoGradient: {
    ...StyleSheet.absoluteFillObject,
  },
  photoTags: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 112,
    flexDirection: 'row',
    gap: 5,
    flexWrap: 'wrap',
  },
  tagLease: {
    backgroundColor: 'rgba(255,255,255,0.93)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  tagSublet: {
    backgroundColor: 'rgba(255,255,255,0.93)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  tagEntire: {
    backgroundColor: 'rgba(255,255,255,0.93)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  tagRoom: {
    backgroundColor: 'rgba(255,255,255,0.93)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  boostFeaturedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5c518',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  quickBoostBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FF5A4A',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagFeatured: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5c518',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tagText: {
    color: '#111111',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  saveBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderWidth: 1,
    borderColor: theme.surface3,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveBtnActive: {
    backgroundColor: 'rgba(255,107,91,0.28)',
    borderColor: ACCENT,
  },
  photoBottom: {
    position: 'absolute',
    bottom: 10,
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  priceOverlay: {
    flex: 1,
    marginRight: 8,
  },
  priceText: {
    color: '#FFFFFF',
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.5,
    textShadowColor: 'rgba(0,0,0,0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  propNameText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2,
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  matchScoreBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,107,91,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.4)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 20,
    flexShrink: 0,
  },
  matchScoreText: {
    color: '#ff8878',
    fontSize: 14,
    fontWeight: '700',
  },
  cardDetails: {
    padding: 12,
    paddingHorizontal: 14,
    paddingBottom: 14,
  },
  detailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  detailChips: {
    flexDirection: 'row',
    gap: 10,
    flexShrink: 1,
  },
  detailChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  detailChipText: {
    color: theme.textSecondary,
    fontSize: 14,
  },
  availBadge: {
    backgroundColor: 'rgba(46,204,113,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(46,204,113,0.25)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  availBadgeText: {
    color: '#2ecc71',
    fontSize: 14,
    fontWeight: '700',
  },
  locationRow2: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
  },
  areaInfoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: 'rgba(255,107,91,0.12)',
    borderRadius: 100,
    marginLeft: 'auto',
  },
  areaInfoPillText: {
    color: '#C62F28',
    fontSize: 14,
    fontWeight: '600',
  },
  locationText: {
    color: theme.textSecondary,
    fontSize: 14,
  },
  transitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingBottom: 6,
    gap: 4,
    flexWrap: 'wrap',
  },
  transitLineBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transitLineText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  transitExtraText: {
    fontSize: 14,
    color: theme.textSecondary,
    marginLeft: 2,
  },
  transitDistanceText: {
    fontSize: 14,
    color: theme.textSecondary,
    marginLeft: 6,
  },
  hostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.surface2,
    gap: 8,
  },
  hostAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    justifyContent: 'center',
    alignItems: 'center',
  },
  hostAvatarText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '700',
  },
  hostInfo: {
    flex: 1,
  },
  hostNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  hostName: {
    color: theme.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  verifiedHostBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(62,207,142,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(62,207,142,0.25)',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  verifiedHostText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#3ECF8E',
  },
  hostStatus: {
    color: theme.textSecondary,
    fontSize: 14,
    marginTop: 1,
  },
  respBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(46,204,113,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(46,204,113,0.25)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  respBadgeText: {
    color: '#2ecc71',
    fontSize: 14,
    fontWeight: '600',
  },
  premiumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255,215,0,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.12)',
  },
  premiumText: {
    color: 'rgba(255,215,0,0.6)',
    fontSize: 14,
    fontWeight: '500',
    flex: 1,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xxl,
  },
  emptyStateInline: {
    paddingVertical: Spacing.xxl * 2,
    alignItems: 'center',
  },
  forYouLoadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: Spacing.xxl * 3,
  },
  forYouLoadingText: {
    color: theme.textSecondary,
    fontSize: 14,
    marginTop: Spacing.lg,
  },
  forYouHeader: {
    marginBottom: Spacing.lg,
  },
  forYouHeaderGradient: {
    padding: Spacing.lg,
    borderRadius: 14,
    alignItems: 'center',
    gap: 6,
  },
  forYouHeaderTitle: {
    color: theme.text,
    fontSize: 18,
    fontWeight: '700',
  },
  forYouHeaderSubtitle: {
    color: theme.textSecondary,
    fontSize: 14,
    textAlign: 'center',
  },
  forYouLockedCard: {
    backgroundColor: theme.card,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.border,
    marginBottom: 16,
    height: 200,
  },
  forYouLockedOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(13,13,13,0.85)',
    gap: 8,
    padding: Spacing.lg,
  },
  forYouLockedTitle: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '700',
  },
  forYouLockedSubtitle: {
    color: theme.textSecondary,
    fontSize: 14,
    textAlign: 'center',
  },
  forYouUpgradeButton: {
    backgroundColor: palette.amber,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 4,
  },
  forYouUpgradeText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '700',
  },
  featuredSection: {
    marginBottom: Spacing.lg,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    borderRadius: BorderRadius.full,
  },
  fmContainer: {
    flex: 1,
    backgroundColor: theme.background,
  },
  fmHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 10,
  },
  fmClearText: {
    fontSize: 15,
    fontWeight: '600',
    color: palette.coral,
  },
  fmScroll: {
    flex: 1,
    paddingHorizontal: 20,
  },
  fmSectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.text,
    marginTop: 24,
    marginBottom: 14,
    letterSpacing: -0.3,
  },
  fmTypeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  fmTypeCard: {
    width: '47%' as any,
    backgroundColor: theme.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
    borderColor: theme.surface2,
    gap: 10,
    position: 'relative' as const,
  },
  fmTypeCardActive: {
    borderColor: palette.coral,
    backgroundColor: 'rgba(255,107,91,0.1)',
  },
  fmTypeIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: theme.borderSubtle,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  fmTypeIconActive: {
    backgroundColor: palette.coral,
  },
  fmTypeLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textSecondary,
  },
  fmTypeLabelActive: {
    color: theme.text,
    fontWeight: '700',
  },
  fmTypeCheck: {
    position: 'absolute' as const,
    top: 10,
    right: 10,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: palette.coral,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  fmBudgetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  fmBudgetBox: {
    flex: 1,
    backgroundColor: theme.card,
    borderRadius: 12,
    padding: 14,
  },
  fmBudgetLabel: {
    fontSize: 14,
    color: theme.textSecondary,
    fontWeight: '500',
    marginBottom: 4,
  },
  fmBudgetValue: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
  },
  fmBudgetDash: {
    fontSize: 16,
    color: theme.textSecondary,
  },
  fmRoomsRow: {
    flexDirection: 'row',
    gap: 20,
  },
  fmRoomCol: {
    flex: 1,
  },
  fmRoomLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
    marginBottom: 10,
  },
  fmCounterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  fmCounterBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.card,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
  fmCounterValue: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.text,
    minWidth: 36,
    textAlign: 'center' as const,
  },
  fmAmenitiesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  fmAmenityCategory: {
    marginBottom: 8,
  },
  fmCategoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  fmCategoryHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  fmCategoryLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  fmCategoryBadge: {
    backgroundColor: palette.coral,
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  fmCategoryBadgeText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '700',
  },
  fmAmenityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  fmAmenityChipActive: {
    backgroundColor: palette.coral,
    borderColor: palette.coral,
  },
  fmAmenityText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
  },
  fmAmenityTextActive: {
    color: '#FFFFFF',
  },
  fmLockedSection: {
    marginTop: 8,
    padding: 16,
    backgroundColor: 'rgba(255,176,0,0.06)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,176,0,0.15)',
  },
  fmLockedRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginBottom: 4,
  },
  fmLockedDesc: {
    fontSize: 14,
    color: theme.textSecondary,
    marginTop: 2,
  },
  fmFooter: {
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  fmApplyBtn: {
    backgroundColor: palette.coral,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center' as const,
  },
  fmApplyText: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.text,
  },
  upgradeOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  upgradeModal: {
    width: '100%',
    maxWidth: 400,
    borderRadius: BorderRadius.large,
    padding: Spacing.xxl,
    alignItems: 'center',
  },
  upgradeIconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  upgradeFeatures: {
    width: '100%',
    marginTop: Spacing.xl,
    gap: Spacing.md,
  },
  upgradeFeature: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  upgradeButton: {
    width: '100%',
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.full,
    alignItems: 'center',
    marginTop: Spacing.xl,
  },
  pdOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  pdSheet: {
    height: '93%',
    backgroundColor: theme.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  pdPhotoContainer: {
    height: 260,
    position: 'relative',
  },
  pdPhoto: {
    width: Dimensions.get('window').width,
    height: 260,
  },
  pdPhotoGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 160,
    justifyContent: 'flex-end',
    paddingHorizontal: 18,
    paddingBottom: 14,
  },
  pdPhotoInfo: {
    gap: 3,
  },
  pdPrice: {
    fontSize: 26,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },
  pdFeaturedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,215,0,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.4)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  pdFeaturedText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFD700',
    letterSpacing: 0.5,
  },
  pdTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pdLocation: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.88)',
    fontWeight: '500',
  },
  pdDots: {
    position: 'absolute',
    bottom: 10,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 5,
  },
  pdDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: theme.surface3,
  },
  pdDotActive: {
    backgroundColor: '#fff',
    width: 14,
    borderRadius: 3,
  },
  pdTopButtons: {
    position: 'absolute',
    top: 14,
    right: 14,
    flexDirection: 'row',
    gap: 8,
  },
  pdFlagBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pdCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pdScrollContent: {
    paddingBottom: 20,
  },
  pdStatStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.surface1,
    borderBottomWidth: 1,
    borderBottomColor: theme.surface2,
    paddingVertical: 14,
  },
  pdStat: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
  },
  pdStatValue: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
  pdStatLabel: {
    fontSize: 14,
    color: theme.textSecondary,
    fontWeight: '500',
  },
  pdStatDivider: {
    width: 1,
    height: 28,
    backgroundColor: theme.surface2,
  },
  pdHostCard: {
    margin: 16,
    marginBottom: 8,
    backgroundColor: theme.surface1,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
    borderRadius: 18,
    padding: 14,
    gap: 10,
  },
  pdHostAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  pdHostAvatarFallback: {
    backgroundColor: theme.surface2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pdHostLabel: {
    fontSize: 14,
    color: theme.textSecondary,
    fontWeight: '500',
    marginBottom: 1,
  },
  pdHostName: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
  pdHostMeta: {
    fontSize: 14,
    color: theme.textSecondary,
    marginTop: 1,
  },
  pdAgentDetails: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.surface2,
    gap: 8,
  },
  pdAgentDetailRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  pdAgentDetailLabel: {
    fontSize: 14,
    color: theme.textSecondary,
    width: 72,
  },
  pdAgentDetailValue: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: theme.text,
    flex: 1,
  },
  pdAgentVerifiedPill: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#15803D',
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
  pdAgentBioSection: {
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: theme.surface1,
  },
  pdAgentBioLabel: {
    fontSize: 14,
    color: theme.textSecondary,
    fontWeight: '500' as const,
    marginBottom: 4,
  },
  pdAgentBioText: {
    fontSize: 14,
    color: theme.textMuted,
    lineHeight: 19,
  },
  pdHostBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  pdHostBadgeText: {
    fontSize: 14,
    fontWeight: '700',
  },
  pdMatchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,107,91,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.2)',
    borderRadius: 20,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  pdMatchPillText: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.coral,
    flex: 1,
  },
  pdChipRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  pdVerifiedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(34,197,94,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.2)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  pdVerifiedChipText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#22C55E',
  },
  pdResponseChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.borderFaint,
    borderWidth: 1,
    borderColor: theme.surface2,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  pdResponseChipText: {
    fontSize: 14,
    fontWeight: '500',
    color: theme.textFaint,
  },
  pdNeighborhoodBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginHorizontal: 16,
    marginTop: 8,
    backgroundColor: 'rgba(255,107,91,0.08)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.2)',
  },
  pdNeighborhoodBtnTitle: {
    color: theme.text,
    fontWeight: '700',
    fontSize: 14,
  },
  pdNeighborhoodBtnSub: {
    color: theme.textFaint,
    fontSize: 14,
    marginTop: 2,
  },
  pdSection: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: theme.borderFaint,
  },
  pdSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.textSecondary,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  pdTransitSection: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: theme.border,
  },
  pdTransitHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  pdTransitTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
  pdTransitStopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 10,
  },
  pdTransitStopIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdTransitStopInfo: {
    flex: 1,
    gap: 4,
  },
  pdTransitStopName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ddd',
  },
  pdTransitLinesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  pdTransitLineBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdTransitLineText: {
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  pdTransitDistance: {
    fontSize: 14,
    color: theme.textSecondary,
    fontWeight: '600',
  },
  pdTransitManual: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.card,
  },
  pdTransitManualText: {
    flex: 1,
    fontSize: 14,
    color: theme.textSecondary,
    lineHeight: 18,
  },
  pdDescriptionText: {
    fontSize: 14,
    color: theme.textMuted,
    lineHeight: 22,
  },
  pdAvailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginHorizontal: 16,
    marginBottom: 4,
    backgroundColor: 'rgba(34,197,94,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.15)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pdAvailText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#22C55E',
  },
  pdWalkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  pdWalkLock: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  pdWalkLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.text,
  },
  pdWalkSub: {
    fontSize: 14,
    color: theme.textSecondary,
    marginTop: 2,
  },
  pdAmenitiesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pdAmenityChip: {
    backgroundColor: 'rgba(255,107,91,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.25)',
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pdAmenityChipText: {
    fontSize: 14,
    fontWeight: '600',
    color: palette.coral,
  },
  pdRoommateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  pdRoommateAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  pdRoommateName: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.text,
  },
  pdUpgradeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255,215,0,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,215,0,0.2)',
  },
  pdUpgradeBannerText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: 'rgba(255,215,0,0.85)',
  },
  askPiFab: {
    position: 'absolute',
    right: 16,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    backgroundColor: '#FFB000', // Direction A: flat amber Pi badge
    borderWidth: 1,
    borderColor: '#111111',
    borderRadius: 4,
    elevation: 0,
  },
  askPiFabLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
  },
  pdActionBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: theme.surface2,
    backgroundColor: theme.background,
  },
  pdActionPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 16,
  },
  pdActionPrimaryText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.text,
  },
  pdSuperToggle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 4,
  },
  pdActionSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 15,
    paddingHorizontal: 18,
    borderRadius: 16,
    backgroundColor: 'rgba(255,107,91,0.1)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,107,91,0.3)',
  },
  pdActionSecondaryText: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.coral,
  },
  pdActionStatusBadge: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  pdActionStatusText: {
    fontSize: 15,
    fontWeight: '700',
  },
  groupDiscoveryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(255,107,91,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.35)',
    alignSelf: 'flex-start',
  },
  groupDiscoveryText: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: palette.coral,
    marginLeft: 4,
  },
  inquireTogetherBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.35)',
    backgroundColor: 'rgba(255,107,91,0.06)',
  },
  inquireTogetherText: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: palette.coral,
  },
  groupPickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  groupPickerSheet: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 20,
    padding: 20,
    paddingTop: 12,
  },
  groupPickerHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.surface3,
    alignSelf: 'center',
    marginBottom: 16,
  },
  groupPickerTitle: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 4,
  },
  groupPickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 8,
  },
  groupPickerItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
  },
  groupPickerIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupPickerCancel: {
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 8,
  },
  inquireModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end' as const,
  },
  inquireSheet: {
    backgroundColor: theme.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    paddingBottom: 40,
    paddingTop: 12,
  },
  inquireSheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.surface3,
    alignSelf: 'center' as const,
    marginBottom: 20,
  },
  inquireSheetTitle: {
    fontSize: 19,
    fontWeight: '800' as const,
    color: theme.text,
    textAlign: 'center' as const,
    marginBottom: 6,
  },
  inquireSheetDesc: {
    fontSize: 14,
    color: theme.textSecondary,
    textAlign: 'center' as const,
    lineHeight: 19,
    marginBottom: 16,
  },
  renterSnapshotCard: {
    backgroundColor: theme.borderFaint,
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
  },
  renterSnapshotRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
  },
  renterSnapshotItem: {
    flex: 1,
    alignItems: 'center' as const,
    gap: 3,
  },
  renterSnapshotDivider: {
    width: 1,
    height: 30,
    backgroundColor: theme.surface2,
  },
  renterSnapshotLabel: {
    color: theme.textSecondary,
    fontSize: 14,
  },
  renterSnapshotValue: {
    color: theme.text,
    fontWeight: '600' as const,
    fontSize: 14,
  },
  superInterestSheetBadge: {
    alignSelf: 'flex-start' as const,
    backgroundColor: 'rgba(255,215,0,0.15)',
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 8,
  },
  superInterestSheetBadgeText: {
    color: '#FFD700',
    fontSize: 14,
    fontWeight: '700' as const,
  },
  inquireNoteInput: {
    backgroundColor: theme.surface2,
    borderRadius: 10,
    padding: 12,
    color: theme.text,
    fontSize: 14,
    minHeight: 70,
    textAlignVertical: 'top' as const,
    marginBottom: 4,
  },
  charCount: {
    color: theme.textSecondary,
    fontSize: 14,
    textAlign: 'right' as const,
    marginBottom: 14,
  },
  inquireSendBtn: {
    borderRadius: 14,
    overflow: 'hidden' as const,
    marginTop: 4,
  },
  inquireSendBtnGrad: {
    height: 50,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: 14,
  },
  inquireSendBtnText: {
    fontSize: 15,
    fontWeight: '700' as const,
    color: theme.text,
  },
  inquireCancelBtn: {
    height: 44,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginTop: 4,
  },
  inquireCancelText: {
    fontSize: 14,
    fontWeight: '600' as const,
    color: theme.textSecondary,
  },
  matchBreakdownPill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 10,
    gap: 4,
  },
  statChipRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 6,
  },
  detailStatChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
    borderWidth: 1,
    gap: 4,
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,215,0,0.15)',
    borderColor: 'rgba(255,215,0,0.3)',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  ratingBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFD700',
  },
  ratingBadgeCount: {
    fontSize: 14,
    color: 'rgba(255,215,0,0.7)',
  },
  pdReviewsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  pdReviewsSummaryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pdReviewsAvg: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFD700',
  },
  pdReviewsCount: {
    fontSize: 14,
    color: theme.textSecondary,
  },
  pdReviewsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.borderFaint,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.surface2,
    padding: 14,
  },
  pdReviewsBtnText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: theme.textSecondary,
  },
  pdReviewsLocked: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: theme.surface3,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
  },
  pdReviewsLockedText: {
    flex: 1,
    fontSize: 14,
    color: theme.textSecondary,
    lineHeight: 18,
  },
  pdNearbyCard: {
    width: 160,
    backgroundColor: theme.surface1,
    borderRadius: 12,
    overflow: 'hidden' as const,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  pdNearbyPhoto: {
    width: 160,
    height: 100,
  },
  pdNearbyInfo: {
    padding: 10,
  },
  pdNearbyPrice: {
    color: palette.coral,
    fontSize: 14,
    fontWeight: '700',
  },
  pdNearbyTitle: {
    color: theme.text,
    fontSize: 14,
    marginTop: 2,
  },
  pdNearbySub: {
    color: theme.textSecondary,
    fontSize: 14,
    marginTop: 2,
  },
  pdQuickActions: {
    flexDirection: 'row' as const,
    gap: 10,
    marginTop: 16,
  },
  pdQuickActionBtn: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255,107,91,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,91,0.15)',
  },
  pdQuickActionText: {
    color: palette.coral,
    fontSize: 14,
    fontWeight: '600',
  },
});

const createWebStyles = (theme: any) => StyleSheet.create({
  listPane: {
    flex: 1,
    maxWidth: '50%' as any,
    borderRightWidth: 1,
    borderRightColor: theme.surface2,
  },
  mapPane: {
    flex: 1,
    ...(Platform.OS === 'web' ? { position: 'sticky' as any, top: 0 } : {}),
  },
  listPaneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.surface2,
  },
  listPaneCount: {
    color: theme.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  columnWrapper: {
    gap: 12,
    paddingHorizontal: 12,
  },
  gridItem: {
    flex: 1,
    maxWidth: '50%' as any,
  },
});

// Apartment Detail D3 tap-through (Dec 27 2026), matching the locked A1 Clean Marketplace card, on native iOS + Android.
// Android: elevation lives on the outer *Shadow wrapper (no overflow hidden); clipping lives on the inner view.
const aptD3Styles = StyleSheet.create({
  topBar: { borderBottomWidth: 1, zIndex: 20 },
  topBarRow: { height: 48, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8 },
  topTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  menu: {
    position: 'absolute', right: 8, zIndex: 40, minWidth: 210, borderRadius: 12, borderWidth: 1, paddingVertical: 4,
    ...Platform.select({
      android: { elevation: 6 },
      ios: { shadowColor: '#111111', shadowOpacity: 0.14, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
      default: {},
    }),
  },
  menuItem: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  menuText: { fontSize: 14, fontWeight: '600' },
  heroShadow: {
    borderRadius: 16,
    ...Platform.select({
      android: { elevation: 2 },
      ios: { shadowColor: '#111111', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
      default: {},
    }),
  },
  heroClip: { borderRadius: 16, overflow: 'hidden', borderWidth: 1 },
  heroTopLeft: { position: 'absolute', top: 12, left: 12, maxWidth: '60%' },
  featuredPill: { minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, borderRadius: 999, backgroundColor: '#FFB000' },
  featuredPillText: { color: '#111111', fontSize: 14, fontWeight: '800', letterSpacing: 0.4 },
  arrow: { position: 'absolute', top: '50%', marginTop: -22, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center' },
  dots: { position: 'absolute', bottom: 14, left: 0, right: 0, flexDirection: 'row', gap: 6, justifyContent: 'center' },
  counter: { position: 'absolute', bottom: 10, right: 10, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(17,17,17,0.78)' },
  counterText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  gridBtn: { position: 'absolute', bottom: 10, left: 10, minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(17,17,17,0.78)' },
  gridBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  legacyHiddenControls: { position: 'absolute', width: 0, height: 0, opacity: 0, overflow: 'hidden' },
  cardShadow: {
    borderRadius: 16,
    ...Platform.select({
      android: { elevation: 2 },
      ios: { shadowColor: '#111111', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
      default: {},
    }),
  },
  card: { borderRadius: 16, borderWidth: 1, padding: 16 },
  cardTitle: { fontSize: 17, fontWeight: '800', marginBottom: 10 },
  priceRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  price: { fontSize: 26, fontWeight: '800' },
  priceHood: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  perPersonPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  perPersonText: { fontSize: 14, fontWeight: '700' },
  title: { fontSize: 19, fontWeight: '800', marginTop: 8 },
  specs: { fontSize: 14, fontWeight: '600', marginTop: 6 },
  locRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  locText: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  aboutInline: { marginTop: 14, paddingTop: 14, borderTopWidth: 1 },
  piCard: { padding: 0, overflow: 'hidden', borderColor: 'rgba(255,176,0,0.45)' },
  piHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, flexWrap: 'wrap' },
  piTitle: { flex: 1, fontSize: 17, fontWeight: '800' },
  piAttrib: { fontSize: 14, fontWeight: '600' },
  piBody: { padding: 16 },
  footerRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1 },
  footerText: { flex: 1, fontSize: 14, fontWeight: '600' },
  dock: {
    borderTopWidth: 1,
    gap: 8,
    ...Platform.select({ android: { elevation: 8 }, default: {} }),
  },
  dockBtn: {
    flex: 1, minHeight: 50, borderRadius: 14, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8,
  },
  dockBtnText: { fontSize: 15, fontWeight: '700' },
});
