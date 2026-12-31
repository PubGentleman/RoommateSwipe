import AnnouncementBanner, { useHasAnnouncementBanner } from '../announcements/AnnouncementBanner';
import { HostRenterGender } from '../../components/HostRenterGender';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Modal } from 'react-native';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  useWindowDimensions,
  Platform,
  Alert,
} from 'react-native';
import { PrivateRNImage as Image } from '../PrivateImage';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { fetchHostListingContacts, contactsWithoutCard } from '../../services/hostListingContacts';
import { getMyListings, countActiveFromListingRows } from '../../services/listingService';
import { fetchHostListingViewCounts } from '../../services/hostViewCounts';
import { pluralLabel } from '../../utils/pluralize';
import { loadHostPlanUsage } from '../../services/hostPlanUsageService';
import { acceptInterestCard, rejectInterestCard, getReceivedInterestCards } from '../../services/discoverService';
import { sendInvite } from '../../services/inviteToApplyService';
import { getFeedEvents, type FeedEvent } from '../../services/activityFeedService';
import { applyActiveListingsToSidebarCache } from '../../services/sidebarService';
import { notifySidebarActiveListings } from '../../utils/sidebarRefresh';
import { firstNameOf } from '../../utils/displayName';
import { ReviewPromptBanner } from '../ReviewPromptBanner';
import { HostReviewsScreen } from '../../screens/shared/HostReviewsScreen';
import type { ReviewPrompt } from '../../services/reviewPromptService';
import {
  HOST_D3,
  computeHostSetupChecklist,
  formatHostSafeName,
  type HostSetupStep,
} from '../../utils/hostTabsD3';

const DISPLAY_FONT = Platform.OS === 'web'
  ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any)
  : {};
const BODY_FONT = Platform.OS === 'web'
  ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any)
  : {};

interface DashListing {
  id: string;
  title: string;
  neighborhood: string;
  rent: number;
  photos: string[];
  views: number;
  inquiries: number;
  is_active: boolean | null;
  is_paused: boolean;
  is_rented: boolean;
  is_archived: boolean;
  is_draft: boolean;
  rented_date: string | null;
  raw: any;
}

interface DashInquiry {
  id: string;
  senderId: string;
  senderName: string;
  senderInitials: string;
  listingId: string | null;
  listingTitle: string;
  message: string;
  createdAt: string;
  status: string;
  contactMatchId?: string;
}

function viewsLabel(n: number): string {
  return n + ' ' + pluralLabel(n, 'view', 'views') + ', all time';
}

function relativeTime(iso?: string | null): string {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff) || diff < 0) return 'just now';
  const m = Math.floor(diff / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function isListingActive(l: DashListing): boolean {
  return !l.is_archived && !l.is_draft && !l.is_rented && !l.rented_date && !l.is_paused && l.is_active !== false;
}

function feedIcon(type: string): keyof typeof Feather.glyphMap {
  if (type.includes('inquiry') || type.includes('message')) return 'mail';
  if (type.includes('view')) return 'eye';
  if (type.includes('match')) return 'heart';
  if (type.includes('group')) return 'users';
  return 'bell';
}

export function HostDashboardD3({ useWebRoutes = false }: { useWebRoutes?: boolean }) {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const announcementShown = useHasAnnouncementBanner();
  const isDesktop = Platform.OS === 'web' && width >= 960;
  const isNarrow320 = width < 360;
  const isNative = Platform.OS !== 'web';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showHostReviews, setShowHostReviews] = useState(false);
  const [firstListingHintDismissed, setFirstListingHintDismissed] = useState(false);
  const [listings, setListings] = useState<DashListing[]>([]);
  const [inquiries, setInquiries] = useState<DashInquiry[]>([]);
  const [claimsUsed, setClaimsUsed] = useState<number>(0);
  const [claimsLimit, setClaimsLimit] = useState<number>(1);
  const [feed, setFeed] = useState<FeedEvent[]>([]);
  const [busyInquiryId, setBusyInquiryId] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  const showFeedback = useCallback((msg: string) => {
    setBannerMsg(msg);
    setTimeout(() => setBannerMsg((cur) => (cur === msg ? null : cur)), 4000);
  }, []);

  const loadData = useCallback(async (isRefresh = false) => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    if (isRefresh) setRefreshing(true);
    try {
      const [rawListings, rawCards, planUsage, feedEvents, rawContacts] = await Promise.all([
        getMyListings(user.id).catch(() => []),
        getReceivedInterestCards(user.id).catch(() => []),
        loadHostPlanUsage(user).catch(() => ({ claims: null, boosts: null, listings: null })),
        isDesktop ? getFeedEvents(user.id, 5).catch(() => []) : Promise.resolve([]),
        fetchHostListingContacts(user.id).catch(() => []),
      ]);

      const listingRows: any[] = Array.isArray(rawListings) ? rawListings : [];
      const listingIds = listingRows.map((l) => String(l.id));
      const listingMap = new Map<string, any>();
      for (const l of listingRows) listingMap.set(String(l.id), l);

      // Count inquiries per listing from pending/accepted interest cards
      const cardsArr: any[] = Array.isArray(rawCards) ? rawCards : [];
      const pendingCards = cardsArr.filter(
        (c) => (!c.status || c.status === 'pending') && (c.action === 'like' || c.action === 'super_interest' || c.action === 'super_like')
      );

      // Fetch sender display names safely (first_name and display_name only — NO age/gender/occupation/zodiac)
      const senderIds = Array.from(new Set(pendingCards.map((c) => String(c.sender_id)).filter(Boolean)));
      const senderMap = new Map<string, any>();
      if (senderIds.length > 0) {
        try {
          const { data: usersData } = await supabase
            .from('users')
            .select('id, first_name, display_name')
            .in('id', senderIds);
          for (const u of usersData || []) senderMap.set(String((u as any).id), u);
        } catch { /* fallback to embedded sender */ }
      }

      const inqPerListing = new Map<string, number>();
      for (const c of cardsArr) {
        const lid = c.listing_id ? String(c.listing_id) : null;
        if (lid) inqPerListing.set(lid, (inqPerListing.get(lid) || 0) + 1);
      }

      const contacts = contactsWithoutCard(Array.isArray(rawContacts) ? rawContacts : [], cardsArr);
      for (const c of contacts) inqPerListing.set(c.listingId, (inqPerListing.get(c.listingId) || 0) + 1);

      const mappedListings: DashListing[] = listingRows.map((l) => {
        const id = String(l.id);
        const photos: string[] = Array.isArray(l.photos)
          ? l.photos.map((p: any) => (typeof p === 'string' ? p : p?.url || p?.uri)).filter(Boolean)
          : [];
        const hood = [l.neighborhood, l.borough || l.city].filter(Boolean).join(', ') || 'New York, NY';
        return {
          id,
          title: String(l.title || 'Room for rent'),
          neighborhood: hood,
          rent: Number(l.rent ?? l.price ?? 0) || 0,
          photos,
          // Placeholder until the shared view counts load (listings has no views column).
          views: Number(l.views_count ?? l.view_count ?? l.views ?? 0) || 0,
          inquiries: inqPerListing.get(id) ?? Number(l.inquiries_count ?? l.inquiry_count ?? 0) ?? 0,
          is_active: l.is_active ?? true,
          is_paused: !!l.is_paused,
          is_rented: !!l.is_rented,
          is_archived: !!l.is_archived,
          is_draft: !!l.is_draft,
          rented_date: l.rented_date ?? null,
          raw: l,
        };
      });

      const activeCount = countActiveFromListingRows(listingRows);
      applyActiveListingsToSidebarCache(user.id, activeCount);
      notifySidebarActiveListings(user.id, activeCount);

      const mappedInquiries: DashInquiry[] = pendingCards.slice(0, 6).map((c) => {
        const sender = senderMap.get(String(c.sender_id)) || c.sender || {};
        const { displayName, initials } = formatHostSafeName(sender, 'Renter');
        const lid = c.listing_id ? String(c.listing_id) : (listingIds[0] || null);
        const lObj = lid ? listingMap.get(lid) : null;
        return {
          id: String(c.id),
          senderId: String(c.sender_id),
          senderName: displayName,
          senderInitials: initials,
          listingId: lid,
          listingTitle: String(c.listing_title || lObj?.title || 'Your listing'),
          message: String(c.personal_note || '').trim() || 'Interested in your listing and would love to connect.',
          createdAt: String(c.created_at || ''),
          status: String(c.status || 'pending'),
        };
      });

      for (const c of contacts) {
        const { displayName, initials } = formatHostSafeName({ display_name: c.renter?.display_name }, 'Renter');
        mappedInquiries.push({
          id: 'contact-' + c.matchId,
          senderId: c.renterId,
          senderName: displayName,
          senderInitials: initials,
          listingId: c.listingId,
          listingTitle: c.listingTitle,
          message: 'Contacted you about this listing.',
          createdAt: c.createdAt || '',
          status: 'pending',
          contactMatchId: c.matchId,
        });
      }
      mappedInquiries.sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));

      // CTO-242: views come from the shared source (listing_analytics_events, all time), same as My Listings.
      const viewCounts = await fetchHostListingViewCounts(listingIds, null);
      if (viewCounts) {
        for (const m of mappedListings) m.views = viewCounts.get(m.id)?.views ?? 0;
      }

      setListings(mappedListings);
      setInquiries(mappedInquiries);
      if (planUsage?.claims) {
        setClaimsUsed(Number(planUsage.claims.used) || 0);
        setClaimsLimit(Number((planUsage.claims as any).monthlyLimit ?? (planUsage.claims as any).total ?? (planUsage.claims as any).limit ?? 1) || 1);
      }
      setFeed(Array.isArray(feedEvents) ? feedEvents : []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, isDesktop]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useFocusEffect(
    useCallback(() => {
      void loadData(false);
    }, [loadData])
  );

  const activeListings = useMemo(() => listings.filter(isListingActive), [listings]);
  const totalViews = useMemo(() => listings.reduce((sum, l) => sum + l.views, 0), [listings]);
  const totalInquiries = useMemo(
    () => Math.max(inquiries.length, listings.reduce((sum, l) => sum + l.inquiries, 0)),
    [inquiries.length, listings]
  );
  const setupChecklist = useMemo(
    () => computeHostSetupChecklist(user, listings.map((l) => l.raw)),
    [user, listings]
  );


  const hostHasListing = listings.length > 0;

  const firstName = firstNameOf((user as any)?.firstName || (user as any)?.name || (user as any)?.display_name) || 'there';

  const navToCreateListing = (listingId?: string) => {
    try {
      if (useWebRoutes) {
        navigation.navigate('WebCreateListing' as any, listingId ? { listingId, propertyId: listingId } : undefined);
      } else {
        navigation.navigate('CreateEditListing' as any, listingId ? { propertyId: listingId } : undefined);
      }
    } catch { /* no-op */ }
  };

  const navToInquiries = () => {
    try {
      if (useWebRoutes) navigation.navigate('WebHostInquiries' as any);
      else navigation.navigate('Inquiries' as any);
    } catch { /* no-op */ }
  };

  const navToPlan = () => {
    try {
      if (useWebRoutes) navigation.navigate('WebHostPricing' as any);
      else navigation.navigate('HostSubscription' as any);
    } catch { /* no-op */ }
  };

  const go = (web: string, native: string, params?: any) => {
    try {
      navigation.navigate((useWebRoutes ? web : native) as any, params);
    } catch { /* no-op */ }
  };

  const navToRoommates = () => {
    try {
      if (useWebRoutes) navigation.navigate('WebHostBrowseRenters' as any);
      else navigation.navigate('Roommates' as any);
    } catch { /* no-op */ }
  };

  const navToMessages = (matchId?: string) => {
    try {
      if (useWebRoutes) {
        navigation.navigate('WebMessages' as any, matchId ? { matchId } : undefined);
      } else if (matchId) {
        navigation.navigate('Messages' as any, { screen: 'Chat', params: { matchId } } as any);
      } else {
        navigation.navigate('Messages' as any, { screen: 'MessagesList' } as any);
      }
    } catch { /* no-op */ }
  };

  const handleSetupContinue = (step: HostSetupStep | null) => {
    if (!step) return;
    const firstId = listings[0]?.id;
    try {
      if (step.target === 'verification') {
        if (useWebRoutes) navigation.navigate('WebVerification' as any);
        else navigation.navigate('Profile' as any, { screen: 'Verification' } as any);
      } else if (step.target === 'settings') {
        if (useWebRoutes) navigation.navigate('WebSettings' as any);
        else navigation.navigate('Profile' as any, { screen: 'Settings' } as any);
      } else {
        navToCreateListing(firstId);
      }
    } catch { /* no-op */ }
  };

  const handleAccept = async (inq: DashInquiry) => {
    if (!user?.id || busyInquiryId) return;
    if (inq.contactMatchId) { navToMessages(inq.contactMatchId); return; }
    setBusyInquiryId(inq.id);
    try {
      const { match } = await acceptInterestCard(user.id, inq.id, inq.senderId, { listingId: inq.listingId });
      setInquiries((prev) => prev.filter((x) => x.id !== inq.id));
      showFeedback(`Accepted ${inq.senderName}. Opening messages…`);
      if (match?.id) navToMessages(String(match.id));
    } catch (e: any) {
      const msg = e?.message || 'Could not accept inquiry right now.';
      if (Platform.OS !== 'web') Alert.alert('Accept inquiry', msg);
      else showFeedback(msg);
    } finally {
      setBusyInquiryId(null);
    }
  };

  const handleInvite = async (inq: DashInquiry) => {
    if (!user?.id || busyInquiryId) return;
    const targetListingId = inq.listingId || activeListings[0]?.id || listings[0]?.id;
    if (!targetListingId) {
      showFeedback('Add a listing first before inviting a renter to apply.');
      return;
    }
    setBusyInquiryId(inq.id);
    try {
      await sendInvite(inq.senderId, targetListingId);
      showFeedback(`Invite to apply sent to ${inq.senderName}.`);
    } catch (e: any) {
      const msg = e?.message || 'Could not send invite right now.';
      if (Platform.OS !== 'web') Alert.alert('Invite to apply', msg);
      else showFeedback(msg);
    } finally {
      setBusyInquiryId(null);
    }
  };

  const handleDecline = async (inq: DashInquiry) => {
    if (!user?.id || busyInquiryId) return;
    setBusyInquiryId(inq.id);
    try {
      await rejectInterestCard(user.id, inq.id);
      setInquiries((prev) => prev.filter((x) => x.id !== inq.id));
      showFeedback(`Declined ${inq.senderName}'s inquiry.`);
    } catch (e: any) {
      const msg = e?.message || 'Could not decline inquiry.';
      if (Platform.OS !== 'web') Alert.alert('Decline inquiry', msg);
      else showFeedback(msg);
    } finally {
      setBusyInquiryId(null);
    }
  };


  const hostType = String((user as any)?.hostType || (user as any)?.host_type || 'individual');
  const identityVerified = !!(user as any)?.identity_verified || !!(user as any)?.verification?.government_id?.verified;
  const tool = (id: string, label: string, icon: keyof typeof Feather.glyphMap, onPress: () => void) => (
    <Pressable
      key={id}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={'host-tool-' + id}
      style={st.quickBtn}
    >
      <Feather name={icon} size={16} color={HOST_D3.ink} />
      <Text style={st.quickBtnText}>{label}</Text>
    </Pressable>
  );
  const toolsCard = (
    <View style={st.card} testID="host-dashboard-tools">
      <Text style={st.sectionTitle}>Host tools</Text>
      <View style={[st.quickGrid, { marginTop: 12 }]}>
        {tool('listings', 'My listings', 'grid', () => go('WebMyListings', 'MyListings'))}
        {tool('inquiries', 'Inquiries', 'inbox', navToInquiries)}
        {tool('tours', 'Tour availability', 'calendar', navToInquiries)}
        {tool('analytics', 'Analytics', 'bar-chart-2', () => go('WebHostAnalytics', 'Analytics'))}
        {tool('trends', 'Inquiry trends', 'activity', () => go('WebInquiryTrends', 'InquiryTrends'))}
        {tool('boosts', 'Boosts', 'trending-up', () => go('WebBoostManagement', 'BoostManagement'))}
        {tool('plans', 'Plans', 'star', navToPlan)}
        {tool('reviews', 'Reviews', 'message-square', () => {
          if (useWebRoutes) go('WebHostReviews', 'WebHostReviews');
          else setShowHostReviews(true);
        })}
        {tool('notifications', 'Notifications', 'bell', () => go('WebNotifications', 'Notifications'))}
        {tool('verification', 'Verification', 'shield', () => go('WebVerification', 'Verification'))}
        {tool('invite-groups', 'Invite groups', 'users', () => go('WebHostGroupInvites', 'HostGroupInvites'))}
        {tool('activity', 'Activity', 'activity', () => go('WebActivityFeed', 'ActivityFeed'))}
        {tool('support', 'Support', 'headphones', () => {
          Linking.openURL('mailto:support@rhomeapp.io?subject=' + encodeURIComponent('Support Request')).catch(() => {
            if (Platform.OS !== 'web') Alert.alert('Support', 'Email support@rhomeapp.io');
          });
        })}
        {hostType === 'agent' || hostType === 'company' ? tool('pi-groups', 'Pi matched groups', 'users', () => go('WebGroupMatches', 'PiMatchedGroups')) : null}
        {hostType === 'company' ? tool('team', 'Team', 'briefcase', () => go('WebTeamManagement', 'TeamManagement')) : null}
        {hostType === 'company' ? tool('pipeline', 'AI fill pipeline', 'layers', () => go('WebCompanyPipeline', 'CompanyFillPipeline')) : null}
      </View>
    </View>
  );

  const listingsCard = (
    <View style={st.card} testID="host-dashboard-listings-card">
      <View style={st.sectionHead}>
        <View style={st.sectionHeadLeft}>
          <Text style={st.sectionTitle}>My Listings</Text>
          <View style={st.softPill}>
            <Text style={st.softPillText}>{activeListings.length} active</Text>
          </View>
        </View>
        <Pressable
          onPress={() => navToCreateListing()}
          accessibilityRole="button"
          accessibilityLabel="New listing"
          testID="host-dashboard-new-listing"
          style={st.linkTap}
        >
          <Text style={st.deepLink}>+ New listing</Text>
        </Pressable>
      </View>

      {listings.length === 0 ? (
        <View style={st.emptyBox}>
          <Text style={st.emptyTitle}>No listings yet</Text>
          <Text style={st.emptySub}>Publish your room or apartment to start getting renter inquiries.</Text>
          <Pressable
            onPress={() => navToCreateListing()}
            accessibilityRole="button"
            accessibilityLabel="Post your first room"
            style={st.primaryBtn}
          >
            <Text style={st.primaryBtnText}>Post a room</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {listings.slice(0, 3).map((l) => (
            <View key={l.id} style={st.listingRowCard} testID={'host-listing-card-' + l.id}>
              <View style={st.listingTop}>
                {l.photos[0] ? (
                  <Image source={{ uri: l.photos[0] }} style={st.listingPhoto} resizeMode="cover" />
                ) : (
                  <View style={[st.listingPhoto, st.listingPhotoPlaceholder]}>
                    <Feather name="home" size={22} color={HOST_D3.secondary} />
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={st.listingPrice}>
                    {l.rent > 0 ? `$${l.rent.toLocaleString()}/mo` : 'Price not set'}
                  </Text>
                  <Text style={st.listingTitle} numberOfLines={2}>{l.title}</Text>
                  <View style={st.hoodRow}>
                    <Feather name="map-pin" size={13} color={HOST_D3.secondary} />
                    <Text style={st.listingHood} numberOfLines={1}>{l.neighborhood}</Text>
                  </View>
                </View>
              </View>
              <View style={st.listingFoot}>
                <View style={st.listingMetrics}>
                  <View
                    style={st.metricPair}
                    accessible
                    accessibilityRole="image"
                    accessibilityLabel={viewsLabel(l.views)}
                    ref={Platform.OS === 'web' ? ((node: any) => {
                      // React Native Web does not forward the title prop to the DOM.
                      if (node && typeof node.setAttribute === 'function') node.setAttribute('title', viewsLabel(l.views));
                    }) : undefined}
                  >
                    <Feather name="eye" size={14} color={HOST_D3.secondary} />
                    <Text style={st.metricText}>{l.views}</Text>
                  </View>
                  <View style={st.metricPair}>
                    <Feather name="inbox" size={14} color={HOST_D3.secondary} />
                    <Text style={st.metricText}>{l.inquiries}</Text>
                  </View>
                </View>
                <Pressable
                  onPress={() => navToCreateListing(l.id)}
                  accessibilityRole="button"
                  accessibilityLabel={'Edit ' + l.title}
                  testID={'host-listing-edit-' + l.id}
                  style={st.linkTap}
                >
                  <Text style={st.deepLink}>Edit</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );

  const inquiriesCard = (
    <View style={st.card} testID="host-dashboard-inquiries-card">
      <View style={st.sectionHead}>
        <View style={st.sectionHeadLeft}>
          <Text style={st.sectionTitle}>Inquiries</Text>
          {inquiries.length > 0 ? (
            <View style={st.coralBadge}>
              <Text style={st.coralBadgeText}>{inquiries.length} new</Text>
            </View>
          ) : null}
        </View>
        <Pressable
          onPress={navToInquiries}
          accessibilityRole="link"
          accessibilityLabel="See all inquiries"
          testID="host-dashboard-see-all-inquiries"
          style={st.linkTap}
        >
          <Text style={st.deepLink}>See all</Text>
        </Pressable>
      </View>

      {inquiries.length === 0 ? (
        <View style={st.emptyBox}>
          <Text style={st.emptyTitle}>No new inquiries right now</Text>
          <Text style={st.emptySub}>When renters reach out about your listing, their message appears here.</Text>
          <Pressable
            onPress={navToRoommates}
            accessibilityRole="button"
            accessibilityLabel="Browse roommates"
            style={st.outlineBtn}
          >
            <Text style={st.outlineBtnText}>Browse Roommates</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {inquiries.slice(0, 3).map((inq) => {
            const busy = busyInquiryId === inq.id;
            return (
              <View key={inq.id} style={st.inquiryBox} testID={'host-inquiry-card-' + inq.id}>
                <View style={st.inquiryHead}>
                  <View style={st.initialsAvatar}>
                    <Text style={st.initialsAvatarText}>{inq.senderInitials}</Text>
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={st.inquiryNameRow}>
                      <Text style={st.inquiryName} numberOfLines={1}>{inq.senderName}</Text>
                      <Text style={st.inquiryTime}>{relativeTime(inq.createdAt)}</Text>
                    </View>
                    <HostRenterGender renterId={inq.senderId} />
                    <Text style={st.inquiryListing} numberOfLines={1}>{inq.listingTitle}</Text>
                  </View>
                </View>

                <View style={st.quoteBlock}>
                  <Text style={st.quoteText} numberOfLines={3}>“{inq.message}”</Text>
                </View>

                {isNarrow320 ? (
                  <View style={{ gap: 8 }}>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Pressable
                        onPress={() => void handleAccept(inq)}
                        disabled={busy}
                        accessibilityRole="button"
                        accessibilityLabel={(inq.contactMatchId ? 'Open chat with ' : 'Accept ') + inq.senderName}
                        testID={'inquiry-accept-' + inq.id}
                        style={[st.acceptBtn, { flex: 1 }, busy && { opacity: 0.6 }]}
                      >
                        <Text style={st.acceptBtnText}>{inq.contactMatchId ? "Open chat" : "Accept"}</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void handleInvite(inq)}
                        disabled={busy}
                        accessibilityRole="button"
                        accessibilityLabel={'Invite ' + inq.senderName + ' to apply'}
                        testID={'inquiry-invite-' + inq.id}
                        style={[st.inviteBtn, { flex: 1.5 }, busy && { opacity: 0.6 }]}
                      >
                        <Text style={st.inviteBtnText}>Invite to apply</Text>
                      </Pressable>
                    </View>
                    {!inq.contactMatchId ? (
<Pressable
                      onPress={() => void handleDecline(inq)}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityLabel={'Decline ' + inq.senderName}
                      testID={'inquiry-decline-' + inq.id}
                      style={[st.declineBtn, { width: '100%' }]}
                    >
                      <Text style={st.declineBtnText}>Decline</Text>
                    </Pressable>
) : null}
                  </View>
                ) : (
                  <View style={st.inquiryActionsRow}>
                    <Pressable
                      onPress={() => void handleAccept(inq)}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityLabel={(inq.contactMatchId ? 'Open chat with ' : 'Accept ') + inq.senderName}
                      testID={'inquiry-accept-' + inq.id}
                      style={[st.acceptBtn, busy && { opacity: 0.6 }]}
                    >
                      <Text style={st.acceptBtnText}>{inq.contactMatchId ? "Open chat" : "Accept"}</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void handleInvite(inq)}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityLabel={'Invite ' + inq.senderName + ' to apply'}
                      testID={'inquiry-invite-' + inq.id}
                      style={[st.inviteBtn, busy && { opacity: 0.6 }]}
                    >
                      <Text style={st.inviteBtnText}>Invite to apply</Text>
                    </Pressable>
                    <View style={{ flex: 1 }} />
                    {!inq.contactMatchId ? (
<Pressable
                      onPress={() => void handleDecline(inq)}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityLabel={'Decline ' + inq.senderName}
                      testID={'inquiry-decline-' + inq.id}
                      style={st.declineBtn}
                    >
                      <Text style={st.declineBtnText}>Decline</Text>
                    </Pressable>
) : null}
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );

  const statsStrip = (
    <View style={isDesktop ? st.statsGridDesktop : st.statsStripMobile} testID="host-dashboard-stats">
      {[
        { key: 'active', label: 'Active listings', value: activeListings.length },
        { key: 'inquiries', label: 'Inquiries', value: totalInquiries },
        { key: 'views', label: 'Views, all time', value: totalViews },
      ].map((s, idx) => (
        <View
          key={s.key}
          style={[
            isDesktop ? st.statTileDesktop : st.statColMobile,
            !isDesktop && idx > 0 ? st.statDivider : null,
          ]}
        >
          <Text style={st.statNumber}>{s.value}</Text>
          <Text style={st.statLabel} numberOfLines={1}>{s.label}</Text>
        </View>
      ))}
    </View>
  );

  const planRow = (
    <Pressable
      onPress={navToPlan}
      accessibilityRole="button"
      accessibilityLabel={`Group claims, ${claimsUsed} of ${claimsLimit} used this month`}
      testID="host-dashboard-plan-row"
      style={st.planCard}
    >
      <View style={st.planLeft}>
        <View style={st.planIconWrap}>
          <Feather name="users" size={16} color={HOST_D3.ink} />
        </View>
        <Text style={st.planText} numberOfLines={1}>
          Group claims · {claimsUsed} of {claimsLimit} used this month
        </Text>
      </View>
      {isDesktop ? (
        <Text style={st.deepLink}>View plan →</Text>
      ) : (
        <Feather name="chevron-right" size={18} color={HOST_D3.secondary} />
      )}
    </Pressable>
  );

  const pct = Math.round((setupChecklist.completedCount / setupChecklist.totalSteps) * 100);
  const setupCard = (
    <View style={st.card} testID="host-dashboard-setup-card">
      <View style={st.sectionHead}>
        <Text style={st.sectionTitle}>
          Setup · {setupChecklist.completedCount} of {setupChecklist.totalSteps} complete
        </Text>
        <Text style={st.setupPct}>{pct}%</Text>
      </View>
      <View style={st.progressTrack} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: setupChecklist.totalSteps, now: setupChecklist.completedCount }}>
        <View style={[st.progressFill, { width: `${pct}%` as any }]} />
      </View>
      <View style={st.setupList}>
        {setupChecklist.steps.map((step) => (
          <View key={step.id} style={st.setupRow}>
            <View style={[st.setupCheck, step.completed ? st.setupCheckDone : st.setupCheckPending]}>
              {step.completed ? <Feather name="check" size={12} color={HOST_D3.inkOnCoral} /> : null}
            </View>
            <Text style={[st.setupLabel, step.completed && st.setupLabelDone]}>{step.label}</Text>
          </View>
        ))}
      </View>
      {setupChecklist.nextStep ? (
        <View style={st.setupNextRow}>
          <Text style={st.setupNextText} numberOfLines={1}>
            Next: <Text style={{ fontWeight: '700', color: HOST_D3.ink }}>{setupChecklist.nextStep.nextCta}</Text>
          </Text>
          <Pressable
            onPress={() => handleSetupContinue(setupChecklist.nextStep)}
            accessibilityRole="button"
            accessibilityLabel={'Continue: ' + setupChecklist.nextStep.nextCta}
            testID="host-setup-continue"
            style={st.linkTap}
          >
            <Text style={st.deepLink}>Continue →</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  if (loading) {
    return (
      <View style={st.loadingWrap}>
        <ActivityIndicator size="large" color={HOST_D3.coral} />
      </View>
    );
  }

  return (
    <>
    <ScrollView
      style={st.page}
      contentContainerStyle={[
        st.pageContent,
        isDesktop ? st.pageContentDesktop : null,
      ]}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => void loadData(true)} tintColor={HOST_D3.coral} />
      }
    >
      {/* Page title & subtitle on all 4 surfaces */}
      <View style={[st.headerBlock, isNative && { marginBottom: 10 }, Platform.OS === 'web' && width < 768 && announcementShown ? { paddingTop: 56 } : null]}>
        <Text style={st.pageTitle} accessibilityRole="header" testID="host-dashboard-title">Dashboard</Text>
        <Text style={st.pageSub}>Welcome back, {firstName}</Text>
      </View>


      <ReviewPromptBanner
        onNavigateToReview={(prompt: ReviewPrompt) => {
          if (prompt.type === 'renter') {
            if (useWebRoutes) go('WebHostReviews', 'WebHostReviews');
            else setShowHostReviews(true);
          }
        }}
      />

      <AnnouncementBanner embedded />

      {!identityVerified ? (
        <Pressable
          onPress={() => go('WebVerification', 'Verification')}
          accessibilityRole="button"
          accessibilityLabel="Verify your identity"
          testID="host-dashboard-verify"
          style={st.verifyBanner}
        >
          <Feather name="shield" size={18} color={HOST_D3.ink} />
          <View style={{ flex: 1 }}>
            <Text style={st.verifyTitle}>Verify your identity</Text>
            <Text style={st.verifySub}>Optional ID check (identity only). Renters see an ID-checked badge.</Text>
          </View>
          <Feather name="chevron-right" size={16} color={HOST_D3.secondary} />
        </Pressable>
      ) : null}


      {!loading && !hostHasListing && !firstListingHintDismissed ? (
        <View style={st.firstListingHint} testID="host-first-listing-coach">
          <View style={{ flex: 1 }}>
            <Text style={st.verifyTitle}>Create Your First Listing</Text>
            <Text style={st.verifySub}>Add photos, set your price, and start receiving inquiries from renters.</Text>
          </View>
          <Pressable onPress={() => navToCreateListing()} accessibilityRole="button" testID="host-first-listing-coach-cta" style={st.hintCta}>
            <Text style={st.hintCtaText}>Add listing</Text>
          </Pressable>
          <Pressable onPress={() => setFirstListingHintDismissed(true)} accessibilityRole="button" accessibilityLabel="Dismiss first listing tip" testID="host-first-listing-coach-dismiss">
            <Feather name="x" size={18} color={HOST_D3.secondary} />
          </Pressable>
        </View>
      ) : null}

      {bannerMsg ? (
        <View style={st.feedbackBanner} testID="host-dashboard-feedback">
          <Text style={st.feedbackText}>{bannerMsg}</Text>
        </View>
      ) : null}

      {isDesktop ? (
        <View style={{ gap: 16 }}>
          <View style={st.twoCol}>
            <View style={{ flex: 1, minWidth: 0 }}>{listingsCard}</View>
            <View style={{ flex: 1, minWidth: 0 }}>{inquiriesCard}</View>
          </View>
          {statsStrip}
          {planRow}
          {toolsCard}
          <View style={st.twoCol}>
            <View style={{ flex: 1.2, minWidth: 0 }}>{setupCard}</View>
            <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
              <View style={st.card} testID="host-dashboard-activity-card">
                <Text style={st.sectionTitle}>Recent activity</Text>
                {feed.length === 0 ? (
                  <Text style={[st.emptySub, { marginTop: 8 }]}>Activity from listing views, inquiries, and matches appears here.</Text>
                ) : (
                  <View style={{ gap: 10, marginTop: 10 }}>
                    {feed.slice(0, 4).map((ev) => (
                      <View key={ev.id} style={st.feedRow}>
                        <View style={st.feedIcon}>
                          <Feather name={feedIcon(ev.eventType)} size={14} color={HOST_D3.ink} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={st.feedText} numberOfLines={2}>{ev.title || ev.body}</Text>
                          <Text style={st.feedTime}>{relativeTime(ev.createdAt)}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </View>
              <View style={st.card} testID="host-dashboard-quick-actions">
                <Text style={st.sectionTitle}>Quick actions</Text>
                <View style={st.quickGrid}>
                  <Pressable onPress={navToRoommates} style={st.quickBtn} accessibilityRole="button">
                    <Feather name="heart" size={16} color={HOST_D3.ink} />
                    <Text style={st.quickBtnText}>Browse Roommates</Text>
                  </Pressable>
                  <Pressable onPress={() => navToMessages()} style={st.quickBtn} accessibilityRole="button">
                    <Feather name="message-circle" size={16} color={HOST_D3.ink} />
                    <Text style={st.quickBtnText}>Open Messages</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </View>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {listingsCard}
          {inquiriesCard}
          {statsStrip}
          {planRow}
          {setupCard}
          {toolsCard}
        </View>
      )}
    </ScrollView>
      {showHostReviews ? (
        <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowHostReviews(false)}>
          <HostReviewsScreen
            hostId={user?.id || ''}
            hostName={(user as any)?.name || 'Host'}
            onClose={() => setShowHostReviews(false)}
          />
        </Modal>
      ) : null}
    </>
  );
}

const CARD_SHADOW = Platform.OS === 'web'
  ? ({ boxShadow: '0 1px 2px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.06)' } as any)
  : { shadowColor: '#111111', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 12, elevation: 2 };

const st = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: HOST_D3.canvas,
  },
  pageContent: {
    padding: 16,
    paddingBottom: 96,
  },
  pageContentDesktop: {
    padding: 0,
    paddingBottom: 40,
  },
  loadingWrap: {
    flex: 1,
    backgroundColor: HOST_D3.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 280,
  },
  headerBlock: {
    marginBottom: 14,
  },
  pageTitle: {
    ...DISPLAY_FONT,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    color: HOST_D3.ink,
  },
  pageSub: {
    ...BODY_FONT,
    fontSize: 15,
    color: HOST_D3.secondary,
    marginTop: 2,
  },
  feedbackBanner: {
    backgroundColor: HOST_D3.tint,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: HOST_D3.coral,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12,
  },
  feedbackText: {
    ...BODY_FONT,
    fontSize: 14,
    fontWeight: '600',
    color: HOST_D3.ink,
  },
  twoCol: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'flex-start',
  },
  card: {
    backgroundColor: HOST_D3.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    ...CARD_SHADOW,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 8,
  },
  sectionHeadLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  sectionTitle: {
    ...DISPLAY_FONT,
    fontSize: 18,
    fontWeight: '800',
    color: HOST_D3.ink,
  },
  softPill: {
    backgroundColor: HOST_D3.canvas,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  softPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: HOST_D3.secondary,
  },
  coralBadge: {
    backgroundColor: HOST_D3.coral,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  coralBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: HOST_D3.inkOnCoral,
  },
  linkTap: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  deepLink: {
    ...BODY_FONT,
    fontSize: 14,
    fontWeight: '700',
    color: HOST_D3.deepCoral,
  },
  emptyBox: {
    paddingVertical: 12,
    gap: 8,
    alignItems: 'flex-start',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: HOST_D3.ink,
  },
  emptySub: {
    fontSize: 14,
    lineHeight: 20,
    color: HOST_D3.secondary,
  },
  primaryBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: HOST_D3.coral,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: HOST_D3.inkOnCoral,
  },
  outlineBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: HOST_D3.card,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  outlineBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: HOST_D3.ink,
  },
  listingRowCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    padding: 12,
    backgroundColor: HOST_D3.card,
    gap: 10,
  },
  listingTop: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  listingPhoto: {
    width: 76,
    height: 76,
    borderRadius: 12,
    backgroundColor: HOST_D3.canvas,
  },
  listingPhotoPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  listingPrice: {
    ...DISPLAY_FONT,
    fontSize: 17,
    fontWeight: '800',
    color: HOST_D3.ink,
  },
  listingTitle: {
    ...BODY_FONT,
    fontSize: 15,
    fontWeight: '600',
    color: HOST_D3.ink,
  },
  hoodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  listingHood: {
    ...BODY_FONT,
    fontSize: 14,
    color: HOST_D3.secondary,
    flexShrink: 1,
  },
  listingFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: HOST_D3.hairline,
    paddingTop: 6,
  },
  listingMetrics: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  metricPair: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  metricText: {
    fontSize: 14,
    fontWeight: '600',
    color: HOST_D3.secondary,
  },
  inquiryBox: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    padding: 12,
    gap: 10,
    backgroundColor: HOST_D3.card,
  },
  inquiryHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  initialsAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: HOST_D3.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsAvatarText: {
    fontSize: 14,
    fontWeight: '800',
    color: HOST_D3.ink,
  },
  inquiryNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  inquiryName: {
    fontSize: 15,
    fontWeight: '700',
    color: HOST_D3.ink,
    flexShrink: 1,
  },
  inquiryTime: {
    fontSize: 14,
    color: HOST_D3.secondary,
  },
  inquiryListing: {
    fontSize: 14,
    color: HOST_D3.secondary,
    marginTop: 1,
  },
  quoteBlock: {
    backgroundColor: HOST_D3.canvas,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  quoteText: {
    ...BODY_FONT,
    fontSize: 14,
    lineHeight: 20,
    color: HOST_D3.ink,
  },
  inquiryActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  acceptBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: HOST_D3.coral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: HOST_D3.inkOnCoral,
  },
  inviteBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: HOST_D3.card,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: HOST_D3.ink,
  },
  declineBtn: {
    minHeight: 44,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: HOST_D3.secondary,
    textDecorationLine: 'underline',
  },
  statsStripMobile: {
    flexDirection: 'row',
    backgroundColor: HOST_D3.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    paddingVertical: 14,
    ...CARD_SHADOW,
  },
  statColMobile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  statDivider: {
    borderLeftWidth: 1,
    borderLeftColor: HOST_D3.hairline,
  },
  statsGridDesktop: {
    flexDirection: 'row',
    gap: 12,
  },
  statTileDesktop: {
    flex: 1,
    backgroundColor: HOST_D3.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    padding: 16,
    ...CARD_SHADOW,
  },
  statNumber: {
    ...DISPLAY_FONT,
    fontSize: 24,
    fontWeight: '800',
    color: HOST_D3.ink,
  },
  statLabel: {
    ...BODY_FONT,
    fontSize: 14,
    color: HOST_D3.secondary,
    marginTop: 2,
  },
  planCard: {
    minHeight: 56,
    backgroundColor: HOST_D3.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    ...CARD_SHADOW,
  },
  planLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  planIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: HOST_D3.tint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planText: {
    ...BODY_FONT,
    fontSize: 15,
    fontWeight: '600',
    color: HOST_D3.ink,
    flexShrink: 1,
  },
  setupPct: {
    fontSize: 14,
    fontWeight: '700',
    color: HOST_D3.secondary,
  },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: HOST_D3.tint,
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: HOST_D3.coral,
  },
  setupList: {
    gap: 8,
    marginBottom: 12,
  },
  setupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  setupCheck: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setupCheckDone: {
    backgroundColor: HOST_D3.coral,
  },
  setupCheckPending: {
    backgroundColor: HOST_D3.canvas,
    borderWidth: 1,
    borderColor: HOST_D3.border,
  },
  setupLabel: {
    fontSize: 14,
    color: HOST_D3.ink,
    fontWeight: '500',
  },
  setupLabelDone: {
    color: HOST_D3.secondary,
  },
  setupNextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: HOST_D3.hairline,
    paddingTop: 8,
    gap: 8,
  },
  setupNextText: {
    fontSize: 14,
    color: HOST_D3.secondary,
    flex: 1,
  },
  feedRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  feedIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: HOST_D3.tint,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  feedText: {
    fontSize: 14,
    color: HOST_D3.ink,
    lineHeight: 20,
  },
  feedTime: {
    fontSize: 14,
    color: HOST_D3.secondary,
    marginTop: 2,
  },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 12,
  },
  verifyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: HOST_D3.tint,
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
  },
  verifyTitle: { fontSize: 14, fontWeight: '700', color: HOST_D3.ink },
  firstListingHint: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: HOST_D3.border, padding: 14, marginBottom: 12 },
  hintCta: { minHeight: 40, borderRadius: 10, backgroundColor: HOST_D3.coral, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  hintCtaText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  verifySub: { fontSize: 13, color: HOST_D3.secondary, marginTop: 2 },
  quickBtn: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: HOST_D3.border,
    backgroundColor: HOST_D3.canvas,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  quickBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: HOST_D3.ink,
  },
});
