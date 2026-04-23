import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { getMyListings } from '../../services/listingService';
import { getBoostHistory, BoostHistoryEntry } from '../../services/boostManagementService';
import { StorageService } from '../../utils/storage';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';

type ActiveBoost = {
  listingId: string;
  listingTitle: string;
  expiresAt: string;
};

function formatRange(startISO: string, endISO: string) {
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${fmt(new Date(startISO))} – ${fmt(new Date(endISO))}`;
}

function endsIn(iso: string) {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'Ended';
  const hrs = Math.floor(ms / 3600000);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

export default function WebBoostManagementScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [active, setActive] = useState<ActiveBoost[]>([]);
  const [history, setHistory] = useState<BoostHistoryEntry[]>([]);
  const [credits, setCredits] = useState<{ quick: number; standard: number; extended: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const reqIdRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const myReq = ++reqIdRef.current;
    setError(null);
    try {
      const [listings, hist, c] = await Promise.all([
        getMyListings(user.id).catch(() => []),
        getBoostHistory(user.id, 50).catch(() => []),
        StorageService.getBoostCredits(user.id).catch(() => ({ quick: 0, standard: 0, extended: 0 })),
      ]);
      if (myReq !== reqIdRef.current) return;

      const now = Date.now();
      const live: ActiveBoost[] = (listings || [])
        .filter((l: any) => l.is_boosted && l.boosted_until && new Date(l.boosted_until).getTime() > now)
        .map((l: any) => ({ listingId: l.id, listingTitle: l.title || 'Untitled listing', expiresAt: l.boosted_until }));

      setActive(live);
      setHistory(hist);
      setCredits(c);
    } catch (e: any) {
      console.warn('[WebBoostManagement] load failed', e?.message || e);
      if (myReq === reqIdRef.current) setError(e?.message || 'Could not load boosts');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const totalCredits = (credits?.quick || 0) + (credits?.standard || 0) + (credits?.extended || 0);

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Feather name="zap" size={22} color={C.primary} />
          <H2>Boosts</H2>
        </View>
        <Sub>Get your listings in front of more renters</Sub>

        {error ? (
          <Card style={{ marginTop: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
            <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Couldn’t load boosts</Text>
            <Text style={{ color: '#B91C1C', marginTop: 4, fontSize: 13 }}>{error}</Text>
            <View style={{ flexDirection: 'row', marginTop: 12 }}>
              <Button label="Retry" variant="outline" size="sm" onPress={() => load()} />
            </View>
          </Card>
        ) : null}

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : (
          <>
            <Card style={{ marginTop: 20, ...(({ backgroundImage: 'linear-gradient(135deg, #FFE5E8, #FFF4E0)' } as any)) }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <View>
                  <Text style={{ fontSize: 13, color: C.ink2 }}>Boost credits</Text>
                  <Text style={{ fontSize: 32, fontWeight: '900', color: C.ink }}>{totalCredits}</Text>
                  {credits ? (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
                      <Badge variant="neutral">Quick: {credits.quick}</Badge>
                      <Badge variant="neutral">Standard: {credits.standard}</Badge>
                      <Badge variant="neutral">Extended: {credits.extended}</Badge>
                    </View>
                  ) : null}
                </View>
                <Button label="Buy more" onPress={() => { try { navigation.navigate('WebHostPricing' as any); } catch { /* no-op */ } }} />
              </View>
            </Card>

            <H3 style={{ marginTop: 24 }}>Active boosts</H3>
            {active.length === 0 ? (
              <Card style={{ marginTop: 12 }}>
                <View style={{ alignItems: 'center', paddingVertical: 16 }}>
                  <Feather name="zap-off" size={22} color={C.ink3} />
                  <Text style={{ marginTop: 8, color: C.ink2, fontWeight: '600' }}>No live boosts right now</Text>
                  <Sub>Boost a listing from My Listings to push it to the top.</Sub>
                  <View style={{ marginTop: 10 }}>
                    <Button label="Go to My Listings" variant="outline" size="sm" onPress={() => { try { navigation.navigate('WebMyListings' as any); } catch { /* no-op */ } }} />
                  </View>
                </View>
              </Card>
            ) : (
              <View style={{ marginTop: 12, gap: 10 }}>
                {active.map(b => (
                  <Card key={b.listingId}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View>
                        <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{b.listingTitle}</Text>
                        <Text style={{ fontSize: 12, color: C.ink3 }}>Ends in {endsIn(b.expiresAt)}</Text>
                      </View>
                      <Badge variant="success">Live</Badge>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                      <Button label="View listing" size="sm" variant="outline" onPress={() => { try { navigation.navigate('WebHostListingDetail' as any, { listingId: b.listingId }); } catch { /* no-op */ } }} />
                      <Button label="Extend" size="sm" onPress={() => { try { navigation.navigate('WebListingBoost' as any, { listingId: b.listingId }); } catch { /* no-op */ } }} />
                    </View>
                  </Card>
                ))}
              </View>
            )}

            <H3 style={{ marginTop: 24 }}>History</H3>
            {history.length === 0 ? (
              <Card style={{ marginTop: 12 }}>
                <Sub>No prior boosts yet.</Sub>
              </Card>
            ) : (
              <View style={{ marginTop: 12, gap: 10 }}>
                {history.map(h => (
                  <Card key={h.id}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{h.listingTitle}</Text>
                        <Text style={{ fontSize: 12, color: C.ink3 }}>{formatRange(h.startedAt, h.expiresAt)} · {h.boostType}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ fontSize: 14, fontWeight: '800', color: h.liftPercentage >= 0 ? C.success : C.ink }}>
                          {h.liftPercentage >= 0 ? '+' : ''}{h.liftPercentage}%
                        </Text>
                        <Text style={{ fontSize: 11, color: C.ink3 }}>
                          {h.usedCredit ? 'Credit used' : `$${(h.pricePaidCents / 100).toFixed(2)}`}
                        </Text>
                      </View>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 16, marginTop: 10 }}>
                      <Stat label="views" value={h.viewsDuring ?? 0} />
                      <Stat label="inquiries" value={h.inquiriesDuring ?? 0} />
                      <Stat label="saves" value={h.savesDuring ?? 0} />
                    </View>
                  </Card>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </WebPage>
  );
}

const Stat = ({ label, value }: { label: string; value: number }) => (
  <View>
    <Text style={{ fontSize: 14, fontWeight: '800', color: C.ink }}>{value}</Text>
    <Text style={{ fontSize: 11, color: C.ink3 }}>{label}</Text>
  </View>
);
