import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, StyleSheet, Pressable } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Avatar, Button, H2, H3, Sub, WebPage } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { getGroupDetails } from '../../services/groupService';
import { getUserProfile } from '../../services/profileService';
import { calculateWeightedCompatibility } from '../../utils/matchingAlgorithm';
import { getWeightProfile } from '../../services/matchWeightService';

type Person = { id: string; name: string; avatar?: string | null; user: any; profile: any };

function buildMatchInput(user: any, profile: any) {
  return {
    id: user.id,
    full_name: user.full_name,
    age: user.age,
    preferred_neighborhoods: profile?.preferred_neighborhoods || [],
    budget: profile?.budget_max || profile?.budget_min,
    profileData: {
      ...profile,
      budget: profile?.budget_max || profile?.budget_min,
      preferences: {
        sleepSchedule: profile?.sleep_schedule,
        cleanliness: profile?.cleanliness,
        smoking: profile?.smoking,
        pets: profile?.pets,
        guestPolicy: profile?.guests,
        noiseTolerance: profile?.noise_tolerance,
      },
    },
    lifestyle: profile,
  };
}

function colorFor(score: number): string {
  if (score >= 80) return '#3ECF8E';
  if (score >= 60) return '#4ECDC4';
  if (score >= 40) return '#F39C12';
  return '#FF8787';
}

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';
}

export default function WebCompatibilityMatrixScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user: me } = useAuth();
  const groupId: string | undefined = route.params?.groupId;

  const [people, setPeople] = useState<Person[]>([]);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!me) { setLoading(false); return; }
    if (!groupId) { setLoading(false); setError('missing'); return; }
    setLoading(true);
    setError(null);
    try {
      const details = await getGroupDetails(me.id, groupId);
      const memberIds: string[] = (details.members || []).map((m: any) => m.id).filter(Boolean);
      if (memberIds.length < 2) { setPeople([]); setError('too_few'); return; }

      const profiles = await Promise.all(
        memberIds.map(async (uid) => {
          try { return await getUserProfile(uid); } catch { return null; }
        }),
      );
      const ppl: Person[] = [];
      profiles.forEach((p, i) => {
        if (p?.user) ppl.push({ id: memberIds[i], name: p.user.full_name || 'Member', avatar: p.user.avatar_url, user: p.user, profile: p.profile });
      });
      setPeople(ppl);

      const wp = await getWeightProfile(me.id);
      const map: Record<string, number> = {};
      for (let i = 0; i < ppl.length; i++) {
        for (let j = i + 1; j < ppl.length; j++) {
          const a = ppl[i], b = ppl[j];
          try {
            const r = calculateWeightedCompatibility(buildMatchInput(a.user, a.profile) as any, buildMatchInput(b.user, b.profile) as any, wp);
            map[`${a.id}|${b.id}`] = Math.round(r.total);
            map[`${b.id}|${a.id}`] = Math.round(r.total);
          } catch { /* swallow */ }
        }
      }
      setScores(map);
    } catch (e: any) { setError('error'); }
    finally { setLoading(false); }
  }, [me?.id, groupId]);

  useEffect(() => { load(); }, [load]);

  const summary = useMemo(() => {
    const vals = Object.values(scores);
    if (vals.length === 0) return null;
    const avg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    return { avg, min, max, pairs: vals.length / 2 };
  }, [scores]);

  if (loading) {
    return <WebPage><View style={s.centered}><ActivityIndicator color={C.primary} /></View></WebPage>;
  }

  if (error === 'missing' || !groupId) {
    return (
      <WebPage>
        <ScrollView contentContainerStyle={s.centered}>
          <Feather name="grid" size={32} color={C.ink3} />
          <Text style={{ marginTop: 12, fontWeight: '700', color: C.ink }}>Compatibility Matrix</Text>
          <Sub style={{ marginTop: 4, textAlign: 'center', maxWidth: 360 }}>Open from a group to see pairwise compatibility scores between every pair of renters.</Sub>
          <Button label="View groups" onPress={() => { try { navigation.navigate('WebGroupMatches' as any); } catch {} }} style={{ marginTop: 16 }} />
        </ScrollView>
      </WebPage>
    );
  }

  if (error === 'too_few' || people.length < 2) {
    return (
      <WebPage>
        <ScrollView contentContainerStyle={s.centered}>
          <Feather name="users" size={32} color={C.ink3} />
          <Text style={{ marginTop: 12, fontWeight: '700', color: C.ink }}>Need at least 2 members</Text>
          <Sub style={{ marginTop: 4 }}>Add more renters to this group to see compatibility scores.</Sub>
          <Button label="Back" variant="outline" onPress={() => navigation.goBack()} style={{ marginTop: 16 }} />
        </ScrollView>
      </WebPage>
    );
  }

  if (error === 'error') {
    return (
      <WebPage>
        <ScrollView contentContainerStyle={s.centered}>
          <H3>Couldn't load matrix</H3>
          <Button label="Try again" onPress={load} style={{ marginTop: 16 }} />
        </ScrollView>
      </WebPage>
    );
  }

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 24, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
        <H2>Compatibility Matrix</H2>
        <Sub style={{ marginTop: 4, marginBottom: 20 }}>Pairwise compatibility across {people.length} members</Sub>

        {summary ? (
          <Card style={{ marginBottom: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 24 }}>
            <View><Sub>Average</Sub><Text style={s.metricBig}>{summary.avg}%</Text></View>
            <View><Sub>Strongest pair</Sub><Text style={[s.metricBig, { color: '#3ECF8E' }]}>{summary.max}%</Text></View>
            <View><Sub>Weakest pair</Sub><Text style={[s.metricBig, { color: '#FF8787' }]}>{summary.min}%</Text></View>
            <View><Sub>Pairs scored</Sub><Text style={s.metricBig}>{summary.pairs}</Text></View>
          </Card>
        ) : null}

        <Card>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View>
              <View style={{ flexDirection: 'row' }}>
                <View style={[s.cell, s.headCell, { width: 140 }]} />
                {people.map((p) => (
                  <View key={p.id} style={[s.cell, s.headCell]}>
                    <Avatar initials={initialsOf(p.name)} size={28} />
                    <Text style={s.headText} numberOfLines={1}>{p.name.split(' ')[0]}</Text>
                  </View>
                ))}
              </View>
              {people.map((row) => (
                <View key={row.id} style={{ flexDirection: 'row' }}>
                  <View style={[s.cell, s.rowHead, { width: 140 }]}>
                    <Avatar initials={initialsOf(row.name)} size={28} />
                    <Text style={s.headText} numberOfLines={1}>{row.name.split(' ')[0]}</Text>
                  </View>
                  {people.map((col) => {
                    if (row.id === col.id) {
                      return <View key={col.id} style={[s.cell, s.diagCell]}><Text style={{ color: C.ink3, fontWeight: '700' }}>—</Text></View>;
                    }
                    const sc = scores[`${row.id}|${col.id}`];
                    if (sc == null) return <View key={col.id} style={[s.cell, s.diagCell]}><Text style={{ color: C.ink3 }}>·</Text></View>;
                    return (
                      <Pressable
                        key={col.id}
                        style={[s.cell, { backgroundColor: colorFor(sc) + '22', borderColor: colorFor(sc) }]}
                        onPress={() => { try { navigation.navigate('WebRoommateDetail' as any, { userId: col.id }); } catch {} }}
                      >
                        <Text style={{ color: colorFor(sc), fontSize: 15, fontWeight: '800' }}>{sc}%</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        </Card>

        <Sub style={{ marginTop: 16, fontSize: 12 }}>Tap a cell to view that renter's profile · Color: green ≥80%, teal ≥60%, amber ≥40%, red &lt;40%</Sub>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 },
  metricBig: { fontSize: 24, fontWeight: '900', color: C.ink, marginTop: 4 },
  cell: {
    width: 78, height: 78, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: C.lineLight, gap: 4, padding: 4,
  },
  headCell: { backgroundColor: C.bg2 },
  rowHead: { backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' },
  diagCell: { backgroundColor: C.bg },
  headText: { fontSize: 11, fontWeight: '700', color: C.ink2, maxWidth: 70 },
});
