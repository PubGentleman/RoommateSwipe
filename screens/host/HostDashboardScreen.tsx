import { WAVE2_D3 } from '../../theme/wave2D3';
import { monthlyPriceLabel } from '../../utils/planPrice';
import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { View, StyleSheet, Pressable, Text, ScrollView, Modal, Linking, ActivityIndicator, Platform } from 'react-native';
import WebHostDashboardScreen from '../web/WebHostDashboardScreen';
import Animated, { useSharedValue, useAnimatedScrollHandler, useAnimatedStyle, interpolate, Extrapolation } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../contexts/AuthContext';
import { BETA_MODE } from '../../constants/betaConfig';
import { getHostPlanSummaryText } from '../../utils/hostPlanSummary';
import { useConfirm } from '../../contexts/ConfirmContext';
import { StorageService } from '../../utils/storage';
import { Property, InterestCard, Message, Conversation, HostSubscriptionData } from '../../types/models';
import { useNotificationContext } from '../../contexts/NotificationContext';
import { useHostBadge } from '../../hooks/useHostBadge';
import { HostBadge } from '../../components/HostBadge';
import { BadgeProgressCard } from '../../components/BadgeProgressCard';
import { getMyListings, mapListingToProperty, getAgentStats, getCompanyAgents, reassignListingAgent, getCompanyListingsWithAgents, getAgentDetailData, reassignConversation, AgentConversationSummary, AgentBookingSummary } from '../../services/listingService';
import { getAgentGroups, getShortlistedRenterIds } from '../../services/agentMatchmakerService';
import { getReceivedInterestCards, acceptInterestCard, rejectInterestCard } from '../../services/discoverService';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { RhomeLogo } from '../../components/RhomeLogo';
import { AppHeader, HeaderIconButton } from '../../components/AppHeader';
import HostPlanUsageCard from '../../components/HostPlanUsageCard';
import { useFeedBadge } from '../../contexts/FeedBadgeContext';
import { updateGroup, acceptInquiry, declineInquiry } from '../../services/groupService';
import { RhomeAISheet } from '../../components/RhomeAISheet';
import { AIFloatingButton } from '../../components/AIFloatingButton';
import { HostPlanBadge } from '../../components/HostPlanBadge';
import { isFreePlan } from '../../utils/hostPricing';
import { getAgentPlanLimits, type AgentPlan } from '../../constants/planLimits';
import { resolveEffectiveAgentPlan } from '../../utils/planResolver';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ReviewPromptBanner } from '../../components/ReviewPromptBanner';
import { RenterReviewsScreen } from '../shared/RenterReviewsScreen';
import type { ReviewPrompt } from '../../services/reviewPromptService';
import CoachMarkOverlay from '../../components/CoachMark';
import { useTourSetup } from '../../hooks/useTourSetup';
import { TOUR_CONTENT } from '../../constants/tourSteps';
import { getAgentResponseAlerts } from '../../services/responseTrackingService';
import { getHostCompletionPercentage } from '../../utils/profileReminderUtils';
import HostOnboardingChecklist from '../../components/HostOnboardingChecklist';
import { getHostChecklist, HostChecklistStatus } from '../../utils/hostOnboardingChecklist';
import { HostReviewsScreen } from '../shared/HostReviewsScreen';
import { getHostReviewSummary } from '../../services/reviewService';
import { getMonthlyUsageCount, getHostPiMonthlyLimit } from '../../services/piMatchingService';
import { getAvailableGroups } from '../../services/piAutoMatchService';
import { useTheme } from '@/hooks/useTheme';
import { notifyMatchAccepted } from '../../services/notificationService';
import { displayNameOf } from '../../utils/displayName';
import { fetchDirectUnreadCounts, sumCounts } from '../../services/renterEliteService';
import { palette } from '../../constants/tokens';
const ACCENT = palette.coral;

const GREEN = '#166534';
const GOLD = '#7A4B00';
const AMBER_PI = '#7A4B00';
const UPGRADE_BANNER_KEY = 'hostFreeBannerDismissedAt';

const AVATAR_GRADIENTS: [string, string][] = [['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6']];

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  if (hour < 21) return 'Good evening';
  return 'Good night';
}

function getAvatarGradient(name: string): [string, string] {
  const hash = name.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

function formatTimeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

function formatBudget(range?: string): string {
  if (!range) return '';
  const match = range.match(/\d[\d,]*/);
  if (!match) return range;
  const num = parseInt(match[0].replace(',', ''), 10);
  if (num >= 1000) return `$${(num / 1000).toFixed(num % 1000 === 0 ? 0 : 1)}k budget`;
  return `$${num} budget`;
}

export const HostDashboardScreen = () => {
  if (Platform.OS === 'web') return <WebHostDashboardScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user, getHostPlan, canAddListing, canRespondToInquiry, useInquiryResponse } = useAuth();
  const { confirm, alert: showAlert } = useConfirm();
  const { refreshUnreadCount } = useNotificationContext();
  const hostPlan = getHostPlan();
  const isAgent = user?.hostType === 'agent';
  const isCompany = user?.hostType === 'company';
  const { badge: hostBadge } = useHostBadge(user?.id);
  const VALID_AGENT_PLANS = ['pay_per_use', 'agent_starter', 'agent_pro', 'agent_business', 'starter', 'pro', 'business'] as const;
  const rawResolvedPlan = isAgent ? resolveEffectiveAgentPlan(user) : '';
  const agentPlan = isAgent
    ? (VALID_AGENT_PLANS.includes(rawResolvedPlan as any) ? (rawResolvedPlan as AgentPlan) : 'pay_per_use')
    : null;
  const agentLimits = agentPlan ? getAgentPlanLimits(agentPlan) : null;
  const canUseAI = isAgent ? (agentLimits?.hasAIChat ?? false) : true;
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { unreadFeedCount } = useFeedBadge();
  const [listings, setListings] = useState<Property[]>([]);
  const [listingsLoading, setListingsLoading] = useState(true);
  const [inquiries, setInquiries] = useState<InterestCard[]>([]);
  const [messageCount, setMessageCount] = useState(0);
  const [showAISheet, setShowAISheet] = useState(false);
  const [hostSub, setHostSub] = useState<HostSubscriptionData | null>(null);
  const [showUpgradeBanner, setShowUpgradeBanner] = useState(false);
  const [completionBannerDismissed, setCompletionBannerDismissed] = useState(false);
  const hasRoomListings = listings.some(l => l.hostLivesIn === true);
  const hostCompletion = user ? getHostCompletionPercentage(user, hasRoomListings) : 100;
  const dashboardTour = useTourSetup('hostDashboard', TOUR_CONTENT.hostDashboard);
  const [agentStats, setAgentStats] = useState<{ agentId: string; agentName: string; activeListings: number; pendingBookings: number; confirmedBookings: number }[]>([]);
  const [agentStatsLoading, setAgentStatsLoading] = useState(false);
  const [expandedAgentId, setExpandedAgentId] = useState<string | null>(null);
  const [teamFilter, setTeamFilter] = useState<'all' | 'active' | 'pending' | 'confirmed'>('all');
  const [showReassignModal, setShowReassignModal] = useState(false);
  const [reassignListingId, setReassignListingId] = useState<string | null>(null);
  const [companyAgents, setCompanyAgents] = useState<{ id: string; full_name: string }[]>([]);
  const [unassignedListings, setUnassignedListings] = useState<Property[]>([]);
  const [responseAlerts, setResponseAlerts] = useState<{ agentId: string; agentName: string; conversationId: string; renterName: string; status: string; hoursSinceMessage: number; listingTitle?: string; listingId?: string }[]>([]);
  const [agentDetailMap, setAgentDetailMap] = useState<Map<string, { conversations: AgentConversationSummary[]; bookings: AgentBookingSummary[]; loading: boolean }>>(new Map());
  const [reassignConvId, setReassignConvId] = useState<string | null>(null);
  const [reassignConvListingId, setReassignConvListingId] = useState<string | null>(null);
  const [piMatchCount, setPiMatchCount] = useState(0);
  const [piUsedThisMonth, setPiUsedThisMonth] = useState(0);
  const [piMonthlyLimit, setPiMonthlyLimit] = useState(0);
  const [piTopPicks, setPiTopPicks] = useState<{ name: string; reason: string; strength: string }[]>([]);
  const [piAvailableGroups, setPiAvailableGroups] = useState(0);
  const [agentPlacementCount, setAgentPlacementCount] = useState(0);
  const [agentGroupCount, setAgentGroupCount] = useState(0);
  const [agentShortlistCount, setAgentShortlistCount] = useState(0);
  const [agentCancellationRate, setAgentCancellationRate] = useState(0);
  const [reviewCount, setReviewCount] = useState(0);
  const [avgRating, setAvgRating] = useState(0);
  const [hostReviewCount, setHostReviewCount] = useState(0);
  const [hostAvgRating, setHostAvgRating] = useState(0);
  const [teamMemberCount, setTeamMemberCount] = useState(0);
  const [showHostReviews, setShowHostReviews] = useState(false);
  const [renterReviewTarget, setRenterReviewTarget] = useState<{ id: string; name: string } | null>(null);
  const [checklistStatus, setChecklistStatus] = useState<HostChecklistStatus | null>(null);

  const DASH_COLLAPSE_H = 50;
  const dashScrollY = useSharedValue(0);
  const dashScrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => { dashScrollY.value = event.contentOffset.y; },
  });
  const dashCollapsibleStyle = useAnimatedStyle(() => {
    const translateY = interpolate(dashScrollY.value, [0, DASH_COLLAPSE_H], [0, -DASH_COLLAPSE_H], Extrapolation.CLAMP);
    const opacity = interpolate(dashScrollY.value, [0, DASH_COLLAPSE_H * 0.6], [1, 0], Extrapolation.CLAMP);
    const maxH = interpolate(dashScrollY.value, [0, DASH_COLLAPSE_H], [DASH_COLLAPSE_H, 0], Extrapolation.CLAMP);
    return { transform: [{ translateY }], opacity, maxHeight: maxH, overflow: 'hidden' as const };
  });
  const AnimatedScrollView = Animated.ScrollView;

  const agentPlanBase = agentPlan ? agentPlan.replace(/^(agent_|company_)/, '') : '';
  const isOnFreeTier = isAgent
    ? (!agentPlan || agentPlan === 'pay_per_use' || agentPlan === 'free' || agentPlanBase === 'pay_per_use' || agentPlanBase === 'free')
    : isCompany
    ? (!hostSub?.plan || isFreePlan(hostSub.plan.replace(/^company_/, '') as any))
    : (hostSub && isFreePlan(hostSub.plan));
  useEffect(() => {
    if (isOnFreeTier && !BETA_MODE) {
      AsyncStorage.getItem(UPGRADE_BANNER_KEY).then(val => {
        if (!val) { setShowUpgradeBanner(true); return; }
        const dismissed = parseInt(val, 10);
        if (Date.now() - dismissed > 24 * 60 * 60 * 1000) setShowUpgradeBanner(true);
        else setShowUpgradeBanner(false);
      });
    } else {
      setShowUpgradeBanner(false);
    }
  }, [hostSub, isOnFreeTier]);

  const dismissUpgradeBanner = () => {
    AsyncStorage.setItem(UPGRADE_BANNER_KEY, Date.now().toString());
    setShowUpgradeBanner(false);
  };

  const loadData = useCallback(async () => {
    if (!user) {
      setListingsLoading(false);
      return;
    }

    let freshListings: Property[] = [];
    try {
      const supaListings = await getMyListings(user.id);
      if (supaListings && supaListings.length > 0) {
        freshListings = supaListings.map((l: any) => mapListingToProperty(l, user.name));
        setListings(freshListings);
      } else {
        // CTO-60: never fall back to other hosts' listings; 0 means 0 (listing-first).
        const allProperties = await StorageService.getProperties();
        freshListings = allProperties.filter(p => p.hostId === user.id || p.hostProfileId === user.id);
        setListings(freshListings);
      }
    } catch {
      const allProperties = await StorageService.getProperties();
      freshListings = allProperties.filter(p => p.hostId === user.id || p.hostProfileId === user.id);
      setListings(freshListings);
    } finally {
      setListingsLoading(false);
    }

    // CTO-60 listing-first: an individual host with no listings goes straight to "Post your first listing" once (per account).
    // Hosts with 0 live listings are not shown to renters and the server blocks their cold messages (draft 181).
    if (freshListings.length === 0 && (!user.hostType || user.hostType === 'individual')) {
      const key = '@rhome/listing_first_shown:' + user.id;
      try {
        if (!(await AsyncStorage.getItem(key))) {
          await AsyncStorage.setItem(key, '1');
          navigation.navigate('CreateEditListing');
        }
      } catch { /* the dashboard card below still offers it */ }
    }

    let unreadMessages = 0;
    try {
      // Phone check Dec 7 2026: messages has no group_id, so this count always failed. Count unread direct messages in
      // the host's own conversations (matches) instead.
      const { data: myMatches } = await supabase
        .from('matches')
        .select('id')
        .or(`user_id_1.eq.${user.id},user_id_2.eq.${user.id}`);
      const matchIds = (myMatches || []).map((m: any) => m.id);

      if (matchIds.length > 0) {
        // Same count as before; also honours readers' positions when a renter's read receipt is held back (draft 02).
        unreadMessages = sumCounts(await fetchDirectUnreadCounts(user.id, matchIds));
      }
    } catch {
      const allConvos = await StorageService.getConversations();
      unreadMessages = allConvos.reduce((sum, c) => sum + (c.unread || 0), 0);
    }
    setMessageCount(unreadMessages);

    try {
      const supaCards = await getReceivedInterestCards(user.id);
      const mapped: InterestCard[] = (supaCards || []).map((c: any) => ({
        id: c.id,
        renterId: c.sender?.id || c.sender_id,
        renterName: displayNameOf(c.sender, 'Unknown'),
        renterPhoto: c.sender?.avatar_url,
        hostId: c.recipient_id || user.id,
        propertyId: c.listing_id || '',
        propertyTitle: c.listing_title || '',
        status: c.status || 'pending',
        isSuperInterest: c.action === 'super_interest',
        compatibilityScore: c.compatibility_score || 0,
        budgetRange: c.budget_range || '',
        moveInDate: c.move_in_date || '',
        lifestyleTags: c.lifestyle_tags || [],
        personalNote: c.personal_note || '',
        createdAt: c.created_at || new Date().toISOString(),
        respondedAt: c.responded_at,
        groupId: c.group_id || null,
      }));
      setInquiries(mapped);
    } catch {
      const interestCards = await StorageService.getInterestCardsForHost(user.id);
      setInquiries(interestCards);
    }

    const sub = await StorageService.getHostSubscription(user.id);
    setHostSub(sub);

    try {
      const rawPlan = sub?.plan || 'free';
      const hostType = user.hostType;
      const limit = getHostPiMonthlyLimit(rawPlan, hostType);
      setPiMonthlyLimit(limit);
      const used = await getMonthlyUsageCount(user.id);
      setPiUsedThisMonth(used);

      const { data: piRecs } = await supabase
        .from('pi_host_recommendations')
        .select('recommendations')
        .eq('host_id', user.id);
      let total = 0;
      const topPicks: { name: string; reason: string; strength: string }[] = [];
      (piRecs || []).forEach((r: any) => {
        const recs = r.recommendations;
        if (Array.isArray(recs)) {
          total += recs.length;
          recs.forEach((rec: any) => {
            if (topPicks.length < 3 && rec.target_name) {
              topPicks.push({
                name: rec.target_name || 'Renter',
                reason: rec.reason || 'Strong match for your listing',
                strength: rec.match_strength || 'good',
              });
            }
          });
        }
      });
      setPiMatchCount(total);
      setPiTopPicks(topPicks);

      try {
        const available = await getAvailableGroups(user.city ? { city: user.city } : undefined);
        setPiAvailableGroups(available.length);
      } catch (e) { console.warn('[HostDashboard] Failed to load available groups:', e); }
    } catch (e) { console.warn('[HostDashboard] Failed to load Pi matchmaker data:', e); }

    if (user.hostType === 'company') {
      setAgentStatsLoading(true);
      try {
        const stats = await getAgentStats(user.id);
        setAgentStats(stats);
        const agents = await getCompanyAgents(user.id);
        setCompanyAgents(agents);
        const listingsToCheck = freshListings.length > 0 ? freshListings : listings;
        const noAgent = listingsToCheck.filter(l => !l.assigned_agent_id && l.available);
        setUnassignedListings(noAgent);
        const alerts = await getAgentResponseAlerts(user.id);
        setResponseAlerts(alerts);
      } catch (e) { console.warn('[HostDashboard] Failed to load company data:', e); } finally {
        setAgentStatsLoading(false);
      }
    }

    if (isSupabaseConfigured && user.id) {
      try {
        const { count: placementCount } = await supabase
          .from('agent_group_completions') // was agent_placements (migration 0960)
          .select('id', { count: 'exact', head: true })
          .eq('agent_id', user.id);
        setAgentPlacementCount(placementCount || 0);

        const cancelledCount = 0; // completions table has no cancelled state
        const totalPlacements = (placementCount || 0) + (cancelledCount || 0);
        setAgentCancellationRate(totalPlacements > 0 ? (cancelledCount || 0) / totalPlacements : 0);
      } catch (e) { console.warn('[HostDashboard] Failed to load placement data:', e); setAgentPlacementCount(0); setAgentCancellationRate(0); }

      if (user.hostType === 'agent') {
        try {
          const [groupsRes, shortIds] = await Promise.all([
            getAgentGroups(user.id),
            getShortlistedRenterIds(user.id),
          ]);
          setAgentGroupCount(groupsRes?.groups?.length || 0);
          setAgentShortlistCount(shortIds?.length || 0);
        } catch (e) {
          console.warn('[HostDashboard] Failed to load agent groups/shortlist:', e);
          setAgentGroupCount(0);
          setAgentShortlistCount(0);
        }
      }

      try {
        const listingIds = freshListings.length > 0
          ? freshListings.map(l => l.id)
          : listings.map(l => l.id);
        if (listingIds.length > 0) {
          const { data: reviewData } = await supabase
            .from('property_reviews') // Phone check Dec 7 2026: there is no `reviews` table.
            .select('rating')
            .in('listing_id', listingIds);
          if (reviewData && reviewData.length > 0) {
            setReviewCount(reviewData.length);
            const avg = reviewData.reduce((sum: number, r: any) => sum + (r.rating || 0), 0) / reviewData.length;
            setAvgRating(Math.round(avg * 10) / 10);
          } else {
            setReviewCount(0);
            setAvgRating(0);
          }
        } else {
          setReviewCount(0);
          setAvgRating(0);
        }
      } catch { setReviewCount(0); setAvgRating(0); }

      try {
        const hostSummary = await getHostReviewSummary(user.id);
        setHostReviewCount(hostSummary.reviewCount);
        setHostAvgRating(hostSummary.averageRating ? Math.round(hostSummary.averageRating * 10) / 10 : 0);
      } catch { setHostReviewCount(0); setHostAvgRating(0); }

      if (user.hostType === 'company') {
        try {
          const { count: tmCount } = await supabase
            .from('team_members')
            .select('id', { count: 'exact', head: true })
            .eq('company_id', user.id)
            .eq('status', 'active');
          setTeamMemberCount(tmCount || 0);
        } catch { setTeamMemberCount(0); }
      }
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  // The first coach mark is "Create Your First Listing"; never auto-open it over a host who already
  // has a listing (it blocked Host Dashboard on iOS and Android in the Dec 28 audit).
  const hostHasListing = listings.length > 0;
  useEffect(() => {
    if (hostHasListing && dashboardTour.showTour) {
      dashboardTour.completeTour();
    }
  }, [hostHasListing, dashboardTour.showTour]);

  useEffect(() => {
    if (user) {
      getHostChecklist(user, listings).then(setChecklistStatus);
    }
  }, [user, listings]);

  const activeCount = listings.filter(p => p.available && !p.rentedDate).length;
  const rentedCount = listings.filter(p => !!p.rentedDate).length;
  const pendingInquiries = inquiries.filter(c => c.status === 'pending').length;
  const recentPendingInquiries = useMemo(() =>
    [...inquiries]
      .filter(c => c.status === 'pending')
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 3),
    [inquiries]
  );

  const navigateToTab = (tabName: string) => {
    if (tabName === 'Listings') {
      if (isAgent || isCompany) {
        navigation.navigate('MyListings');
      } else {
        const parent = navigation.getParent();
        if (parent) parent.navigate('Listings');
      }
      return;
    }
    if (tabName === 'Team' && isCompany) {
      const parent = navigation.getParent();
      if (parent) parent.navigate('Profile', { screen: 'TeamManagement' });
      return;
    }
    const parent = navigation.getParent();
    if (parent) parent.navigate(tabName);
  };

  const handleAcceptInterest = async (card: InterestCard) => {
    if (!user) return;

    const responseCheck = await canRespondToInquiry();
    if (!responseCheck.allowed) {
      await showAlert({
        title: 'Response Limit Reached',
        message: responseCheck.reason || `You've used all ${responseCheck.limit} inquiry responses for this period. Upgrade your plan for more.`,
        variant: 'warning',
      });
      return;
    }
    await useInquiryResponse();

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const now = new Date();

    let supabaseMatchId: string | undefined;
    try {
      const result = await acceptInterestCard(user!.id, card.id, card.renterId);
      supabaseMatchId = result?.match?.id;
    } catch {
      await StorageService.updateInterestCard(card.id, {
        status: 'accepted',
        respondedAt: now.toISOString(),
      });
    }

    if (card.groupId) {
      try {
        await acceptInquiry(card.groupId); // respond_to_inquiry RPC
      } catch (e) { console.warn('[HostDashboard] Failed to update group on accept:', e); }
    }

    const conversationId = `conv-interest-${card.id}`;
    const acceptedMessage: Message = {
      id: `msg-accept-${Date.now()}`,
      senderId: 'system',
      text: `${user.name} accepted your interest! You can now message each other.`,
      content: `${user.name} accepted your interest! You can now message each other.`,
      timestamp: now,
      read: false,
    };
    const existingConvs = await StorageService.getConversations();
    const existingConv = existingConvs.find(c => c.id === conversationId);
    const priorMessages = existingConv?.messages || [];
    const conversation: Conversation = {
      id: conversationId,
      participant: { id: card.renterId, name: card.renterName, photo: card.renterPhoto, online: false },
      lastMessage: acceptedMessage.text || '',
      timestamp: now,
      unread: 0,
      messages: [...priorMessages, acceptedMessage],
      isInquiryThread: true,
      isSuperInterest: card.isSuperInterest || false,
      inquiryStatus: 'accepted',
      inquiryId: card.id,
      listingTitle: card.propertyTitle,
      hostId: user.id,
      hostName: user.name,
      propertyId: card.propertyId,
      matchId: supabaseMatchId,
    };
    await StorageService.addOrUpdateConversation(conversation);

    await StorageService.addNotification({
      id: `notif-${Date.now()}-accept-renter`,
      userId: card.renterId,
      type: 'interest_accepted',
      title: "It's a Match!",
      body: `${user.name} accepted your interest for ${card.propertyTitle}. You can now message each other`,
      isRead: false,
      createdAt: now,
      data: { interestCardId: card.id, conversationId, propertyId: card.propertyId, fromUserId: user.id, fromUserName: user.name, fromUserPhoto: user.profilePicture },
    });

    await notifyMatchAccepted(card.renterId, supabaseMatchId);

    await refreshUnreadCount();
    setInquiries(prev =>
      prev.map(c => c.id === card.id ? { ...c, status: 'accepted' as const, respondedAt: now.toISOString() } : c)
    );
  };

  const handlePassInterest = async (card: InterestCard) => {
    if (!user) return;

    const responseCheck = await canRespondToInquiry();
    if (!responseCheck.allowed) {
      await showAlert({
        title: 'Response Limit Reached',
        message: responseCheck.reason || `You've used all ${responseCheck.limit} inquiry responses for this period. Upgrade your plan for more.`,
        variant: 'warning',
      });
      return;
    }
    await useInquiryResponse();

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const now = new Date();

    try {
      await rejectInterestCard(user!.id, card.id);
    } catch {
      await StorageService.updateInterestCard(card.id, {
        status: 'passed',
        respondedAt: now.toISOString(),
      });
    }

    if (card.groupId) {
      try {
        await declineInquiry(card.groupId); // respond_to_inquiry RPC
      } catch (e) { console.warn('[HostDashboard] Failed to update group on decline:', e); }
      await StorageService.updateConversation(`inquiry-conv-${card.groupId}`, {
        inquiryStatus: 'declined',
        lastMessage: 'The host passed on this inquiry.',
      });
    }

    await StorageService.updateConversation(`conv-interest-${card.id}`, {
      inquiryStatus: 'declined',
      lastMessage: 'The host passed on this inquiry.',
    });

    await StorageService.addNotification({
      id: `notif-${Date.now()}-pass`,
      userId: card.renterId,
      type: 'interest_passed',
      title: 'Interest Update',
      body: `They passed this time for ${card.propertyTitle}`,
      isRead: false,
      createdAt: now,
      data: { interestCardId: card.id, propertyId: card.propertyId, fromUserId: user.id, fromUserName: user.name },
    });

    await refreshUnreadCount();
    setInquiries(prev =>
      prev.map(c => c.id === card.id ? { ...c, status: 'passed' as const, respondedAt: now.toISOString() } : c)
    );
  };

  const getStatArrowText = (label: string, value: number): { text: string; color: string } => {
    if (label === 'Active') {
      return value > 0
        ? { text: `${value} listed`, color: '#111111' }
        : { text: 'No active listings', color: '#4B5563' };
    }
    if (label === 'Inquiries') {
      return value > 0
        ? { text: 'Awaiting review', color: GOLD }
        : { text: 'All reviewed', color: '#4B5563' };
    }
    if (label === 'Rented') {
      return value > 0
        ? { text: `${value} rented`, color: GREEN }
        : { text: 'No rentals yet', color: '#4B5563' };
    }
    if (label === 'Move-ins') {
      return value > 0
        ? { text: `${value} recorded`, color: GREEN }
        : { text: 'No move-ins yet', color: '#4B5563' };
    }
    if (label === 'Messages') {
      return value > 0
        ? { text: `${value} unread`, color: '#C62F28' }
        : { text: 'All caught up', color: '#4B5563' };
    }
    return { text: '', color: '#4B5563' };
  };

  const statCards = [
    { icon: 'home' as const, value: activeCount, label: 'Active', color: '#111111', iconBg: '#F2F3F5', iconBorder: '#E4E6EB', onPress: () => navigateToTab('Listings') },
    { icon: 'heart' as const, value: pendingInquiries, label: 'Inquiries', color: '#C62F28', iconBg: '#FFE9E6', iconBorder: '#FFE9E6', onPress: () => navigation.navigate('Inquiries', { filter: 'pending' }) },
    isAgent
      ? { icon: 'award' as const, value: agentPlacementCount, label: 'Move-ins', color: GREEN, iconBg: 'rgba(46,204,113,0.12)', iconBorder: 'rgba(46,204,113,0.18)', onPress: () => navigateToTab('Listings') }
      : { icon: 'check' as const, value: rentedCount, label: 'Rented', color: GREEN, iconBg: 'rgba(46,204,113,0.12)', iconBorder: 'rgba(46,204,113,0.18)', onPress: () => navigateToTab('Listings') },
    { icon: 'message-square' as const, value: messageCount, label: 'Messages', color: theme.textFaint, iconBg: theme.borderSubtle, iconBorder: theme.surface2, onPress: () => navigateToTab('Messages') },
  ];

  return (
    <View style={[styles.container, { backgroundColor: WAVE2_D3.canvas }]}>
      <AppHeader
        title={isAgent ? 'Agent Dashboard' : isCompany ? 'Company Dashboard' : 'Host Dashboard'}
        hideSeparator
        rightActions={
          <>
            {canUseAI ? <AIFloatingButton onPress={() => setShowAISheet(true)} position="inline" /> : null}
            <HeaderIconButton
              icon="bell"
              onPress={() => navigation.navigate('ActivityFeed')}
              badge={unreadFeedCount > 0 || pendingInquiries > 0}
            />
            <HeaderIconButton
              icon="settings"
              onPress={() => navigateToTab('Profile')}
            />
          </>
        }
      />
      <Animated.View style={dashCollapsibleStyle}>
        <View style={{ paddingHorizontal: 20, paddingBottom: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={styles.greetingSub}>{getGreeting()}{user?.city ? ` \u00B7 ${user.city}` : ''}</Text>
            {hostSub ? <HostPlanBadge plan={hostSub.plan} isVerifiedAgent={hostSub.isVerifiedAgent} /> : null}
          </View>
          {(() => {
            if (!hostSub) return null;
            const summary = getHostPlanSummaryText({
              plan: hostSub.plan,
              isAgent,
              isCompany,
              activeCount,
              betaMode: BETA_MODE,
              isFreePlan,
              monthlyPriceLabel,
            });
            return summary ? <Text style={styles.planSummaryText}>{summary}</Text> : null;
          })()}
        </View>
      </Animated.View>

      <AnimatedScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
        onScroll={dashScrollHandler}
        scrollEventThrottle={16}
      >
        {/* Plan usage (Dec 14 2026): real claims, free boosts, active listings and reset date. */}
        <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 4 }}>
          <HostPlanUsageCard
            user={user}
            colors={{ card: theme.card, ink: theme.text, muted: theme.textMuted, line: theme.border, accent: palette.amber }}
            onOpen={(t) => navigation.navigate(t === 'claims' ? 'PiMatchedGroups' : t === 'analytics' ? 'Analytics' : 'BoostManagement')}
          />
        </View>
        {showUpgradeBanner && !BETA_MODE ? (
          <View style={styles.upgradeBanner}>
            <View style={styles.upgradeBannerContent}>
              <Feather name="zap" size={16} color={AMBER_PI} />
              <Text style={styles.upgradeBannerText}>
                {isAgent
                  ? "You're on Agent Free. Upgrade for AI tools, more listings, and priority support."
                  : isCompany
                    ? "You're on the Free plan. Upgrade to manage your portfolio and team more effectively."
                    : "You're on the Free plan. Upgrade to browse renter groups and fill your room faster."}
              </Text>
            </View>
            <View style={styles.upgradeBannerActions}>
              <Pressable style={styles.remindBtn} onPress={dismissUpgradeBanner}>
                <Text style={styles.remindBtnText}>Remind me later</Text>
              </Pressable>
              <Pressable
                style={styles.seePlansBtn}
                onPress={() => navigation.navigate('HostSubscription')}
              >
                <Text style={styles.seePlansBtnText}>See Plans</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {hostCompletion < 100 && !completionBannerDismissed ? (
          <Pressable
            style={styles.completionBanner}
            onPress={() => navigation.navigate('Profile', { screen: 'ProfileQuestionnaire' })}
          >
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={styles.completionBannerText}>
                Complete your profile — {hostCompletion}% done
              </Text>
              <View style={styles.completionBarTrack}>
                <LinearGradient
                  colors={[ACCENT, ACCENT]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.completionBarFill, { width: `${Math.max(hostCompletion, 5)}%` }]}
                />
              </View>
            </View>
            <Pressable
              style={styles.completionDismissBtn}
              hitSlop={8}
              onPress={(e) => {
                e.stopPropagation();
                setCompletionBannerDismissed(true);
              }}
            >
              <Feather name="x" size={14} color={theme.textFaint} />
            </Pressable>
          </Pressable>
        ) : null}

        {checklistStatus && !checklistStatus.dismissed && user ? (
          <HostOnboardingChecklist
            status={checklistStatus}
            userId={user.id}
            onAction={(screen, params, navigateVia) => {
              if (navigateVia === 'profile') {
                const parent = navigation.getParent();
                if (parent) parent.navigate('Profile', { screen, params });
                else navigation.navigate(screen, params);
              } else {
                navigation.navigate(screen, params);
              }
            }}
            onDismiss={() => setChecklistStatus(prev => prev ? { ...prev, dismissed: true } : null)}
          />
        ) : null}

        {listingsLoading ? (
          <View
            testID="host-dashboard-listings-loading"
            style={{
              backgroundColor: theme.card,
              borderRadius: 16,
              padding: 24,
              marginBottom: 20,
              marginHorizontal: 16,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1,
              borderColor: 'rgba(255,90,74,0.12)',
            }}
          >
            <ActivityIndicator color={palette.coral} />
          </View>
        ) : listings.length === 0 ? (
          <View style={{
            backgroundColor: theme.card,
            borderRadius: 16,
            padding: 24,
            marginBottom: 20,
            marginHorizontal: 16,
            borderWidth: 1,
            borderColor: 'rgba(255,90,74,0.2)',
          }}>
            <Text style={{ color: theme.text, fontSize: 20, fontWeight: '700', marginBottom: 8 }}>
              Welcome to Rhome!
            </Text>
            <Text style={{ color: theme.textFaint, fontSize: 14, marginBottom: 20, lineHeight: 20 }}>
              Post your first listing to start getting inquiries. Renters can't see you and you can't message renters first until you have a live listing.
            </Text>
            <Pressable
              onPress={() => navigation.navigate('CreateEditListing')}
              style={{
                backgroundColor: palette.coral,
                borderRadius: 12,
                paddingVertical: 14,
                alignItems: 'center',
              }}
            >
              <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600' }}>
                Create Your First Listing
              </Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.roleRow}>
          <View style={styles.hostBadge}>
            <Feather name={isAgent ? 'briefcase' : isCompany ? 'grid' : 'home'} size={12} color={ACCENT} />
            <Text style={styles.hostBadgeText}>{isAgent ? 'Agent Mode' : isCompany ? 'Company Mode' : 'Host Mode'}</Text>
          </View>
          <Pressable style={styles.periodPill} onPress={() => navigation.navigate('Analytics')}>
            <Feather name="clock" size={11} color={theme.textFaint} />
            <Text style={styles.periodPillText}>Last 30 days</Text>
            <Feather name="chevron-down" size={10} color={theme.textFaint} />
          </Pressable>
        </View>

        <Pressable style={styles.heroStat} onPress={() => navigateToTab('Listings')}>
          <View style={styles.heroGlow} />
          <View>
            <Text style={styles.heroLabel}>TOTAL LISTINGS</Text>
            <Text style={styles.heroValue}>{listingsLoading ? '—' : listings.length}</Text>
            <Text style={styles.heroSub}>Across all cities</Text>
          </View>
          <View style={styles.heroRight}>
            <LinearGradient
              colors={[ACCENT, ACCENT]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.heroIcon}
            >
              <Feather name="home" size={24} color={theme.text} />
            </LinearGradient>
            <View style={styles.activeBadge}>
              <Text style={styles.activeBadgeText}>{listingsLoading ? '…' : (activeCount + ' Active')}</Text>
            </View>
            <Text style={styles.heroMyListings}>My Listings</Text>
          </View>
        </Pressable>

        <View style={styles.statGrid} ref={dashboardTour.setRef('stats')} collapsable={false}>
          {statCards.map((stat, idx) => {
            const arrow = getStatArrowText(stat.label, stat.value);
            return (
              <Pressable key={stat.label} style={styles.statCard} onPress={stat.onPress}>
                <View style={[styles.statIcon, { backgroundColor: stat.iconBg, borderColor: stat.iconBorder, borderWidth: 1 }]}>
                  <Feather name={stat.icon} size={17} color={stat.color} />
                </View>
                <Text style={[styles.statValue, { color: stat.color === theme.textFaint ? '#111111' : stat.color }]}>
                  {stat.value}
                </Text>
                <Text style={styles.statLabel}>{stat.label}</Text>
                <View style={styles.statArrow}>
                  {arrow.color === GREEN ? (
                    <Feather name="arrow-up" size={10} color={arrow.color} />
                  ) : null}
                  <Text style={[styles.statArrowText, { color: arrow.color }]}>{arrow.text}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>RECENT INQUIRIES</Text>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Pressable
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
              onPress={() => navigation.navigate('InquiryTrends')}
            >
              <Feather name="trending-up" size={13} color={palette.amber} />
              <Text style={[styles.sectionLink, { color: '#7A4B00' }]}>Trends</Text>
            </Pressable>
            <Pressable onPress={() => navigation.navigate('Inquiries')}>
              <Text style={styles.sectionLink}>View all</Text>
            </Pressable>
          </View>
        </View>

        {recentPendingInquiries.length === 0 ? (
          <View style={styles.emptyCard}>
            <Feather name="inbox" size={28} color={theme.textSecondary} />
            <Text style={styles.emptyText}>No pending inquiries</Text>
          </View>
        ) : (
          recentPendingInquiries.map((card) => {
            const grad = getAvatarGradient(card.renterName);
            const initial = card.renterName.charAt(0).toUpperCase();
            return (
              <Pressable
                key={card.id}
                style={[styles.inquiryCard, card.isSuperInterest ? styles.superBorder : null]}
                onPress={() => navigation.navigate('Inquiries')}
              >
                <LinearGradient colors={grad} style={styles.inqAvatar}>
                  <Text style={styles.inqAvatarText}>{initial}</Text>
                </LinearGradient>
                <View style={styles.inqBody}>
                  <View style={styles.inqTop}>
                    <Text style={styles.inqName} numberOfLines={1}>{card.renterName}</Text>
                    <Text style={styles.inqTime}>{formatTimeAgo(card.createdAt)}</Text>
                  </View>
                  <Text style={styles.inqListing} numberOfLines={1}>{card.propertyTitle}</Text>
                  <View style={styles.inqTags}>
                    {card.compatibilityScore ? (
                      <View style={styles.inqTagMatch}>
                        <Text style={styles.inqTagMatchText}>{card.compatibilityScore}% match</Text>
                      </View>
                    ) : null}
                    {card.budgetRange ? (
                      <View style={styles.inqTagBudget}>
                        <Text style={styles.inqTagBudgetText}>{formatBudget(card.budgetRange)}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
                <View style={styles.inqActions}>
                  <Pressable
                    style={styles.inqBtnAccept}
                    onPress={(e) => { e.stopPropagation(); handleAcceptInterest(card); }}
                  >
                    <Text style={styles.inqBtnAcceptText}>Accept</Text>
                  </Pressable>
                  <Pressable
                    style={styles.inqBtnPass}
                    onPress={(e) => { e.stopPropagation(); handlePassInterest(card); }}
                  >
                    <Text style={styles.inqBtnPassText}>Pass</Text>
                  </Pressable>
                </View>
              </Pressable>
            );
          })
        )}

        {activeCount > 0 ? (
          <Pressable
            style={styles.groupMatchCard}
            onPress={() => {
              const activeListing = listings.find(l => l.available && !l.rentedDate);
              navigation.navigate('BrowseRenters', activeListing ? { listingId: activeListing.id } : undefined);
            }}
          >
            <View style={styles.groupMatchLeft}>
              <View style={[styles.groupMatchIconWrap, { backgroundColor: '#FFE9E6' }]}>
                <Feather name="cpu" size={18} color={'#C62F28'} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.groupMatchTitle}>{'\u03C0'} Pi Matchmaker</Text>
                <Text style={styles.groupMatchSub}>
                  {piMatchCount > 0
                    ? `Pi found ${piMatchCount} match${piMatchCount !== 1 ? 'es' : ''} for your listings`
                    : 'Pi finds renters that fit your listings'}
                </Text>
                {piMonthlyLimit !== 0 ? (
                  <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 2 }}>
                    {piMonthlyLimit === -1 ? 'Unlimited' : `${Math.max(0, piMonthlyLimit - piUsedThisMonth)}/${piMonthlyLimit}`} Pi calls remaining this month
                  </Text>
                ) : null}
              </View>
            </View>
            <Feather name="chevron-right" size={18} color="#4B5563" />
          </Pressable>
        ) : null}

        {(isAgent || isCompany) && !hostBadge ? (
          <BadgeProgressCard
            badgeType={isAgent ? 'top_agent' : 'top_company'}
            earned={false}
            checks={isAgent ? [
              { label: 'License verified', met: user?.licenseVerificationStatus === 'verified' },
              { label: 'Paid plan', met: !!agentPlanBase && agentPlanBase !== 'pay_per_use' && agentPlanBase !== 'free' },
              { label: '2+ months on Rhome', met: !!user?.createdAt && (Date.now() - new Date(user.createdAt).getTime()) > 60 * 24 * 60 * 60 * 1000 },
              { label: '85%+ response rate', met: inquiries.length < 3 || (typeof user?.responseRate === 'number' && user.responseRate >= 85) },
              { label: '3+ move-ins recorded', met: agentPlacementCount >= 3 },
              { label: '5+ reviews', met: reviewCount >= 5 },
              { label: '4.7+ average rating', met: avgRating >= 4.7 },
              { label: '<15% cancellation rate', met: agentPlacementCount >= 3 && agentCancellationRate <= 0.15 },
            ] : [
              { label: 'Company name set', met: !!user?.companyName },
              { label: 'Pro or Enterprise plan', met: !!hostSub && !isFreePlan(hostSub.plan) && (() => { const bp = (hostSub.plan || '').replace(/^(agent_|company_)/, ''); return bp === 'pro' || bp === 'enterprise'; })() },
              { label: '3+ months on Rhome', met: !!user?.createdAt && (Date.now() - new Date(user.createdAt).getTime()) > 90 * 24 * 60 * 60 * 1000 },
              { label: '90%+ response rate', met: inquiries.length < 5 || (typeof user?.responseRate === 'number' && user.responseRate >= 90) },
              { label: '5+ active listings', met: listings.filter(l => l.available).length >= 5 },
              { label: '10+ reviews', met: reviewCount >= 10 },
              { label: '4.6+ average rating', met: avgRating >= 4.6 },
              { label: 'Under 45 day avg vacancy', met: listings.length >= 3 && listings.filter(l => !!l.rentedDate).length >= Math.ceil(listings.length * 0.6) },
              { label: '60%+ fill rate', met: listings.length >= 3 && listings.filter(l => !!l.rentedDate).length / Math.max(1, listings.length) >= 0.6 },
              { label: '2+ team members', met: teamMemberCount >= 2 },
            ]}
          />
        ) : null}

        {hostBadge ? (
          <View style={{ marginBottom: 12 }}>
            <HostBadge badge={hostBadge} size="large" />
          </View>
        ) : null}

        <Pressable
          style={styles.groupMatchCard}
          onPress={() => setShowHostReviews(true)}
        >
          <View style={styles.groupMatchLeft}>
            <View style={[styles.groupMatchIconWrap, { backgroundColor: 'rgba(255,176,0,0.15)' }]}>
              <Feather name="message-circle" size={18} color={palette.amber} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.groupMatchTitle}>My Reviews</Text>
              <Text style={styles.groupMatchSub}>
                {hostReviewCount > 0
                  ? `${hostAvgRating} avg rating · ${hostReviewCount} review${hostReviewCount !== 1 ? 's' : ''} from renters`
                  : 'No reviews yet — renters can review you after connecting'}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {hostReviewCount > 0 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <Feather name="star" size={13} color={palette.amber} />
                <Text style={{ color: '#7A4B00', fontSize: 14, fontWeight: '700' }}>{hostAvgRating}</Text>
              </View>
            ) : null}
            <Feather name="chevron-right" size={18} color="#4B5563" />
          </View>
        </Pressable>

        {(user?.hostType === 'agent' || user?.hostType === 'company') ? (
          <Pressable
            style={styles.groupMatchCard}
            onPress={() => navigation.navigate('PiMatchedGroups')}
          >
            <View style={styles.groupMatchLeft}>
              <View style={[styles.groupMatchIconWrap, { backgroundColor: '#FFE9E6' }]}>
                <Feather name="users" size={18} color={'#C62F28'} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.groupMatchTitle}>{'\u03C0'} Pi Matched Groups</Text>
                <Text style={styles.groupMatchSub}>
                  {piAvailableGroups > 0
                    ? `${piAvailableGroups} confirmed group${piAvailableGroups !== 1 ? 's' : ''} ready to claim`
                    : 'Browse pre-vetted roommate groups matched by Pi'}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {piAvailableGroups > 0 ? (
                <View style={{ backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 }}>
                  <Text style={{ color: '#C62F28', fontSize: 14, fontWeight: '700' }}>{piAvailableGroups}</Text>
                </View>
              ) : null}
              <Feather name="chevron-right" size={18} color="#4B5563" />
            </View>
          </Pressable>
        ) : null}

        {isCompany ? (
          <View style={[styles.groupMatchCard, { flexDirection: 'row', gap: 10, paddingVertical: 14 }]}>
            <Pressable
              style={{ flex: 1, alignItems: 'center', paddingVertical: 8 }}
              onPress={() => navigation.navigate('MyListings')}
            >
              <Text style={{ color: theme.text, fontSize: 22, fontWeight: '800' }}>{listings.length}</Text>
              <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 2 }}>Listings</Text>
            </Pressable>
            <View style={{ width: 1, backgroundColor: theme.border }} />
            <Pressable
              style={{ flex: 1, alignItems: 'center', paddingVertical: 8 }}
              onPress={() => navigation.navigate('CompanyFillPipeline')}
            >
              <Text style={{ color: GOLD, fontSize: 22, fontWeight: '800' }}>
                {listings.filter(l => !l.rentedDate).length}
              </Text>
              <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 2 }}>Vacant</Text>
            </Pressable>
            <View style={{ width: 1, backgroundColor: theme.border }} />
            <Pressable
              style={{ flex: 1, alignItems: 'center', paddingVertical: 8 }}
              onPress={() => navigation.navigate('TeamManagement')}
            >
              <Text style={{ color: theme.text, fontSize: 22, fontWeight: '800' }}>{companyAgents.length}</Text>
              <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 2 }}>Agents</Text>
            </Pressable>
          </View>
        ) : null}

        {isAgent ? (
          <View style={[styles.groupMatchCard, { flexDirection: 'row', gap: 10, paddingVertical: 14 }]}>
            <Pressable
              style={{ flex: 1, alignItems: 'center', paddingVertical: 8 }}
              onPress={() => navigation.navigate('AgentGroups')}
            >
              <Text style={{ color: theme.text, fontSize: 22, fontWeight: '800' }}>{agentGroupCount}</Text>
              <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 2 }}>Groups</Text>
            </Pressable>
            <View style={{ width: 1, backgroundColor: theme.border }} />
            <Pressable
              style={{ flex: 1, alignItems: 'center', paddingVertical: 8 }}
              onPress={() => navigation.navigate('BrowseRenters')}
            >
              <Text style={{ color: AMBER_PI, fontSize: 22, fontWeight: '800' }}>{agentShortlistCount}</Text>
              <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 2 }}>Shortlisted</Text>
            </Pressable>
            <View style={{ width: 1, backgroundColor: theme.border }} />
            <Pressable
              style={{ flex: 1, alignItems: 'center', paddingVertical: 8 }}
              onPress={() => navigateToTab('Listings')}
            >
              <Text style={{ color: GREEN, fontSize: 22, fontWeight: '800' }}>{agentPlacementCount}</Text>
              <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 2 }}>Move-ins</Text>
            </Pressable>
          </View>
        ) : null}

        {(user?.hostType === 'company' || user?.hostType === 'agent') ? (
          <Pressable
            style={styles.groupMatchCard}
            onPress={() => navigation.navigate('CompanyFillPipeline')}
          >
            <View style={styles.groupMatchLeft}>
              <View style={[styles.groupMatchIconWrap, { backgroundColor: '#FFE9E6' }]}>
                <Feather name="zap" size={18} color={'#C62F28'} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.groupMatchTitle}>AI Fill Pipeline</Text>
                <Text style={styles.groupMatchSub}>Match renter groups to your units automatically</Text>
              </View>
            </View>
            <Feather name="chevron-right" size={18} color="#4B5563" />
          </Pressable>
        ) : null}

        {(user?.hostType === 'company' || user?.hostType === 'agent') && activeCount > 0 ? (
          <View style={[styles.groupMatchCard, { flexDirection: 'column' as const }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <View style={[styles.groupMatchIconWrap, { backgroundColor: '#FFE9E6' }]}>
                <Feather name="cpu" size={18} color={'#C62F28'} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.groupMatchTitle}>{'\u03C0'} Pi Matchmaker Summary</Text>
                <Text style={styles.groupMatchSub}>AI-powered renter matching across all {user?.hostType === 'company' ? 'company' : 'your'} listings</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: piTopPicks.length > 0 ? 12 : 0 }}>
              <View style={{ flex: 1, backgroundColor: '#FFE9E6', borderRadius: 10, padding: 12, alignItems: 'center' }}>
                <Text style={{ color: '#C62F28', fontSize: 20, fontWeight: '700' }}>{piMatchCount}</Text>
                <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 2 }}>Total Matches</Text>
              </View>
              <View style={{ flex: 1, backgroundColor: '#FFE9E6', borderRadius: 10, padding: 12, alignItems: 'center' }}>
                <Text style={{ color: '#C62F28', fontSize: 20, fontWeight: '700' }}>{piUsedThisMonth}</Text>
                <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 2 }}>Calls Used</Text>
              </View>
              <View style={{ flex: 1, backgroundColor: '#FFE9E6', borderRadius: 10, padding: 12, alignItems: 'center' }}>
                <Text style={{ color: '#C62F28', fontSize: 20, fontWeight: '700' }}>
                  {piMonthlyLimit === -1 ? '\u221E' : Math.max(0, piMonthlyLimit - piUsedThisMonth)}
                </Text>
                <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 2 }}>Remaining</Text>
              </View>
            </View>
            {piTopPicks.length > 0 ? (
              <View>
                <Text style={{ color: theme.textFaint, fontSize: 14, fontWeight: '600', marginBottom: 8 }}>PI SUGGESTIONS</Text>
                {piTopPicks.map((pick, idx) => {
                  const strengthColor = pick.strength === 'strong' ? GREEN : pick.strength === 'good' ? GOLD : '#4B5563';
                  return (
                    <View key={pick.id || `${pick.name}-${pick.reason}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: strengthColor }} />
                      <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600', flex: 0 }} numberOfLines={1}>{pick.name}</Text>
                      <Text style={{ color: theme.textFaint, fontSize: 14, flex: 1 }} numberOfLines={1}>{pick.reason}</Text>
                      <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: strengthColor + '20' }}>
                        <Text style={{ color: strengthColor, fontSize: 14, fontWeight: '700', textTransform: 'capitalize' }}>{pick.strength}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}
          </View>
        ) : null}

        {user?.hostType === 'company' && unassignedListings.length > 0 ? (
          <View style={{ backgroundColor: 'rgba(245,158,11,0.1)', borderWidth: 1, borderColor: 'rgba(245,158,11,0.25)', borderRadius: 12, padding: 14, marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Feather name="alert-triangle" size={16} color="#7A4B00" />
              <Text style={{ color: '#7A4B00', fontSize: 14, fontWeight: '600', flex: 1 }}>
                {unassignedListings.length} listing{unassignedListings.length > 1 ? 's have' : ' has'} no assigned agent and won't receive messages until one is assigned.
              </Text>
            </View>
          </View>
        ) : null}

        {user?.hostType === 'company' && responseAlerts.length > 0 ? (
          <>
            <View style={[styles.sectionHeader, { marginTop: 6 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Feather name="bell" size={14} color={palette.coral} />
                <Text style={styles.sectionTitle}>RESPONSE ALERTS</Text>
              </View>
              <Text style={{ color: theme.textFaint, fontSize: 14 }}>{responseAlerts.length} alert{responseAlerts.length !== 1 ? 's' : ''}</Text>
            </View>
            {responseAlerts.map((alertItem, idx) => {
              const isCritical = alertItem.status === 'critical';
              const isDelayed = alertItem.status === 'delayed';
              const statusColor = isCritical ? '#ef4444' : isDelayed ? '#F59E0B' : '#f97316';
              const statusLabel = isCritical ? 'Critical' : isDelayed ? 'Delayed' : 'Unresponsive';
              return (
                <Pressable
                  key={alertItem.conversationId || `alert-${alertItem.agentId}`}
                  style={{
                    backgroundColor: isCritical ? 'rgba(239,68,68,0.08)' : 'rgba(245,158,11,0.08)',
                    borderWidth: 1,
                    borderColor: isCritical ? 'rgba(239,68,68,0.2)' : 'rgba(245,158,11,0.2)',
                    borderRadius: 12, padding: 14, marginBottom: 8,
                  }}
                  onPress={() => {
                    try {
                      navigation.navigate('Chat' as any, {
                        conversationId: alertItem.conversationId,
                        readOnly: true,
                      });
                    } catch (e) { console.warn('[HostDashboard] Alert nav failed:', e); }
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: statusColor }} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>{alertItem.agentName}</Text>
                      <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 2 }}>
                        {alertItem.renterName} waiting {Math.floor(alertItem.hoursSinceMessage)}h
                        {alertItem.listingTitle ? ` · ${alertItem.listingTitle}` : ''}
                      </Text>
                    </View>
                    <View style={{
                      paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
                      backgroundColor: statusColor + '20',
                    }}>
                      <Text style={{ color: statusColor, fontSize: 14, fontWeight: '700' }}>{statusLabel}</Text>
                    </View>
                    <Feather name="chevron-right" size={14} color={theme.textFaint} />
                  </View>
                  {isCritical && alertItem.listingId ? (
                    <Pressable
                      style={{
                        marginTop: 10, padding: 10, borderRadius: 8, alignItems: 'center',
                        backgroundColor: 'rgba(239,68,68,0.15)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.3)',
                      }}
                      onPress={() => {
                        setReassignListingId(alertItem.listingId!);
                        setShowReassignModal(true);
                      }}
                    >
                      <Text style={{ color: '#B91C1C', fontSize: 14, fontWeight: '700' }}>Reassign Conversation</Text>
                    </Pressable>
                  ) : null}
                </Pressable>
              );
            })}
          </>
        ) : null}

        {user?.hostType === 'company' && agentStatsLoading ? (
          <View style={{ padding: 20, alignItems: 'center' }}>
            <ActivityIndicator size="small" color={ACCENT} />
            <Text style={{ marginTop: 8, color: theme.textFaint, fontSize: 14 }}>Loading team stats...</Text>
          </View>
        ) : null}
        {user?.hostType === 'company' && !agentStatsLoading && agentStats.length > 0 ? (
          <>
            <View style={[styles.sectionHeader, { marginTop: 6 }]} ref={dashboardTour.setRef('team')} collapsable={false}>
              <Text style={styles.sectionTitle}>TEAM ACTIVITY</Text>
              <Pressable onPress={() => navigateToTab('Team')}>
                <Text style={styles.sectionLink}>Manage</Text>
              </Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', gap: 6, paddingRight: 16 }}>
                {(['all', 'active', 'pending', 'confirmed'] as const).map(f => (
                  <Pressable
                    key={f}
                    onPress={() => setTeamFilter(f)}
                    style={{
                      minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20,
                      backgroundColor: teamFilter === f ? ACCENT : theme.borderSubtle,
                      borderWidth: 1, borderColor: teamFilter === f ? ACCENT : theme.surface3,
                    }}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '600', color: teamFilter === f ? '#111111' : theme.textFaint }}>
                      {f === 'all' ? 'All Agents' : f === 'active' ? 'Active Listings' : f === 'pending' ? 'Pending Requests' : 'Confirmed Bookings'}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            {agentStats.filter(a => {
              if (teamFilter === 'active') return a.activeListings > 0;
              if (teamFilter === 'pending') return a.pendingBookings > 0;
              if (teamFilter === 'confirmed') return a.confirmedBookings > 0;
              return true;
            }).map(agent => {
              const expanded = expandedAgentId === agent.agentId;
              const detail = agentDetailMap.get(agent.agentId);
              const handleExpand = async () => {
                if (expanded) {
                  setExpandedAgentId(null);
                  return;
                }
                setExpandedAgentId(agent.agentId);
                if (!agentDetailMap.has(agent.agentId)) {
                  setAgentDetailMap(prev => {
                    const next = new Map(prev);
                    next.set(agent.agentId, { conversations: [], bookings: [], loading: true });
                    return next;
                  });
                  try {
                    const data = await getAgentDetailData(agent.agentId, user?.id);
                    setAgentDetailMap(prev => {
                      const next = new Map(prev);
                      next.set(agent.agentId, { ...data, loading: false });
                      return next;
                    });
                  } catch (e) {
                    console.warn('[Dashboard] Failed to load agent detail:', e);
                    setAgentDetailMap(prev => {
                      const next = new Map(prev);
                      next.set(agent.agentId, { conversations: [], bookings: [], loading: false });
                      return next;
                    });
                  }
                }
              };
              const statusColor = (s: string) => {
                if (s === 'accepted' || s === 'confirmed') return '#22c55e';
                if (s === 'declined' || s === 'cancelled_by_host' || s === 'cancelled_by_renter') return '#ef4444';
                return '#f59e0b';
              };
              const statusLabel = (s: string) => {
                if (s === 'cancelled_by_host') return 'Cancelled';
                if (s === 'cancelled_by_renter') return 'Cancelled';
                return s.charAt(0).toUpperCase() + s.slice(1);
              };
              const timeAgo = formatTimeAgo;
              return (
                <Pressable
                  key={agent.agentId}
                  style={{
                    backgroundColor: theme.card, borderRadius: 12, padding: 14, marginBottom: 8,
                    borderWidth: 1, borderColor: expanded ? 'rgba(255,90,74,0.2)' : theme.borderSubtle,
                  }}
                  onPress={handleExpand}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{
                      width: 36, height: 36, borderRadius: 18,
                      backgroundColor: 'rgba(255,90,74,0.15)', alignItems: 'center', justifyContent: 'center',
                    }}>
                      <Feather name="user" size={16} color="#4B5563" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>{agent.agentName}</Text>
                      <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 2 }}>
                        {agent.activeListings} active listing{agent.activeListings !== 1 ? 's' : ''} · {agent.pendingBookings} pending · {agent.confirmedBookings} confirmed
                      </Text>
                    </View>
                    <Feather name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={theme.textFaint} />
                  </View>
                  {expanded ? (
                    <View style={{ marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.borderSubtle }}>
                      {detail?.loading ? (
                        <Text style={{ color: theme.textFaint, fontSize: 14, textAlign: 'center', paddingVertical: 12 }}>Loading...</Text>
                      ) : (
                        <>
                          <Text style={{ color: theme.textFaint, fontSize: 14, fontWeight: '700', letterSpacing: 0.5, marginBottom: 8 }}>RECENT CONVERSATIONS</Text>
                          {(detail?.conversations || []).length === 0 ? (
                            <Text style={{ color: theme.textFaint, fontSize: 14, fontStyle: 'italic', marginBottom: 12 }}>No conversations yet</Text>
                          ) : (
                            (detail?.conversations || []).map(conv => (
                              <View key={conv.id} style={{ backgroundColor: theme.surface1, borderRadius: 8, padding: 10, marginBottom: 6, borderWidth: 1, borderColor: theme.surface1 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                                    <Feather name="message-circle" size={12} color={theme.textFaint} />
                                    <Text style={{ color: theme.text, fontSize: 14, fontWeight: '500' }} numberOfLines={1}>{conv.renterName}</Text>
                                  </View>
                                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                    <View style={{ backgroundColor: `${statusColor(conv.status)}20`, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                                      <Text style={{ color: statusColor(conv.status), fontSize: 14, fontWeight: '600' }}>{statusLabel(conv.status)}</Text>
                                    </View>
                                    <Pressable
                                      onPress={(e) => {
                                        e.stopPropagation?.();
                                        setReassignConvId(conv.id);
                                        setReassignConvListingId(conv.listingId);
                                        setShowReassignModal(true);
                                      }}
                                      style={{ backgroundColor: 'rgba(255,90,74,0.1)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 }}
                                    >
                                      <Text style={{ color: '#C62F28', fontSize: 14, fontWeight: '600' }}>Reassign</Text>
                                    </Pressable>
                                  </View>
                                </View>
                                <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 4 }} numberOfLines={1}>
                                  {conv.listingTitle} · {timeAgo(conv.lastActivity)}
                                </Text>
                              </View>
                            ))
                          )}

                          <Text style={{ color: theme.textFaint, fontSize: 14, fontWeight: '700', letterSpacing: 0.5, marginTop: 10, marginBottom: 8 }}>BOOKINGS</Text>
                          {(detail?.bookings || []).length === 0 ? (
                            <Text style={{ color: theme.textFaint, fontSize: 14, fontStyle: 'italic' }}>No bookings yet</Text>
                          ) : (
                            (detail?.bookings || []).map(bk => (
                              <View key={bk.id} style={{ backgroundColor: theme.surface1, borderRadius: 8, padding: 10, marginBottom: 6, borderWidth: 1, borderColor: theme.surface1 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                                    <Feather name="calendar" size={12} color={theme.textFaint} />
                                    <Text style={{ color: theme.text, fontSize: 14, fontWeight: '500' }} numberOfLines={1}>{bk.renterName}</Text>
                                  </View>
                                  <View style={{ backgroundColor: `${statusColor(bk.status)}20`, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                                    <Text style={{ color: statusColor(bk.status), fontSize: 14, fontWeight: '600' }}>{statusLabel(bk.status)}</Text>
                                  </View>
                                </View>
                                <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 4 }} numberOfLines={1}>
                                  {bk.listingTitle} · ${bk.monthlyRent}/mo · Move-in {bk.moveInDate ? new Date(bk.moveInDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'TBD'}
                                </Text>
                              </View>
                            ))
                          )}

                          <Text style={{ color: theme.textSecondary, fontSize: 14, fontStyle: 'italic', marginTop: 8, textAlign: 'center' }}>
                            Read-only view. The agent handles all interactions directly.
                          </Text>
                        </>
                      )}
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </>
        ) : null}

        <View style={{ paddingHorizontal: 16, marginBottom: 4 }}>
          <ReviewPromptBanner
            onNavigateToReview={(prompt: ReviewPrompt) => {
              if (prompt.type === 'renter') {
                setRenterReviewTarget({ id: prompt.targetId, name: prompt.targetName });
              }
            }}
          />
        </View>

        {!user?.identity_verified && !user?.verification?.government_id?.verified ? (
          <Pressable
            style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,90,74,0.08)', borderRadius: 14, padding: 14, marginHorizontal: 16, marginBottom: 8, gap: 12 }}
            onPress={() => navigation.navigate('Verification' as any)}
          >
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,90,74,0.15)', alignItems: 'center', justifyContent: 'center' }}>
              <Feather name="shield" size={18} color={palette.amber} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>Verify your identity</Text>
              <Text style={{ color: theme.textSecondary, fontSize: 14, marginTop: 2 }}>Optional ID check (identity only). Renters see an ID-checked badge.</Text>
            </View>
            <Feather name="chevron-right" size={16} color={theme.textFaint} />
          </Pressable>
        ) : null}

        <View style={[styles.sectionHeader, { marginTop: 6 }]}>
          <Text style={styles.sectionTitle}>QUICK ACTIONS</Text>
        </View>
        <View style={styles.quickActions} ref={dashboardTour.setRef('createListing')} collapsable={false}>
          <Pressable style={styles.qaPrimary} onPress={() => {
            const result = canAddListing(activeCount);
            if (!result.allowed) {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
              confirm({
                title: 'Listing Limit Reached',
                message: result.reason || 'You have reached your listing limit.',
                confirmText: 'Upgrade Plan',
                variant: 'warning',
              }).then(confirmed => {
                if (confirmed) navigation.navigate('HostSubscription');
              });
              return;
            }
            navigation.navigate('CreateEditListing');
          }}>
            <LinearGradient
              colors={[ACCENT, ACCENT]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.qaPrimaryInner}
            >
              <Feather name="plus" size={15} color={theme.text} />
              <Text style={styles.qaPrimaryText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Add Listing</Text>
            </LinearGradient>
          </Pressable>
          <Pressable style={styles.qaSecondary} onPress={() => navigateToTab('Listings')}>
            <Feather name="grid" size={15} color={theme.textMuted} />
            <Text style={styles.qaSecondaryText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>My Listings</Text>
          </Pressable>
          <Pressable style={styles.qaSecondary} onPress={() => navigation.navigate('Analytics')}>
            <Feather name="bar-chart-2" size={15} color={theme.textMuted} />
            <Text style={styles.qaSecondaryText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Analytics</Text>
            {(() => {
              const planBase = isAgent ? agentPlanBase : hostPlan.replace(/^(agent_|company_)/, '');
              const needsPro = !planBase || planBase === 'pay_per_use' || planBase === 'free' || planBase === 'none' || planBase === 'starter';
              return needsPro ? <View style={styles.proBadge}><Text style={styles.proBadgeText}>Pro</Text></View> : null;
            })()}
          </Pressable>
          <Pressable style={styles.qaSecondary} onPress={() => navigation.navigate('BoostManagement')}>
            <Feather name="zap" size={15} color={AMBER_PI} />
            <Text style={styles.qaSecondaryText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Boosts</Text>
          </Pressable>
          <Pressable style={styles.qaSecondary} onPress={() => navigation.navigate('HostSubscription')}>
            <Feather name="star" size={15} color={GOLD} />
            <Text style={styles.qaSecondaryText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Plans</Text>
          </Pressable>
          <Pressable style={styles.qaSecondary} onPress={() => setShowHostReviews(true)}>
            <Feather name="message-square" size={15} color={theme.textMuted} />
            <Text style={styles.qaSecondaryText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Reviews</Text>
          </Pressable>
          {(() => {
            const planBase = isAgent ? agentPlanBase : hostPlan.replace(/^(agent_|company_)/, '');
            return planBase === 'business' || planBase === 'enterprise';
          })() ? (
            <Pressable style={styles.qaSecondary} onPress={() => {
              Linking.openURL(`mailto:support@rhomeapp.io?subject=${encodeURIComponent('Support Request — ' + (user?.name || 'Business Account'))}`).catch(() => {
                showAlert({
                  title: 'Dedicated Support',
                  message: 'Email: support@rhomeapp.io\nResponse time: Within 2 hours\n\nOur dedicated team is here to help you with any questions or issues.',
                  variant: 'info',
                });
              });
            }}>
              <Feather name="headphones" size={15} color="#4B5563" />
              <Text style={styles.qaSecondaryText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>Support</Text>
            </Pressable>
          ) : null}
        </View>
      </AnimatedScrollView>
      {canUseAI ? <RhomeAISheet
        visible={showAISheet}
        onDismiss={() => setShowAISheet(false)}
        screenContext="host_dashboard"
        contextData={{
          host: {
            totalListings: listings.length,
            activeListings: listings.filter(l => l.available).length,
            totalInquiries: inquiries.length,
            pendingInquiries: inquiries.filter(c => c.status === 'pending').length,
            planName: hostPlan || 'starter',
          }
        }}
        onNavigate={(screen, params) => {
          try { navigation.navigate(screen as any, params); } catch (e) { console.warn('[HostDashboard] Navigation failed:', screen, e); }
        }}
      /> : null}
      <Modal visible={showReassignModal} transparent animationType="fade" onRequestClose={() => { setShowReassignModal(false); setReassignListingId(null); setReassignConvId(null); setReassignConvListingId(null); }}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View style={{ backgroundColor: theme.card, borderRadius: 16, padding: 20, width: '100%', maxWidth: 360 }}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '700', marginBottom: 4 }}>
              {reassignConvId ? 'Reassign Conversation' : 'Reassign Agent'}
            </Text>
            <Text style={{ color: theme.textFaint, fontSize: 14, marginBottom: 16 }}>
              {reassignConvId
                ? 'Select a new agent for this conversation. The listing will also be reassigned.'
                : 'Select a new agent for this listing'}
            </Text>
            {companyAgents.map(agent => (
              <Pressable
                key={agent.id}
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 10,
                  padding: 12, borderRadius: 10, marginBottom: 6,
                  backgroundColor: theme.borderFaint, borderWidth: 1, borderColor: theme.surface2,
                }}
                onPress={async () => {
                  if (reassignConvId) {
                    const ok = await reassignConversation(reassignConvId, reassignConvListingId || '', agent.id, user?.id);
                    if (ok) {
                      showAlert({ title: 'Reassigned', message: `Conversation reassigned to ${displayNameOf(agent, '')}. They will handle all future interactions.`, variant: 'success' });
                      setAgentDetailMap(new Map());
                      loadData();
                    } else {
                      showAlert({ title: 'Error', message: 'Failed to reassign conversation. Please try again.', variant: 'warning' });
                    }
                  } else if (reassignListingId) {
                    const ok = await reassignListingAgent(reassignListingId, agent.id, user?.id);
                    if (ok) {
                      showAlert({ title: 'Reassigned', message: `Listing reassigned to ${displayNameOf(agent, '')}. Future messages will go to them.`, variant: 'success' });
                      loadData();
                    }
                  }
                  setShowReassignModal(false);
                  setReassignListingId(null);
                  setReassignConvId(null);
                  setReassignConvListingId(null);
                }}
              >
                <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,90,74,0.15)', alignItems: 'center', justifyContent: 'center' }}>
                  <Feather name="user" size={14} color="#4B5563" />
                </View>
                <Text style={{ color: theme.text, fontSize: 14, flex: 1 }}>{displayNameOf(agent, '')}</Text>
                <Feather name="chevron-right" size={14} color={theme.textFaint} />
              </Pressable>
            ))}
            <Pressable
              onPress={() => { setShowReassignModal(false); setReassignListingId(null); setReassignConvId(null); setReassignConvListingId(null); }}
              style={{ marginTop: 8, padding: 12, borderRadius: 10, alignItems: 'center', backgroundColor: theme.borderSubtle }}
            >
              <Text style={{ color: theme.textFaint, fontSize: 14, fontWeight: '600' }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {showHostReviews ? (
        <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowHostReviews(false)}>
          <HostReviewsScreen
            hostId={user?.id || ''}
            hostName={user?.name || 'Host'}
            onClose={() => setShowHostReviews(false)}
          />
        </Modal>
      ) : null}

      {renterReviewTarget ? (
        <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setRenterReviewTarget(null)}>
          <RenterReviewsScreen
            renterId={renterReviewTarget.id}
            renterName={renterReviewTarget.name}
            onClose={() => setRenterReviewTarget(null)}
          />
        </Modal>
      ) : null}

      <CoachMarkOverlay
        steps={dashboardTour.tourSteps}
        visible={dashboardTour.showTour}
        onComplete={dashboardTour.completeTour}
      />
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1 },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  greetingSub: { fontSize: 14, color: theme.textFaint, fontWeight: '500', marginBottom: 2 },
  greetingTitle: { fontSize: 20, fontWeight: '800', color: theme.text, letterSpacing: -0.3 },
  planSummaryText: { fontSize: 14, color: theme.textFaint, marginTop: 2 },
  navActions: { flexDirection: 'row', gap: 8 },
  iconBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: theme.borderSubtle,
    borderWidth: 1, borderColor: theme.surface2,
    alignItems: 'center', justifyContent: 'center',
  },
  aiGradientBtn: {
    width: 38, height: 38, borderRadius: 19,
    alignItems: 'center', justifyContent: 'center',
  },
  notifDot: {
    position: 'absolute', top: 7, right: 7,
    width: 7, height: 7, backgroundColor: ACCENT,
    borderRadius: 4, borderWidth: 1.5, borderColor: theme.background,
  },
  scroll: { flex: 1, paddingHorizontal: 16 },

  roleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  hostBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(255,90,74,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.25)',
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  hostBadgeText: { fontSize: 14, fontWeight: '700', color: '#C62F28' },
  periodPill: { minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.borderFaint,
    borderWidth: 1,
    borderColor: theme.surface2,
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
  periodPillText: { fontSize: 14, fontWeight: '600', color: theme.textFaint },

  heroStat: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    borderRadius: 20,
    padding: 18,
    paddingHorizontal: 20,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  heroGlow: {
    position: 'absolute',
    top: -30, right: -30,
    width: 120, height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255,90,74,0.08)',
  },
  heroLabel: {
    fontSize: 14, fontWeight: '600', color: theme.textFaint,
    textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 4,
  },
  heroValue: {
    fontSize: 36, fontWeight: '900', color: theme.text,
    letterSpacing: -1, lineHeight: 40, marginBottom: 4,
  },
  heroSub: { fontSize: 14, color: theme.textFaint },
  heroRight: { alignItems: 'flex-end', gap: 8 },
  heroIcon: {
    width: 52, height: 52, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
  },
  activeBadge: {
    backgroundColor: 'rgba(46,204,113,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(46,204,113,0.25)',
    borderRadius: 10,
    paddingVertical: 3,
    paddingHorizontal: 10,
  },
  activeBadgeText: { fontSize: 14, fontWeight: '700', color: GREEN },
  heroMyListings: { fontSize: 14, fontWeight: '600', color: theme.textFaint, marginTop: 4, textAlign: 'center' },

  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 18,
  },
  statCard: {
    width: '48%',
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    borderRadius: 16,
    padding: 14,
    paddingHorizontal: 15,
  },
  statIcon: {
    width: 36, height: 36, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 10,
  },
  statValue: {
    fontSize: 26, fontWeight: '900', color: theme.text,
    letterSpacing: -0.8, lineHeight: 30, marginBottom: 3,
  },
  statLabel: {
    fontSize: 14, fontWeight: '500', color: theme.textFaint,
  },
  statArrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 4,
  },
  statArrowText: { fontSize: 14, fontWeight: '600' },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 14, fontWeight: '700',
    color: theme.textFaint,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  sectionLink: { fontSize: 14, fontWeight: '600', color: '#C62F28' },

  emptyCard: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    borderRadius: 16,
    padding: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  emptyText: { color: theme.textFaint, fontSize: 14, marginTop: 8 },

  inquiryCard: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    borderRadius: 16,
    padding: 14,
    paddingHorizontal: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  superBorder: {
    borderColor: 'rgba(255,215,0,0.35)',
    borderWidth: 1.5,
  },
  inqAvatar: {
    width: 46, height: 46, borderRadius: 23,
    alignItems: 'center', justifyContent: 'center',
  },
  inqAvatarText: { fontSize: 18, fontWeight: '800', color: '#C62F28' },
  inqBody: { flex: 1, minWidth: 0 },
  inqTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  inqName: { fontSize: 14, fontWeight: '700', color: theme.text, flex: 1 },
  inqTime: { fontSize: 14, color: theme.textSecondary, marginLeft: 6 },
  inqListing: {
    fontSize: 14, color: theme.textFaint,
    marginBottom: 6,
  },
  inqTags: { flexDirection: 'row', gap: 6 },
  inqTagMatch: {
    backgroundColor: 'rgba(255,90,74,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.2)',
    borderRadius: 8,
    paddingVertical: 2,
    paddingHorizontal: 8,
  },
  inqTagMatchText: { fontSize: 14, fontWeight: '600', color: '#C62F28' },
  inqTagBudget: {
    backgroundColor: theme.borderFaint,
    borderWidth: 1,
    borderColor: theme.surface2,
    borderRadius: 8,
    paddingVertical: 2,
    paddingHorizontal: 8,
  },
  inqTagBudgetText: { fontSize: 14, fontWeight: '600', color: theme.textFaint },
  inqActions: { gap: 6 },
  inqBtnAccept: {
    height: 30,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(46,204,113,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(46,204,113,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inqBtnAcceptText: { fontSize: 14, fontWeight: '700', color: GREEN },
  inqBtnPass: {
    height: 30,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: theme.borderFaint,
    borderWidth: 1,
    borderColor: theme.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inqBtnPassText: { fontSize: 14, fontWeight: '700', color: theme.textFaint },

  quickActions: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 6,
  },
  qaPrimary: { flex: 1 },
  qaPrimaryInner: {
    height: 64,
    borderRadius: 14,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  qaPrimaryText: { fontSize: 14, fontWeight: '700', color: theme.text, textAlign: 'center' as const, includeFontPadding: false },
  qaSecondary: {
    flex: 1,
    height: 64,
    borderRadius: 14,
    backgroundColor: theme.borderSubtle,
    borderWidth: 1,
    borderColor: theme.surface2,
    flexDirection: 'column' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 5,
  },
  qaSecondaryText: { fontSize: 14, fontWeight: '700', color: theme.textMuted, textAlign: 'center' as const, includeFontPadding: false },
  proBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(255,90,74,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.4)',
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  proBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#C62F28',
  },
  upgradeBanner: {
    backgroundColor: 'rgba(255,176,0,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,176,0,0.2)',
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
  },
  upgradeBannerContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 12,
  },
  upgradeBannerText: {
    fontSize: 14,
    color: theme.textMuted,
    flex: 1,
    lineHeight: 19,
  },
  upgradeBannerActions: {
    flexDirection: 'row',
    gap: 10,
    justifyContent: 'flex-end',
  },
  remindBtn: { minHeight: 44, justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: theme.borderSubtle,
  },
  remindBtnText: { fontSize: 14, fontWeight: '600', color: theme.textFaint },
  seePlansBtn: { minHeight: 44, justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(255,176,0,0.2)',
  },
  seePlansBtnText: { fontSize: 14, fontWeight: '700', color: '#7A4B00' },
  groupMatchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.card,
    borderRadius: 16,
    padding: 14,
    marginTop: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.15)',
  },
  groupMatchLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  groupMatchIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(255,90,74,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupMatchTitle: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '700',
  },
  groupMatchSub: {
    color: '#4B5563',
    fontSize: 14,
    marginTop: 2,
  },
  completionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginBottom: 12,
    paddingVertical: 14,
    paddingLeft: 16,
    paddingRight: 36,
    backgroundColor: 'rgba(255,90,74,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.15)',
    borderRadius: 14,
    gap: 12,
  },
  completionBannerText: {
    fontSize: 14,
    fontWeight: '700',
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
});
