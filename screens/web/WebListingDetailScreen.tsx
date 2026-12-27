import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getAuthUser } from '../../lib/authUser';
import { formatFriendlyMoveInDate } from '../../utils/dateUtils';
import { DepositLine } from '../../components/DepositRow';
import { stripDepositLines } from '../../utils/money';
import { View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator, useWindowDimensions } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { C, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { getListing, mapListingToProperty, recordListingView } from '../../services/listingService';
import { Property } from '../../types/models';
import { useSavedListings } from './hooks/useSavedListings';
import { notify } from './_actions';
import { safeInitials } from '../../utils/displayName';
import { startListingInquiry, fetchHostSummary, fetchListingReviews } from '../../services/listingInquiryService';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { recordPiBrowseContext } from '../../utils/piStarterPrompts';
import { ReportBlockSheet } from '../../components/ReportBlockSheet';
import { reportListing } from '../../services/moderationService';
import WebTransitRow from '../../components/web/WebTransitRow';
import WebWalkScoreRow from '../../components/web/WebWalkScoreRow';
import { useMyTransit } from '../../hooks/useMyTransit';
import { transitForCard } from '../../utils/transitFit';
import { PiAskListingBreakdown } from '../../components/pi/PiAskListingBreakdown';
import ApartmentFitRow from '../../components/ApartmentFitRow';
import { FitWithHostRow } from '../../components/HostMatchScore';
import { useMyApartmentFit } from '../../hooks/useMyApartmentFit';
import ApartmentInquirySheet from '../../components/wholeApartment/ApartmentInquirySheet';
import { isWholeUnit, isGroupSeekerProfile } from '../../utils/wholeApartment';
import { getMyGroups } from '../../services/groupService';
import { getGroupVotes, setGroupVote, groupShortlistFromTallies } from '../../services/groupFeaturesService';
import { piAskListingPrompt } from '../../utils/piPrefill';
import { piAskListingParams } from '../../utils/piNearbyChips';
import { amenityDisplayLabel, amenityIcon } from '../../constants/amenities';
import { Feather } from '../../components/VectorIcons';
import { WEB_WHOLE_PALETTE } from './_wholePalette';
import { ROOMS_FOR_RENT_ENABLED } from '../../constants/roomsForRentFlag';
import { fetchListingRooms, fetchMyRoomInterests } from '../../services/listingRoomsService';
import { roomsCardPrice, roomsNextAvailable, roomsTotalText, openRooms, type ListingRoom } from '../../utils/roomsForRent';
import RoomsList from '../../components/rooms/RoomsList';
import RoomInterestSheet from '../../components/rooms/RoomInterestSheet';
import { getRhomeColors, getListingTypeTagLabel } from '../../theme/rhomeTokens';
import { ListingTypeTag, SubwayBullets, AttributeChips } from '../../components/ui/DirectionACard';
import { PiTriggerStrip } from '../../components/ui/PiBadge';
import { leaseTermLabel } from '../../utils/leaseTerm';
import { nameWithAge, liveInHostAgeForListing } from '../../utils/ageDisplay';
import ApplicationDraftSheet from '../../components/ApplicationDraftSheet';
import { canShowApplicationDraft } from '../../utils/applicationDraft';
import { LIGHT as WA_LIGHT } from '../../components/wholeApartment/ui';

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [property?.id]);
  const [loading, setLoading] = useState(true);
  const [hostProfile, setHostProfile] = useState<{ id: string; name: string; photo?: string; rating?: number; age?: number | null; hostType?: string | null; role?: string | null } | null>(null);
  const [reviews, setReviews] = useState<Array<{ id: string; rating: number; comment: string; author?: string; created_at?: string }>>([]);
  const [activePhoto, setActivePhoto] = useState(0);
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});
  const { isSaved, toggle } = useSavedListings();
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
    await toggle(property.id);
    notify(isSaved(property.id) ? 'Removed from saved' : 'Saved to your list');
  }, [property, isSaved, toggle]);

  // CTO-55: whole-unit listings use the tour request / message sheet (draft 161).
  const [aptSheet, setAptSheet] = useState<null | 'tour' | 'message'>(null);
  const [inquiryMatchId, setInquiryMatchId] = useState<string | null>(null);
  const [inquirySent, setInquirySent] = useState(false);
  // CTO-145: renter-side Application Draft Helper (prefill-only).
  const [draftOpen, setDraftOpen] = useState(false);

  const onContact = useCallback(async () => {
    if (!property?.hostId) return;
    try {
      const { data: { user } } = await getAuthUser();
      if (!user) { nav.navigate('Login'); return; }
      const matchId = await startListingInquiry(user.id, property.hostId, property.id);
      nav.navigate('WebChat', { matchId, otherId: property.hostId, otherName: hostProfile?.name || property.hostName, listingId: property.id, listingTitle: property.title });
    } catch (e: any) {
      notify(e?.message || 'Could not start conversation');
    }
  }, [property, hostProfile, nav]);

  if (loading) {
    return (
      <WebPage>
        <View style={st.center}><ActivityIndicator color={C.primary} /></View>
      </WebPage>
    );
  }
  if (!property) {
    return (
      <WebPage>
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
  const subwayLines = (property.transitInfo?.stops || []).flatMap((s) => s.lines || []).slice(0, 4);
  const leaseLabel = property.leaseTerm ? leaseTermLabel(property.leaseTerm) : null;
  const moveInLabel = (nextRoomDate || property.availableDate) ? formatFriendlyMoveInDate(nextRoomDate || property.availableDate) : null;
  const typeFacts = [
    property.roomType === 'entire' || isWholeUnit(property as any) ? 'WHOLE UNIT' : property.roomType === 'shared_room' ? 'SHARED ROOM' : 'PRIVATE ROOM',
    property.bathrooms != null ? (property.bathrooms === 1 ? '1 BATH' : `${property.bathrooms} BATH`) : null,
  ].filter(Boolean).join(' · ');

  return (
    <WebPage>
      <View style={st.topBar}>
        <Pressable
          onPress={() => {
            try { if (nav.canGoBack()) nav.goBack(); else nav.navigate('WebDiscover' as any); }
            catch { try { nav.navigate('WebDiscover' as any); } catch { /* no-op */ } }
          }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
          accessibilityRole="button"
          accessibilityLabel="Back to Discover"
        >
          <Feather name="arrow-left" size={16} color={LIGHT.ink} />
          <Text style={st.backText}>Back to Discover</Text>
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <ListingTypeTag label={typeTag} />
          {property.hostLivesIn ? <Text style={st.hostLives}>Host lives here</Text> : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={onSave} accessibilityRole="button" accessibilityLabel={saved ? 'Saved' : 'Save'} style={[st.iconBtn, saved ? { backgroundColor: LIGHT.coral } : null]}>
            <Feather name="bookmark" size={16} color={LIGHT.ink} />
          </Pressable>
        </View>
      </View>
      {/* Wave 1 D3 P1: centered desktop maxWidth shell */}
      <View style={st.pageShell}>
      <View style={[st.row, narrow && { flexDirection: 'column', gap: 16 }]}>
        <View style={[st.left, narrow && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', width: '100%' }]}>
          <View style={[st.mosaic, narrow && { flexDirection: 'column', minHeight: 240 }]}>
            <Pressable style={[st.mosaicMain, { backgroundColor: LIGHT.surface2 }]} onPress={() => setActivePhoto(0)}>
              {photos[0] && !brokenPhotos[photos[narrow ? activePhoto : 0]] ? (
                <Image
                  source={{ uri: photos[narrow ? activePhoto : 0] }}
                  style={st.heroImg}
                  resizeMode="cover"
                  onError={() => { const u = photos[narrow ? activePhoto : 0]; if (u) setBrokenPhotos((b) => ({ ...b, [u]: true })); }}
                />
              ) : (
                <Text style={st.heroEmpty}>No photo</Text>
              )}
              {photos.length > 0 ? <Text style={st.photoCount}>{String((narrow ? activePhoto : 0) + 1).padStart(2, '0')} / {String(photos.length).padStart(2, '0')}</Text> : null}
            </Pressable>
            {!narrow && mosaic.length > 1 ? (
              <View style={st.mosaicSide}>
                {mosaic.slice(1, 3).map((url, i) => (
                  <Pressable key={url + i} onPress={() => setActivePhoto(i + 1)} style={st.mosaicTile}>
                    <Image source={{ uri: url }} style={st.heroImg} resizeMode="cover" />
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
          {photos.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 0, borderBottomWidth: 1, borderBottomColor: LIGHT.rule }}>
              {photos.map((url, i) => (
                <Pressable key={i} onPress={() => setActivePhoto(i)} style={[st.thumb, i === activePhoto && st.thumbActive]}>
                  <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} />
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          <View style={st.ledger}>
            <Text style={st.ledgerTitle}>{isWholeUnit(property as any) ? "THE APARTMENT" : "THE ROOM"}</Text>
            {[
              ['RENT', roomsPrice ?? fmtPrice(property.price)],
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
            {subwayLines.length ? <View style={{ paddingVertical: 10 }}><SubwayBullets lines={subwayLines} commuteText={transit.commuteMin ? `${transit.commuteMin} MIN TO MIDTOWN` : undefined} /></View> : null}
            {property.amenities?.length ? <AttributeChips items={property.amenities.slice(0, 5).map((a) => amenityDisplayLabel(a))} /> : null}
            <View style={{ marginTop: 12 }}>
              <PiTriggerStrip title={isWholeUnit(property as any) ? "ASK PI ABOUT THIS APARTMENT" : "ASK PI ABOUT THIS ROOM"} onPress={() => nav.navigate('WebAIAssistant' as any, piAskListingParams(piAskListingPrompt({ title: property.title, neighborhood: property.neighborhood, whole: isWholeUnit(property as any) }), property.id))} />
            </View>
          </View>

          <Card style={{ padding: 20, marginTop: 16 }}>
            <H2>{property.title || 'Untitled listing'}</H2>
            <Sub style={{ marginTop: 4 }}>{fmtLoc(property)}</Sub>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', marginTop: 12, gap: 12 }}>
              <Text style={st.price} testID={roomsPrice ? 'detail-rooms-from' : undefined}>{roomsPrice ?? fmtPrice(property.price)}</Text>
              {roomsTotal || splitTotalNote ? <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink2 }} testID="detail-rooms-total">{roomsTotal || splitTotalNote}</Text> : null}
              <Sub>{fmtMeta(property)}</Sub>
            </View>
            {property.host_badge ? (
              <View style={{ marginTop: 8 }}>
                <Badge variant="success">{property.host_badge.replace(/_/g, ' ')}</Badge>
              </View>
            ) : null}
            <DepositLine property={property} color={C.ink2} />
            {stripDepositLines(property.description) ? (
              <Text style={st.desc}>{stripDepositLines(property.description)}</Text>
            ) : null}
          </Card>

          {hasRooms ? (
            <Card style={{ padding: 20, marginTop: 16 }}>
              <H3 style={{ marginBottom: 12 }}>Rooms for rent</H3>
              <RoomsList p={WEB_WHOLE_PALETTE} rooms={rooms} bestRoomId={bestRoomId} myRoomIds={myRoomIds} onPickRoom={canPickRooms ? (roomId) => (authUser ? setRoomSheet({ roomId }) : nav.navigate('Login')) : undefined} />
              {property.depositMode === 'amount' && property.securityDeposit ? (
                <Sub style={{ marginTop: 10 }}>Security deposit ${property.securityDeposit.toLocaleString('en-US')}. In New York it is never more than one month's rent for your room.</Sub>
              ) : null}
              {canPickRooms ? (
                <View style={{ marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <Button label={myRoomIds.length ? 'Change my room choice' : "I'm Interested in a room"} onPress={() => (authUser ? setRoomSheet({ roomId: myRoomIds[0] || bestRoomId }) : nav.navigate('Login'))} />
                </View>
              ) : null}
            </Card>
          ) : null}

          {(() => {
            // The renter's own fit: computed on this device from what they told us; hosts never see it.
            const fit = myFitResult;
            if (!fit) return null;
            return (
              <Card style={{ padding: 20, marginTop: 16 }}>
                <H3 style={{ marginBottom: 4 }}>How it fits you</H3>
                <FitWithHostRow listing={property} fit={fit} ink={C.ink} muted={C.ink3} onPressPrompt={() => { try { nav.navigate('WebApartmentPreferences' as any); } catch { /* no-op */ } }} />
                {authUser ? <PiAskListingBreakdown listingId={property.id} listing={property} /> : null}
                {fit.status === 'ok' ? (
                  <View style={{ marginTop: 10, gap: 4 }}>
                    {fit.parts.map((p) => (
                      <Text key={p.factor} style={{ fontSize: 14, color: p.bad ? C.ink3 : C.ink2 }}>{p.bad ? '✕' : '✓'} {p.text}</Text>
                    ))}
                    <Text style={{ fontSize: 14, color: C.ink3, marginTop: 6 }}>Based only on what you told us (budget, move-in, areas, commute, pets, room or size, lease) and this listing's details. Only you can see this.</Text>
                  </View>
                ) : null}
              </Card>
            );
          })()}

          {property.amenities?.length ? (
            <Card style={{ padding: 20, marginTop: 16 }}>
              <H3 style={{ marginBottom: 12 }}>Amenities</H3>
              <View style={st.amenities}>
                {property.amenities.map((a) => (
                  <View key={a} style={[st.amenity, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}><Feather name={amenityIcon(a) as any} size={12} color={C.ink} /><Text style={st.amenityTxt}>{amenityDisplayLabel(a)}</Text></View>
                ))}
              </View>
            </Card>
          ) : null}

          {(property.walkScore != null || property.transitScore != null) ? (
            <Card style={{ padding: 20, marginTop: 16 }}>
              <H3 style={{ marginBottom: 12 }}>Neighborhood scores</H3>
              <WebWalkScoreRow
                size="detail"
                walkScore={property.walkScore}
                walkScoreLabel={property.walkScoreLabel}
                transitScore={property.transitScore}
                transitScoreLabel={property.transitScoreLabel}
                meta={(property as any).walkScoreMeta}
                ink={C.ink}
                muted={C.ink3}
              />
            </Card>
          ) : null}

          {(() => {
            const t = transitForCard({ coordinates: (property as any).coordinates, lat: (property as any).lat, lng: (property as any).lng, neighborhood: property.neighborhood, transitInfo: property.transitInfo }, myTransit);
            if (!t.view && !t.commuteMin && !property.transitInfo?.stops?.length) return null;
            return (
              <Card style={{ padding: 20, marginTop: 16 }}>
                <H3 style={{ marginBottom: 12 }}>Getting around</H3>
                <WebTransitRow view={t.view} myLines={myTransit.preferredLines} commuteMin={t.commuteMin} commuteApprox={t.commuteApprox} accent={C.primary} ink={C.ink2} muted={C.ink3} />
                {t.commuteMin ? <Sub style={{ marginTop: 4 }}>Estimated by subway and walking from your private work location. Buses and exact door-to-door times are not included.</Sub> : null}
                {property.transitInfo?.stops?.length ? (
                  <View style={{ marginTop: 12 }}>
                    {property.transitInfo.stops.slice(0, 5).map((s, i) => (
                      <View key={i} style={st.stop}>
                        <Text style={{ fontWeight: '600', color: C.ink }}>{s.name}</Text>
                        <Sub>{s.walkMinutes ? `${s.walkMinutes} min walk` : ''}{s.lines?.length ? ` · ${s.lines.join(', ')}` : ''}</Sub>
                      </View>
                    ))}
                  </View>
                ) : null}
              </Card>
            );
          })()}

          <Card style={{ padding: 20, marginTop: 16 }}>
            <H3 style={{ marginBottom: 12 }}>Reviews {property.review_count ? `(${property.review_count})` : ''}</H3>
            {reviews.length === 0 ? (
              <Sub>No reviews yet.</Sub>
            ) : reviews.map((r) => (
              <View key={r.id} style={st.review}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text style={{ fontWeight: '600', color: C.ink }}>{r.author}</Text>
                  <Text style={{ color: C.primary }}>{'★'.repeat(Math.round(r.rating || 0))}</Text>
                </View>
                <Sub>{r.comment}</Sub>
              </View>
            ))}
          </Card>
        </View>

        <View style={[st.right, narrow && { width: '100%' }]}>
          <Card style={narrow ? { padding: 20 } : { padding: 20, position: 'sticky' as any, top: 88 }}>
            <ListingTypeTag label={typeTag} />
            <Text style={[st.price, { marginTop: 10 }]}>{roomsPrice ?? fmtPrice(property.price)}</Text>
            <Text style={st.railHood}>{property.neighborhood || fmtLoc(property) || ''}</Text>
            {subwayLines.length ? <View style={{ marginTop: 8 }}><SubwayBullets lines={subwayLines} commuteText={transit.commuteMin ? `${transit.commuteMin} min to Midtown` : undefined} /></View> : null}
            {moveInLabel ? <Sub style={{ marginTop: 8 }}>Move-in {moveInLabel}</Sub> : null}
            <Sub style={{ marginTop: 4 }}>{fmtMeta(property)}</Sub>
            <FitWithHostRow listing={property} fit={myFitResult} compact ink={C.ink2} muted={C.ink3} />
            {authUser ? <PiAskListingBreakdown listingId={property.id} listing={property} /> : null}
            <View style={{ height: 16 }} />
            {canPickRooms ? (
              <>
                <Button label={myRoomIds.length ? "Interest sent" : "I'm Interested"} onPress={() => (authUser ? setRoomSheet({ roomId: myRoomIds[0] || bestRoomId }) : nav.navigate('Login'))} />
                <View style={{ height: 8 }} />
              </>
            ) : null}
            {isWholeUnit(property as any) && authUser?.id !== property.hostId ? (
              <>
                <Button
                  label={inquirySent ? "Inquiry sent · View chat" : "Request a tour"}
                  onPress={() => {
                    if (!authUser) { nav.navigate('Login'); return; }
                    if (inquirySent && inquiryMatchId) { nav.navigate('WebMessages', { matchId: inquiryMatchId }); return; }
                    setAptSheet('tour');
                  }}
                />
                <View style={{ height: 8 }} />
                <Button label={inquirySent ? "Send another message" : "Message host"} onPress={() => (authUser ? setAptSheet('message') : nav.navigate('Login'))} variant="outline" />
              </>
            ) : (
              <Button label={inquirySent ? "Message sent · View chat" : "Message host"} variant={canPickRooms ? "outline" : "primary"} onPress={() => (inquirySent && inquiryMatchId ? nav.navigate('WebMessages', { matchId: inquiryMatchId, listingId: property.id, listingTitle: property.title }) : onContact())} />
            )}
            {canShowApplicationDraft({ viewer: authUser as any, listing: { hostId: property.hostId, assignedAgentId: (property as any).assigned_agent_id } }) ? (
              <>
                <View style={{ height: 8 }} />
                <Button label="Draft an intro" variant="outline" onPress={() => setDraftOpen(true)} />
              </>
            ) : null}
            <View style={{ height: 8 }} />
            <Button label={saved ? "Saved" : "Save listing"} onPress={onSave} variant="outline" />
            {groupSeeker && myGroupId ? (
              <>
                <View style={{ height: 8 }} />
                <Button
                  label={onGroupShortlist ? "On group shortlist" : "Add to group shortlist"}
                  onPress={() => { void onToggleGroupShortlist(); }}
                  disabled={shortlistBusy}
                  variant="outline"
                />
              </>
            ) : null}
            <View style={{ height: 8 }} />
            <Button label="View on map" onPress={() => nav.navigate('WebExplore', { focusListingId: property.id })} variant="ghost" />
            <View style={{ height: 8 }} />
            <Button label="Report this listing" onPress={() => (authUser ? setReportOpen(true) : notify('Sign in to report a listing'))} variant="ghost" />

            <View style={st.div} />

            <H3 style={{ marginBottom: 12 }}>Hosted by</H3>
            <Pressable
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
              onPress={() => property.hostProfileId && nav.navigate('WebHostPublicProfile', { hostId: property.hostProfileId })}
            >
              <Avatar initials={safeInitials(hostProfile?.name || property.hostName || 'H')} size={48} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600', color: C.ink }}>{nameWithAge(hostProfile?.name || property.hostName || 'Host', liveInHostAgeForListing({ ...(property as any), hostType: (property as any).hostType ?? hostProfile?.hostType ?? null }, hostProfile as any))}</Text>
                {hostProfile?.rating ? <Sub>{hostProfile.rating.toFixed(1)} ★ average</Sub> : <Sub>View profile</Sub>}
              </View>
            </Pressable>

            {nextRoomDate || property.availableDate ? (
              <>
                <View style={st.div} />
                <Sub>{nextRoomDate ? 'First room available ' : 'Available '}{formatFriendlyMoveInDate(nextRoomDate || property.availableDate)}</Sub>
              </>
            ) : null}
          </Card>
        </View>
      </View>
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
      </View>
    </WebPage>
  );
}

const st = StyleSheet.create({
  pageShell: { width: '100%' as any, maxWidth: 1120, alignSelf: 'center' },
  topBar: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    ...( { boxShadow: '0 1px 0 rgba(17,17,17,0.06)' } as any),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
    backgroundColor: LIGHT.surface,
  },
  backText: { fontSize: 14, fontWeight: '700', color: LIGHT.ink },
  hostLives: { fontSize: 14, fontWeight: '700', letterSpacing: 0.5, color: LIGHT.muted },
  iconBtn: {
    width: 44, height: 44, borderRadius: 999, backgroundColor: LIGHT.surface2,
    alignItems: 'center', justifyContent: 'center', backgroundColor: LIGHT.surface,
  },
  row: { flexDirection: 'row', gap: 0, alignItems: 'flex-start' },
  left: { flex: 2, minWidth: 0 },
  right: { width: 340, padding: 16 },
  mosaic: { flexDirection: 'row', minHeight: 320, gap: 8, padding: 12 },
  mosaicMain: { flex: 1.4, minHeight: 240, position: 'relative' as any, overflow: 'hidden', borderRadius: 16 },
  mosaicSide: { flex: 1, gap: 8 },
  mosaicTile: { flex: 1, minHeight: 120, overflow: 'hidden', borderRadius: 16 },
  photoCount: {
    position: 'absolute' as any, left: 10, bottom: 10, backgroundColor: LIGHT.ink, color: LIGHT.onInk,
    paddingHorizontal: 8, paddingVertical: 4, fontSize: 14, fontWeight: '700',
  },
  heroImg: { width: '100%', height: '100%' },
  heroEmpty: { color: LIGHT.muted, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 80 },
  thumb: { width: 96, height: 64, marginRight: 0, borderRightWidth: 1, borderRightColor: LIGHT.rule, borderWidth: 0, overflow: 'hidden' },
  thumbActive: { borderBottomWidth: 3, borderBottomColor: LIGHT.coral },
  ledger: { padding: 20, gap: 0, backgroundColor: LIGHT.surface, margin: 12, borderRadius: 16, ...( { boxShadow: '0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any) },
  ledgerTitle: { fontSize: 22, fontWeight: '800', color: LIGHT.ink, marginBottom: 8 },
  ledgerRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: LIGHT.rule },
  ledgerKey: { fontSize: 14, fontWeight: '600', color: LIGHT.muted },
  ledgerVal: { fontSize: 14, fontWeight: '700', color: LIGHT.ink, textAlign: 'right', flexShrink: 1 },
  fairBox: { marginTop: 14, padding: 12, backgroundColor: LIGHT.bg, borderRadius: 16 },
  fairTitle: { fontSize: 14, fontWeight: '700', color: LIGHT.ink, marginBottom: 4 },
  fairBody: { fontSize: 14, lineHeight: 19, color: LIGHT.ink },
  railHood: { fontSize: 14, fontWeight: '700', letterSpacing: 0.5, color: LIGHT.ink, marginTop: 4 },
  price: { fontSize: 36, fontWeight: '800', color: LIGHT.ink },
  desc: { color: C.ink2, marginTop: 12, lineHeight: 22 },
  amenities: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  amenity: { backgroundColor: LIGHT.surface2, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  amenityTxt: { color: LIGHT.ink, fontSize: 14, fontWeight: '600' },
  scoreNum: { fontSize: 32, fontWeight: '700', color: C.primary },
  stop: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line },
  review: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  div: { height: 1, backgroundColor: LIGHT.rule, marginVertical: 16 },
  center: { padding: 80, alignItems: 'center', justifyContent: 'center' },
});
