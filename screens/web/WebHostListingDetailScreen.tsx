import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ScrollView, Image, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { C, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { getListing, mapListingToProperty } from '../../services/listingService';
import { Property } from '../../types/models';

type WebListingRouteParams = {
  WebHostListingDetail: { listingId?: string; propertyId?: string };
};

type TransitStop = NonNullable<Property['transitInfo']>['stops'][number];

type LoadError = 'missing' | 'not_found' | 'error';

const PHOTO_GRADS: Array<[string, string]> = [
  ['#4ECDC4', '#44A08D'],
  ['#FFA500', '#FFB84D'],
  ['#5B7FFF', '#7FA1FF'],
  ['#FF6B6B', '#FF8787'],
];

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
  const beds = p.bedrooms ? `${p.bedrooms}BR` : null;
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError | null>(null);
  const [activePhoto, setActivePhoto] = useState(0);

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
      <WebPage>
        <View style={s.centered}>
          <ActivityIndicator size="large" color={C.primary} />
          <Text style={{ marginTop: 12, color: C.ink3 }}>Loading listing…</Text>
        </View>
      </WebPage>
    );
  }

  if (error === 'error') {
    return (
      <WebPage>
        <View style={s.centered}>
          <H2>Couldn't load this listing</H2>
          <Sub style={{ marginTop: 8 }}>Please check your connection and try again.</Sub>
          <Button label="Try again" onPress={load} style={{ marginTop: 20 }} />
        </View>
      </WebPage>
    );
  }

  if (error === 'not_found' || error === 'missing' || !property) {
    return (
      <WebPage>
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
  const amenities = property.amenities || [];
  const transitStops: TransitStop[] = property.transitInfo?.stops || [];
  const hostInitials = initialsFromName(property.hostName);
  const heroPhoto = photos[activePhoto] || photos[0];
  const meta = formatMeta(property);
  const location = formatLocation(property);
  const coords = property.coordinates;

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 900, alignSelf: 'center', width: '100%' }}>
        <View style={[s.heroImg, !heroPhoto && (Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #FF6B6B 0%, #FF8787 100%)' } as any) : { backgroundColor: '#FF6B6B' })]}>
          {heroPhoto ? (
            <Image source={{ uri: heroPhoto }} style={s.heroImgInner} resizeMode="cover" />
          ) : (
            <Text style={{ fontSize: 80 }}>🏢</Text>
          )}
        </View>

        {photos.length > 1 ? (
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
            {photos.slice(0, 4).map((uri, i) => {
              const grad = PHOTO_GRADS[i % PHOTO_GRADS.length];
              return (
                <Pressable
                  key={`${uri}-${i}`}
                  style={[s.thumb, Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${grad[0]}, ${grad[1]})` } as any) : { backgroundColor: grad[0] }]}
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
            onPress={() => notify('Opening photo gallery')}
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
              {property.available ? null : <Badge variant="warning">Unavailable</Badge>}
            </View>
          </View>
        </View>

        <View style={s.priceBox}>
          <View>
            <Text style={{ fontSize: 28, fontWeight: '800', color: C.primary }}>{formatPrice(property.price)}</Text>
            <Sub>per month</Sub>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontWeight: '700', color: C.ink, fontSize: 13 }}>{location}</Text>
            {meta ? <Sub>{meta}</Sub> : null}
          </View>
        </View>

        <Card style={{ marginBottom: 20 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', flex: 1 }}>
              <Avatar initials={hostInitials} size={56} gradient={['#4ECDC4', '#44A08D']} />
              <View>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>{property.hostName || 'Host'}</Text>
                {property.average_rating != null && property.review_count ? (
                  <Sub style={{ marginTop: 6 }}>⭐ {property.average_rating.toFixed(1)} rating · {property.review_count} reviews</Sub>
                ) : (
                  <Sub style={{ marginTop: 6 }}>New host</Sub>
                )}
              </View>
            </View>
            <Button label="Message host" onPress={() => go('Main', { screen: 'Chat' })} />
          </View>
        </Card>

        {property.description ? (
          <Card style={{ marginBottom: 20 }}>
            <H3 style={{ marginBottom: 12 }}>About this place</H3>
            <Text style={{ color: C.ink2, lineHeight: 22, fontSize: 14 }}>{property.description}</Text>
          </Card>
        ) : null}

        {amenities.length > 0 ? (
          <Card style={{ marginBottom: 20 }}>
            <H3 style={{ marginBottom: 14 }}>Amenities</H3>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {amenities.map((a) => (
                <View key={a} style={s.amen}>
                  <Text style={{ fontSize: 13, color: C.ink2 }}>{a}</Text>
                </View>
              ))}
            </View>
          </Card>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 12, marginBottom: 24 }}>
          <Button label="👥 Share with group" variant="outline" full onPress={() => notify('Shared with your group')} style={{ flex: 1 }} />
          <Button label="❤️ Add to shortlist" full onPress={() => notify('Added to shortlist')} style={{ flex: 1 }} />
        </View>

        {transitStops.length > 0 ? (
          <Card style={{ marginBottom: 20 }}>
            <H3 style={{ marginBottom: 14 }}>Nearby transit</H3>
            <View style={{ gap: 10 }}>
              {transitStops.slice(0, 6).map((n, i) => {
                const miles = n.distanceMiles ?? n.distanceMi;
                const walk = n.walkMinutes;
                let detail: string | null = null;
                if (miles != null && walk != null) detail = `${miles.toFixed(1)} mi · ${walk} min walk`;
                else if (miles != null) detail = `${miles.toFixed(1)} mi away`;
                else if (walk != null) detail = `${walk} min walk`;
                return (
                  <View key={`${n.name || i}-${i}`} style={s.nearRow}>
                    <Text style={{ fontSize: 18 }}>🚇</Text>
                    <View>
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
            <Sub style={{ marginTop: 4, fontSize: 12 }}>
              {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
            </Sub>
          </Card>
        ) : null}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  heroImg: { aspectRatio: 4 / 3, borderRadius: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  heroImgInner: { width: '100%', height: '100%' },
  thumb: { flex: 1, aspectRatio: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumbImg: { width: '100%', height: '100%' },
  priceBox: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: 16, backgroundColor: C.bg2, borderRadius: 12, marginBottom: 20 },
  amen: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 14, backgroundColor: C.bg2, borderRadius: 10 },
  nearRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: C.bg2, borderRadius: 10 },
});
