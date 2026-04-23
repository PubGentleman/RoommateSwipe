import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { getSentInterestCards } from '../../services/discoverService';

const GRADIENTS: Array<[string, string]> = [
  ['#FF6B6B', '#FFA500'],
  ['#4ECDC4', '#5B7FFF'],
  ['#A855F7', '#FF6B6B'],
  ['#3ECF8E', '#4ECDC4'],
  ['#3B82F6', '#A855F7'],
];

function initialsOf(name?: string): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?';
}

export default function WebInterestedUsersScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [tab, setTab] = useState<'liked' | 'super'>('liked');
  const [cards, setCards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true); setErr(null);
    try {
      setCards(await getSentInterestCards(user.id));
    } catch (e: any) {
      setErr(e?.message || 'Could not load your likes');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const filterAction = tab === 'liked' ? 'like' : 'super_interest';
  const visible = cards.filter((c: any) => c.action === filterAction);

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg }}
        contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}
      >
        <H2>People you liked</H2>
        <Sub>Your outgoing likes and super likes</Sub>

        <View style={{ flexDirection: 'row', gap: 6, marginTop: 16 }}>
          {(['liked', 'super'] as const).map((t) => (
            <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
              <Text style={[s.tabText, tab === t && s.tabTextActive]}>
                {t === 'liked' ? 'Likes' : 'Super likes'}
              </Text>
            </Pressable>
          ))}
        </View>

        {!user ? (
          <View style={{ padding: 32 }}><Text style={{ color: C.ink2 }}>Sign in to view your likes.</Text></View>
        ) : loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : err ? (
          <View style={{ padding: 24, borderRadius: 12, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FCA5A5', marginTop: 16 }}>
            <Text style={{ color: '#B91C1C', fontWeight: '700' }}>{err}</Text>
            <Pressable onPress={load} style={[s.tab, { alignSelf: 'flex-start', marginTop: 10 }]}>
              <Text style={s.tabText}>Retry</Text>
            </Pressable>
          </View>
        ) : visible.length === 0 ? (
          <View style={{ padding: 32, alignItems: 'center', marginTop: 16 }}>
            <Text style={{ color: C.ink2, fontSize: 14 }}>
              {tab === 'liked' ? 'You haven\u2019t liked anyone yet.' : 'No super likes sent yet.'}
            </Text>
          </View>
        ) : (
          <View style={{ marginTop: 16, gap: 10 }}>
            {visible.map((c: any, idx: number) => {
              const r = c.recipient || {};
              const name = r.full_name || 'Member';
              const grad = GRADIENTS[idx % GRADIENTS.length];
              const meta = [r.occupation, r.city].filter(Boolean).join(' · ');
              const matched = c.status === 'accepted';
              const passed = c.status === 'passed';
              const score = c.match_score != null ? Math.round(Number(c.match_score)) : null;
              return (
                <View key={c.id} style={s.row}>
                  <Avatar initials={initialsOf(name)} size={52} gradient={grad} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{name}</Text>
                    {meta ? <Text style={{ fontSize: 13, color: C.ink3 }}>{meta}</Text> : null}
                  </View>
                  {score != null ? <Badge variant="success">{score}%</Badge> : null}
                  {matched ? (
                    <Badge variant="primary">It&rsquo;s a match!</Badge>
                  ) : passed ? (
                    <Badge variant="neutral">Passed</Badge>
                  ) : (
                    <Badge variant="neutral">Waiting</Badge>
                  )}
                  <Button
                    label="View"
                    variant="outline"
                    onPress={() => { try { navigation.navigate('WebRenterProfileDetail' as any, { userId: r.id }); } catch { /* no-op */ } }}
                  />
                  <Button
                    label="Message"
                    onPress={() => { try { navigation.navigate('WebMessages' as any, { participantId: r.id }); } catch { /* no-op */ } }}
                  />
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  tabActive: { backgroundColor: C.primaryLight },
  tabText: { fontSize: 13, fontWeight: '600', color: C.ink3 },
  tabTextActive: { color: C.primaryDark },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, backgroundColor: C.bg, borderWidth: 1, borderColor: C.lineLight },
});
