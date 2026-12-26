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
import { getGroupVotes, setGroupVote } from '../../services/groupFeaturesService';
import { amenityDisplayLabel, amenityIcon } from '../../constants/amenities';
import { Feather } from '../../components/VectorIcons';
import { WEB_WHOLE_PALETTE } from './_wholePalette';
import { ROOMS_FOR_RENT_ENABLED } from '../../constants/roomsForRentFlag';
import { fetchListingRooms, fetchMyRoomInterests } from '../../services/listingRoomsService';
import { roomsCardPrice, roomsNextAvailable, roomsTotalText, openRooms, type ListingRoom } from '../../utils/roomsForRent';
import RoomsList from '../../components/rooms/RoomsList';
import RoomInterestSheet from '../../components/rooms/RoomInterestSheet';

type R = RouteProp<{ WebListingDetail: { listingId: string } }, 'WebListingDetail'>;

const PHOTO_GRADS: Array<[string, string]> = [
  ['#FF6B6B', '#4ECDC4'], ['#4ECDC4', '#5B7FFF'], ['#FFA500', '#FF6B6B'], ['#A855F7', '#5B7FFF'],
];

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
  const [loading, setLoading] = useState(true);
  const [hostProfile, setHostProfile] = useState<{ id: string; name: string; photo?: string; rating?: number } | null>(null);
  const [reviews, setReviews] = useState<Array<{ id: string; rating: number; comment: string; author?: string; created_at?: string }>>([]);
  const [activePhoto, setActivePhoto] = useState(0);
  const { isSaved, toggle } = useSavedListings();
  const groupSeeker = isGroupSeekerProfile(authUser);
  const [myGroupId, setMyGroupId] = useState<string | null>(null);
  const [onGroupShortlist, setOnGroupShortlist] = useState(false);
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
      if (alive) setOnGroupShortlist(tallies[property.id]?.mine === 'yes');
    }).catch(() => { /* keep previous state on transient error */ });
    return () => { alive = false; };
  }, [myGroupId, authUser?.id, property?.id]);
  const onToggleGroupShortlist = useCallback(async () => {
    if (!myGroupId || !authUser?.id || !property?.id || shortlistBusy) return;
    const removing = onGroupShortlist;
    setShortlistBusy(true);
    try {
      await setGroupVote(myGroupId, property.id, authUser.id, removing ? null : 'yes');
      setOnGroupShortlist(!removing);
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
            supabase.from('matches').select('id').eq('listing_id', listingId).or(`user_id_1.eq.${authUser.id},user_id_2.eq.${authUser.id}`).limit(1).maybeSingle()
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
  const roomsPrice = hasRooms ? roomsCardPrice({ rooms }) : null;
  const roomsTotal = hasRooms ? roomsTotalText(rooms) : null;
  const fitListing = hasRooms ? { ...property, rooms } : property;
  const myFitResult = myFit.fitFor(fitListing);
  const bestRoomId = myFitResult && myFitResult.status === 'ok' ? myFitResult.bestRoomId ?? null : null;
  const nextRoomDate = hasRooms ? roomsNextAvailable(rooms) : null;
  const canPickRooms = hasRooms && openRooms(rooms).length > 0 && authUser?.id !== property.hostId;
  const heroGrad = PHOTO_GRADS[activePhoto % PHOTO_GRADS.length];
  const saved = isSaved(property.id);

  return (
    <WebPage>
      <View style={{ paddingHorizontal: 24, paddingTop: 16, maxWidth: 1120, width: '100%', alignSelf: 'center' }}>
        <Pressable
          onPress={() => {
            try { if (nav.canGoBack()) nav.goBack(); else nav.navigate('WebExplore' as any); }
            catch { try { nav.navigate('WebExplore' as any); } catch { /* no-op */ } }
          }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }}
          accessibilityRole="button"
          accessibilityLabel="Back to Explore"
        >
          <Feather name="arrow-left" size={16} color={C.ink2} />
          <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink2 }}>Back to Explore</Text>
        </Pressable>
      </View>
      <View style={[st.row, narrow && { flexDirection: 'column', gap: 16 }]}>
        <View style={[st.left, narrow && { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', width: '100%' }]}>
          <View style={[st.hero, { backgroundColor: heroGrad[0] } as any, { backgroundImage: `linear-gradient(135deg, ${heroGrad[0]}, ${heroGrad[1]})` } as any]}>
            {photos[activePhoto] ? (
              <Image source={{ uri: photos[activePhoto] }} style={st.heroImg} resizeMode="cover" />
            ) : (
              <Text style={st.heroEmpty}>No photo</Text>
            )}
          </View>
          {photos.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }}>
              {photos.map((url, i) => (
                <Pressable key={i} onPress={() => setActivePhoto(i)} style={[st.thumb, i === activePhoto && st.thumbActive]}>
                  <Image source={{ uri: url }} style={{ width: '100%', height: '100%', borderRadius: 8 }} />
                </Pressable>
              ))}
            </ScrollView>
          ) : null}

          <Card style={{ padding: 20, marginTop: 16 }}>
            <H2>{property.title || 'Untitled listing'}</H2>
            <Sub style={{ marginTop: 4 }}>{fmtLoc(property)}</Sub>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', marginTop: 12, gap: 12 }}>
              <Text style={st.price} testID={roomsPrice ? 'detail-rooms-from' : undefined}>{roomsPrice ?? fmtPrice(property.price)}</Text>
              {roomsTotal ? <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink2 }} testID="detail-rooms-total">{roomsTotal}</Text> : null}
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
                      <Text key={p.factor} style={{ fontSize: 13, color: p.bad ? C.ink3 : C.ink2 }}>{p.bad ? '✕' : '✓'} {p.text}</Text>
                    ))}
                    <Text style={{ fontSize: 11, color: C.ink3, marginTop: 6 }}>Based only on what you told us (budget, move-in, areas, commute, pets, room or size, lease) and this listing's details. Only you can see this.</Text>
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
            <Text style={st.price}>{roomsPrice ?? fmtPrice(property.price)}</Text>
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
              <Button label={inquirySent ? "Message sent · View chat" : "Contact host"} variant={canPickRooms ? "outline" : "primary"} onPress={() => (inquirySent && inquiryMatchId ? nav.navigate('WebMessages', { matchId: inquiryMatchId, listingId: property.id, listingTitle: property.title }) : onContact())} />
            )}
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
                <Text style={{ fontWeight: '600', color: C.ink }}>{hostProfile?.name || property.hostName || 'Host'}</Text>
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
    </WebPage>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  left: { flex: 2, minWidth: 0 },
  right: { width: 340 },
  hero: { aspectRatio: 16 / 10, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  heroImg: { width: '100%', height: '100%' },
  heroEmpty: { color: '#fff', fontSize: 18, fontWeight: '600' },
  thumb: { width: 96, height: 64, borderRadius: 8, marginRight: 8, borderWidth: 2, borderColor: 'transparent', overflow: 'hidden' },
  thumbActive: { borderColor: C.primary },
  price: { fontSize: 28, fontWeight: '700', color: C.ink },
  desc: { color: C.ink2, marginTop: 12, lineHeight: 22 },
  amenities: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  amenity: { backgroundColor: C.bg2, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  amenityTxt: { color: C.ink, fontSize: 13 },
  scoreNum: { fontSize: 32, fontWeight: '700', color: C.primary },
  stop: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line },
  review: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  div: { height: 1, backgroundColor: C.line, marginVertical: 16 },
  center: { padding: 80, alignItems: 'center', justifyContent: 'center' },
});
