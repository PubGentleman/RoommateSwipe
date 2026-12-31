import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { SaveHeartIcon } from '../../components/ui/SaveHeartIcon';
import { APT_D3 } from '../../components/listingDetail/apartmentDetailD3';
import { HostAreaSpotlightEditor } from '../../components/listingDetail/HostAreaSpotlightEditor';
import { formatProximity, walkMinutesFor } from '../../utils/areaSpotlight';
import { safeInitials } from '../../utils/displayName';
import { DepositLine } from '../../components/DepositRow';
import { stripDepositLines } from '../../utils/money';
import { View, Text, Pressable, StyleSheet, Platform, ScrollView, ActivityIndicator, Modal, useWindowDimensions, PanResponder, Animated } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { C, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import {
  notify,
} from './_actions';
import { getListing, mapListingToProperty, updateListing } from '../../services/listingService';
import { getMyGroups, sendGroupMessage } from '../../services/groupService';
import { publicListingUrl } from '../../utils/publicLinks';
import { Property } from '../../types/models';
import { amenityDisplayLabel, amenityIcon } from '../../constants/amenities';
import { Feather } from '@expo/vector-icons';
import { useSavedListings } from './hooks/useSavedListings';
import { ROOMS_FOR_RENT_ENABLED } from '../../constants/roomsForRentFlag';
import RoomsManager from '../../components/rooms/RoomsManager';
import { WEB_WHOLE_PALETTE } from './_wholePalette';
import WebWalkScoreRow from '../../components/web/WebWalkScoreRow';
import SubwayLineBadge from '../../components/SubwayLineBadge';
import { getLinesForStop } from '../../utils/transitHelpers';
import { useStateTermsGate } from '../../hooks/useStateTermsGate';
import { listingWasPublished } from '../../services/stateTermsService';


import { Share } from 'react-native';
import { fetchHostListingViewCounts } from '../../services/hostViewCounts';
import { B6, B6_DISPLAY, B6_BODY, bedsLabelB6, bathsLabelB6, viewsAllTimeLabel, inquiriesLabel } from '../../components/host/batch6Tokens';
import { palette } from '../../constants/tokens';
type WebListingRouteParams = {
  WebHostListingDetail: { listingId?: string; propertyId?: string };
};

type TransitStop = NonNullable<Property['transitInfo']>['stops'][number];

type LoadError = 'missing' | 'not_found' | 'error';

const PHOTO_GRADS: Array<[string, string]> = [['#E4E6EB', '#E4E6EB'], ['#E4E6EB', '#E4E6EB'], ['#E4E6EB', '#E4E6EB'], ['#E4E6EB', '#E4E6EB']];

function initialsFromName(name?: string): string {
  if (!name) return 'H';
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'H';
}

function formatPrice(n?: number): string {
  if (!n || !Number.isFinite(n)) return '—';
  return `$${Math.round(n).toLocaleString()}`;
}

function formatMeta(p: Property): string {
  const beds = p.bedrooms === 0 ? 'Studio' : p.bedrooms ? `${p.bedrooms}BR` : null;
  const baths = p.bathrooms ? `${p.bathrooms}BA` : null;
  const sqft = p.sqft ? `${p.sqft} sqft` : null;
  return [beds, baths, sqft].filter(Boolean).join(' · ');
}

function formatLocation(p: Property): string {
  const parts = [p.neighborhood, p.city, p.state].filter(Boolean);
  return parts.join(', ') || p.address || 'Location not provided';
}

export default function WebHostListingDetailScreen() {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<WebListingRouteParams, 'WebHostListingDetail'>>();
  const params = route.params || {};
  const listingId = params.listingId || params.propertyId;

  const [property, setProperty] = useState<Property | null>(null);
  const { ensureStateTerms, stateTermsModal } = useStateTermsGate();
  const [loading, setLoading] = useState(true);
  const [heroBroken, setHeroBroken] = useState(false);
  const [error, setError] = useState<LoadError | null>(null);
  const [activePhoto, setActivePhoto] = useState(0);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const { width: winW, height: winH } = useWindowDimensions();
  const { isSaved: isSavedFn, toggle: toggleSavedAsync } = useSavedListings();
  const [groupPickerOpen, setGroupPickerOpen] = useState(false);
  const [userGroups, setUserGroups] = useState<{ id: string; name: string }[]>([]);
  const auth: any = (() => { try { return require('../../contexts/AuthContext').useAuth(); } catch { return {}; } })();
  useEffect(() => {
    const uid = auth?.user?.id;
    if (!groupPickerOpen || !uid) return;
    let cancelled = false;
    getMyGroups(uid).then((rows: any[]) => { if (!cancelled) setUserGroups((rows || []).map((g) => ({ id: String(g.id), name: g.name || 'Group' }))); }).catch(() => { if (!cancelled) setUserGroups([]); });
    return () => { cancelled = true; };
  }, [groupPickerOpen, auth?.user?.id]);
  const currentUserId: string | undefined = auth?.user?.id;
  const isOwner = !!(currentUserId && property?.hostId && currentUserId === property.hostId);
  const [statusBusy, setStatusBusy] = useState(false);

  // Redirect non-owners to the public renter detail view
  useEffect(() => {
    if (!property || !listingId) return;
    if (property.hostId && currentUserId !== property.hostId) {
      try { (navigation as any).replace?.('WebListingDetail', { listingId }); } catch { /* no-op */ }
    }
  }, [property, listingId, currentUserId, navigation]);

  const refreshProperty = useCallback(async () => {
    if (!listingId) return;
    try {
      const fresh = await getListing(listingId);
      if (fresh) setProperty(mapListingToProperty(fresh));
    } catch { /* ignore */ }
  }, [listingId]);

  const togglePause = useCallback(async () => {
    if (!listingId || !currentUserId || !property) return;
    const next = !(property as any).isPaused;
    setStatusBusy(true);
    try {
      await updateListing(listingId, { is_paused: next } as any, currentUserId);
      notify(next ? 'Listing paused' : 'Listing resumed');
      await refreshProperty();
    } catch (e: any) {
      notify(e?.message || 'Could not update listing');
    } finally { setStatusBusy(false); }
  }, [listingId, currentUserId, property, refreshProperty]);

  const markRented = useCallback(async () => {
    if (!listingId || !currentUserId) return;
    if (Platform.OS === 'web' && !(window as any).confirm?.('Mark this listing as rented? It will stop appearing in renter searches.')) return;
    setStatusBusy(true);
    try {
      await updateListing(listingId, { is_rented: true, rented_date: new Date().toISOString() } as any, currentUserId);
      notify('Marked as rented');
      await refreshProperty();
    } catch (e: any) {
      notify(e?.message || 'Could not update listing');
    } finally { setStatusBusy(false); }
  }, [listingId, currentUserId, refreshProperty]);

  const reactivate = useCallback(async () => {
    if (!listingId || !currentUserId) return;
    // Per-state listing terms (draft 197).
    if (!(await ensureStateTerms({ listingState: property?.state, publishing: true, wasPublished: listingWasPublished(property) }, () => reactivate()))) return;
    setStatusBusy(true);
    try {
      await updateListing(listingId, { is_rented: false, is_paused: false, is_active: true, rented_date: null } as any, currentUserId);
      notify('Listing reactivated');
      await refreshProperty();
    } catch (e: any) {
      notify(e?.message || 'Could not update listing');
    } finally { setStatusBusy(false); }
  }, [listingId, currentUserId, refreshProperty]);

  const isSaved = listingId ? isSavedFn(listingId) : false;

  const toggleSaved = useCallback(() => {
    if (!listingId) return;
    toggleSavedAsync(listingId);
  }, [listingId, toggleSavedAsync]);

  // Host listings audit Wave 1 item 9: this used to write only to this browser's localStorage (the group never got it) and had no link.
  // Now it posts a real group chat message with the public listing link.
  const [sharing, setSharing] = useState<string | null>(null);
  const shareToGroup = useCallback(
    async (group: { id: string; name: string }) => {
      const uid = auth?.user?.id;
      if (!property || !listingId || !uid || sharing) return;
      const priceText = property.price && Number.isFinite(property.price) ? '$' + Math.round(property.price).toLocaleString() + '/mo' : '';
      const where = [property.neighborhood, property.city].filter(Boolean).join(', ');
      const text = [
        'Shared a listing: ' + (property.title || 'Untitled listing'),
        [priceText, where].filter(Boolean).join(' · '),
        publicListingUrl(listingId),
      ].filter(Boolean).join('\n');
      setSharing(group.id);
      try {
        await sendGroupMessage(uid, group.id, text);
        setGroupPickerOpen(false);
        notify('Shared with ' + group.name);
      } catch (e: any) {
        notify('Could not share: ' + (e?.message || 'please try again'));
      } finally {
        setSharing(null);
      }
    },
    [property, listingId, auth?.user?.id, sharing],
  );

  const load = useCallback(async () => {
    if (!listingId) {
      setLoading(false);
      setError('missing');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const raw = await getListing(listingId);
      if (!raw) {
        setProperty(null);
        setError('not_found');
      } else {
        setProperty(mapListingToProperty(raw));
      }
    } catch (e: unknown) {
      const errObj: { message?: unknown; code?: unknown; details?: unknown } =
        e && typeof e === 'object' ? (e as { message?: unknown; code?: unknown; details?: unknown }) : {};
      const msgParts = [errObj.message, errObj.details, errObj.code]
        .map((v) => (typeof v === 'string' ? v : ''))
        .join(' ');
      const fallback = e instanceof Error ? e.message : '';
      const haystack = `${msgParts} ${fallback}`;
      if (/no rows|not found|PGRST116/i.test(haystack)) {
        setError('not_found');
      } else {
        setError('error');
      }
      setProperty(null);
    } finally {
      setLoading(false);
    }
  }, [listingId]);

  useEffect(() => { load(); }, [load]);

  const go = (k: string, p?: object) => {
    try {
      // React Navigation's overloaded navigate() requires per-route typing we
      // don't have here for cross-stack jumps; cast at the call site.
      (navigation.navigate as (name: string, params?: object) => void)(k, p);
    } catch { /* no-op */ }
  };

  if (loading) {
    return (
      <WebPage bg={APT_D3.canvas}>
        <View style={s.centered}>
          <ActivityIndicator size="large" color={C.primary} />
          <Text style={{ marginTop: 12, color: C.ink3 }}>Loading listing…</Text>
        </View>
      </WebPage>
    );
  }

  if (error === 'error') {
    return (
      <WebPage bg={APT_D3.canvas}>
        <View style={s.centered}>
          <H2>Couldn't load this listing</H2>
          <Sub style={{ marginTop: 8 }}>Please check your connection and try again.</Sub>
          <Button label="Retry" onPress={load} style={{ marginTop: 20 }} />
        </View>
      </WebPage>
    );
  }

  if (error === 'not_found' || error === 'missing' || !property) {
    return (
      <WebPage bg={APT_D3.canvas}>
        <View style={s.centered}>
          <H2>Listing not found</H2>
          <Sub style={{ marginTop: 8, textAlign: 'center', maxWidth: 360 }}>
            This listing may have been removed or is no longer available.
          </Sub>
          <Button label="Back to Explore" onPress={() => go('WebExplore')} style={{ marginTop: 20 }} />
        </View>
      </WebPage>
    );
  }

  const photos = (property.photos || []).filter(Boolean);
  if (isOwner && listingId) {
    const setStatus = async (next: 'active' | 'paused' | 'rented') => {
      if (!currentUserId) return;
      if (next === 'active' && property.isRented) { await reactivate(); return; }
      if (next === 'active' && !(await ensureStateTerms({ listingState: property.state, publishing: true, wasPublished: listingWasPublished(property) }, () => { void setStatus('active'); }))) return;
      setStatusBusy(true);
      try {
        const patch = next === 'active'
          ? { is_rented: false, is_paused: false, is_active: true, rented_date: null }
          : next === 'paused'
            ? { is_rented: false, is_paused: true, rented_date: null }
            : { is_rented: true, rented_date: new Date().toISOString() };
        await updateListing(listingId, patch as any, currentUserId);
        notify(next === 'active' ? 'Listing is active' : next === 'paused' ? 'Listing paused' : 'Marked as rented');
        await refreshProperty();
      } catch (e: any) {
        notify(e?.message || 'Could not update listing');
      } finally { setStatusBusy(false); }
    };
    const shareListing = async () => {
      const url = publicListingUrl(listingId);
      try {
        if (Platform.OS === 'web' && typeof navigator !== 'undefined' && (navigator as any).share) {
          await (navigator as any).share({ title: property.title || 'Listing', url });
          return;
        }
        if (Platform.OS !== 'web') {
          await Share.share({ message: url, url });
          return;
        }
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
          await navigator.clipboard.writeText(url);
          notify('Listing link copied');
        }
      } catch { /* share dismissed */ }
    };
    const ownerPhotos = (property.photos || []).filter(Boolean);
    return (
      <>
        <HostListingDetailB6
          property={property}
          listingId={listingId}
          winW={winW}
          statusBusy={statusBusy}
          setStatus={(n) => { void setStatus(n); }}
          onEdit={() => { try { (navigation as any).navigate('WebCreateListing', { listingId }); } catch { go('WebMyListings'); } }}
          onShare={() => { void shareListing(); }}
          onBack={() => { try { if ((navigation as any).canGoBack?.()) (navigation as any).goBack(); else go('WebMyListings'); } catch { go('WebMyListings'); } }}
          onOpenGallery={() => { setGalleryIndex(0); setGalleryOpen(true); }}
          gallery={(
            <Modal visible={galleryOpen} transparent animationType="fade" onRequestClose={() => setGalleryOpen(false)}>
              <PhotoLightbox photos={ownerPhotos} index={galleryIndex} onIndexChange={setGalleryIndex} onClose={() => setGalleryOpen(false)} width={winW} height={winH} />
            </Modal>
          )}
        />
        {stateTermsModal}
      </>
    );
  }

  const amenities = property.amenities || [];
  const transitStops: TransitStop[] = property.transitInfo?.stops || [];
  const hostInitials = initialsFromName(property.hostName);
  const heroPhoto = photos[activePhoto] || photos[0];
  const meta = formatMeta(property);
  const location = formatLocation(property);
  const coords = property.coordinates;

  return (
    <WebPage bg={APT_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: APT_D3.canvas }} contentContainerStyle={{ padding: winW < 768 ? 12 : 32, maxWidth: winW >= 1100 ? 1120 : 900, alignSelf: 'center', width: '100%' }}>
        <View style={[s.heroImg, !heroPhoto && { backgroundColor: '#FFE9E6' }]}>
          {heroPhoto && !heroBroken ? (
            <Image source={{ uri: heroPhoto }} style={s.heroImgInner} resizeMode="cover" onError={() => setHeroBroken(true)} />
          ) : (
            <Feather name="home" size={64} color="#C62F28" />
          )}
        </View>

        {photos.length > 1 ? (
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
            {photos.slice(0, 4).map((uri, i) => {
              const grad = PHOTO_GRADS[i % PHOTO_GRADS.length];
              return (
                <Pressable
                  key={`${uri}-${i}`}
                  style={[s.thumb, { backgroundColor: grad[0] }]}
                  onPress={() => setActivePhoto(i)}
                >
                  <Image source={{ uri }} style={s.thumbImg} resizeMode="cover" />
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {photos.length > 1 ? (
          <Button
            label={`View all ${photos.length} photos`}
            variant="outline"
            full
            onPress={() => { setGalleryIndex(activePhoto); setGalleryOpen(true); }}
            style={{ marginTop: 12, marginBottom: 24 }}
          />
        ) : (
          <View style={{ height: 24 }} />
        )}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <View style={{ flex: 1, paddingRight: 16 }}>
            <H2>{property.title || 'Untitled listing'}</H2>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
              {property.featured ? <Badge variant="success">✓ Verified</Badge> : null}
              {(() => {
                if (property.available) return null;
                const futureDate = property.availableDate && new Date(property.availableDate).setHours(0,0,0,0) > new Date().setHours(0,0,0,0);
                if (futureDate) {
                  const d = new Date(property.availableDate as any);
                  return <Badge variant="warning">{`Available ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`}</Badge>;
                }
                return <Badge variant="warning">Unavailable</Badge>;
              })()}
              {isOwner ? <Badge variant="success">Your listing</Badge> : null}
            </View>
          </View>
        </View>

        <View style={s.priceBox}>
          <View>
            <Text style={{ fontSize: 28, fontWeight: '800', color: '#111111' }}>{formatPrice(property.price)}</Text>
            <Sub>per month</Sub>
          </View>
          <View style={{ alignItems: 'flex-end', flexShrink: 1 }}>
            <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14, textAlign: 'right' }}>{location}</Text>
            {meta ? <Sub>{meta}</Sub> : null}
          </View>
        </View>

        <Card style={{ marginBottom: 20 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', flexGrow: 1, flexBasis: 200 }}>
              <Avatar initials={hostInitials} size={56} gradient={['#FFE9E6', '#FFE9E6']} />
              <View>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>{property.hostName || 'Host'}</Text>
                {property.average_rating != null && property.review_count ? (
                  <Sub style={{ marginTop: 6 }}>⭐ {property.average_rating.toFixed(1)} rating · {property.review_count} reviews</Sub>
                ) : (
                  <Sub style={{ marginTop: 6 }}>New host</Sub>
                )}
              </View>
            </View>
            {isOwner ? (
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: winW < 768 ? 'flex-start' : 'flex-end' }}>
                <Button label="Edit listing" variant="outline" onPress={() => { try { (navigation as any).navigate('WebCreateListing', { listingId }); } catch { go('WebMyListings'); } }} />
                <Button label="My listings" onPress={() => go('WebMyListings')} />
              </View>
            ) : (
              <Button label="Message host" onPress={() => go('WebMessages', property.hostId ? { participantId: property.hostId } : undefined)} />
            )}
          </View>
          {isOwner ? (
            <View style={{ marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: C.line, flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Text style={{ fontSize: 14, color: C.ink2, fontWeight: '600', marginRight: 4 }}>Listing status:</Text>
              {property.isRented ? (
                <>
                  <Badge variant="neutral">Rented</Badge>
                  <Button label={statusBusy ? 'Updating\u2026' : 'Reactivate listing'} variant="outline" onPress={reactivate} disabled={statusBusy} />
                </>
              ) : property.isPaused ? (
                <>
                  <Badge variant="warning">Paused</Badge>
                  <Button label={statusBusy ? 'Updating\u2026' : 'Resume listing'} onPress={togglePause} disabled={statusBusy} />
                  <Button label="Mark as rented" variant="outline" onPress={markRented} disabled={statusBusy} />
                </>
              ) : (
                <>
                  <Badge variant="success">Active</Badge>
                  <Button label={statusBusy ? 'Updating\u2026' : 'Pause listing'} variant="outline" onPress={togglePause} disabled={statusBusy} />
                  <Button label="Mark as rented" variant="outline" onPress={markRented} disabled={statusBusy} />
                </>
              )}
            </View>
          ) : null}
        </Card>

        {isOwner && property ? (
          <View style={{ marginBottom: 20 }}>
            <HostAreaSpotlightEditor listing={property as any} hostName={property.hostName} desktop={winW >= 1000} />
          </View>
        ) : null}

        {isOwner && ROOMS_FOR_RENT_ENABLED && listingId ? (
          <RoomsManager
            p={WEB_WHOLE_PALETTE}
            listingId={listingId}
            containerStyle={{ marginBottom: 20, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg }}
            onEditRooms={() => { try { (navigation as any).navigate('WebCreateListing', { listingId }); } catch { go('WebMyListings'); } }}
            onMarkListingRented={async () => {
              if (!currentUserId) return;
              await updateListing(listingId, { is_rented: true, rented_date: new Date().toISOString() } as any, currentUserId);
              notify('Marked as rented');
              await refreshProperty();
            }}
            onChanged={() => { refreshProperty().catch(() => {}); }}
          />
        ) : null}

        {property.description ? (
          <Card style={{ marginBottom: 20 }}>
            <H3 style={{ marginBottom: 12 }}>About this place</H3>
            <Text style={{ color: C.ink2, lineHeight: 22, fontSize: 14 }}>{stripDepositLines(property.description)}</Text>
            <DepositLine property={property} color={C.ink2} />
          </Card>
        ) : null}

        {amenities.length > 0 ? (
          <Card style={{ marginBottom: 20 }}>
            <H3 style={{ marginBottom: 14 }}>Amenities</H3>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {amenities.map((a) => (
                <View key={a} style={[s.amen, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
                  <Feather name={amenityIcon(a) as any} size={12} color={C.ink2} />
                  <Text style={{ fontSize: 14, color: C.ink2 }}>{amenityDisplayLabel(a)}</Text>
                </View>
              ))}
            </View>
          </Card>
        ) : null}

        {!isOwner ? (
        <View style={{ flexDirection: 'row', gap: 12, marginBottom: 24 }}>
          <Button
            label="👥 Share with group"
            variant="outline"
            full
            onPress={() => setGroupPickerOpen(true)}
            style={{ flex: 1 }}
          />
          <Button
            label={isSaved ? '❤️ Saved to shortlist' : '🤍 Add to shortlist'}
            displayLabel={isSaved ? 'Saved to shortlist' : 'Add to shortlist'}
            iconElement={<SaveHeartIcon saved={isSaved} size={15} color={isSaved ? C.ink : C.onPrimary} />}
            full
            onPress={toggleSaved}
            style={isSaved ? { flex: 1, backgroundColor: C.bg, borderWidth: 1, borderColor: '#FF5A4A' } : { flex: 1 }}
          />
        </View>
        ) : null}

        <Modal
          visible={groupPickerOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setGroupPickerOpen(false)}
        >
          <Pressable style={s.modalBackdrop} onPress={() => setGroupPickerOpen(false)}>
            <Pressable style={s.modalCard} onPress={(e) => e.stopPropagation()}>
              <H3 style={{ marginBottom: 6 }}>Share with a group</H3>
              <Sub style={{ marginBottom: 16 }}>
                {userGroups.length === 0
                  ? "You're not in any groups yet. Join or create a group to share listings with your roommates."
                  : 'Pick a group to post this listing into the chat.'}
              </Sub>
              {userGroups.length > 0 ? (
                <View style={{ gap: 8 }}>
                  {userGroups.map((g) => (
                    <Pressable
                      key={g.id}
                      style={s.groupRow}
                      onPress={() => shareToGroup(g)}
                    >
                      <Avatar initials={safeInitials(g.name)} size={36} gradient={['#FFE9E6', '#FFE9E6']} />
                      <Text style={{ flex: 1, fontWeight: '600', color: C.ink, fontSize: 14 }}>{g.name}</Text>
                      <Text style={{ color: '#C62F28', fontWeight: '700', fontSize: 14 }}>Share</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <Button label="Close" variant="outline" full onPress={() => setGroupPickerOpen(false)} style={{ marginTop: 16 }} />
            </Pressable>
          </Pressable>
        </Modal>

        {(property.walkScore != null || property.transitScore != null) ? (
          <Card style={{ marginBottom: 20 }}>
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

        {transitStops.length > 0 ? (
          <Card style={{ marginBottom: 20 }}>
            <H3 style={{ marginBottom: 14 }}>Nearby transit</H3>
            <View style={{ gap: 10 }}>
              {transitStops.slice(0, 6).map((n, i) => {
                const miles = n.distanceMiles ?? n.distanceMi;
                const walk = n.walkMinutes;
                const detail: string | null = walk != null ? formatProximity(walk) : miles != null ? formatProximity(walkMinutesFor(Number(miles) * 1609.344)) : null;
                const lines = (Array.isArray(n.lines) && n.lines.length ? n.lines : getLinesForStop(n)).slice(0, 5);
                return (
                  <View key={`${n.name || i}-${i}`} style={s.nearRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 28 }}>
                      {lines.length > 0
                        ? lines.map((ln) => <SubwayLineBadge key={ln} line={ln} size="sm" />)
                        : <Feather name="navigation" size={16} color={C.ink3} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>{n.name || 'Transit stop'}</Text>
                      {detail ? <Sub>{detail}</Sub> : null}
                    </View>
                  </View>
                );
              })}
            </View>
          </Card>
        ) : null}

        {coords ? (
          <Card>
            <H3 style={{ marginBottom: 8 }}>Location</H3>
            <Sub>{location}</Sub>
            <Sub style={{ marginTop: 4, fontSize: 14 }}>
              {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
            </Sub>
          </Card>
        ) : null}
      </ScrollView>

      <Modal visible={galleryOpen} transparent animationType="fade" onRequestClose={() => setGalleryOpen(false)}>
        <PhotoLightbox
          photos={photos}
          index={galleryIndex}
          onIndexChange={setGalleryIndex}
          onClose={() => setGalleryOpen(false)}
          width={winW}
          height={winH}
        />
      </Modal>
      {stateTermsModal}
    </WebPage>
  );
}

type PhotoLightboxProps = {
  photos: string[];
  index: number;
  onIndexChange: (i: number) => void;
  onClose: () => void;
  width: number;
  height: number;
};

function PhotoLightbox({ photos, index, onIndexChange, onClose, width, height }: PhotoLightboxProps) {
  const total = photos.length;
  const safeIndex = Math.max(0, Math.min(index, total - 1));
  const current = photos[safeIndex];
  const dragX = React.useRef(new Animated.Value(0)).current;

  const prev = useCallback(() => {
    if (total === 0) return;
    onIndexChange((safeIndex - 1 + total) % total);
  }, [safeIndex, total, onIndexChange]);

  const next = useCallback(() => {
    if (total === 0) return;
    onIndexChange((safeIndex + 1) % total);
  }, [safeIndex, total, onIndexChange]);

  const swipeThreshold = Math.min(80, Math.max(40, width * 0.15));
  const panResponder = React.useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, g) =>
          total > 1 && Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
        onMoveShouldSetPanResponderCapture: (_evt, g) =>
          total > 1 && Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
        onPanResponderGrant: () => {
          dragX.setValue(0);
        },
        onPanResponderMove: (_evt, g) => {
          dragX.setValue(g.dx);
        },
        onPanResponderRelease: (_evt, g) => {
          const passed = Math.abs(g.dx) > swipeThreshold || Math.abs(g.vx) > 0.4;
          if (passed && g.dx < 0) {
            next();
          } else if (passed && g.dx > 0) {
            prev();
          }
          Animated.spring(dragX, { toValue: 0, useNativeDriver: true, bounciness: 4, speed: 18 }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(dragX, { toValue: 0, useNativeDriver: true, bounciness: 4, speed: 18 }).start();
        },
      }),
    [dragX, total, next, prev, swipeThreshold],
  );

  useEffect(() => {
    dragX.setValue(0);
  }, [safeIndex, dragX]);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
      else if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); onClose(); }
    };
    document.addEventListener('keydown', handler, true);
    window.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('keydown', handler, true);
      window.removeEventListener('keydown', handler);
    };
  }, [prev, next, onClose]);

  if (!current) {
    return (
      <Pressable style={lb.backdrop} onPress={onClose}>
        <Text style={{ color: '#fff' }}>No photos</Text>
      </Pressable>
    );
  }

  return (
    <View style={lb.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

      <Pressable
        accessibilityLabel="Close gallery"
        onPress={onClose}
        style={[lb.closeBtn, { top: 24, right: 24 }]}
      >
        <Text style={lb.closeText}>×</Text>
      </Pressable>

      <View style={lb.imageWrap} {...panResponder.panHandlers}>
        <Animated.Image
          source={{ uri: current }}
          style={{
            width: Math.min(width - 120, 1400),
            height: Math.min(height - 160, 900),
            transform: [{ translateX: dragX }],
          }}
          resizeMode="contain"
        />
      </View>

      {total > 1 ? (
        <>
          <Pressable accessibilityLabel="Previous photo" onPress={prev} style={[lb.navBtn, { left: 16 }]}>
            <Text style={lb.navText}>‹</Text>
          </Pressable>
          <Pressable accessibilityLabel="Next photo" onPress={next} style={[lb.navBtn, { right: 16 }]}>
            <Text style={lb.navText}>›</Text>
          </Pressable>
          <View style={lb.counter} pointerEvents="none">
            <Text style={{ color: '#fff', fontWeight: '600', fontSize: 14 }}>
              {safeIndex + 1} / {total}
            </Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

const lb = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' },
  imageWrap: { alignItems: 'center', justifyContent: 'center' },
  closeBtn: { position: 'absolute', width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  closeText: { color: '#fff', fontSize: 28, lineHeight: 30, fontWeight: '300' },
  navBtn: { position: 'absolute', top: '50%', marginTop: -28, width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  navText: { color: '#fff', fontSize: 36, lineHeight: 38, fontWeight: '300' },
  counter: { position: 'absolute', bottom: 32, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.6)' },
});

const s = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  heroImg: { aspectRatio: 4 / 3, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  heroImgInner: { width: '100%', height: '100%' },
  thumb: { flex: 1, aspectRatio: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumbImg: { width: '100%', height: '100%' },
  priceBox: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'flex-start', padding: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', borderRadius: 16, marginBottom: 20 },
  amen: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 14, backgroundColor: C.bg2, borderRadius: 10 },
  nearRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: C.bg2, borderRadius: 10 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: { borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 420,
  },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    backgroundColor: C.bg2,
    borderRadius: 10,
  },
});

/** Batch 6 host listing detail (owner view). Layout from batch-6 renders 04. */
function HostListingDetailB6(props: {
  property: Property;
  listingId: string;
  winW: number;
  statusBusy: boolean;
  setStatus: (next: 'active' | 'paused' | 'rented') => void;
  onEdit: () => void;
  onShare: () => void;
  onBack: () => void;
  gallery: React.ReactNode;
  onOpenGallery: () => void;
}) {
  const { property, listingId, winW } = props;
  const desktop = winW >= 1024;
  const [views, setViews] = useState<number | null>(null);
  const [inquiries, setInquiries] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetchHostListingViewCounts([listingId], null).then((m) => {
      if (cancelled || !m) return;
      const row = m.get(listingId);
      if (row) { setViews(row.views); setInquiries(row.inquiries); }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [listingId]);
  const photos = (property.photos || []).filter(Boolean);
  const hero = photos[0];
  const status: 'active' | 'paused' | 'rented' | 'draft' = property.isRented ? 'rented'
    : property.isDraft ? 'draft'
    : (property.isPaused || (property as any).isActive === false) ? 'paused' : 'active';
  const meta = [
    bedsLabelB6(property.bedrooms),
    bathsLabelB6(property.bathrooms),
    views != null ? viewsAllTimeLabel(views) : null,
    inquiries != null ? inquiriesLabel(inquiries) : null,
  ].filter(Boolean).join(' · ');
  const amenities = (property.amenities || []).map((a) => amenityDisplayLabel(a)).filter(Boolean);
  const price = property.price && Number.isFinite(property.price) ? '$' + Math.round(property.price).toLocaleString() + '/mo' : '';

  const infoCard = (
    <View style={ld.card}>
      <View style={ld.rowBetween}>
        <View style={ld.badge}><Text style={ld.badgeText}>Your listing</Text></View>
        {price ? <Text style={ld.price}>{price}</Text> : null}
      </View>
      <Text style={ld.title} accessibilityRole="header">{property.title || 'Untitled listing'}</Text>
      {meta ? <Text style={ld.meta}>{meta}</Text> : null}
    </View>
  );

  const statusCard = (
    <View style={ld.card}>
      {status !== 'draft' ? (
        <>
          <Text style={ld.eyebrow}>LISTING STATUS</Text>
          <View style={ld.segRow}>
            {(['active', 'paused', 'rented'] as const).map((k) => {
              const on = status === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => { if (!on && !props.statusBusy) props.setStatus(k); }}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on, disabled: props.statusBusy }}
                  testID={'listing-status-' + k}
                  style={[ld.seg, on && ld.segOn]}
                >
                  <Text style={[ld.segText, on && ld.segTextOn]}>{k === 'active' ? 'Active' : k === 'paused' ? 'Paused' : 'Rented'}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : (
        <View style={ld.badge}><Text style={ld.badgeText}>Draft</Text></View>
      )}
      {property.description ? (
        <>
          <Text style={ld.h3}>About this place</Text>
          <Text style={ld.body}>{stripDepositLines(property.description)}</Text>
        </>
      ) : null}
      {amenities.length ? (
        <View style={ld.chips}>
          {amenities.map((a, i) => (
            <View key={a + '-' + i} style={ld.chip}><Text style={ld.chipText}>{a}</Text></View>
          ))}
        </View>
      ) : null}
      <View style={ld.actions}>
        <Pressable onPress={props.onEdit} accessibilityRole="button" accessibilityLabel="Edit listing" style={[ld.btn, ld.btnCoral]} testID="listing-detail-edit">
          <Text style={ld.btnText}>Edit listing</Text>
        </Pressable>
        <Pressable onPress={props.onShare} accessibilityRole="button" accessibilityLabel="Share" style={[ld.btn, ld.btnOutline]} testID="listing-detail-share">
          <Text style={ld.btnText}>Share</Text>
        </Pressable>
      </View>
    </View>
  );

  const photo = (
    <Pressable
      onPress={photos.length > 1 ? props.onOpenGallery : undefined}
      disabled={photos.length <= 1}
      accessibilityRole={photos.length > 1 ? 'button' : undefined}
      accessibilityLabel={photos.length > 1 ? 'View all ' + photos.length + ' photos' : undefined}
      style={[ld.photo, { aspectRatio: desktop ? 1 : 4 / 5 }]}
    >
      {hero ? (
        <Image source={{ uri: hero }} style={[ld.photoImg, Platform.OS === 'web' ? ({ objectPosition: 'center 25%' } as any) : null]} resizeMode="cover" />
      ) : (
        <Feather name="home" size={48} color="#9AA0A6" />
      )}
    </Pressable>
  );

  return (
    <WebPage bg={B6.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: B6.canvas }} contentContainerStyle={{ paddingBottom: 96 }}>
        {!desktop ? (
          <View style={ld.mobileBar}>
            <Pressable onPress={props.onBack} accessibilityRole="button" accessibilityLabel="Back" style={ld.backBtn}>
              <Feather name="arrow-left" size={22} color={B6.ink} />
            </Pressable>
            <Text style={ld.mobileTitle} numberOfLines={1}>{property.title || 'Listing detail'}</Text>
          </View>
        ) : (
          <Text style={ld.h1} accessibilityRole="header">Listing detail</Text>
        )}
        {desktop ? (
          <View style={ld.twoCol}>
            <View style={{ flex: 1.25, minWidth: 0, gap: 14 }}>
              {photo}
              {infoCard}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>{statusCard}</View>
          </View>
        ) : (
          <View style={{ gap: 14, paddingHorizontal: 16 }}>
            {photo}
            {infoCard}
            {statusCard}
          </View>
        )}
      </ScrollView>
      {props.gallery}
    </WebPage>
  );
}

const ld = StyleSheet.create({
  h1: { ...B6_DISPLAY, fontSize: 26, lineHeight: 32, fontWeight: '800', color: B6.ink, marginBottom: 16 },
  mobileBar: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 52, paddingHorizontal: 8, marginBottom: 8 },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  mobileTitle: { ...B6_DISPLAY, flex: 1, fontSize: 18, fontWeight: '700', color: B6.ink },
  twoCol: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  photo: { width: '100%', borderRadius: 16, overflow: 'hidden', backgroundColor: B6.canvas, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: B6.line },
  photoImg: { width: '100%', height: '100%' },
  card: { backgroundColor: B6.card, borderRadius: 16, borderWidth: 1, borderColor: B6.line, padding: 16, gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  badge: { backgroundColor: B6.canvas, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  badgeText: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.secondary },
  price: { ...B6_DISPLAY, fontSize: 18, fontWeight: '800', color: B6.ink },
  title: { ...B6_DISPLAY, fontSize: 22, lineHeight: 28, fontWeight: '800', color: B6.ink },
  meta: { ...B6_BODY, fontSize: 14, color: B6.secondary },
  eyebrow: { ...B6_BODY, fontSize: 14, fontWeight: '700', letterSpacing: 0.6, color: B6.muted },
  segRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  seg: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: B6.lineStrong, backgroundColor: B6.card, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: B6.ink, borderColor: B6.ink },
  segText: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.ink },
  segTextOn: { color: '#FFFFFF' },
  h3: { ...B6_DISPLAY, fontSize: 16, fontWeight: '700', color: B6.ink, marginTop: 6 },
  body: { ...B6_BODY, fontSize: 15, lineHeight: 22, color: B6.secondary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: { backgroundColor: B6.canvas, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.ink },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  btn: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  btnCoral: { backgroundColor: B6.coral },
  btnOutline: { backgroundColor: B6.card, borderWidth: 1.5, borderColor: B6.lineStrong },
  btnText: { ...B6_BODY, fontSize: 15, fontWeight: '600', color: B6.ink },
});
