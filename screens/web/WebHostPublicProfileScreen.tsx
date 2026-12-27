import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, Pressable } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { C, R, Card, Avatar, Badge, Button, H3, Sub, WebPage } from './_shell';
import { PrivateRNImage } from '../../components/PrivateImage';
import { pickAvatar } from '../../utils/avatar';
import { getUserProfile } from '../../services/profileService';
import { getMyListings, mapListingToProperty } from '../../services/listingService';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { nameWithAge, liveInHostAgeOnProfile } from '../../utils/ageDisplay';

import { palette } from '../../constants/tokens';
const GRADIENTS: Array<[string, string]> = [
  [palette.coral, '#FFA500'],
  ['#4ECDC4', '#5B7FFF'],
  ['#3ECF8E', '#4ECDC4'],
  [palette.amber, palette.coral],
  ['#3B82F6', palette.amber],
];

function initialsOf(name?: string): string {
  return safeInitials(name);
}

function memberSince(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return `Member since ${d.getFullYear()}`;
}

function hostTypeLabel(type?: string | null): string {
  if (!type) return 'Independent host';
  const t = type.toLowerCase();
  if (t === 'company') return 'Company';
  if (t === 'agent') return 'Licensed agent';
  if (t === 'individual') return 'Independent host';
  return type;
}

export default function WebHostPublicProfileScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const hostId: string | undefined = route?.params?.hostId || route?.params?.userId || route?.params?.id;

  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [listings, setListings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!hostId) { setErr('No host selected'); setLoading(false); return; }
    setLoading(true); setErr(null);
    try {
      const [{ user: u, profile: p }, raw] = await Promise.all([
        getUserProfile(hostId),
        getMyListings(hostId).catch(() => [] as any[]),
      ]);
      setUser(u); setProfile(p);
      setListings((raw || []).filter((l: any) => l.is_active !== false && !l.is_archived).map((l: any) => mapListingToProperty(l)));
    } catch (e: any) {
      setErr(e?.message || 'Could not load host profile');
    } finally {
      setLoading(false);
    }
  }, [hostId]);

  useEffect(() => { load(); }, [load]);

  const name = displayNameOf(user, '') || user?.name || 'Host';
  const hostPhoto = pickAvatar(user?.avatar_url, profile?.photos);
  const verified = !!(user?.is_verified || user?.verified || profile?.verified);
  const isSelect = !!(user?.is_select || user?.host_badge === 'select' || profile?.host_badge === 'select');
  const city = profile?.city || user?.city || '';
  const sub = [hostTypeLabel(user?.host_type), city, memberSince(user?.created_at)].filter(Boolean).join(' · ');
  const rating = user?.average_rating ?? profile?.average_rating ?? null;
  const responseRate = user?.response_rate_percent ?? user?.response_rate ?? null;
  const avgReplyHours = user?.avg_response_hours ?? user?.avg_response_time_hours ?? null;
  const about = profile?.bio || user?.bio || '';

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg }}
        contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}
      >
        {loading ? (
          <View style={{ padding: 64, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : err ? (
          <Card style={{ padding: 18 }}>
            <Text style={{ color: '#B91C1C', fontWeight: '700' }}>{err}</Text>
          </Card>
        ) : (
          <>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 20, padding: 24 }}>
              {hostPhoto ? (
                <PrivateRNImage source={{ uri: hostPhoto }} style={{ width: 88, height: 88, borderRadius: 44 }} accessibilityLabel={name + ' profile photo'} />
              ) : <Avatar initials={initialsOf(name)} size={88} gradient={GRADIENTS[0]} />}
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink }}>{nameWithAge(name, liveInHostAgeOnProfile(user, listings, user?.host_type ?? null))}</Text>
                  {verified ? <Badge variant="success">✓ Verified</Badge> : null}
                  {isSelect ? <Badge variant="primary">Rhome Select</Badge> : null}
                </View>
                {sub ? <Sub>{sub}</Sub> : null}
                <View style={{ flexDirection: 'row', gap: 24, marginTop: 12, flexWrap: 'wrap' }}>
                  {rating != null ? (
                    <View><Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>{Number(rating).toFixed(1)}★</Text><Text style={{ fontSize: 12, color: C.ink3 }}>Rating</Text></View>
                  ) : null}
                  <View><Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>{listings.length}</Text><Text style={{ fontSize: 12, color: C.ink3 }}>Active listings</Text></View>
                  {responseRate != null ? (
                    <View><Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>{Math.round(Number(responseRate))}%</Text><Text style={{ fontSize: 12, color: C.ink3 }}>Response</Text></View>
                  ) : null}
                  {avgReplyHours != null ? (
                    <View><Text style={{ fontSize: 18, fontWeight: '800', color: C.ink }}>~{Number(avgReplyHours).toFixed(avgReplyHours < 10 ? 1 : 0)}h</Text><Text style={{ fontSize: 12, color: C.ink3 }}>Avg reply</Text></View>
                  ) : null}
                </View>
              </View>
              <Button
                label="Message"
                onPress={() => { try { navigation.navigate('WebMessages' as any, { hostId }); } catch { /* no-op */ } }}
              />
            </Card>

            {about ? (
              <>
                <H3 style={{ marginTop: 24, marginBottom: 12 }}>About</H3>
                <Card><Text style={{ fontSize: 14, color: C.ink2, lineHeight: 22 }}>{about}</Text></Card>
              </>
            ) : null}

            <H3 style={{ marginTop: 24, marginBottom: 12 }}>Active listings</H3>
            {listings.length === 0 ? (
              <Card><Text style={{ fontSize: 14, color: C.ink3 }}>No active listings yet.</Text></Card>
            ) : (
              <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
                {listings.map((l, idx) => {
                  const grad = GRADIENTS[idx % GRADIENTS.length];
                  const photo = (l.photos && l.photos[0]) || null;
                  const neigh = l.neighborhood || l.city || '';
                  return (
                    <Pressable
                      key={l.id}
                      onPress={() => { try { navigation.navigate('WebListingDetail' as any, { listingId: l.id }); } catch { /* no-op */ } }}
                      style={s.card}
                    >
                      <View
                        style={[
                          s.img,
                          {
                            backgroundColor: grad[0],
                            ...(photo
                              ? ({ backgroundImage: `url(${photo})`, backgroundSize: 'cover', backgroundPosition: 'center' } as any)
                              : ({ backgroundImage: `linear-gradient(135deg, ${grad[0]}, ${grad[1]})` } as any)),
                          },
                        ]}
                      />
                      <View style={{ padding: 12 }}>
                        <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink }}>${Number(l.price || 0).toLocaleString()}/mo</Text>
                        <Text style={{ fontSize: 12, color: C.ink3 }}>{neigh}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  card: { width: 240, backgroundColor: C.bg, borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: C.lineLight },
  img: { width: '100%', aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center' },
});
