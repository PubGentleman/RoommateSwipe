import { WAVE2_D3 } from '../../theme/wave2D3';
import { Wave2D3Shadow } from '../../components/Wave2D3Card';
import { hasPassedIdCheck } from '../../constants/verification';
import React, { useState, useCallback, useRef } from 'react';
import WebMyListingsScreen from '../web/WebMyListingsScreen';
import { WebToastHost } from '../../components/WebToastHost';
import { notify } from '../web/_actions';
import { ListingCard } from '../web/host/_listingCard';
import { B6, B6_BODY } from '../../components/host/batch6Tokens';
import { View, StyleSheet, Pressable, Text, ScrollView, Modal, Platform } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../../contexts/AuthContext';
import { TOP_UPS_ENABLED } from '../../services/topUpService';
import { useConfirm } from '../../contexts/ConfirmContext';
import { PaywallSheet } from '../../components/PaywallSheet';
import { StorageService } from '../../utils/storage';
import { Property, InterestCard, HostSubscriptionData } from '../../types/models';
import { getMyListings, mapListingToProperty, updateListing, duplicateListingAsDraft, deleteListing as deleteListingSupa, getCompanyAgents, reassignListingAgent } from '../../services/listingService';
import { getReceivedInterestCards } from '../../services/discoverService';
import { RhomeAISheet } from '../../components/RhomeAISheet';
import { AIFloatingButton } from '../../components/AIFloatingButton';
import { AppHeader, HeaderActionButton } from '../../components/AppHeader';
import SubwayLineBadge from '../../components/SubwayLineBadge';
import { getLinesForStop } from '../../utils/transitHelpers';
import { isListingBoosted } from '../../utils/hostPricing';
import { canUseBoosts, hasVerifiedBadge as planHasVerifiedBadge } from '../../utils/planGates';
import { type HostPlan, getAgentPlanLimits, type AgentPlan } from '../../constants/planLimits';
import { ListingLimitModal, OverageModal } from '../../components/ListingLimitModal';
import SmartUpgradePrompt from '../../components/SmartUpgradePrompt';
import { getUpgradePromptData, type UpgradePromptData } from '../../services/upgradePromptService';
import { PropertyReviewsScreen } from '../shared/PropertyReviewsScreen';
import { useTheme } from '@/hooks/useTheme';
import { palette, MIN_TAP } from '../../constants/tokens';
import { listingCardActions, type ListingActionId } from '../../utils/listingActions';
import { ActionMenuSheet } from '../../components/ActionMenuSheet';
import { displayNameOf } from '../../utils/displayName';
import { pluralLabel } from '../../utils/pluralize';
import { useStateTermsGate } from '../../hooks/useStateTermsGate';
import { listingWasPublished } from '../../services/stateTermsService';
const ACCENT = palette.coral;

const GREEN = '#166534';
const GOLD = '#7A4B00';
const BLUE = '#4B5563';
const ORANGE = '#7A4B00';

type FilterStatus = 'all' | 'active' | 'paused' | 'rented' | 'archived';

const AVATAR_GRADIENTS: [string, string][] = [['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6']];

const ARCHIVED_COLOR = '#6b7280';

const getListingStatus = (listing: Property): 'active' | 'paused' | 'rented' | 'archived' => {
  if (listing.isArchived) return 'archived';
  if (listing.isRented || listing.rentedDate) return 'rented';
  if (listing.isPaused) return 'paused';
  if (!listing.available) return 'paused';
  return 'active';
};

const getStatusColor = (status: string) => {
  if (status === 'active') return '#E7F6EE';
  if (status === 'paused') return '#F2F3F5';
  if (status === 'archived') return '#E4E6EB';
  return '#F2F3F5';
};

const getStatusLabel = (status: string) => {
  if (status === 'active') return 'Active';
  if (status === 'paused') return 'Paused';
  if (status === 'archived') return 'Archived';
  return 'Rented';
};

function getGradient(name: string): [string, string] {
  const hash = name.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

function formatListedAgo(listing: Property): string {
  if (!listing.availableDate) return '';
  const diff = Date.now() - new Date(listing.availableDate).getTime();
  const days = Math.floor(diff / 86400000);
  if (days < 1) return 'Listed today';
  if (days === 1) return 'Listed 1d ago';
  return `Listed ${days}d ago`;
}

export const MyListingsScreen = () => {
  if (Platform.OS === 'web') return <WebMyListingsScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user, getHostPlan, canAddListing } = useAuth();
  const { ensureStateTerms, stateTermsModal } = useStateTermsGate(user?.role);
  const { confirm, alert: showAlert } = useConfirm();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const isAgent = user?.hostType === 'agent';
  const agentPlanRaw = isAgent ? (user?.agentPlan || (user?.hostSubscription?.plan || '').replace(/^(agent_|company_)/, '') || 'pay_per_use') : null;
  const agentPlan = agentPlanRaw as AgentPlan | null;
  const agentLimits = agentPlan ? getAgentPlanLimits(agentPlan) : null;
  const canUseAI = isAgent ? (agentLimits?.hasAIChat ?? false) : true;
  const [listings, setListings] = useState<Property[]>([]);
  const [inquiries, setInquiries] = useState<InterestCard[]>([]);
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [showHostPaywall, setShowHostPaywall] = useState(false);
  const [showAISheet, setShowAISheet] = useState(false);
  const [menuFor, setMenuFor] = useState<Property | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const duplicatingRef = useRef(new Set<string>());
  const [hostSub, setHostSub] = useState<HostSubscriptionData | null>(null);
  const [showLimitModal, setShowLimitModal] = useState(false);
  const [showOverageModal, setShowOverageModal] = useState(false);
  const [limitMessage, setLimitMessage] = useState('');
  const [overageMessage, setOverageMessage] = useState('');
  const [listingUpgradePrompt, setListingUpgradePrompt] = useState<UpgradePromptData | null>(null);
  const [reviewsListingId, setReviewsListingId] = useState<string | null>(null);
  const [reviewsListingTitle, setReviewsListingTitle] = useState('');
  const [companyAgents, setCompanyAgents] = useState<{ id: string; full_name: string; avatar_url?: string }[]>([]);
  const [agentPickerListingId, setAgentPickerListingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    try {
      const supaListings = await getMyListings(user.id);
      if (supaListings && supaListings.length > 0) {
        const mapped: Property[] = supaListings.map((l: any) => mapListingToProperty(l, user.name));
        setListings(mapped);
      } else {
        const allProperties = await StorageService.getProperties();
        const myListings = allProperties.filter(p => p.hostId === user.id || p.hostProfileId === user.id);
        setListings(myListings);
      }
    } catch {
      const allProperties = await StorageService.getProperties();
      const myListings = allProperties.filter(p => p.hostId === user.id || p.hostProfileId === user.id);
      setListings(myListings);
    }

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
      }));
      setInquiries(mapped);
    } catch {
      const cards = await StorageService.getInterestCardsForHost(user.id);
      setInquiries(cards);
    }

    if (user?.hostType === 'company') {
      try {
        const agents = await getCompanyAgents(user.id);
        setCompanyAgents(agents);
      } catch {}
    }

    const sub = await StorageService.getHostSubscription(user.id);
    setHostSub(sub);
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const nonArchivedListings = listings.filter(p => getListingStatus(p) !== 'archived');
  const filteredListings = listings.filter(listing => {
    const status = getListingStatus(listing);
    if (filter === 'all') return status !== 'archived';
    return status === filter;
  });

  const activeCount = listings.filter(p => getListingStatus(p) === 'active').length;
  const pausedCount = listings.filter(p => getListingStatus(p) === 'paused').length;
  const rentedCount = listings.filter(p => getListingStatus(p) === 'rented').length;
  const archivedCount = listings.filter(p => getListingStatus(p) === 'archived').length;

  const getInquiriesForListing = (propertyId: string) =>
    inquiries.filter(c => c.propertyId === propertyId);

  // Host listings audit Wave 1 item 6: server failures used to be swallowed (local-only fallback, then reload put it back).
  const failAlert = async (what: string, e: unknown) => {
    const msg = (e as any)?.message ? String((e as any).message) : 'Please check your connection and try again.';
    await showAlert({ title: what, message: msg, variant: 'warning' });
  };
  // Making a listing live again counts against the plan cap (item 7).
  const capAllowsGoingLive = async (): Promise<boolean> => {
    const r = canAddListing(activeCount);
    if (r.allowed) return true;
    await showAlert({ title: 'Listing limit reached', message: r.reason || 'Pause or archive another listing, or upgrade your plan.', variant: 'warning' });
    return false;
  };

  const pauseListing = async (propertyId: string) => {
    if (!user) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const property = listings.find(p => p.id === propertyId);
    if (!property || property.hostId !== user.id) return;
    try {
      await updateListing(propertyId, { is_paused: true, is_active: true });
    } catch (e) {
      await failAlert('Could not pause listing', e);
      return;
    }
    await StorageService.notifyPropertyEvent(
      propertyId,
      'property_update',
      'Listing Paused',
      `${property.title} has been temporarily paused by the host`,
    );
    await loadData();
  };

  const markAsRented = async (propertyId: string) => {
    if (!user) return;
    const confirmed = await confirm({
      title: 'Mark as Rented',
      message: 'Mark this listing as rented? A 48-hour cooldown will begin before you can message interested groups.',
      confirmText: 'Mark Rented',
      variant: 'warning',
    });
    if (!confirmed) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await updateListing(propertyId, { is_rented: true, is_active: false, is_paused: false, rented_date: new Date().toISOString() });
    } catch (e) {
      await failAlert('Could not mark as rented', e);
      return;
    }
    await loadData();
  };

  const markAsAvailable = async (propertyId: string) => {
    if (!user) return;
    { const p = listings.find((x) => x.id === propertyId);
      // Per-state listing terms (draft 197): making a listing live again asks for that state's terms if not accepted yet.
      if (!(await ensureStateTerms({ listingState: p?.state, publishing: true, wasPublished: listingWasPublished(p) }, () => markAsAvailable(propertyId)))) return;
    }
    if (!(await capAllowsGoingLive())) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await updateListing(propertyId, { is_rented: false, is_paused: false, is_active: true, rented_date: null });
    } catch (e) {
      await failAlert('Could not mark as available', e);
      return;
    }
    await loadData();
  };

  const duplicateListing = async (listing: Property) => {
    if (!user || duplicatingRef.current.has(listing.id)) return;
    duplicatingRef.current.add(listing.id);
    try {
      const draft: any = await duplicateListingAsDraft(user.id, listing.id);
      await loadData();
      notify('Draft copy created', draft?.id ? { label: 'Edit draft', onPress: () => navigation.navigate('CreateEditListing', { propertyId: draft.id }) } : undefined);
    } catch (e) {
      await failAlert('Could not duplicate listing', e);
    } finally {
      duplicatingRef.current.delete(listing.id);
    }
  };

  const publishDuplicate = async (listing: Property, skipConfirm = false) => {
    if (!user) return;
    if (!skipConfirm && !(await confirm({
      title: 'Publish listing',
      message: 'Publish "' + listing.title + '"? It will become visible to renters.',
      confirmText: 'Publish',
    }))) return;
    if (!(await ensureStateTerms({ listingState: listing.state, publishing: true, wasPublished: listingWasPublished(listing) }, () => publishDuplicate(listing, true)))) return;
    if (!(await capAllowsGoingLive())) return;
    try {
      await updateListing(listing.id, { is_active: true, is_paused: false }, user.id);
      await loadData();
    } catch (e) {
      await failAlert('Could not publish listing', e);
    }
  };

  const archiveListing = async (propertyId: string) => {
    const property = listings.find(p => p.id === propertyId);
    if (!property) return;
    const confirmed = await confirm({
      title: 'Archive Listing',
      message: `Archive "${property.title}"? It will be hidden from renters but you can restore it anytime.`,
      confirmText: 'Archive',
      variant: 'warning',
    });
    if (!confirmed) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await updateListing(propertyId, { is_active: false, is_paused: false, is_rented: false, is_archived: true, archived_at: new Date().toISOString() });
    } catch (e) {
      await failAlert('Could not archive listing', e);
      return;
    }
    const updated = { ...property, isArchived: true, archivedAt: new Date().toISOString(), available: false };
    await StorageService.addOrUpdateProperty(updated);
    await StorageService.notifyPropertyEvent(
      propertyId,
      'property_update',
      'Listing Archived',
      `${property.title} has been archived`,
    );
    await loadData();
  };

  const restoreListing = async (propertyId: string) => {
    const property = listings.find(p => p.id === propertyId);
    if (!property) return;
    // Per-state listing terms (draft 197): making a listing live again asks for that state's terms if not accepted yet.
    if (!(await ensureStateTerms({ listingState: property.state, publishing: true, wasPublished: listingWasPublished(property) }, () => restoreListing(propertyId)))) return;
    if (!(await capAllowsGoingLive())) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      await updateListing(propertyId, { is_active: true, is_paused: false, is_rented: false, is_archived: false, archived_at: null });
    } catch (e) {
      await failAlert('Could not restore listing', e);
      return;
    }
    const updated = { ...property, isArchived: false, archivedAt: undefined, available: true, rentedDate: undefined };
    await StorageService.addOrUpdateProperty(updated);
    await loadData();
  };

  const runListingAction = (id: ListingActionId, listing: Property) => {
    switch (id) {
      case 'edit': return navigation.navigate('CreateEditListing', { propertyId: listing.id });
      case 'pis_picks': return navigation.navigate('BrowseRenters', { listingId: listing.id });
      case 'boost': return navigation.navigate('ListingBoost', { listingId: listing.id });
      case 'pause': return pauseListing(listing.id);
      case 'mark_rented': return markAsRented(listing.id);
      case 'mark_available': return markAsAvailable(listing.id);
      case 'roommates': return navigation.navigate('InviteExistingRoommates' as any, { listingId: listing.id, count: listing.existingRoommatesCount || 0, listingAddress: listing.address });
      case 'group_outreach': return navigation.navigate('HostGroupOutreach', { listingId: listing.id, listingTitle: listing.title });
      case 'archive': return archiveListing(listing.id);
      case 'restore': return restoreListing(listing.id);
      case 'delete': return permanentlyDeleteListing(listing.id);
    }
  };

  const permanentlyDeleteListing = async (propertyId: string) => {
    const property = listings.find(p => p.id === propertyId);
    if (!property) return;
    const confirmed = await confirm({
      title: 'Permanently Delete',
      message: `This will permanently delete "${property.title}". This cannot be undone.`,
      confirmText: 'Delete Forever',
      variant: 'danger',
    });
    if (!confirmed) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    try {
      await deleteListingSupa(propertyId);
    } catch (e) {
      await failAlert('Could not delete listing', e);
      return;
    }
    await StorageService.deleteProperty(propertyId);
    await StorageService.notifyPropertyEvent(
      propertyId,
      'property_update',
      'Listing Removed',
      `${property.title} has been permanently deleted`,
    );
    await loadData();
  };

  const filterTabs: { key: FilterStatus; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: nonArchivedListings.length },
    { key: 'active', label: 'Active', count: activeCount },
    { key: 'paused', label: 'Paused', count: pausedCount },
    { key: 'rented', label: 'Rented', count: rentedCount },
    ...(archivedCount > 0 ? [{ key: 'archived' as FilterStatus, label: 'Archived', count: archivedCount }] : []),
  ];

  const renderListingCard = (listing: Property) => {
    const listingInquiries = getInquiriesForListing(listing.id);
    const views = listing.listingViewData?.totalViews || 0;
    return (
      <View key={listing.id} style={{ marginBottom: 14 }}>
        <ListingCard
          p={listing}
          views={views}
          inquiries={listingInquiries.length}
          verifiedHost={false}
          canFeature={false}
          menuOpen={menuOpenId === listing.id}
          onMenu={() => setMenuOpenId(menuOpenId === listing.id ? null : listing.id)}
          onClose={() => setMenuOpenId(null)}
          go={(k, params) => {
            if (k === 'WebHostListingDetail') return navigation.navigate('HostListingDetail', params);
            if (k === 'WebCreateListing') return navigation.navigate('CreateEditListing', params?.listingId ? { propertyId: params.listingId } : undefined);
            navigation.navigate(k as any, params);
          }}
          onTogglePause={() => pauseListing(listing.id)}
          onMarkRented={() => markAsRented(listing.id)}
          onMarkAvailable={() => markAsAvailable(listing.id)}
          onPublish={() => publishDuplicate(listing)}
          onDuplicate={() => duplicateListing(listing)}
          onArchive={() => archiveListing(listing.id)}
          onRestore={() => restoreListing(listing.id)}
          onDelete={() => permanentlyDeleteListing(listing.id)}
          onToggleFeatured={() => undefined}
        />
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: WAVE2_D3.canvas }]}>
      <AppHeader
        title="My listings"
        subtitle={`${nonArchivedListings.length} listing${nonArchivedListings.length !== 1 ? 's' : ''} · ${activeCount} active`}
        hideSeparator
        rightActions={
          <>
            {canUseAI ? <AIFloatingButton onPress={() => setShowAISheet(true)} position="inline" /> : null}
            <HeaderActionButton
              label="Add Listing"
              icon="plus"
              onPress={() => {
                const result = canAddListing(activeCount);
                if (!result.allowed) {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                  const hostPlanStr = getHostPlan() as string;
                  setListingUpgradePrompt(getUpgradePromptData('listing_limit_reached', hostPlanStr, {
                    used: activeCount,
                    limit: result.limit || activeCount,
                  }));
                  setShowLimitModal(true);
                  return;
                }
                navigation.navigate('CreateEditListing');
              }}
            />
          </>
        }
      />

      <View style={nb.controls}>
        <View style={nb.chips}>
          {filterTabs.map(tab => (
            <Pressable
              key={tab.key}
              style={[nb.chip, filter === tab.key && nb.chipActive]}
              onPress={() => setFilter(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: filter === tab.key }}
            >
              <Text style={[nb.chipText, filter === tab.key && nb.chipTextActive]}>{tab.label} ({tab.count})</Text>
            </Pressable>
          ))}
        </View>
        <View style={nb.right}>
          <Pressable style={nb.outlineBtn} onPress={() => navigation.navigate('Analytics')} accessibilityRole="button" accessibilityLabel="View analytics" testID="my-listings-view-analytics">
            <Text style={nb.btnText}>View analytics</Text>
          </Pressable>
          <Pressable
            style={nb.coralBtn}
            accessibilityRole="button"
            accessibilityLabel="New listing"
            testID="my-listings-new"
            onPress={() => {
              const result = canAddListing(activeCount);
              if (!result.allowed) {
                const hostPlanStr = getHostPlan() as string;
                setListingUpgradePrompt(getUpgradePromptData('listing_limit_reached', hostPlanStr, { used: activeCount, limit: result.limit || activeCount }));
                setShowLimitModal(true);
                return;
              }
              navigation.navigate('CreateEditListing');
            }}
          >
            <Text style={nb.btnText}>+ New listing</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.feed}
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
      >
        {filteredListings.length === 0 ? (
          <View style={styles.emptyState}>
            <Feather name="home" size={48} color={theme.textSecondary} />
            <Text style={styles.emptyTitle}>No listings found</Text>
            <Text style={styles.emptySub}>
              {filter === 'all' ? 'Tap "Add Listing" to create your first listing' : `No ${filter} listings`}
            </Text>
          </View>
        ) : (
          filteredListings.map(listing => renderListingCard(listing))
        )}
      </ScrollView>

      <ActionMenuSheet
        visible={!!menuFor}
        title={menuFor?.title || 'Listing'}
        actions={menuFor ? listingCardActions(getListingStatus(menuFor), { canBoost: canUseBoosts(getHostPlan() as HostPlan), hasExistingRoommates: (menuFor.existingRoommatesCount ?? 0) > 0 }).menu : []}
        onSelect={(a) => { if (menuFor) runListingAction(a.id, menuFor); }}
        onClose={() => setMenuFor(null)}
      />
      {canUseAI ? <RhomeAISheet
        visible={showAISheet}
        onDismiss={() => setShowAISheet(false)}
        screenContext="host_listings"
        contextData={{
          host: {
            totalListings: listings.length,
            activeListings: listings.filter(p => getListingStatus(p) === 'active').length,
            totalInquiries: inquiries.length,
            pendingInquiries: inquiries.filter(c => c.status === 'pending').length,
            totalViews: listings.reduce((sum, l) => sum + (l.listingViewData?.viewsToday || 0), 0),
            planName: getHostPlan() || 'starter',
          }
        }}
        onNavigate={(screen, params) => {
          try { navigation.navigate(screen as any, params); } catch {}
        }}
      /> : null}
      <PaywallSheet
        visible={showHostPaywall}
        featureName="More Listings"
        requiredPlan={getHostPlan() === 'starter' ? 'pro' : 'business'}
        role="host"
        onUpgrade={() => {
          setShowHostPaywall(false);
          const parent = navigation.getParent();
          if (parent) {
            parent.navigate('Dashboard', { screen: 'HostPricing' });
          }
        }}
        onDismiss={() => setShowHostPaywall(false)}
      />

      <Modal visible={showLimitModal} transparent animationType="fade" onRequestClose={() => setShowLimitModal(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center' }} onPress={() => { if (listingUpgradePrompt?.dismissible !== false) { setShowLimitModal(false); setListingUpgradePrompt(null); } }}>
          <View onStartShouldSetResponder={() => true}>
            {listingUpgradePrompt ? (
              <SmartUpgradePrompt
                data={listingUpgradePrompt}
                variant="card"
                onUpgrade={() => {
                  setShowLimitModal(false);
                  setListingUpgradePrompt(null);
                  const parent = navigation.getParent();
                  if (parent) parent.navigate('Dashboard', { screen: 'HostSubscription' });
                  else navigation.navigate('HostSubscription' as any);
                }}
                onDismiss={() => {
                  setShowLimitModal(false);
                  setListingUpgradePrompt(null);
                }}
              />
            ) : null}
          </View>
        </Pressable>
      </Modal>

      <OverageModal
        visible={showOverageModal}
        message={overageMessage}
        onCancel={() => setShowOverageModal(false)}
        onContinue={() => {
          setShowOverageModal(false);
          navigation.navigate('CreateEditListing');
        }}
      />

      {reviewsListingId ? (
        <Modal visible animationType="slide" presentationStyle="pageSheet">
          <PropertyReviewsScreen
            listingId={reviewsListingId}
            listingTitle={reviewsListingTitle}
            hostId={user?.id || ''}
            onClose={() => setReviewsListingId(null)}
          />
        </Modal>
      ) : null}

      <Modal
        visible={!!agentPickerListingId}
        transparent
        animationType="slide"
        onRequestClose={() => setAgentPickerListingId(null)}
      >
        <Pressable
          style={styles.agentPickerOverlay}
          onPress={() => setAgentPickerListingId(null)}
        >
          <View style={styles.agentPickerSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.agentPickerHandle} />
            <Text style={styles.agentPickerTitle}>Assign Agent</Text>
            <Text style={styles.agentPickerSubtitle}>
              Choose which agent handles this listing's inquiries and communication with renters.
            </Text>

            <Pressable
              style={[
                styles.agentPickerItem,
                !listings.find(l => l.id === agentPickerListingId)?.assigned_agent_id
                  ? styles.agentPickerItemSelected
                  : null,
              ]}
              onPress={async () => {
                if (!agentPickerListingId) return;
                try {
                  await reassignListingAgent(agentPickerListingId, '', user?.id);
                  setListings(prev =>
                    prev.map(l =>
                      l.id === agentPickerListingId
                        ? { ...l, assigned_agent_id: undefined }
                        : l
                    )
                  );
                } catch {}
                setAgentPickerListingId(null);
              }}
            >
              <View style={[styles.agentPickerAv, { backgroundColor: theme.borderFaint }]}>
                <Feather name="x" size={16} color={theme.textFaint} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.agentPickerName}>No Agent (Company handles)</Text>
              </View>
              {!listings.find(l => l.id === agentPickerListingId)?.assigned_agent_id ? (
                <Feather name="check-circle" size={18} color={theme.success} />
              ) : null}
            </Pressable>

            {companyAgents.map((agent) => {
              const isSelected = listings.find(l => l.id === agentPickerListingId)?.assigned_agent_id === agent.id;
              return (
                <Pressable
                  key={agent.id}
                  style={[
                    styles.agentPickerItem,
                    isSelected ? styles.agentPickerItemSelected : null,
                  ]}
                  onPress={async () => {
                    if (!agentPickerListingId) return;
                    try {
                      await reassignListingAgent(agentPickerListingId, agent.id, user?.id);
                      setListings(prev =>
                        prev.map(l =>
                          l.id === agentPickerListingId
                            ? { ...l, assigned_agent_id: agent.id }
                            : l
                        )
                      );
                    } catch {}
                    setAgentPickerListingId(null);
                  }}
                >
                  <View style={styles.agentPickerAv}>
                    {agent.avatar_url ? (
                      <Image source={{ uri: agent.avatar_url }} style={styles.agentPickerAvImg} />
                    ) : (
                      <Text style={styles.agentPickerAvText}>
                        {displayNameOf(agent, '').charAt(0).toUpperCase()}
                      </Text>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.agentPickerName}>{displayNameOf(agent, '')}</Text>
                  </View>
                  {isSelected ? <Feather name="check-circle" size={18} color={theme.success} /> : null}
                </Pressable>
              );
            })}

            {companyAgents.length === 0 ? (
              <View style={styles.agentPickerEmpty}>
                <Feather name="users" size={24} color={theme.textSecondary} />
                <Text style={styles.agentPickerEmptyText}>
                  No agents on your team yet. Invite agents from your Team page.
                </Text>
              </View>
            ) : null}
          </View>
        </Pressable>
      </Modal>
      {stateTermsModal}
      <WebToastHost />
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
  topTitle: { fontSize: 22, fontWeight: '800', color: theme.text, letterSpacing: -0.4 },
  topSub: { fontSize: 14, color: theme.textFaint, marginTop: 1 },
  aiGradientBtn: {
    width: 38, height: 38, borderRadius: 19,
    alignItems: 'center', justifyContent: 'center',
  },
  addBtn: {
    height: 38,
    borderRadius: 20,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  addBtnText: { fontSize: 14, fontWeight: '700', color: theme.text },

  filterTabs: {
    flexDirection: 'row',
    gap: 7,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  ftabActive: {
    height: 32,
    borderRadius: 20,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: ACCENT,
  },
  ftabInactive: {
    height: 32,
    borderRadius: 20,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.borderSubtle,
    borderWidth: 1,
    borderColor: theme.surface2,
  },
  ftabActiveText: { fontSize: 14, fontWeight: '600', color: theme.text },
  ftabInactiveText: { fontSize: 14, fontWeight: '600', color: theme.textFaint },
  ftabCountActive: {
    backgroundColor: theme.surface3,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  ftabCountInactive: {
    backgroundColor: theme.surface2,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  ftabCountText: { fontSize: 14, fontWeight: '700' },

  feed: { flex: 1, paddingHorizontal: 16 },

  card: {
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    borderRadius: 16,
    overflow: 'hidden',
  },
  cardPhoto: {
    position: 'relative',
    height: 160,
    overflow: 'hidden',
  },
  photoImage: {
    width: '100%',
    height: '100%',
  },
  photoPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#4B5563',
  },
  photoGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '60%',
  },
  statusBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    minHeight: 28,
    borderRadius: 8,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#111111',
  },
  statusBadgeText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#111111',
    letterSpacing: 0.2,
  },
  priceOnPhoto: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  priceText: {
    fontSize: 18,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: -0.3,
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  pricePeriod: {
    fontSize: 14,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.85)',
  },
  boostBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: '#F2F3F5',
    borderWidth: 1,
    borderColor: '#111111',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  boostBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: GOLD,
  },
  boostedPill: {
    position: 'absolute',
    top: 46,
    left: 12,
    backgroundColor: '#F2F3F5',
    borderWidth: 1,
    borderColor: '#111111',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  boostedPillText: {
    fontSize: 14,
    fontWeight: '700',
    color: palette.amberText,
  },

  cardBody: { padding: 14, paddingHorizontal: 15 },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#C62F28',
    letterSpacing: -0.2,
    lineHeight: 20,
    flex: 1,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(62,207,142,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(62,207,142,0.25)',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  verifiedBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#166534',
  },
  cardLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  cardLocationText: {
    fontSize: 14,
    color: theme.textFaint,
    flex: 1,
  },
  transitBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
    marginBottom: 6,
  },
  transitBadges: {
    flexDirection: 'row',
    gap: 3,
    flexWrap: 'wrap',
  },
  transitBadgeMore: {
    color: theme.textFaint,
    fontSize: 14,
    alignSelf: 'center',
    marginLeft: 2,
  },

  inquiryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,90,74,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.12)',
    borderRadius: 15,
    paddingVertical: 9,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  inquiryRowEmpty: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.surface1,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  inquiryRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  inqAvatars: { flexDirection: 'row' },
  inqMiniAv: {
    width: 30,
    height: 30,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: theme.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inqMiniAvMore: {
    backgroundColor: theme.surface3,
  },
  inqMiniAvText: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.text,
  },
  inquiryRowText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textMuted,
    flex: 1,
  },
  inquiryRowTextEmpty: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.textFaint,
    flex: 1,
  },

  statChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 12,
  },
  chipMuted: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.borderFaint,
    borderWidth: 1,
    borderColor: theme.surface2,
    borderRadius: 10,
    paddingVertical: 5,
    paddingHorizontal: 9,
  },
  chipMutedText: { fontSize: 14, fontWeight: '600', color: theme.textFaint },
  chipCoral: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,90,74,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.18)',
    borderRadius: 10,
    paddingVertical: 5,
    paddingHorizontal: 9,
  },
  chipCoralText: { fontSize: 14, fontWeight: '600', color: '#C62F28' },
  chipGreen: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(46,204,113,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(46,204,113,0.18)',
    borderRadius: 10,
    paddingVertical: 5,
    paddingHorizontal: 9,
  },
  chipGreenText: { fontSize: 14, fontWeight: '600', color: GREEN },
  chipRoom: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: '#F2F3F5',
    borderWidth: 1,
    borderColor: '#E4E6EB',
    borderRadius: 10,
    paddingVertical: 5,
    paddingHorizontal: 9,
  },
  chipRoomText: { fontSize: 14, fontWeight: '600' as const, color: '#4B5563' },
  chipEntire: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: 'rgba(255,176,0,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,176,0,0.18)',
    borderRadius: 10,
    paddingVertical: 5,
    paddingHorizontal: 9,
  },
  chipEntireText: { fontSize: 14, fontWeight: '600' as const, color: '#7A4B00' },

  statsButton: { minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,90,74,0.08)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.12)',
  },
  statsButtonText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#C62F28',
  },
  cardDivider: {
    height: 1,
    backgroundColor: theme.borderSubtle,
    marginBottom: 12,
  },

  actionRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  actPrimary: {
    flex: 1, minHeight: MIN_TAP, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: palette.coral, // ink on coral 6.13:1
  },
  actPrimaryText: { fontSize: 15, fontWeight: '700', color: palette.ink },
  actSecondary: {
    minHeight: MIN_TAP, paddingHorizontal: 16, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    borderWidth: 1, borderColor: theme.surface3,
  },
  actSecondaryText: { fontSize: 15, fontWeight: '600', color: theme.text },
  actMore: { width: MIN_TAP, height: MIN_TAP, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: theme.surface3 },
  actEdit: {
    paddingHorizontal: 10,
    height: 32,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: theme.borderSubtle,
    borderWidth: 1,
    borderColor: theme.surface3,
  },
  actEditText: { fontSize: 14, fontWeight: '700', color: theme.textMuted },
  actBoost: {
    paddingHorizontal: 10,
    height: 32,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,176,0,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,176,0,0.2)',
  },
  actBoostText: { fontSize: 14, fontWeight: '700', color: palette.amberText },
  actPause: {
    paddingHorizontal: 10,
    height: 32,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,165,0,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,165,0,0.2)',
  },
  actPauseText: { fontSize: 14, fontWeight: '700', color: ORANGE },
  actRented: {
    paddingHorizontal: 10,
    height: 32,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: 'rgba(46,204,113,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(46,204,113,0.2)',
  },
  actRentedText: { fontSize: 14, fontWeight: '700', color: GREEN },
  actOutreach: {
    paddingHorizontal: 10,
    height: 32,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,90,74,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,90,74,0.2)',
  },
  actOutreachText: { fontSize: 14, fontWeight: '700', color: theme.info },
  actDelete: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,77,77,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,77,77,0.18)',
  },
  actArchive: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(107,114,128,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(107,114,128,0.18)',
  },

  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.textFaint,
    marginTop: 16,
  },
  emptySub: {
    fontSize: 14,
    color: theme.textSecondary,
    marginTop: 8,
    textAlign: 'center',
  },
  reviewsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 2,
    marginTop: 4,
  },
  reviewsRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reviewsRowText: {
    fontSize: 14,
    color: theme.textMuted,
    fontWeight: '500',
  },

  agentBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 2,
  },
  agentMiniAv: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#34C75920',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  agentMiniAvImg: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  agentMiniAvText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.success,
  },
  agentMiniAvEmpty: {
    backgroundColor: theme.borderSubtle,
    borderWidth: 1,
    borderColor: theme.surface3,
  },
  agentBadgeText: {
    fontSize: 14,
    color: theme.textMuted,
    fontWeight: '500',
    flex: 1,
  },

  agentPickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  agentPickerSheet: {
    backgroundColor: theme.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 40,
    maxHeight: '70%',
  },
  agentPickerHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.surface3,
    alignSelf: 'center',
    marginBottom: 16,
  },
  agentPickerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.text,
    marginBottom: 4,
  },
  agentPickerSubtitle: {
    fontSize: 14,
    color: theme.textFaint,
    marginBottom: 20,
    lineHeight: 18,
  },
  agentPickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 4,
  },
  agentPickerItemSelected: {
    backgroundColor: 'rgba(34, 197, 94, 0.08)',
  },
  agentPickerAv: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#34C75920',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  agentPickerAvImg: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  agentPickerAvText: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.success,
  },
  agentPickerName: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.text,
  },
  agentPickerEmpty: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 30,
  },
  agentPickerEmptyText: {
    fontSize: 14,
    color: theme.textFaint,
    textAlign: 'center',
    maxWidth: 220,
    lineHeight: 18,
  },
});

const nb = StyleSheet.create({
  controls: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center', backgroundColor: B6.card, borderWidth: 1, borderColor: B6.lineStrong },
  chipActive: { backgroundColor: B6.ink, borderColor: B6.ink },
  chipText: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.ink },
  chipTextActive: { color: '#FFFFFF' },
  right: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  outlineBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center', backgroundColor: B6.card, borderWidth: 1.5, borderColor: B6.lineStrong },
  coralBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center', backgroundColor: B6.coral },
  btnText: { ...B6_BODY, fontSize: 15, fontWeight: '600', color: B6.ink },
});
