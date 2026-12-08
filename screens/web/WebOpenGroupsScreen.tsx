import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, TextInput } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getOpenGroupsPublic, getMyGroups, joinGroup } from '../../services/groupService';

const AV_GRADIENTS: [string, string][] = [
  ['#FF6B6B', '#4ECDC4'], ['#FFA500', '#FF6B6B'],
  ['#4ECDC4', '#5B7FFF'], ['#A855F7', '#FF6B6B'],
];

function initialsOf(name?: string) {
  return (name || '?').split(' ').map((p) => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';
}

function fmtDate(v: any): string {
  if (!v) return 'Flexible';
  const d = new Date(v);
  if (isNaN(d.getTime())) return 'Flexible';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function fmtBudget(g: any): string {
  if (g.budget_min != null && g.budget_max != null) {
    return `$${Number(g.budget_min).toLocaleString()}–$${Number(g.budget_max).toLocaleString()}`;
  }
  return 'Budget TBD';
}

export default function WebOpenGroupsScreen() {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const [groups, setGroups] = useState<any[]>([]);
  const [myIds, setMyIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [all, mine] = await Promise.all([
        getOpenGroupsPublic(),
        user ? getMyGroups(user.id) : Promise.resolve([]),
      ]);
      setGroups(all || []);
      setMyIds(new Set((mine || []).map((g: any) => g.id)));
    } catch (e: any) {
      notify(e?.message || 'Could not load open groups');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const open = useMemo(() => groups.filter((g) => {
    if (myIds.has(g.id) || g.is_member) return false;
    return (g.member_count ?? 0) < (g.max_members || 4);
  }), [groups, myIds]);
  const q = query.trim().toLowerCase();
  const shown = useMemo(() => (q ? open.filter((g) => [g.name, g.city, g.state].filter(Boolean).join(' ').toLowerCase().includes(q)) : open), [open, q]);

  const onJoin = async (g: any) => {
    if (!user) { notify('Please log in to join'); return; }
    setJoining(g.id);
    try {
      await joinGroup(user.id, g.id);
      notify(`Joined ${g.name}`);
      await load();
    } catch (e: any) {
      const msg = String(e?.message || '');
      if (/duplicate|unique|already/i.test(msg)) notify("You're already in this group");
      else notify(msg || 'Could not join group');
    } finally {
      setJoining(null);
    }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
        <H2>Open groups</H2>
        <Sub>Groups accepting new members right now</Sub>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search by group name or city"
          placeholderTextColor={C.ink3}
          accessibilityLabel="Search open groups"
          style={s.search}
        />

        {loading ? (
          <View style={{ padding: 64, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : open.length > 0 && shown.length === 0 ? (
          <Card style={{ marginTop: 20, padding: 32, alignItems: 'center' }}>
            <Text style={{ fontWeight: '700', color: C.ink }}>No open groups match "{query.trim()}"</Text>
            <Sub style={{ marginTop: 4, textAlign: 'center' }}>Try another name or city.</Sub>
          </Card>
        ) : open.length === 0 ? (
          <Card style={{ marginTop: 20, padding: 32, alignItems: 'center' }}>
            <Feather name="users" size={28} color={C.ink3} />
            <Text style={{ marginTop: 12, fontWeight: '700', color: C.ink }}>No open groups right now</Text>
            <Sub style={{ marginTop: 4, textAlign: 'center' }}>Be the first to start one in your city.</Sub>
            <Button label="+ Create group" onPress={() => { try { navigation.navigate('WebGroupSetup' as any); } catch {} }} style={{ marginTop: 12 }} />
          </Card>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 20 }}>
            {shown.map((g, i) => {
              const max = g.max_members || 4;
              const count = g.member_count ?? 0;
              const loc = [g.city, g.state].filter(Boolean).join(', ') || 'Location TBD';
              return (
                <Card key={g.id} style={s.card}>
                  <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                    <Avatar initials={initialsOf(g.name)} size={48} gradient={AV_GRADIENTS[i % AV_GRADIENTS.length]} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 16, fontWeight: '700', color: C.ink }}>{g.name}</Text>
                      <Text style={{ fontSize: 13, color: C.ink3 }}>{loc} · {fmtBudget(g)}</Text>
                    </View>
                    <Badge variant="success">{count}/{max}</Badge>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 12, flexWrap: 'wrap' }}>
                    <Badge variant="info">Move in {fmtDate(g.move_in_date)}</Badge>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                    <Button label={joining === g.id ? 'Joining…' : 'Join group'} onPress={() => onJoin(g)} />
                    <Button label="View" variant="outline" onPress={() => navigation.navigate('WebGroupInfo' as any, { id: g.id })} />
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  card: { width: '48.5%', marginBottom: 14 },
  search: { marginTop: 16, borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14, color: C.ink, backgroundColor: C.bg },
});
