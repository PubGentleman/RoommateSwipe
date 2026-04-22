import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Image, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { C, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { getListing, mapListingToProperty } from '../../services/listingService';
import { Property } from '../../types/models';
import { useSavedListings } from './hooks/useSavedListings';
import { notify } from './_actions';
import { supabase } from '../../lib/supabase';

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
  const { listingId } = route.params || ({} as any);

  const [property, setProperty] = useState<Property | null>(null);
  const [loading, setLoading] = useState(true);
  const [hostProfile, setHostProfile] = useState<{ id: string; name: string; photo?: string; rating?: number } | null>(null);
  const [reviews, setReviews] = useState<Array<{ id: string; rating: number; comment: string; author?: string; created_at?: string }>>([]);
  const [activePhoto, setActivePhoto] = useState(0);
  const { isSaved, toggle } = useSavedListings();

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
          const { data: { user: viewer } } = await supabase.auth.getUser();
          if (viewer?.id && p.hostId && viewer.id === p.hostId) {
            nav.replace?.('WebHostListingDetail', { listingId });
            return;
          }
        } catch { /* ignore — show renter view */ }
        setProperty(p);

        if (p.hostId) {
          const { data } = await supabase
            .from('users')
            .select('id, name, profile_photo_url, average_rating')
            .eq('id', p.hostId)
            .maybeSingle();
          if (data && !cancelled) {
            setHostProfile({ id: data.id, name: data.name || 'Host', photo: data.profile_photo_url, rating: data.average_rating });
          }
        }

        const { data: r } = await supabase
          .from('property_reviews')
          .select('id, rating, comment, created_at, reviewer:reviewer_id(name)')
          .eq('listing_id', listingId)
          .order('created_at', { ascending: false })
          .limit(6);
        if (r && !cancelled) {
          setReviews(r.map((x: any) => ({
            id: x.id, rating: x.rating, comment: x.comment, created_at: x.created_at,
            author: x.reviewer?.name || 'Renter',
          })));
        }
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

  const onContact = useCallback(async () => {
    if (!property?.hostId) return;
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { nav.navigate('WebLogin'); return; }
      const { data: existing } = await supabase
        .from('matches')
        .select('id')
        .or(`and(user1_id.eq.${user.id},user2_id.eq.${property.hostId}),and(user1_id.eq.${property.hostId},user2_id.eq.${user.id})`)
        .maybeSingle();
      let matchId = existing?.id;
      if (!matchId) {
        const { data: created, error } = await supabase
          .from('matches')
          .insert({ user1_id: user.id, user2_id: property.hostId, listing_id: property.id, source: 'listing_inquiry' })
          .select('id')
          .single();
        if (error) throw error;
        matchId = created.id;
      }
      nav.navigate('WebChat', { matchId, otherId: property.hostId, otherName: hostProfile?.name || property.hostName });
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
  const heroGrad = PHOTO_GRADS[activePhoto % PHOTO_GRADS.length];
  const saved = isSaved(property.id);

  return (
    <WebPage>
      <View style={st.row}>
        <View style={st.left}>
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
            <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 12, gap: 12 }}>
              <Text style={st.price}>{fmtPrice(property.price)}</Text>
              <Sub>{fmtMeta(property)}</Sub>
            </View>
            {property.host_badge ? (
              <View style={{ marginTop: 8 }}>
                <Badge variant="success">{property.host_badge.replace(/_/g, ' ')}</Badge>
              </View>
            ) : null}
            {property.description ? (
              <Text style={st.desc}>{property.description}</Text>
            ) : null}
          </Card>

          {property.amenities?.length ? (
            <Card style={{ padding: 20, marginTop: 16 }}>
              <H3 style={{ marginBottom: 12 }}>Amenities</H3>
              <View style={st.amenities}>
                {property.amenities.map((a) => (
                  <View key={a} style={st.amenity}><Text style={st.amenityTxt}>{a}</Text></View>
                ))}
              </View>
            </Card>
          ) : null}

          {(property.walkScore != null || property.transitScore != null) ? (
            <Card style={{ padding: 20, marginTop: 16 }}>
              <H3 style={{ marginBottom: 12 }}>Neighborhood scores</H3>
              <View style={{ flexDirection: 'row', gap: 24 }}>
                {property.walkScore != null ? (
                  <View><Text style={st.scoreNum}>{property.walkScore}</Text><Sub>Walk · {property.walkScoreLabel || ''}</Sub></View>
                ) : null}
                {property.transitScore != null ? (
                  <View><Text style={st.scoreNum}>{property.transitScore}</Text><Sub>Transit · {property.transitScoreLabel || ''}</Sub></View>
                ) : null}
              </View>
            </Card>
          ) : null}

          {property.transitInfo?.stops?.length ? (
            <Card style={{ padding: 20, marginTop: 16 }}>
              <H3 style={{ marginBottom: 12 }}>Nearby transit</H3>
              {property.transitInfo.stops.slice(0, 5).map((s, i) => (
                <View key={i} style={st.stop}>
                  <Text style={{ fontWeight: '600', color: C.ink }}>{s.name}</Text>
                  <Sub>{s.walkMinutes ? `${s.walkMinutes} min walk` : ''}{s.lines?.length ? ` · ${s.lines.join(', ')}` : ''}</Sub>
                </View>
              ))}
            </Card>
          ) : null}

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

        <View style={st.right}>
          <Card style={{ padding: 20, position: 'sticky' as any, top: 88 }}>
            <Text style={st.price}>{fmtPrice(property.price)}</Text>
            <Sub style={{ marginTop: 4 }}>{fmtMeta(property)}</Sub>
            <View style={{ height: 16 }} />
            <Button label="Contact host" onPress={onContact} />
            <View style={{ height: 8 }} />
            <Button label={saved ? "Saved" : "Save listing"} onPress={onSave} variant="outline" />
            <View style={{ height: 8 }} />
            <Button label="View on map" onPress={() => nav.navigate('WebExplore', { focusListingId: property.id })} variant="ghost" />

            <View style={st.div} />

            <H3 style={{ marginBottom: 12 }}>Hosted by</H3>
            <Pressable
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
              onPress={() => property.hostProfileId && nav.navigate('WebHostPublicProfile', { hostId: property.hostProfileId })}
            >
              <Avatar initials={(hostProfile?.name || property.hostName || 'H').slice(0, 1).toUpperCase()} size={48} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600', color: C.ink }}>{hostProfile?.name || property.hostName || 'Host'}</Text>
                {hostProfile?.rating ? <Sub>{hostProfile.rating.toFixed(1)} ★ average</Sub> : <Sub>View profile</Sub>}
              </View>
            </Pressable>

            {property.availableDate ? (
              <>
                <View style={st.div} />
                <Sub>Available {new Date(property.availableDate).toLocaleDateString()}</Sub>
              </>
            ) : null}
          </Card>
        </View>
      </View>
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
