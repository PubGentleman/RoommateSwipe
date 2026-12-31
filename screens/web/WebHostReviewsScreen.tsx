import { safeInitials } from '../../utils/displayName';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { getHostReviewsResult, summarizeReviews, HostReview, ReviewSummary } from '../../services/reviewService';
import { C, Card, Avatar, Button, H2, H3, Sub } from './_shell';
import { HostShell } from './host/_shell';

import { palette } from '../../constants/tokens';
const GRADIENTS: [string, string][] = [
  [palette.coral, '#FF5A4A'],
  ['#4ECDC4', '#5B7FFF'],
  ['#111111', palette.coral],
  ['#3ECF8E', '#4ECDC4'],
];

function initialsOf(name?: string) {
  return safeInitials(name);
}

function timeAgo(iso?: string) {
  if (!iso) return '';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (d < 1) return 'Today';
  if (d < 7) return `${d}d ago`;
  if (d < 30) return `${Math.round(d / 7)}w ago`;
  if (d < 365) return `${Math.round(d / 30)}mo ago`;
  return `${Math.round(d / 365)}y ago`;
}

function stars(n: number) {
  const r = Math.round(n);
  return '★'.repeat(r) + '☆'.repeat(Math.max(0, 5 - r));
}

export default function WebHostReviewsScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const hostId: string | undefined = route?.params?.hostId || user?.id;

  const [reviews, setReviews] = useState<HostReview[]>([]);
  const [summary, setSummary] = useState<ReviewSummary>({ averageRating: null, reviewCount: 0, starBreakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reqIdRef = useRef(0);

  const load = useCallback(async () => {
    if (!hostId) { setLoading(false); return; }
    const myReq = ++reqIdRef.current;
    setError(null);
    try {
      // Single query: derive summary from fetched reviews instead of calling getHostReviews twice.
      const res = await getHostReviewsResult(hostId);
      if (myReq !== reqIdRef.current) return;
      if (res.error) {
        setError(res.error);
        return;
      }
      setReviews(res.data);
      setSummary(summarizeReviews(res.data));
    } catch (e: any) {
      console.warn('[WebHostReviews] load failed', e?.message || e);
      if (myReq === reqIdRef.current) setError(e?.message || 'Could not load reviews');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, [hostId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Different host (route param or account switch): clear the previous host's reviews.
  const prevHostIdRef = useRef<string | undefined>(hostId);
  useEffect(() => {
    if (prevHostIdRef.current === hostId) return;
    prevHostIdRef.current = hostId;
    reqIdRef.current++;
    setReviews([]);
    setSummary({ averageRating: null, reviewCount: 0, starBreakdown: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
    setError(null);
    setLoading(!!hostId);
    if (hostId) load();
  }, [hostId, load]);

  const isOwn = hostId === user?.id;

  return (
    <HostShell activeKey="WebHostReviews" noPadding>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
        <H2>Host reviews</H2>
        <Sub>{isOwn ? 'What renters say about you' : 'Reviews from past renters'}</Sub>

        {error ? (
          <Card style={{ marginTop: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
            <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Couldn’t load reviews</Text>
            <Text style={{ color: '#B91C1C', marginTop: 4, fontSize: 14 }}>{error}</Text>
            <View style={{ flexDirection: 'row', marginTop: 12 }}><Button label="Retry" variant="outline" size="sm" onPress={() => load()} /></View>
          </Card>
        ) : null}

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : !hostId ? (
          <Card style={{ marginTop: 16 }}>
            <H3 style={{ marginBottom: 6 }}>Sign in required</H3>
            <Sub>Sign in to see reviews about you.</Sub>
          </Card>
        ) : (
          <>
            <Card style={{ marginTop: 16, alignItems: 'center', paddingVertical: 24 }}>
              <Text style={{ fontSize: summary.reviewCount >= 3 && summary.averageRating != null ? 48 : 18, fontWeight: '800', color: C.ink, textAlign: 'center' }}>{summary.reviewCount >= 3 && summary.averageRating != null ? summary.averageRating.toFixed(1) : 'Not enough reviews for an average yet.'}</Text>
              {summary.reviewCount >= 3 ? <Text style={{ fontSize: 18, color: '#111111' }}>{stars(summary.averageRating ?? 0)}</Text> : null}
              <Text style={{ fontSize: 14, color: C.ink3, marginTop: 4 }}>
                {summary.reviewCount === 0 ? 'No reviews yet' : `Based on ${summary.reviewCount} renter review${summary.reviewCount === 1 ? '' : 's'}`}
              </Text>
              {!isOwn && user ? (
                <Button label="Write a review" onPress={() => { try { navigation.navigate('WebWriteTestimonial' as any, { userId: hostId }); } catch { /* no-op */ } }} style={{ marginTop: 14 }} />
              ) : null}
            </Card>

            {summary.reviewCount > 0 ? (
              <Card style={{ marginTop: 12 }}>
                {[5, 4, 3, 2, 1].map(star => {
                  const count = summary.starBreakdown[star] || 0;
                  const pct = summary.reviewCount > 0 ? (count / summary.reviewCount) * 100 : 0;
                  return (
                    <View key={star} style={s.barRow}>
                      <Text style={{ fontSize: 14, color: C.ink2, width: 24 }}>{star}★</Text>
                      <View style={s.barTrack}>
                        <View style={[s.barFill, { width: `${Math.max(pct, count > 0 ? 4 : 0)}%` as any }]} />
                      </View>
                      <Text style={{ fontSize: 14, color: C.ink3, width: 32, textAlign: 'right' as any }}>{count}</Text>
                    </View>
                  );
                })}
              </Card>
            ) : null}

            <View style={{ marginTop: 16, gap: 12 }}>
              {reviews.length === 0 ? (
                <Card>
                  <View style={{ alignItems: 'center', paddingVertical: 18 }}>
                    <Feather name="message-square" size={22} color={C.ink3} />
                    <Text style={{ marginTop: 8, fontWeight: '700', color: C.ink }}>No reviews yet</Text>
                    <Sub>{isOwn ? 'Renters can leave a review after their stay.' : 'Check back later.'}</Sub>
                  </View>
                </Card>
              ) : (
                reviews.map((r, idx) => (
                  <Card key={r.id}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <Avatar initials={initialsOf(r.reviewer_name)} size={40} gradient={GRADIENTS[idx % GRADIENTS.length]} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{r.reviewer_name || 'Renter'}</Text>
                        <Text style={{ fontSize: 14, color: C.ink3 }}>{timeAgo(r.created_at)}</Text>
                      </View>
                      <Text style={{ fontSize: 14, color: '#111111' }}>{stars(r.rating)}</Text>
                    </View>
                    {r.review_text ? <Text style={{ fontSize: 14, color: C.ink2, lineHeight: 22, marginTop: 12 }}>{r.review_text}</Text> : null}
                    {r.host_reply ? (
                      <View style={s.replyBox}>
                        <Text style={{ fontSize: 14, color: C.ink3, fontWeight: '700', letterSpacing: 0.5 }}>HOST REPLY</Text>
                        <Text style={{ fontSize: 14, color: C.ink2, marginTop: 4, lineHeight: 20 }}>{r.host_reply}</Text>
                      </View>
                    ) : null}
                  </Card>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>
    </HostShell>
  );
}

const s = StyleSheet.create({
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  barTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: C.bg2, overflow: 'hidden' },
  barFill: { height: '100%' as any, backgroundColor: '#111111', borderRadius: 4 },
  replyBox: { marginTop: 12, padding: 12, backgroundColor: C.bg2, borderRadius: 10 },
});
