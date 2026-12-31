import { SUPER_EXPLAINER } from '../../constants/boostVsSuperCopy';
import { SuperStarIcon } from '../../components/superMessage/SuperStarIcon';
import { showTransitOverride } from '../../utils/locationMiniMap';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useGlassTabBarDockReplacement } from '../../components/navigation/glassTabBarDock';
import { SaveHeartIcon } from '../../components/ui/SaveHeartIcon';
import { getAuthUser } from '../../lib/authUser';
import { formatFriendlyMoveInDate } from '../../utils/dateUtils';
import { DepositLine } from '../../components/DepositRow';
import { stripDepositLines } from '../../utils/money';
import { View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator, useWindowDimensions, Platform } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { C, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { getListing, mapListingToProperty, recordListingView } from '../../services/listingService';
import { Property } from '../../types/models';
import { useSavedListings } from './hooks/useSavedListings';
import { notify } from './_actions';
import { SuperMessageComposerModal } from '../../components/superMessage/SuperMessageComposerModal';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { safeInitials } from '../../utils/displayName';
import { startListingInquiry, fetchHostSummary, fetchListingReviews } from '../../services/listingInquiryService';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { recordPiBrowseContext } from '../../utils/piStarterPrompts';
import { ReportBlockSheet } from '../../components/ReportBlockSheet';
import { reportListing } from '../../services/moderationService';
import WebWalkScoreRow from '../../components/web/WebWalkScoreRow';
import { useMyTransit } from '../../hooks/useMyTransit';
import { transitForCard } from '../../utils/transitFit';
import { PiAskListingBreakdown } from '../../components/pi/PiAskListingBreakdown';
import ApartmentFitRow from '../../components/ApartmentFitRow';
import { FitWithHostRow } from '../../components/HostMatchScore';
import { SharedHomePreferencePublicBadge } from '../../components/SharedLivingGenderPrefControl';
import { useMyApartmentFit } from '../../hooks/useMyApartmentFit';
import ApartmentInquirySheet from '../../components/wholeApartment/ApartmentInquirySheet';
import { isWholeUnit, isGroupSeekerProfile } from '../../utils/wholeApartment';
import { getMyGroups } from '../../services/groupService';
import { getGroupVotes, setGroupVote, groupShortlistFromTallies } from '../../services/groupFeaturesService';
import { piAskListingPrompt } from '../../utils/piPrefill';
import { piAskListingParams } from '../../utils/piNearbyChips';
import { amenityDisplayLabel, amenityIcon } from '../../constants/amenities';
import { Feather } from '@expo/vector-icons';
import { WEB_WHOLE_PALETTE } from './_wholePalette';
import { ROOMS_FOR_RENT_ENABLED } from '../../constants/roomsForRentFlag';
import { fetchListingRooms, fetchMyRoomInterests } from '../../services/listingRoomsService';
import { roomsCardPrice, roomsNextAvailable, roomsTotalText, openRooms, type ListingRoom } from '../../utils/roomsForRent';
import RoomsList from '../../components/rooms/RoomsList';
import RoomInterestSheet from '../../components/rooms/RoomInterestSheet';
import { getRhomeColors, getListingTypeTagLabel } from '../../theme/rhomeTokens';
import { ListingTypeTag, AttributeChips } from '../../components/ui/DirectionACard';
import { leaseTermLabel } from '../../utils/leaseTerm';
import { nameWithAge, liveInHostAgeForListing } from '../../utils/ageDisplay';
import ApplicationDraftSheet from '../../components/ApplicationDraftSheet';
import { PI_DRAFT_COPY } from '../../constants/piDraftCopy';
import { canShowApplicationDraft } from '../../utils/applicationDraft';
import { LIGHT as WA_LIGHT } from '../../components/wholeApartment/ui';
import { ApartmentCardPhotoActions } from '../../components/ApartmentCardPhotoActions';
import { ShareToGroupButton } from '../../components/groupShare/ShareToGroupButton';
import { saveWithGroupChoice } from '../../components/groupShare/SaveDestinationSheet';
import { ApartmentCardActionBar } from '../../components/ApartmentCardActionBar';
import { ApartmentCardMetaBadges } from '../../components/ApartmentCardMetaBadges';
import { PiBadge, PI_POWERED_LABEL } from '../../components/ui/PiBadge';
import {
  formatPerPersonSplit,
  formatUpfrontCostTag,
  formatFreshnessBadge,
  shareListing,
} from '../../utils/apartmentCardMeta';
import { sendListingInterest } from '../../services/listingInterestService';
import { fetchListingInterestCounts, fetchMyInterestedListingIds } from '../../services/listingInterestCountService';
import { useWebProfileGate } from '../../components/web/WebFeatureGateModal';
import { QuickMatchQuestionPrompt } from '../../components/QuickMatchQuestionModal';
import { recordQuickMatchListing } from '../../utils/quickMatchQuestions';
import { hideListingForSession } from '../../utils/hiddenListingsSession';
import { APT_D3 as D3, APT_D3_FONT_DISPLAY, APT_D3_FONT_BODY } from '../../components/listingDetail/apartmentDetailD3';
import { AreaSpotlightCard } from '../../components/listingDetail/AreaSpotlightCard';
import { LeaseDetailsCard } from '../../components/listingDetail/LeaseDetailsCard';
import { GettingAround } from '../../components/listingDetail/GettingAround';
import { AllPhotosModal, DetailThumbnails, ShowAllPhotosBadge } from '../../components/listingDetail/DetailGallery';
import { AskPiPill, FocusedRail } from '../../components/listingDetail/DetailActions';
import { enforcePiProximity } from '../../supabase/functions/_shared/piProximity';

type R = RouteProp<{ WebListingDetail: { listingId: string } }, 'WebListingDetail'>;
const LIGHT = getRhomeColors('light');

function fmtPrice(n?: number) {
  return typeof n === 'number' && n > 0 ? `$${n.toLocaleString()}/mo` : 'Price on request';
}

function fmtMeta(p: Property) {
  const bits: string[] = [];
  if (p.bedrooms != null) bits.push(p.bedrooms === 0 ? 'Studio' : `${p.bedrooms} BR`);
  if (p.bathrooms != null) bits.push(`${p.bathrooms} BA`);
  if (p.sqft) bits.push(`${p.sqft.toLocaleString()} sqft`);
  return bits.join(' · ');
}

function fmtLoc(p: Property) {
  return [p.neighborhood, p.city, p.state].filter(Boolean).join(', ');
}

export default function WebListingDetailScreen() {
  const route = useRoute<R>();
  const nav = useNavigation<any>();
  // Phone-width web: stack the sidebar under the details instead of squeezing a fixed 340px column beside them.
  const narrow = useWindowDimensions().width < 900;
  const { listingId } = route.params || ({} as any);
  const { user: authUser } = useAuth();
  const [reportOpen, setReportOpen] = useState(false);

  const [property, setProperty] = useState<Property | null>(null);
  // Pi intelligent starter pills: remember coarse browse context (listing kind + neighborhood only).
  useEffect(() => {
    if (!property?.id) return;
    recordPiBrowseContext(authUser?.id, { topic: 'listing', whole: isWholeUnit(property as any), neighborhood: property.neighborhood ?? null }).catch(() => { /* ignore */ });
    recordQuickMatchListing(property.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [property?.id]);
  const [loading, setLoading] = useState(true);
  const [hostProfile, setHostProfile] = useState<{ id: string; name: string; photo?: string; rating?: number; age?: number | null; hostType?: string | null; role?: string | null } | null>(null);
  const [reviews, setReviews] = useState<Array<{ id: string; rating: number; comment: string; author?: string; created_at?: string }>>([]);
  const [activePhoto, setActivePhoto] = useState(0);
  const [allPhotosOpen, setAllPhotosOpen] = useState(false);
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});
  const { isSaved, toggle } = useSavedListings();
  const { guard: guardProfileGate, gateModal } = useWebProfileGate();
  const groupSeeker = isGroupSeekerProfile(authUser);
  const [myGroupId, setMyGroupId] = useState<string | null>(null);
  const [onGroupShortlist, setOnGroupShortlist] = useState(false);
  const [myShortlistVote, setMyShortlistVote] = useState(false);
  const [shortlistBusy, setShortlistBusy] = useState(false);
  useEffect(() => {
    if (!groupSeeker || !authUser?.id) { setMyGroupId(null); setOnGroupShortlist(false); return; }
    let alive = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const loadGroup = (attempt: number) => {
      getMyGroups(authUser.id).then((gs: any[]) => {
        if (!alive) return;
        if (Array.isArray(gs) && gs[0]?.id) setMyGroupId(gs[0].id);
        else { setMyGroupId(null); setOnGroupShortlist(false); }
      }).catch(() => {
        if (alive && attempt < 1) retryTimer = setTimeout(() => loadGroup(attempt + 1), 1200);
      });
    };
    loadGroup(0);
    return () => { alive = false; if (retryTimer) clearTimeout(retryTimer); };
  }, [groupSeeker, authUser?.id]);
  useEffect(() => {
    if (!myGroupId || !authUser?.id || !property?.id) { setOnGroupShortlist(false); return; }
    let alive = true;
    getGroupVotes(myGroupId, authUser.id).then((tallies) => {
      if (alive) {
        // Pass 19: "on group shortlist" = any group member shortlisted it (by group_id), matching /WebMyGroup.
        const { group, mine } = groupShortlistFromTallies(tallies);
        setOnGroupShortlist(group.has(property.id));
        setMyShortlistVote(mine.has(property.id));
      }
    }).catch(() => { /* keep previous state on transient error */ });
    return () => { alive = false; };
  }, [myGroupId, authUser?.id, property?.id]);
  const onToggleGroupShortlist = useCallback(async () => {
    if (!myGroupId || !authUser?.id || !property?.id || shortlistBusy) return;
    if (onGroupShortlist && !myShortlistVote) {
      notify('Already on your group shortlist (added by a group member).');
      return;
    }
    const removing = myShortlistVote;
    setShortlistBusy(true);
    try {
      await setGroupVote(myGroupId, property.id, authUser.id, removing ? null : 'yes');
      setOnGroupShortlist(!removing);
      setMyShortlistVote(!removing);
      notify(removing ? 'Removed from your group shortlist' : 'Added to your group shortlist');
    } catch (e: any) {
      notify(e?.message ? `Could not update group shortlist: ${e.message}` : 'Could not update group shortlist right now.');
    } finally {
      setShortlistBusy(false);
    }
  }, [myGroupId, authUser?.id, property?.id, onGroupShortlist, shortlistBusy]);
  const myTransit = useMyTransit();
  const myFit = useMyApartmentFit();
  // Rooms for rent (draft 195, flag on): each room's own price / date / status, and the renter's own room picks.
  const [rooms, setRooms] = useState<ListingRoom[]>([]);
  const [myRoomIds, setMyRoomIds] = useState<string[]>([]);
  const [roomSheet, setRoomSheet] = useState<{ roomId: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!listingId) { setLoading(false); return; }
      try {
        const raw = await getListing(listingId);
        if (cancelled || !raw) return;
        const p = mapListingToProperty(raw);
        // If the viewer is the listing's host, redirect to host detail view
        try {
          const { data: { user: viewer } } = await getAuthUser();
          if (viewer?.id && p.hostId && viewer.id === p.hostId) {
            nav.replace?.('WebHostListingDetail', { listingId });
            return;
          }
        } catch { /* ignore — show renter view */ }
        setProperty(p);
        if (ROOMS_FOR_RENT_ENABLED) {
          fetchListingRooms(listingId).then((rs) => { if (!cancelled) setRooms(rs); }).catch(() => {});
          if (authUser?.id) fetchMyRoomInterests(listingId, authUser.id).then((ids) => { if (!cancelled) setMyRoomIds(ids); }).catch(() => {});
        }
        // Count the view for host analytics (record_listing_view skips the host and keeps one view per renter per day).
        if (authUser?.id) {
          recordListingView(authUser.id, listingId).catch(() => {});
          // Check if the renter already sent a listing inquiry/message so the CTA shows "sent" across reloads.
          if (authUser.id !== p.hostId) {
            void Promise.resolve(supabase.from('matches').select('id').eq('listing_id', listingId).or(`user_id_1.eq.${authUser.id},user_id_2.eq.${authUser.id}`).limit(1).maybeSingle())
              .then(({ data: m }) => { if (!cancelled && m?.id) { setInquirySent(true); setInquiryMatchId(m.id); } })
              .catch(() => {});
          }
        }

        if (p.hostId) {
          try {
            const host = await fetchHostSummary(p.hostId);
            if (host && !cancelled) setHostProfile(host);
          } catch (e: any) { console.warn('[WebListingDetail] host load failed', e?.message || e); }
        }

        try {
          const r = await fetchListingReviews(listingId);
          if (!cancelled) setReviews(r);
        } catch (e: any) { console.warn('[WebListingDetail] reviews load failed', e?.message || e); }
      } catch (e: any) {
        console.warn('[WebListingDetail] load failed', e?.message || e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [listingId]);

  const onSave = useCallback(async () => {
    if (!property) return;
    if (!authUser?.id) {
      // Option H1 browse-before-signup: prompt a free account instead of a misleading "Saved" toast.
      notify('Sign up to save rooms and unlock roommate swiping.');
      try { nav.navigate('WebSignUp' as any); } catch { /* no-op */ }
      return;
    }
    // Parity with native ExploreScreen.toggleSave: saving needs the Silver profile tier.
    if (!guardProfileGate('save_listing')) return;
    const wasSaved = isSaved(property.id);
    if (!wasSaved) recordQuickMatchListing(property.id);
    const done = await saveWithGroupChoice({ userId: authUser.id, listingId: property.id, isSaved: wasSaved, toggle: () => toggle(property.id) });
    if (done !== false) notify(wasSaved ? 'Removed from saved' : 'Saved to your list');
  }, [property, isSaved, toggle, authUser?.id]);

  // CTO-55: whole-unit listings use the tour request / message sheet (draft 161).
  const [aptSheet, setAptSheet] = useState<null | 'tour' | 'message'>(null);
  const [inquiryMatchId, setInquiryMatchId] = useState<string | null>(null);
  const [inquirySent, setInquirySent] = useState(false);
  // CTO-145: renter-side Application Draft Helper (prefill-only).
  const [draftOpen, setDraftOpen] = useState(false);
  const monFlags = useMonetizationFlags();
  const [superHostOpen, setSuperHostOpen] = useState(false);
  const [superHostSent, setSuperHostSent] = useState(false);

  const onContact = useCallback(async () => {
    if (!property?.hostId) return;
    try {
      const { data: { user } } = await getAuthUser();
      if (!user) {
        notify('Create a free account to message this host directly.');
        nav.navigate('WebSignUp' as any);
        return;
      }
      const matchId = await startListingInquiry(user.id, property.hostId, property.id);
      nav.navigate('WebChat', { matchId, otherId: property.hostId, otherName: hostProfile?.name || property.hostName, listingId: property.id, listingTitle: property.title });
    } catch (e: any) {
      notify(e?.message || 'Could not start conversation');
    }
  }, [property, hostProfile, nav]);

  // Apartment Detail D3 (Dec 27 2026): A1 continuity — Interested / Super use the same interest service as the A1 card.
  const [detailInterested, setDetailInterested] = useState(false);
  const [detailInterestCount, setDetailInterestCount] = useState(0);
  const [interestBusy, setInterestBusy] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  useEffect(() => {
    if (!listingId) return;
    let alive = true;
    fetchListingInterestCounts([listingId]).then((m) => { if (alive) setDetailInterestCount(m[listingId] ?? 0); }).catch(() => {});
    return () => { alive = false; };
  }, [listingId]);
  useEffect(() => {
    if (!listingId || !authUser?.id) { setDetailInterested(false); return; }
    let alive = true;
    fetchMyInterestedListingIds(authUser.id).then((ids) => { if (alive) setDetailInterested(ids.has(listingId)); }).catch(() => {});
    return () => { alive = false; };
  }, [listingId, authUser?.id]);

  const detailWinW = useWindowDimensions().width;
  // CTO-233: on mobile web (<768) the dock replaces the glass tab bar and sits at the bottom of the screen.
  const dockReplacesTabBar = Platform.OS === 'web' && detailWinW < 768 && !loading && !!property;
  useGlassTabBarDockReplacement(dockReplacesTabBar);
  const [dockHeight, setDockHeight] = useState(0);

  if (loading) {
    return (
      <WebPage bg={D3.canvas}>
        <View style={st.center}><ActivityIndicator color={C.primary} /></View>
      </WebPage>
    );
  }
  if (!property) {
    return (
      <WebPage bg={D3.canvas}>
        <Card style={{ padding: 24 }}>
          <H2 style={{ marginBottom: 8 }}>Listing not found</H2>
          <Sub>This listing may have been removed.</Sub>
          <View style={{ height: 16 }} />
          <Button label="Back to Explore" onPress={() => nav.navigate('WebExplore')} />
        </Card>
      </WebPage>
    );
  }

  const photos = property.photos?.length ? property.photos : [];
  const hasRooms = ROOMS_FOR_RENT_ENABLED && rooms.length > 0;
  const roomsPriceLoaded = hasRooms ? roomsCardPrice({ rooms }) : null;
  // Pass 22: when rooms are not priced one by one, listings.price is the TOTAL for the open rooms.
  // Show the per-room amount for a private/shared room listing with more than one open room.
  const openRoomCount = Number((property as any)?.rooms_available ?? (property as any)?.openRoomsCount ?? 0);
  const totalRent = Number(property?.price ?? 0);
  const splitTotal = !roomsPriceLoaded && !isWholeUnit(property as any) && openRoomCount > 1 && totalRent > 0;
  const roomsPrice = roomsPriceLoaded ?? (splitTotal ? `≈ $${Math.round(totalRent / openRoomCount).toLocaleString()}/room` : null);
  const splitTotalNote = splitTotal ? `$${Math.round(totalRent).toLocaleString()}/mo total for ${openRoomCount} open rooms` : null;
  const roomsTotal = hasRooms ? roomsTotalText(rooms) : null;
  const fitListing = hasRooms ? { ...property, rooms } : property;
  const myFitResult = myFit.fitFor(fitListing);
  const bestRoomId = myFitResult && myFitResult.status === 'ok' ? myFitResult.bestRoomId ?? null : null;
  const nextRoomDate = hasRooms ? roomsNextAvailable(rooms) : null;
  const canPickRooms = hasRooms && openRooms(rooms).length > 0 && authUser?.id !== property.hostId;
  const saved = isSaved(property.id);
  const typeTag = getListingTypeTagLabel(property.roomTypeRaw || property.roomType, isWholeUnit(property as any));
  const mosaic = photos.slice(0, 4);
  const transit = transitForCard({ coordinates: (property as any).coordinates, lat: (property as any).lat, lng: (property as any).lng, neighborhood: property.neighborhood, transitInfo: property.transitInfo }, myTransit);
  const leaseLabel = property.leaseTerm ? leaseTermLabel(property.leaseTerm) : null;
  const moveInLabel = (nextRoomDate || property.availableDate) ? formatFriendlyMoveInDate(nextRoomDate || property.availableDate) : null;
  const typeFacts = [
    property.roomType === 'entire' || isWholeUnit(property as any) ? 'WHOLE UNIT' : property.roomType === 'shared_room' ? 'SHARED ROOM' : 'PRIVATE ROOM',
    property.bathrooms != null ? (property.bathrooms === 1 ? '1 BATH' : `${property.bathrooms} BATH`) : null,
  ].filter(Boolean).join(' · ');


  const goBackToDiscover = () => {
    try { if (nav.canGoBack()) nav.goBack(); else nav.navigate('WebDiscover' as any); }
    catch { try { nav.navigate('WebDiscover' as any); } catch { /* no-op */ } }
  };
  const whole = isWholeUnit(property as any);
  const isOwnListing = !!authUser?.id && authUser.id === property.hostId;
  const priceText = roomsPrice ?? fmtPrice(property.price);
  const perPerson = formatPerPersonSplit({
    monthlyRent: property.price,
    bedroomsNum: property.bedroomsNum ?? property.bedrooms,
    roomType: property.roomType,
    roomTypeRaw: property.roomTypeRaw,
    listingType: (property as any).listing_type,
    perRoomPrice: !!roomsPriceLoaded,
  } as any);
  const metaInput = {
    monthlyRent: property.price,
    price: property.price,
    depositMode: property.depositMode,
    securityDeposit: property.securityDeposit,
    description: property.description,
    amenities: property.amenities,
    noFee: (property as any).noFee ?? (property as any).no_fee,
    brokerFee: (property as any).brokerFee ?? (property as any).broker_fee,
  } as any;
  const upfront = formatUpfrontCostTag(metaInput);
  const freshness = formatFreshnessBadge(property.createdAt);
  const description = stripDepositLines(property.description);
  const specsBits = [fmtMeta(property), moveInLabel ? `${nextRoomDate ? 'First room available' : 'Available'} ${moveInLabel}` : null].filter(Boolean) as string[];
  const showDraft = canShowApplicationDraft({ viewer: authUser as any, listing: { hostId: property.hostId, assignedAgentId: (property as any).assigned_agent_id } });
  const showGroupShortlist = groupSeeker && !!myGroupId;
  const hostName = hostProfile?.name || property.hostName || 'Host';
  const hostDisplayName = nameWithAge(hostName, liveInHostAgeForListing({ ...(property as any), hostType: (property as any).hostType ?? hostProfile?.hostType ?? null }, hostProfile as any));
  const hostRole = hostProfile?.hostType === 'company' || (property as any).hostType === 'company' ? 'Property Management' : hostProfile?.hostType === 'agent' || (property as any).hostType === 'agent' ? 'Licensed Agent' : 'Host';
  const photoCount = photos.length;
  const heroPhoto = photos[activePhoto] ?? photos[0];
  const openPi = () => nav.navigate('WebAIAssistant' as any, piAskListingParams(piAskListingPrompt({ title: property.title, neighborhood: property.neighborhood, whole }), property.id));
  const openMap = () => nav.navigate('WebExplore', { focusListingId: property.id });
  const openReport = () => (authUser ? setReportOpen(true) : notify('Sign in to report a listing'));
  const openFairHousing = () => { try { nav.navigate('WebFairHousing' as any); } catch { /* no-op */ } };
  const openHostProfile = () => { if (property.hostProfileId) nav.navigate('WebHostPublicProfile', { hostId: property.hostProfileId }); };
  const onShareListing = async () => {
    const outcome = await shareListing({ id: property.id, title: property.title, neighborhood: property.neighborhood, priceLabel: priceText });
    if (outcome === 'copied') notify('Listing link copied');
  };
  const onHideListing = () => {
    hideListingForSession(property.id);
    notify(`Hidden ${property.title || 'listing'}.`);
    goBackToDiscover();
  };
  const onDetailInterest = async (superInterest: boolean) => {
    if (!authUser?.id) { nav.navigate('Login'); return; }
    if (isOwnListing) { notify('This is your own listing.'); return; }
    if (canPickRooms && !superInterest) {
      setRoomSheet({ roomId: myRoomIds[0] || bestRoomId });
      return;
    }
    if (!superInterest && (detailInterested || myRoomIds.length > 0)) {
      notify('Interest already sent to the host.');
      return;
    }
    if (!property.hostId) { notify('This listing is missing its host. Please try again later.'); return; }
    if (interestBusy) return;
    const already = detailInterested;
    setInterestBusy(true);
    if (!already) {
      setDetailInterested(true);
      setDetailInterestCount((c) => c + 1);
    }
    try {
      const res = await sendListingInterest({
        renterId: authUser.id,
        hostId: property.hostId,
        listingId: property.id,
        listingTitle: property.title || property.neighborhood,
        superInterest,
      });
      if (!res.ok) {
        if (!already) {
          setDetailInterested(false);
          setDetailInterestCount((c) => Math.max(0, c - 1));
        }
        notify(res.message || 'Could not send interest right now.');
        return;
      }
      notify(superInterest ? 'Super message sent!' : 'Interest sent to host!');
    } finally {
      setInterestBusy(false);
    }
  };
  const interestedNow = detailInterested || myRoomIds.length > 0;
  const tourPress = () => {
    if (!authUser) { nav.navigate('Login'); return; }
    if (inquirySent && inquiryMatchId) { nav.navigate('WebMessages', { matchId: inquiryMatchId }); return; }
    setAptSheet('tour');
  };
  const showTour = whole && !isOwnListing;
  const showWholeMessage = whole && !isOwnListing;

  const cardShadow = Platform.OS === 'web' ? ({ boxShadow: '0 2px 8px rgba(17,17,17,0.06)' } as any) : null;

  // ---------- Gallery ----------
  const gallery = (
    <View testID="apt-detail-gallery">
      <View style={[st.hero, narrow && { height: 280 }, cardShadow]}>
        <View style={st.heroClip}>
          {heroPhoto && !brokenPhotos[heroPhoto] ? (
            <Image
              source={{ uri: heroPhoto }}
              style={st.heroImg}
              resizeMode="cover"
              accessibilityLabel={`Photo ${activePhoto + 1} of ${property.title || 'listing'}`}
              onError={() => { const u = heroPhoto; if (u) setBrokenPhotos((b) => ({ ...b, [u]: true })); }}
            />
          ) : (
            <View style={st.heroEmptyWrap}><Text style={st.heroEmpty}>No photo</Text></View>
          )}
        </View>
        <View style={st.heroTopLeft} pointerEvents="none">
          <ListingTypeTag label={typeTag} variant="photoFrosted" />
        </View>
        <ApartmentCardPhotoActions
          listingId={property.id}
          title={property.title}
          neighborhood={property.neighborhood}
          priceLabel={priceText}
          onShare={onShareListing}
          onHide={onHideListing}
          shareTestID="apt-detail-share"
          hideTestID="apt-detail-hide"
        />
        {photoCount > 1 ? (
          <>
            <Pressable
              onPress={() => setActivePhoto((activePhoto - 1 + photoCount) % photoCount)}
              style={[st.arrow, { left: 12 }]}
              accessibilityRole="button"
              accessibilityLabel="Previous photo"
            >
              <Feather name="chevron-left" size={20} color={D3.ink} />
            </Pressable>
            <Pressable
              onPress={() => setActivePhoto((activePhoto + 1) % photoCount)}
              style={[st.arrow, { right: 12 }]}
              accessibilityRole="button"
              accessibilityLabel="Next photo"
            >
              <Feather name="chevron-right" size={20} color={D3.ink} />
            </Pressable>
            <View style={[st.dots, narrow && { bottom: 66 }]} pointerEvents="none">
              {photos.map((_, i) => <View key={i} style={[st.dot, i === activePhoto && st.dotActive]} />)}
            </View>
          </>
        ) : null}
        <ShowAllPhotosBadge count={photoCount} onPress={() => setAllPhotosOpen(true)} />
        {photoCount > 0 ? (
          <View style={st.counter} pointerEvents="none" testID="photo-counter">
            <Text style={st.counterText}>{activePhoto + 1} / {photoCount}</Text>
          </View>
        ) : null}
      </View>
      <DetailThumbnails photos={photos} active={activePhoto} onSelect={setActivePhoto} onShowAll={() => setAllPhotosOpen(true)} />
      <AllPhotosModal photos={photos} visible={allPhotosOpen} onClose={() => setAllPhotosOpen(false)} onPick={setActivePhoto} title={property.title} />
    </View>
  );

  // ---------- Summary card ----------
  const summary = (
    <View style={[st.card, cardShadow]} testID="apt-detail-summary">
      <View style={st.priceRow}>
        <Text style={[st.price, narrow && { fontSize: 26 }]} testID={roomsPrice ? 'detail-rooms-from' : undefined}>{priceText}</Text>
        {property.neighborhood ? <Text style={st.priceHood} numberOfLines={1}>· {property.neighborhood}</Text> : null}
        {perPerson ? (
          <View style={st.perPersonPill} testID="apt-detail-per-person">
            <Text style={st.perPersonText}>{perPerson.label}</Text>
          </View>
        ) : null}
        {roomsTotal || splitTotalNote ? <Text style={st.roomsTotal} testID="detail-rooms-total">{roomsTotal || splitTotalNote}</Text> : null}
        {property.host_badge ? (
          <Badge variant="success">{property.host_badge.replace(/_/g, ' ')}</Badge>
        ) : null}
      </View>
      <Text style={[st.title, narrow && { fontSize: 19 }]} accessibilityRole="header">{property.title || 'Untitled listing'}</Text>
      {specsBits.length ? <Text style={st.specs}>{specsBits.join(' · ')}</Text> : null}
      <View style={st.locRow}>
        <Feather name="map-pin" size={15} color={D3.muted} />
        <Text style={st.locText}>{fmtLoc(property)}</Text>
        <ListingTypeTag label={typeTag} />
        {property.hostLivesIn ? <Text style={st.hostLives}>Host lives here</Text> : null}
                  <SharedHomePreferencePublicBadge
                    listingType={property.listing_type ?? (property as any).listingType}
                    liveInAttested={property.liveInAttested}
                    hostLivesIn={property.hostLivesIn}
                    liveInPrefSuspended={property.liveInPrefSuspended}
                    preferredTenantGender={property.sharedHomeGenderPref} showFootnote={false} />
      </View>
      <SharedHomePreferencePublicBadge
                    listingType={property.listing_type ?? (property as any).listingType}
                    liveInAttested={property.liveInAttested}
                    hostLivesIn={property.hostLivesIn}
                    liveInPrefSuspended={property.liveInPrefSuspended}
                    preferredTenantGender={property.sharedHomeGenderPref} footnoteOnly />
      {(upfront || freshness || detailInterestCount > 0) ? (
        <View style={{ marginTop: 10 }}>
          <ApartmentCardMetaBadges upfrontCostTag={upfront} freshnessBadge={freshness} interestCount={detailInterestCount} testIDPrefix="apt-detail-meta" />
        </View>
      ) : null}
      <DepositLine property={property} color={D3.ink2} />
      {narrow && description ? (
        <View style={st.aboutInline}>
          <Text style={st.cardTitle}>About this listing</Text>
          <Text style={st.desc}>{description}</Text>
        </View>
      ) : null}
    </View>
  );

  // ---------- About (desktop left column) ----------
  const about = !narrow && description ? (
    <View style={[st.card, cardShadow]}>
      <Text style={st.cardTitle}>About this listing</Text>
      <Text style={st.desc}>{description}</Text>
    </View>
  ) : null;

  // ---------- THE APARTMENT ledger ----------
  const ledger = (
    <View style={[st.card, cardShadow]} testID="apt-detail-ledger">
      <Text style={st.ledgerTitle}>{isWholeUnit(property as any) ? "THE APARTMENT" : "THE ROOM"}</Text>
      {[
        ['RENT', priceText],
        moveInLabel ? ['MOVE-IN', moveInLabel.toUpperCase()] : null,
        leaseLabel ? ['LEASE', leaseLabel.toUpperCase()] : null,
        ['TYPE', typeFacts],
        property.hostLivesIn ? ['HOST', 'HOST LIVES HERE'] : null,
      ].filter(Boolean).map((row) => (
        <View key={(row as string[])[0]} style={st.ledgerRow}>
          <Text style={st.ledgerKey}>{(row as string[])[0]}</Text>
          <Text style={st.ledgerVal}>{(row as string[])[1]}</Text>
        </View>
      ))}
      {property.amenities?.length ? <AttributeChips items={property.amenities.slice(0, 5).map((a) => amenityDisplayLabel(a))} /> : null}
    </View>
  );

  // ---------- Rooms for rent ----------
  const roomsCard = hasRooms ? (
    <View style={[st.card, cardShadow]}>
      <Text style={st.cardTitle}>Rooms for rent</Text>
      <RoomsList p={WEB_WHOLE_PALETTE} rooms={rooms} bestRoomId={bestRoomId} myRoomIds={myRoomIds} onPickRoom={canPickRooms ? (roomId) => (authUser ? setRoomSheet({ roomId }) : nav.navigate('Login')) : undefined} />
      {property.depositMode === 'amount' && property.securityDeposit ? (
        <Text style={st.subNote}>Security deposit ${property.securityDeposit.toLocaleString('en-US')}. In New York it is never more than one month's rent for your room.</Text>
      ) : null}
      {canPickRooms ? (
        <View style={{ marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button label={myRoomIds.length ? 'Change my room choice' : "I'm Interested in a room"} onPress={() => (authUser ? setRoomSheet({ roomId: myRoomIds[0] || bestRoomId }) : nav.navigate('Login'))} />
        </View>
      ) : null}
    </View>
  ) : null;

  // ---------- Amenities & lease highlights ----------
  const amenities = property.amenities?.length ? (
    <View style={[st.card, cardShadow]} testID="apt-detail-amenities">
      <Text style={st.cardTitle}>Amenities & lease highlights</Text>
      <View style={st.amenGrid}>
        {property.amenities.map((a) => (
          <View key={a} style={[st.amenItem, narrow && { width: '48%' }]}>
            <View style={st.amenIcon}><Feather name={amenityIcon(a) as any} size={15} color={D3.ink} /></View>
            <Text style={st.amenText}>{amenityDisplayLabel(a)}</Text>
          </View>
        ))}
      </View>
    </View>
  ) : null;

  // ---------- Location, transit & neighborhood scores ----------
  const t = transit;
  const hasTransit = !!(t.view || t.commuteMin || property.transitInfo?.stops?.length);
  const hasScores = property.walkScore != null || property.transitScore != null;
  const location = (
    <View style={[st.card, cardShadow]} testID="apt-detail-location">
      <Text style={st.cardTitle}>{narrow ? 'Location & transit' : 'Location, transit & neighborhood scores'}</Text>
      <View style={[st.locRow, { marginTop: 4 }]}>
        <Feather name="map-pin" size={15} color={D3.muted} />
        <Text style={st.locText}>{fmtLoc(property)}</Text>
      </View>
      <GettingAround listing={property as any} desktop={!narrow} fallbackLines={(t.view?.lines || []).map((l: any) => l.line)} />
      {hasTransit && t.commuteMin ? (
        <View style={{ marginTop: 8 }}>
          <Text style={[st.subNote, { color: D3.link, fontWeight: '700' }]}>About {t.commuteMin} min to work</Text>
          <Text style={st.subNote}>Estimated by subway and walking from your private work location. Buses and exact door-to-door times are not included.</Text>
        </View>
      ) : null}
      {showTransitOverride(property as any) ? <Text style={st.subNote}>{enforcePiProximity(String(property.transitInfo?.manualOverride))}</Text> : null}
      {hasScores ? (
        <View style={{ marginTop: 14 }}>
          <Text style={st.subHead}>Neighborhood scores</Text>
          <WebWalkScoreRow
            size="detail"
            walkScore={property.walkScore}
            walkScoreLabel={property.walkScoreLabel}
            transitScore={property.transitScore}
            transitScoreLabel={property.transitScoreLabel}
            meta={(property as any).walkScoreMeta}
            ink={D3.ink}
            muted={D3.muted}
          />
        </View>
      ) : null}
      <Pressable onPress={openMap} style={st.mapBtn} accessibilityRole="button" accessibilityLabel="View on map">
        <Feather name="map" size={16} color={D3.ink} />
        <Text style={st.mapBtnText}>View on map</Text>
      </Pressable>
    </View>
  );

  // ---------- Reviews ----------
  const reviewsCard = (
    <View style={[st.card, cardShadow]} testID="apt-detail-reviews">
      <Text style={st.cardTitle}>Reviews {property.review_count ? `(${property.review_count})` : ''}</Text>
      {reviews.length === 0 ? (
        <Text style={st.subNote}>No reviews yet.</Text>
      ) : reviews.map((r) => (
        <View key={r.id} style={st.review}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
            <Text style={{ fontWeight: '600', color: D3.ink, fontSize: 15 }}>{r.author}</Text>
            <Text style={{ color: '#5A3A00' }}>{'★'.repeat(Math.round(r.rating || 0))}</Text>
          </View>
          <Text style={st.subNote}>{r.comment}</Text>
        </View>
      ))}
    </View>
  );

  // ---------- Actions ----------
  const secondaryActions = (
    <>
      {canPickRooms ? (
        <Button label={myRoomIds.length ? "Interest sent" : "I'm Interested"} onPress={() => (authUser ? setRoomSheet({ roomId: myRoomIds[0] || bestRoomId }) : nav.navigate('Login'))} />
      ) : null}
      {showTour ? (
        <Pressable onPress={tourPress} style={st.neutralBtn} accessibilityRole="button" accessibilityLabel={inquirySent ? "Inquiry sent · View chat" : "Request a tour"}>
          <Feather name="calendar" size={16} color={D3.ink} />
          <Text style={st.neutralBtnText}>{inquirySent ? "Inquiry sent · View chat" : "Request a tour"}</Text>
        </Pressable>
      ) : null}
      <View style={st.pairRow}>
        {showWholeMessage ? (
          <Pressable onPress={() => { if (authUser) { setAptSheet('message'); return; } notify('Create a free account to message this host directly.'); try { nav.navigate('WebSignUp' as any); } catch { /* no-op */ } }} style={[st.neutralBtn, st.pairItem]} accessibilityRole="button" accessibilityLabel={inquirySent ? "Send another message" : "Message host"}>
            <Feather name="message-circle" size={16} color={D3.ink} />
            <Text style={st.neutralBtnText}>{inquirySent ? "Send another message" : "Message host"}</Text>
          </Pressable>
        ) : (
          <View style={st.pairItem}>
            <Button label={inquirySent ? "Message sent · View chat" : "Message host"} variant={canPickRooms ? "outline" : "primary"} onPress={() => (inquirySent && inquiryMatchId ? nav.navigate('WebMessages', { matchId: inquiryMatchId, listingId: property.id, listingTitle: property.title }) : onContact())} full />
          </View>
        )}
        {showDraft ? (
          <View style={st.pairItem}>
            <Button label={PI_DRAFT_COPY.listingIntro} variant="outline" onPress={() => setDraftOpen(true)} full />
          </View>
        ) : null}
      </View>
      {authUser && property?.hostId && property.hostId !== authUser.id && monFlags.superMessageEnabled ? (
        <Pressable
          onPress={() => { if (!superHostSent) setSuperHostOpen(true); }}
          disabled={superHostSent}
          style={[st.neutralBtn, { marginTop: 8, opacity: superHostSent ? 0.6 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel={superHostSent ? 'Super sent' : 'Super'}
          testID="listing-detail-super-btn"
        >
          <Feather name={superHostSent ? 'check' : 'star'} size={16} color={superHostSent ? '#5F6368' : '#FF5A4A'} />
          <Text style={st.neutralBtnText}>{superHostSent ? 'Super sent' : 'Super'}</Text>
        </Pressable>
      ) : null}
      {showGroupShortlist ? (
        <Button
          label={onGroupShortlist ? "On group shortlist" : "Add to group shortlist"}
          onPress={() => { void onToggleGroupShortlist(); }}
          disabled={shortlistBusy}
          variant="outline"
          full
        />
      ) : null}
    </>
  );

  const messageHost = () => {
    if (showWholeMessage) {
      if (authUser) { setAptSheet('message'); return; }
      notify('Create a free account to message this host directly.');
      try { nav.navigate('WebSignUp' as any); } catch { /* no-op */ }
      return;
    }
    if (inquirySent && inquiryMatchId) { nav.navigate('WebMessages', { matchId: inquiryMatchId, listingId: property.id, listingTitle: property.title }); return; }
    void onContact();
  };
  const actionsCard = (
    <View style={[st.card, cardShadow, { gap: 8 }]} testID="apt-detail-actions">
      <FocusedRail
        primaryLabel={showTour ? (inquirySent ? 'Inquiry sent · View chat' : 'Request a tour') : (interestedNow ? 'Interested' : "I'm interested")}
        onPrimary={showTour ? tourPress : () => { void onDetailInterest(false); }}
        actions={[
          { key: 'save', label: saved ? 'Saved' : 'Save', icon: 'heart', onPress: onSave, active: saved, testID: 'apt-detail-action-save' },
          { key: 'message', label: 'Message host', icon: 'message', onPress: messageHost, testID: 'apt-detail-action-message' },
          showTour
            ? { key: 'interested', label: 'Interested', icon: 'heart', onPress: () => { void onDetailInterest(false); }, active: interestedNow, disabled: interestBusy, testID: 'apt-detail-action-interested' }
            : { key: 'super', label: 'Super', icon: 'star', onPress: () => { void onDetailInterest(true); }, disabled: interestBusy, testID: 'apt-detail-action-super' },
        ]}
      >
        {showTour && interestedNow ? (
          <Pressable onPress={() => { void onDetailInterest(true); }} disabled={interestBusy} style={st.quietExtra} accessibilityRole="button" accessibilityLabel="Send Super message" testID="apt-detail-action-super">
            <SuperStarIcon size={16} />
            <Text style={st.quietExtraText}>Send Super message</Text>
          </Pressable>
        ) : null}
        {showDraft ? (
          <Pressable onPress={() => setDraftOpen(true)} style={st.quietExtra} accessibilityRole="button" accessibilityLabel={PI_DRAFT_COPY.listingIntro} testID="apt-detail-draft">
            <Feather name="edit-3" size={15} color={D3.ink} />
            <Text style={st.quietExtraText}>{PI_DRAFT_COPY.listingIntro}</Text>
          </Pressable>
        ) : null}
        {showGroupShortlist ? (
          <Button
            label={onGroupShortlist ? "On group shortlist" : "Add to group shortlist"}
            onPress={() => { void onToggleGroupShortlist(); }}
            disabled={shortlistBusy}
            variant="outline"
            full
          />
        ) : null}
        {(!showTour || interestedNow) ? <Text testID="super-explainer" style={{ fontSize: 14, lineHeight: 20, fontWeight: "400", color: "#4B5563" }}>{SUPER_EXPLAINER}</Text> : null}
      </FocusedRail>
    </View>
  );

  const moreWays = (
    <View style={[st.card, cardShadow, { gap: 8 }]} testID="apt-detail-more-ways">
      <Text style={st.cardTitle}>More ways to reach the host</Text>
      {secondaryActions}
    </View>
  );

  // ---------- Hosted by ----------
  const hostCard = (
    <View style={[st.card, cardShadow]} testID="apt-detail-host">
      <Text style={st.cardTitle}>Hosted by</Text>
      <Pressable
        style={st.hostRow}
        onPress={openHostProfile}
        accessibilityRole="button"
        accessibilityLabel={`View host profile: ${hostName}`}
      >
        {hostProfile?.photo ? (
          <Image source={{ uri: hostProfile.photo }} style={st.hostAvatar} />
        ) : (
          <View style={[st.hostAvatar, { backgroundColor: D3.avatarBg, alignItems: 'center', justifyContent: 'center' }]}>
            <Text style={st.hostInitials}>{safeInitials(hostProfile?.name || property.hostName || 'H')}</Text>
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.hostName}>{hostDisplayName}</Text>
          <Text style={st.hostRole}>{hostRole}</Text>
          <Text style={st.hostMeta}>
            {hostProfile?.rating ? <Text style={st.hostRating}>★ {hostProfile.rating.toFixed(1)} average</Text> : null}
            {hostProfile?.rating ? ' · ' : ''}
            <Text style={st.hostLink}>View profile</Text>
          </Text>
        </View>
        <Feather name="chevron-right" size={18} color={D3.muted} />
      </Pressable>
      {nextRoomDate || property.availableDate ? (
        <View style={st.hostAvail}>
          <Feather name="calendar" size={14} color={D3.dealGreen} />
          <Text style={st.hostAvailText}>{nextRoomDate ? 'First room available ' : 'Available '}{formatFriendlyMoveInDate(nextRoomDate || property.availableDate)}</Text>
        </View>
      ) : null}
    </View>
  );

  // ---------- How it fits you / Pi ----------
  const fit = myFitResult;
  const piCard = (
    <View style={[st.card, st.piCard, cardShadow]} testID="apt-detail-pi">
      <View style={st.piHead}>
        <PiBadge size={28} />
        <Text style={st.piTitle}>How it fits you</Text>
        <Text style={st.piAttrib}>{PI_POWERED_LABEL}</Text>
      </View>
      <View style={st.piBody}>
        <FitWithHostRow listing={property} fit={fit} readable ink={D3.ink} muted={D3.muted} onPressPrompt={() => { try { nav.navigate('WebApartmentPreferences' as any); } catch { /* no-op */ } }} />
        {authUser ? <PiAskListingBreakdown listingId={property.id} listing={property} /> : <AskPiPill onPress={openPi} />}
        {fit && fit.status === 'ok' ? (
          <View style={{ marginTop: 10, gap: 4 }}>
            {fit.parts.map((p) => (
              <Text key={p.factor} style={{ fontSize: 14, color: p.bad ? D3.muted : D3.ink2 }}>{p.bad ? '✕' : '✓'} {p.text}</Text>
            ))}
            <Text style={{ fontSize: 14, color: D3.muted, marginTop: 6 }}>Based only on what you told us (budget, move-in, areas, commute, pets, room or size, lease) and this listing's details. Only you can see this.</Text>
          </View>
        ) : null}
      </View>
    </View>
  );

  const leaseDetails = <LeaseDetailsCard property={property} desktop={!narrow} />;
  const spotlight = <AreaSpotlightCard listing={property as any} hostName={hostName} desktop={!narrow} />;

  // ---------- Footer links ----------
  const footerLinks = (
    <View style={[st.card, cardShadow, { paddingVertical: 4 }]} testID="apt-detail-footer-links">
      <Pressable onPress={openMap} style={st.footerRow} accessibilityRole="button" accessibilityLabel="View on map">
        <Feather name="map" size={16} color={D3.muted} />
        <Text style={st.footerText}>View on map</Text>
        <Feather name="chevron-right" size={16} color={D3.muted} />
      </Pressable>
      <Pressable onPress={() => { void onShareListing(); }} style={st.footerRow} accessibilityRole="button" accessibilityLabel="Share listing">
        <Feather name="share-2" size={16} color={D3.muted} />
        <Text style={st.footerText}>Share listing</Text>
        <Feather name="chevron-right" size={16} color={D3.muted} />
      </Pressable>
      {authUser?.id && !isOwnListing ? (
        <ShareToGroupButton listingId={property.id} listing={{ id: property.id, title: property.title, rent: (property as any).price ?? (property as any).rent, neighborhood: property.neighborhood, city: (property as any).city }} variant="row" />
      ) : null}
      <Button label="Report this listing" onPress={openReport} variant="ghost" full />
    </View>
  );

  return (
    <WebPage bg={D3.canvas}>
      {narrow ? (
        <View style={st.mobileTopBar} testID="apt-detail-mobile-topbar">
          <Pressable onPress={goBackToDiscover} style={st.iconBtn} accessibilityRole="button" accessibilityLabel="Back to Discover">
            <Feather name="arrow-left" size={20} color={D3.ink} />
          </Pressable>
          <Text style={st.mobileTopTitle} accessibilityRole="header">{whole ? 'Apartment' : 'Room'}</Text>
          <Pressable onPress={() => { void onShareListing(); }} style={st.iconBtn} accessibilityRole="button" accessibilityLabel="Share listing">
            <Feather name="share-2" size={18} color={D3.ink} />
          </Pressable>
          <Pressable onPress={() => setMoreMenuOpen((v) => !v)} style={st.iconBtn} accessibilityRole="button" accessibilityLabel="More options" accessibilityState={{ expanded: moreMenuOpen }}>
            <Feather name="more-horizontal" size={20} color={D3.ink} />
          </Pressable>
        </View>
      ) : (
        <View style={st.topBar}>
          <View style={[st.pageShell, st.topBarInner]}>
            <Pressable onPress={goBackToDiscover} style={st.backLink} accessibilityRole="button" accessibilityLabel="Back to Discover">
              <Feather name="arrow-left" size={16} color={D3.ink} />
              <Text style={st.backText}>Back to Discover</Text>
            </Pressable>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <ListingTypeTag label={typeTag} />
              {property.hostLivesIn ? <Text style={st.hostLives}>Host lives here</Text> : null}

            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={() => { void onShareListing(); }} accessibilityRole="button" accessibilityLabel="Share listing" style={st.iconBtn}>
                <Feather name="share-2" size={16} color={D3.ink} />
              </Pressable>
              <Pressable onPress={onSave} accessibilityRole="button" accessibilityLabel={saved ? 'Saved' : 'Save'} style={[st.iconBtn, saved ? { backgroundColor: D3.softCoral, borderColor: D3.coral } : null]}>
                <SaveHeartIcon saved={saved} size={16} color={D3.ink} />
              </Pressable>
            </View>
          </View>
        </View>
      )}
      {narrow && moreMenuOpen ? (
        <View style={st.moreMenu} testID="apt-detail-more-menu">
          {authUser?.id && !isOwnListing ? (
            <View style={[st.moreMenuItem, { paddingVertical: 0 }]}>
              <ShareToGroupButton listingId={property.id} variant="row" />
            </View>
          ) : null}
          <Pressable onPress={() => { setMoreMenuOpen(false); onHideListing(); }} style={st.moreMenuItem} accessibilityRole="button" accessibilityLabel="Hide listing">
            <Feather name="eye-off" size={16} color={D3.ink} /><Text style={st.moreMenuText}>Hide listing</Text>
          </Pressable>
          <Pressable onPress={() => { setMoreMenuOpen(false); openReport(); }} style={st.moreMenuItem} accessibilityRole="button" accessibilityLabel="Report this listing">
            <Feather name="flag" size={16} color={D3.ink} /><Text style={st.moreMenuText}>Report this listing</Text>
          </Pressable>
        </View>
      ) : null}
      <ScrollView style={{ flex: 1, backgroundColor: D3.canvas }} contentContainerStyle={{ paddingBottom: dockReplacesTabBar && dockHeight ? dockHeight + 16 : narrow ? 170 : 40 }} testID="apt-detail-scroll">
      {/* Wave 1 D3 P1: centered desktop maxWidth shell */}
      <View style={[st.pageShell, narrow && { paddingHorizontal: 12 }]}>
      {narrow ? (
        <View style={st.stack}>
          {gallery}
          {summary}
          {ledger}
          {roomsCard}
          {amenities}
          {leaseDetails}
          {spotlight}
          {hostCard}
          {location}
          {piCard}
          {moreWays}
          {reviewsCard}
          {footerLinks}
        </View>
      ) : (
        <View style={st.row}>
          <View style={st.left}>
            {gallery}
            {about}
            {ledger}
            {roomsCard}
            {amenities}
            {leaseDetails}
            {spotlight}
            {location}
            {reviewsCard}
          </View>
          <View style={st.right}>
            {summary}
            {actionsCard}
            {hostCard}
            {piCard}
            {footerLinks}
          </View>
        </View>
      )}
      </View>
      </ScrollView>
      {narrow ? (
        <View style={[st.dock, dockReplacesTabBar && { bottom: 0 }]} onLayout={(e) => setDockHeight(e.nativeEvent.layout.height)} testID="apt-detail-dock">
          <ApartmentCardActionBar
            saved={saved}
            interested={interestedNow}
            onSave={onSave}
            onInterested={() => { void onDetailInterest(false); }}
            onSuper={() => { void onDetailInterest(true); }}
            disabled={interestBusy}
            saveTestID="apt-detail-dock-save"
            interestedTestID="apt-detail-dock-interested"
            superTestID="apt-detail-dock-super"
          />
        </View>
      ) : null}
      {draftOpen && property && authUser?.id ? (
        <ApplicationDraftSheet
          visible={draftOpen}
          listing={{ id: property.id, hostId: property.hostId, title: property.title }}
          renterId={authUser.id}
          p={WA_LIGHT}
          onClose={() => setDraftOpen(false)}
          onSent={(r) => { setDraftOpen(false); setInquirySent(true); if (r?.matchId) setInquiryMatchId(r.matchId); notify('Intro sent. Track it in Messages.'); }}
        />
      ) : null}
      {aptSheet && property ? (
        <ApartmentInquirySheet
          visible={!!aptSheet}
          initialKind={aptSheet}
          listingId={property.id}
          listingTitle={property.title}
          p={WEB_WHOLE_PALETTE}
          onClose={() => setAptSheet(null)}
          onSent={(r: any) => { setAptSheet(null); setInquirySent(true); if (r?.matchId) setInquiryMatchId(r.matchId); notify(r.kind === 'tour' ? 'Tour request sent. Track it in My apartments.' : 'Message sent. Track it in My apartments.'); }}
        />
      ) : null}
      {roomSheet && property && authUser?.id ? (
        <RoomInterestSheet
          p={WEB_WHOLE_PALETTE}
          visible={!!roomSheet}
          onClose={() => setRoomSheet(null)}
          userId={authUser.id}
          listing={{ id: property.id, hostId: property.hostId, title: property.title }}
          rooms={rooms}
          initialRoomId={roomSheet.roomId}
          onSent={(r) => { setRoomSheet(null); setMyRoomIds(r.roomIds); notify(r.alreadySent ? 'Room choice updated. The host already has your interest.' : r.forGroup ? 'Sent for your group. The host can see which rooms you want.' : 'Interest sent. The host can see which room you want.'); }}
        />
      ) : null}
      <ReportBlockSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        userName={property.title || 'this listing'}
        type="listing"
        onReport={async (reason, details) => { await reportListing(authUser!.id, property.id, reason, details); }}
      />
      {gateModal}
      <QuickMatchQuestionPrompt surface="explore" />
    
      <SuperMessageComposerModal
        visible={superHostOpen}
        onClose={() => setSuperHostOpen(false)}
        recipientUserId={property?.hostId ?? null}
        recipientName={property?.hostName || 'Host'}
        chargingEnabled={monFlags.superMessageChargingEnabled}
        onOpenPlans={() => { try { nav.navigate('WebPlans' as any); } catch { /* ignore */ } }}
        onSent={(res) => {
          if (res.delivered) {
            setSuperHostSent(true);
            notify(SUPER_MESSAGE_COPY.sentToast(res.dailyRemaining ?? 0, res.dailyLimit ?? 5));
          } else {
            notify(SUPER_MESSAGE_COPY.undeliveredReturned);
          }
        }}
      />
    </WebPage>
  );
}

const st = StyleSheet.create({
  pageShell: { width: '100%' as any, maxWidth: 1120, alignSelf: 'center' },
  topBar: {
    backgroundColor: D3.card,
    borderBottomWidth: 1,
    borderBottomColor: D3.border,
    paddingHorizontal: 20,
  },
  topBarInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', paddingVertical: 10 },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  backText: { fontSize: 14, fontWeight: '700', color: D3.ink },
  hostLives: { fontSize: 14, fontWeight: '700', letterSpacing: 0.5, color: D3.muted },
  iconBtn: {
    width: 44, height: 44, borderRadius: 999, backgroundColor: D3.card,
    borderWidth: 1, borderColor: D3.border,
    alignItems: 'center', justifyContent: 'center',
  },
  mobileTopBar: {
    height: 48, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8,
    backgroundColor: D3.card, borderBottomWidth: 1, borderBottomColor: D3.border,
  },
  mobileTopTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700', color: D3.ink, ...APT_D3_FONT_DISPLAY },
  moreMenu: {
    position: 'absolute' as any, top: 52, right: 8, zIndex: 30, minWidth: 200,
    backgroundColor: D3.card, borderRadius: 12, borderWidth: 1, borderColor: D3.border, paddingVertical: 4,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 8px 24px rgba(17,17,17,0.14)' } as any) : {}),
  },
  moreMenuItem: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  moreMenuText: { fontSize: 14, fontWeight: '600', color: D3.ink },
  row: { flexDirection: 'row', gap: 24, alignItems: 'flex-start', paddingTop: 16 },
  left: { flex: 58, minWidth: 0, gap: 16 },
  right: { flex: 42, minWidth: 0, gap: 16, position: 'sticky' as any, top: 16 },
  stack: { gap: 12, paddingTop: 12 },
  card: {
    backgroundColor: D3.card, borderRadius: 16, borderWidth: 1, borderColor: D3.border, padding: 20,
  },
  cardTitle: { fontSize: 18, fontWeight: '800', color: D3.ink, marginBottom: 10, ...APT_D3_FONT_DISPLAY },
  subHead: { fontSize: 15, fontWeight: '700', color: D3.ink, marginBottom: 8 },
  subNote: { fontSize: 14, lineHeight: 20, color: D3.muted, marginTop: 6 },
  hero: { height: 400, borderRadius: 16, backgroundColor: D3.fallback, position: 'relative' as any },
  heroClip: { ...StyleSheet.absoluteFillObject, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: D3.border, backgroundColor: D3.fallback },
  heroImg: { width: '100%', height: '100%' },
  heroEmptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  heroEmpty: { color: D3.muted, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  heroTopLeft: { position: 'absolute' as any, top: 12, left: 12 },
  arrow: {
    position: 'absolute' as any, top: '50%', marginTop: -22, width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: D3.border,
  },
  dots: { position: 'absolute' as any, bottom: 28, left: 0, right: 0, flexDirection: 'row', gap: 6, justifyContent: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.6)' },
  dotActive: { backgroundColor: '#FFFFFF', width: 18 },
  counter: { position: 'absolute' as any, bottom: 20, right: 12, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(17,17,17,0.78)' },
  counterText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  gridBtn: { position: 'absolute' as any, bottom: 10, left: 10, minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(17,17,17,0.78)' },
  gridBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  thumbStrip: { marginTop: 4 },
  thumb: { width: 96, height: 64, borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', backgroundColor: D3.fallback },
  thumbActive: { borderColor: D3.coral },
  priceRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 12, rowGap: 10, paddingRight: 2 },
  price: { fontSize: 32, fontWeight: '800', color: D3.ink, ...APT_D3_FONT_DISPLAY },
  priceHood: { fontSize: 16, fontWeight: '600', color: D3.ink2, flexShrink: 1 },
  perPersonPill: { backgroundColor: D3.softCoral, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5, marginLeft: 'auto' as any, maxWidth: '100%' },
  quietExtra: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  quietExtraText: { fontSize: 14, fontWeight: '700', color: D3.ink },
  perPersonText: { fontSize: 14, fontWeight: '700', color: D3.link },
  roomsTotal: { fontSize: 14, fontWeight: '600', color: D3.ink2 },
  title: { fontSize: 21, fontWeight: '800', color: D3.ink, marginTop: 8, ...APT_D3_FONT_DISPLAY },
  specs: { fontSize: 14, fontWeight: '600', color: D3.ink2, marginTop: 6 },
  locRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  locText: { fontSize: 14, fontWeight: '600', color: D3.ink2, flexShrink: 1 },
  aboutInline: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: D3.hairline },
  desc: { color: D3.ink2, fontSize: 15, lineHeight: 23, ...APT_D3_FONT_BODY },
  ledgerTitle: { fontSize: 20, fontWeight: '800', color: D3.ink, marginBottom: 8, letterSpacing: 0.3, ...APT_D3_FONT_DISPLAY },
  ledgerRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: D3.hairline },
  ledgerKey: { fontSize: 14, fontWeight: '600', color: D3.muted, letterSpacing: 0.4 },
  ledgerVal: { fontSize: 14, fontWeight: '700', color: D3.ink, textAlign: 'right', flexShrink: 1 },
  amenGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 10, columnGap: 12 },
  amenItem: { width: '48%', flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 36 },
  amenIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: D3.chip, alignItems: 'center', justifyContent: 'center' },
  amenText: { flex: 1, fontSize: 14, fontWeight: '600', color: D3.ink },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: D3.hairline },
  stopName: { fontWeight: '600', color: D3.ink, fontSize: 15 },
  stopMeta: { fontSize: 14, color: D3.muted, marginTop: 2 },
  mapBtn: {
    marginTop: 14, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: '#D1D5DB', backgroundColor: D3.card,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  mapBtnText: { fontSize: 14, fontWeight: '700', color: D3.ink },
  review: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: D3.hairline },
  neutralBtn: {
    minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: '#D1D5DB', backgroundColor: D3.card,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12,
  },
  neutralBtnText: { fontSize: 14, fontWeight: '700', color: D3.ink, textAlign: 'center' },
  pairRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pairItem: { flexGrow: 1, flexBasis: 140, minWidth: 0 },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  hostAvatar: { width: 48, height: 48, borderRadius: 24 },
  hostInitials: { color: D3.onAvatar, fontSize: 16, fontWeight: '800' },
  hostName: { fontSize: 16, fontWeight: '700', color: D3.ink },
  hostRole: { fontSize: 14, color: D3.muted, marginTop: 1 },
  hostMeta: { fontSize: 14, color: D3.ink2, marginTop: 2 },
  hostRating: { fontSize: 14, fontWeight: '700', color: D3.ink },
  hostLink: { fontSize: 14, fontWeight: '700', color: D3.link },
  hostAvail: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: D3.hairline },
  hostAvailText: { fontSize: 14, fontWeight: '600', color: D3.ink2 },
  piCard: { padding: 0, overflow: 'hidden', borderColor: 'rgba(255,90,74,0.45)' },
  piHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: D3.piSurface, flexWrap: 'wrap' },
  piTitle: { flex: 1, fontSize: 17, fontWeight: '800', color: D3.ink, ...APT_D3_FONT_DISPLAY },
  piAttrib: { fontSize: 14, color: D3.piInk, fontWeight: '600' },
  piBody: { padding: 16 },
  footerRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: D3.hairline, paddingHorizontal: 4 },
  footerText: { flex: 1, fontSize: 14, fontWeight: '600', color: D3.ink },
  dock: {
    position: 'absolute' as any, left: 0, right: 0, bottom: 64, zIndex: 20,
    backgroundColor: D3.card, borderTopWidth: 1, borderTopColor: D3.border,
    paddingBottom: 'max(12px, env(safe-area-inset-bottom))' as any,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 -2px 10px rgba(17,17,17,0.06)' } as any) : {}),
  },
  center: { padding: 80, alignItems: 'center', justifyContent: 'center' },
});
