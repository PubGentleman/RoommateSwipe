import React, { useState, useCallback } from 'react';
import { APT_D3 } from '../../components/listingDetail/apartmentDetailD3';
import { HostAreaSpotlightEditor } from '../../components/listingDetail/HostAreaSpotlightEditor';
import { formatProximity } from '../../utils/areaSpotlight';
import { showTransitOverride } from '../../utils/locationMiniMap';
import { depositLabelForProperty } from '../../components/DepositRow';
import { stripDepositLines } from '../../utils/money';
import WebHostListingDetailScreen from '../web/WebHostListingDetailScreen';
import { View, Text, Pressable, StyleSheet, ScrollView, Dimensions, ActivityIndicator, Platform, Modal } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp, useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { Property } from '../../types/models';
import { StorageService } from '../../utils/storage';
import { getListing, mapListingToProperty, updateListing, countActiveListings, countActiveListingsWithRetry } from '../../services/listingService';
import { SUBWAY_LINE_COLORS } from '../../constants/transitData';
import { amenityDisplayLabel, amenityIcon } from '../../constants/amenities';
import SubwayLineBadge from '../../components/SubwayLineBadge';
import { getLinesForStop } from '../../utils/transitHelpers';
import * as Haptics from 'expo-haptics';
import { PropertyReviewsScreen } from '../shared/PropertyReviewsScreen';
import { ROOMS_FOR_RENT_ENABLED } from '../../constants/roomsForRentFlag';
import RoomsManager from '../../components/rooms/RoomsManager';
import { LIGHT as WA_LIGHT, DARK as WA_DARK } from '../../components/wholeApartment/ui';
import { useStateTermsGate } from '../../hooks/useStateTermsGate';
import { listingWasPublished } from '../../services/stateTermsService';

import { palette } from '../../constants/tokens';
const { width: SCREEN_WIDTH } = Dimensions.get('window');

type RouteParams = {
  HostListingDetail: { listingId: string };
};

export function HostListingDetailScreen() {
  // Batch 6: phone uses the same host screen as web so all four surfaces match.
  if (Platform.OS !== 'web' || Platform.OS === 'web') return <WebHostListingDetailScreen />;
  const { theme, isDark } = useTheme();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const { confirm, alert: showAlert } = useConfirm();
  const { canAddListing } = useAuth();
  const { ensureStateTerms, stateTermsModal } = useStateTermsGate(user?.role);
  // Host listings audit Wave 1 item 6: these had no try/catch (a failure was an unhandled rejection with no message).
  const runUpdate = async (what: string, updates: Parameters<typeof updateListing>[1]): Promise<boolean> => {
    try {
      await updateListing(property!.id, updates);
      return true;
    } catch (e: any) {
      await showAlert({ title: what, message: e?.message || 'Please check your connection and try again.', variant: 'warning' });
      return false;
    }
  };
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RouteParams, 'HostListingDetail'>>();
  const insets = useSafeAreaInsets();

  const { listingId, propertyId } = route.params as any;
  const resolvedId = listingId || propertyId;

  const [property, setProperty] = useState<Property | null>(null);
  const [loading, setLoading] = useState(true);
  const [showReviews, setShowReviews] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);

  const loadListing = useCallback(async () => {
    if (!resolvedId) { setLoading(false); return; }
    setLoading(true);
    let loaded = false;
    try {
      const raw = await getListing(resolvedId);
      if (raw) {
        const mapped = mapListingToProperty(raw);
        setProperty(mapped);
        loaded = true;
      }
    } catch (err) {
      console.warn('Supabase listing fetch failed, trying local:', err);
    }
    if (!loaded) {
      try {
        const properties = await StorageService.getProperties();
        const found = properties.find(p => p.id === resolvedId);
        if (found) {
          setProperty(found);
        }
      } catch {}
    }
    setLoading(false);
  }, [resolvedId]);

  useFocusEffect(
    useCallback(() => {
      loadListing();
    }, [loadListing])
  );

  const getStatusInfo = () => {
    if (!property) return { label: 'Unknown', color: '#4B5563' };
    if (property.isArchived) return { label: 'Archived', color: '#4B5563' };
    if (property.rentedDate && !property.available) return { label: 'Rented', color: '#7A4B00' };
    if (!property.available) return { label: 'Paused', color: '#7A4B00' };
    return { label: 'Active', color: '#166534' };
  };

  const handlePause = async () => {
    if (!property) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (await runUpdate('Could not pause listing', { is_paused: true, is_active: true })) loadListing();
  };

  const handleActivate = async () => {
    if (!property) return;
    // Per-state listing terms (draft 197): activating a listing that is not published asks for that state's terms if not accepted yet.
    if (!(await ensureStateTerms({ listingState: property.state, publishing: true, wasPublished: listingWasPublished(property) }, () => handleActivate()))) return;
    // Going live counts against the plan cap (item 7).
    const live = user?.id ? await countActiveListingsWithRetry(user.id) : null;
    const cap = canAddListing(live ?? 0);
    if (live === null || !cap.allowed) {
      await showAlert({ title: live === null ? 'Unable to verify plan' : 'Listing limit reached', message: live === null ? 'Please try again in a moment.' : (cap.reason || 'Pause another listing or upgrade your plan.'), variant: 'warning' });
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (await runUpdate('Could not activate listing', { is_paused: false, is_active: true })) loadListing();
  };

  const handleMarkRented = async () => {
    if (!property) return;
    const confirmed = await confirm({
      title: 'Mark as Rented',
      message: `Mark "${property.title}" as rented? It will be hidden from renters.`,
    });
    if (!confirmed) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (await runUpdate('Could not mark as rented', { is_rented: true, is_active: false, is_paused: false, rented_date: new Date().toISOString() })) loadListing();
  };

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: isDark ? theme.background : APT_D3.canvas, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  if (!property) {
    return (
      <View style={[styles.container, { backgroundColor: isDark ? theme.background : APT_D3.canvas, justifyContent: 'center', alignItems: 'center' }]}>
        <Feather name="alert-circle" size={40} color={theme.textSecondary} />
        <Text style={{ color: theme.textSecondary, fontSize: 16, marginTop: 12 }}>Listing not found</Text>
        <Pressable onPress={() => navigation.goBack()} style={{ marginTop: 16 }}>
          <Text style={{ color: '#C62F28', fontSize: 14, fontWeight: '600' }}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  const photos = property.photos?.length > 0 ? property.photos : [];
  const status = getStatusInfo();

  const transitStops = property.transitInfo?.stops || [];
  const transitOverride = showTransitOverride(property as any) ? property.transitInfo?.manualOverride : undefined;

  return (
    <View style={[styles.container, { backgroundColor: isDark ? theme.background : APT_D3.canvas }]}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.photoSection}>
          {photos.length > 0 ? (
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onScroll={(e) => {
                const index = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
                setPhotoIndex(index);
              }}
              scrollEventThrottle={16}
            >
              {photos.map((photo, i) => (
                <Image key={i} source={{ uri: photo }} style={styles.photo} resizeMode="cover" />
              ))}
            </ScrollView>
          ) : (
            <View style={[styles.photo, styles.photoPlaceholder]}>
              <Feather name="camera" size={40} color={theme.textSecondary} />
              <Text style={{ color: theme.textFaint, fontSize: 14, marginTop: 8 }}>No photos yet</Text>
            </View>
          )}

          <LinearGradient
            colors={['rgba(0,0,0,0.5)', 'transparent']}
            style={styles.topGradient}
          />

          <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
            <Pressable style={styles.backBtn} onPress={() => navigation.goBack()} hitSlop={12}>
              <Feather name="arrow-left" size={20} color={theme.text} />
            </Pressable>
            <View style={[styles.statusPill, { backgroundColor: status.color + '30' }]}>
              <View style={[styles.statusDot, { backgroundColor: status.color }]} />
              <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
            </View>
          </View>

          {photos.length > 0 ? (
            <Pressable
              style={styles.viewAllBtn}
              onPress={() => { setGalleryIndex(photoIndex); setGalleryOpen(true); }}
              hitSlop={8}
            >
              <Feather name="grid" size={13} color="#fff" />
              <Text style={styles.viewAllBtnText}>View all photos{photos.length > 1 ? ` (${photos.length})` : ''}</Text>
            </Pressable>
          ) : null}

          {photos.length > 1 ? (
            <View style={styles.photoDots}>
              {photos.map((_, i) => (
                <View key={i} style={[styles.dot, i === photoIndex ? styles.dotActive : null]} />
              ))}
            </View>
          ) : null}

          <LinearGradient
            colors={['transparent', 'rgba(0,0,0,0.8)']}
            style={styles.priceGradient}
          >
            <Text style={styles.priceText}>
              ${property.price?.toLocaleString()}<Text style={styles.pricePeriod}>/mo</Text>
            </Text>
          </LinearGradient>
        </View>

        <View style={styles.section}>
          <Text style={[styles.title, { color: theme.text }]}>{property.title}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
            <Feather name="map-pin" size={13} color={palette.coral} />
            <Text style={[styles.location, { color: theme.textSecondary }]}>
              {property.neighborhood ? `${property.neighborhood}, ` : ''}{property.city}, {property.state}
              {property.zip_code ? ` ${property.zip_code}` : ''}
            </Text>
          </View>
          {property.address ? (
            <Text style={[styles.address, { color: theme.textSecondary }]}>
              {property.address}
            </Text>
          ) : null}
        </View>

        <View style={[styles.statsStrip, { borderColor: theme.border }]}>
          <View style={styles.stat}>
            <Feather name="home" size={16} color={palette.coral} />
            <Text style={[styles.statValue, { color: theme.text }]}>{property.bedrooms}</Text>
            <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Beds</Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: theme.border }]} />
          <View style={styles.stat}>
            <Feather name="droplet" size={16} color={palette.coral} />
            <Text style={[styles.statValue, { color: theme.text }]}>{property.bathrooms}</Text>
            <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Baths</Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: theme.border }]} />
          <View style={styles.stat}>
            <Feather name="maximize" size={16} color={palette.coral} />
            <Text style={[styles.statValue, { color: theme.text }]}>{property.sqft ? property.sqft.toLocaleString() : '\u2014'}</Text>
            <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Sqft</Text>
          </View>
          <View style={[styles.statDivider, { backgroundColor: theme.border }]} />
          <View style={styles.stat}>
            <Feather name={property.roomType === 'entire' ? 'key' : property.roomType === 'shared_room' ? 'users' : 'user'} size={16} color={palette.coral} />
            <Text style={[styles.statValue, { color: theme.text, fontSize: 14 }]}>
              {property.roomType === 'entire' ? 'Entire' : property.roomType === 'shared_room' ? 'Shared' : 'Room'}
            </Text>
            <Text style={[styles.statLabel, { color: theme.textSecondary }]}>Type</Text>
          </View>
        </View>

        {stripDepositLines(property.description) ? (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>About this listing</Text>
            <Text style={[styles.descriptionText, { color: theme.textSecondary }]}>
              {stripDepositLines(property.description)}
            </Text>
          </View>
        ) : null}

        {property.amenities && property.amenities.length > 0 ? (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Amenities</Text>
            <View style={styles.amenitiesGrid}>
              {property.amenities.slice(0, 12).map((amenity, i) => (
                <View key={i} style={[styles.amenityChip, { backgroundColor: theme.card, borderColor: theme.border }]}>
                  <Feather name={(amenityIcon(amenity) === 'check' ? 'check' : amenityIcon(amenity)) as any} size={12} color="#166534" />
                  <Text style={[styles.amenityText, { color: theme.text }]}>{amenityDisplayLabel(amenity)}</Text>
                </View>
              ))}
              {property.amenities.length > 12 ? (
                <Text style={{ color: theme.textSecondary, fontSize: 14, marginTop: 4 }}>
                  +{property.amenities.length - 12} more
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}

        {(transitStops.length > 0 || transitOverride) ? (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Nearby Transit</Text>
            {transitStops.length > 0 ? (
              <View style={{ gap: 10 }}>
                {transitStops.slice(0, 6).map((stop: any, i: number) => {
                  const lines = getLinesForStop(stop);
                  const walkMin = stop.walkMinutes || Math.max(1, Math.round((stop.distanceMiles || stop.distanceMi || 0) * 20));
                  const cleanName = (typeof stop?.name === 'string' ? stop.name : typeof stop === 'string' ? stop : '')
                    .replace(/\s*subway\s*station\s*/i, '')
                    .replace(/\s*station\s*/i, ' ')
                    .replace(/\s*\([^)]*\)\s*/g, '')
                    .replace(/\s+line$/i, '')
                    .replace(/\s+/g, ' ')
                    .trim();
                  const isSubway = stop.type === 'subway' || stop.type === 'Subway';
                  const isBus = stop.type === 'bus' || stop.type === 'Bus Stop';
                  const isTrain = stop.type === 'train' || stop.type === 'Train Station';
                  return (
                    <View key={`transit-${i}`} style={styles.transitCard}>
                      <View style={[styles.transitIcon, {
                        backgroundColor: isSubway ? 'rgba(255,90,74,0.08)' : isBus ? 'rgba(255,99,25,0.08)' : isTrain ? 'rgba(0,147,60,0.08)' : 'rgba(128,129,131,0.08)',
                      }]}>
                        <Feather
                          name={isSubway ? 'navigation' : isBus ? 'truck' : isTrain ? 'navigation' : 'map-pin'}
                          size={14}
                          color={isSubway ? '#4B5563' : isBus ? '#FF6319' : isTrain ? '#00933C' : '#808183'}
                        />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.transitName} numberOfLines={1}>{cleanName || (typeof stop?.name === 'string' ? stop.name : '') || 'Transit stop'}</Text>
                        <Text style={styles.transitMeta}>
                          {formatProximity(walkMin)}
                        </Text>
                      </View>
                      {lines.length > 0 ? (
                        <View style={styles.transitLines}>
                          {lines.slice(0, 6).map((line: string) => (
                            <SubwayLineBadge key={line} line={line} size="md" />
                          ))}
                          {lines.length > 6 ? (
                            <Text style={{ color: theme.textFaint, fontSize: 14, alignSelf: 'center' }}>+{lines.length - 6}</Text>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null}
            {transitOverride ? (
              <Text style={[styles.descriptionText, { color: theme.textSecondary, marginTop: transitStops.length > 0 ? 8 : 0, lineHeight: 18 }]}>{transitOverride}</Text>
            ) : null}
          </View>
        ) : null}

        {property.hostId && property.hostId === user?.id ? (
          <View style={{ paddingHorizontal: 12, paddingVertical: 16 }}>
            <HostAreaSpotlightEditor listing={property as any} hostName={user?.name || property.hostName} isDark={isDark} />
          </View>
        ) : null}

        {ROOMS_FOR_RENT_ENABLED && property.hostId === user?.id ? (
          <RoomsManager
            p={isDark ? WA_DARK : WA_LIGHT}
            listingId={property.id}
            containerStyle={styles.section}
            testIDPrefix="native-host-rooms"
            onEditRooms={() => navigation.navigate('CreateEditListing', { propertyId: property.id })}
            onMarkListingRented={async () => {
              if (await runUpdate('Could not mark as rented', { is_rented: true, is_active: false, is_paused: false, rented_date: new Date().toISOString() })) loadListing();
            }}
          />
        ) : null}

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Details</Text>
          <View style={{ gap: 8 }}>
            <DetailRow icon="file-text" label="Listing Type" value={property.propertyType === 'sublet' ? 'Sublet' : 'Lease'} theme={theme} />
            {depositLabelForProperty(property) ? (
              <DetailRow icon="dollar-sign" label="Security Deposit" value={depositLabelForProperty(property)!.replace(/^Deposit: /, '')} theme={theme} />
            ) : null}
            {property.availableDate ? (
              <DetailRow icon="calendar" label="Available Date" value={new Date(property.availableDate).toLocaleDateString()} theme={theme} />
            ) : null}
            {property.hostLivesIn !== undefined ? (
              <DetailRow icon="home" label="Host Lives In Unit" value={property.hostLivesIn ? 'Yes' : 'No'} theme={theme} />
            ) : null}
            {(property.existingRoommatesCount ?? 0) > 0 ? (
              <DetailRow icon="users" label="Existing Roommates" value={String(property.existingRoommatesCount)} theme={theme} />
            ) : null}
          </View>
        </View>

        <Pressable
          style={styles.section}
          onPress={() => setShowReviews(true)}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Feather name="star" size={16} color={property.average_rating ? '#7A4B00' : theme.textSecondary} />
            <Text style={[styles.sectionTitle, { color: theme.text, marginBottom: 0 }]}>
              {property.average_rating
                ? `${property.average_rating.toFixed(1)} · ${property.review_count || 0} reviews`
                : 'No reviews yet'}
            </Text>
            <Feather name="chevron-right" size={14} color={theme.textSecondary} />
          </View>
        </Pressable>

      </ScrollView>

      <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 12, backgroundColor: isDark ? theme.background : APT_D3.card, borderTopColor: isDark ? theme.border : APT_D3.hairline }]}>
        <Pressable
          style={styles.editBtn}
          onPress={() => navigation.navigate('CreateEditListing', { propertyId: property.id })}
        >
          <LinearGradient
            colors={[palette.coral, palette.coral]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.editBtnGrad}
          >
            <Feather name="edit-2" size={16} color={theme.text} />
            <Text style={styles.editBtnText}>Edit Listing</Text>
          </LinearGradient>
        </Pressable>

        {property.available && !property.isArchived ? (
          <Pressable style={[styles.quickAction, { borderColor: theme.border }]} onPress={handlePause}>
            <Feather name="pause" size={16} color="#7A4B00" />
          </Pressable>
        ) : !property.available && !property.isArchived && !property.rentedDate ? (
          <Pressable style={[styles.quickAction, { borderColor: theme.border }]} onPress={handleActivate}>
            <Feather name="play" size={16} color="#166534" />
          </Pressable>
        ) : null}

        {property.available ? (
          <Pressable style={[styles.quickAction, { borderColor: theme.border }]} onPress={handleMarkRented}>
            <Feather name="check-circle" size={16} color="#15803D" />
          </Pressable>
        ) : null}

        <Pressable
          style={[styles.quickAction, { borderColor: theme.border }]}
          onPress={() => navigation.navigate('ListingBoost', { listingId: property.id })}
        >
          <Feather name="zap" size={16} color={palette.amber} />
        </Pressable>
      </View>

      <Modal visible={galleryOpen} transparent animationType="fade" onRequestClose={() => setGalleryOpen(false)} statusBarTranslucent>
        {galleryOpen ? (
          <PhotoGallery
            photos={photos}
            initialIndex={galleryIndex}
            onClose={() => setGalleryOpen(false)}
            insetsTop={insets.top}
          />
        ) : null}
      </Modal>

      {showReviews && property ? (
        <View style={StyleSheet.absoluteFill}>
          <PropertyReviewsScreen
            listingId={property.id}
            listingTitle={property.title || 'Listing'}
            hostId={property.hostId || user?.id || ''}
            onClose={() => setShowReviews(false)}
          />
        </View>
      ) : null}
      {stateTermsModal}
    </View>
  );
}

function PhotoGallery({ photos, initialIndex, onClose, insetsTop }: { photos: string[]; initialIndex: number; onClose: () => void; insetsTop: number }) {
  const total = photos.length;
  const [index, setIndex] = useState(Math.max(0, Math.min(initialIndex, total - 1)));
  const { height: SCREEN_HEIGHT } = Dimensions.get('window');

  return (
    <View style={galleryStyles.backdrop}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        contentOffset={{ x: index * SCREEN_WIDTH, y: 0 }}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
          setIndex(i);
        }}
      >
        {photos.map((photo, i) => (
          <Pressable key={i} onPress={onClose} style={{ width: SCREEN_WIDTH, height: SCREEN_HEIGHT, alignItems: 'center', justifyContent: 'center' }}>
            <Image source={{ uri: photo }} style={{ width: SCREEN_WIDTH, height: SCREEN_HEIGHT }} resizeMode="contain" />
          </Pressable>
        ))}
      </ScrollView>

      <Pressable
        accessibilityLabel="Close gallery"
        onPress={onClose}
        style={[galleryStyles.closeBtn, { top: insetsTop + 12 }]}
        hitSlop={12}
      >
        <Feather name="x" size={22} color="#fff" />
      </Pressable>

      {total > 1 ? (
        <View style={galleryStyles.counter} pointerEvents="none">
          <Text style={galleryStyles.counterText}>{index + 1} / {total}</Text>
        </View>
      ) : null}
    </View>
  );
}

const galleryStyles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)' },
  closeBtn: {
    position: 'absolute', right: 16,
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center', justifyContent: 'center',
  },
  counter: {
    position: 'absolute', bottom: 40, alignSelf: 'center',
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  counterText: { color: '#fff', fontWeight: '600', fontSize: 14 },
});

const DetailRow = ({ icon, label, value, theme }: { icon: string; label: string; value: string; theme: any }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
    <Feather name={icon as any} size={14} color={theme.textSecondary} />
    <Text style={{ color: theme.textSecondary, fontSize: 14, flex: 1 }}>{label}</Text>
    <Text style={{ color: theme.text, fontSize: 14, fontWeight: '600' }}>{value}</Text>
  </View>
);

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1 },

  photoSection: { position: 'relative' },
  photo: { width: SCREEN_WIDTH, height: 300 },
  photoPlaceholder: { backgroundColor: theme.card, alignItems: 'center', justifyContent: 'center' },
  topGradient: { position: 'absolute', top: 0, left: 0, right: 0, height: 100 },
  topBar: {
    position: 'absolute', top: 0, left: 0, right: 0,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16,
  },
  backBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center',
  },
  statusPill: { minHeight: 44,
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 14, fontWeight: '700' },
  photoDots: {
    position: 'absolute', bottom: 50,
    flexDirection: 'row', alignSelf: 'center', gap: 4,
  },
  viewAllBtn: {
    position: 'absolute', bottom: 70, right: 16,
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  viewAllBtnText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.textFaint },
  dotActive: { backgroundColor: theme.card, width: 18 },
  priceGradient: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    height: 60, justifyContent: 'flex-end', paddingHorizontal: 16, paddingBottom: 12,
  },
  priceText: { fontSize: 28, fontWeight: '800', color: theme.text },
  pricePeriod: { fontSize: 16, fontWeight: '500', color: theme.textMuted },

  section: { paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.borderSubtle },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 10 },
  title: { fontSize: 22, fontWeight: '700' },
  location: { fontSize: 14 },
  address: { fontSize: 14, marginTop: 4 },
  descriptionText: { fontSize: 14, lineHeight: 22 },

  statsStrip: {
    flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center',
    paddingVertical: 16, marginHorizontal: 20, marginTop: 4,
    borderRadius: 14, borderWidth: 1,
  },
  stat: { alignItems: 'center', gap: 4 },
  statValue: { fontSize: 16, fontWeight: '700' },
  statLabel: { fontSize: 14 },
  statDivider: { width: 1, height: 30 },

  amenitiesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  amenityChip: { minHeight: 44,
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1,
  },
  amenityText: { fontSize: 14, fontWeight: '500' },

  transitCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.surface1,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E4E6EB',
    gap: 10,
    shadowColor: '#111111',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 1,
  },
  transitIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transitName: { fontSize: 14, fontWeight: '600', color: theme.text },
  transitMeta: { fontSize: 14, color: theme.textFaint },
  transitLines: {
    flexDirection: 'row',
    gap: 3,
    flexWrap: 'wrap',
    maxWidth: 130,
    justifyContent: 'flex-end',
  },

  bottomBar: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 20, paddingTop: 12,
    borderTopWidth: 1,
  },
  editBtn: { flex: 1 },
  editBtnGrad: {
    height: 48, borderRadius: 14,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  editBtnText: { fontSize: 15, fontWeight: '700', color: theme.text },
  quickAction: {
    width: 48, height: 48, borderRadius: 14,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
});
