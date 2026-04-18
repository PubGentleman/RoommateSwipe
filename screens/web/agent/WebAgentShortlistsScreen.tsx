import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { A, R, AgentShell, Card, H1, H3, H4, Sub, Small, Badge, Btn, Avatar } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import {
  AgentRenter,
  AgentGroup,
  getAgentGroups,
  getShortlistedRenterIds,
  removeFromShortlist,
  getRentersByIds,
  getDiscoverableRenters,
  calculatePairCompatibility,
} from '../../../services/agentMatchmakerService';

const PALETTE = ['#FF6B6B', '#4ECDC4', '#FFA500', '#A855F7', '#5B7FFF', '#3ECF8E'];
function colorFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function initials(name: string) {
  return name.split(' ').map(p => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';
}

export default function WebAgentShortlistsScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [groups, setGroups] = useState<AgentGroup[]>([]);
  const [shortlist, setShortlist] = useState<AgentRenter[]>([]);
  const [suggestions, setSuggestions] = useState<AgentRenter[]>([]);
  const [activeGroup, setActiveGroup] = useState<string | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setError(null);
    setLoading(true);
    try {
      const [{ groups: gs }, ids] = await Promise.all([
        getAgentGroups(user.id),
        getShortlistedRenterIds(user.id),
      ]);
      const renters = await getRentersByIds(ids);
      let extras: AgentRenter[] = [];
      if (renters.length < 6) {
        extras = await getDiscoverableRenters(user.id, { limit: 12, excludeIds: ids });
      }
      if (reqId !== reqRef.current) return;
      setGroups(gs);
      setShortlist(renters);
      setSuggestions(extras.slice(0, 4));
    } catch (e: any) {
      if (reqId === reqRef.current) setError(e?.message || 'Failed to load shortlists');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = useMemo(() => {
    if (activeGroup === 'all') return shortlist;
    const g = groups.find(x => x.id === activeGroup);
    if (!g) return shortlist;
    if (g.members.length === 0) return shortlist;
    return shortlist
      .map(r => {
        const scores = g.members
          .filter(m => m.id !== r.id)
          .map(m => calculatePairCompatibility(m as any, r));
        const fit = scores.length > 0
          ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
          : 0;
        return { renter: r, fit };
      })
      .sort((a, b) => b.fit - a.fit)
      .map(x => x.renter);
  }, [activeGroup, groups, shortlist]);

  const fitFor = useCallback((r: AgentRenter): number => {
    if (activeGroup === 'all') return 0;
    const g = groups.find(x => x.id === activeGroup);
    if (!g || g.members.length === 0) return 0;
    const scores = g.members.filter(m => m.id !== r.id).map(m => calculatePairCompatibility(m as any, r));
    return scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
  }, [activeGroup, groups]);

  const handleRemove = useCallback(async (renter: AgentRenter) => {
    if (!user?.id) return;
    setBusy(prev => { const n = new Set(prev); n.add(renter.id); return n; });
    const prevList = shortlist;
    setShortlist(prev => prev.filter(r => r.id !== renter.id));
    try {
      await removeFromShortlist(user.id, renter.id);
    } catch {
      setShortlist(prevList);
    } finally {
      setBusy(prev => { const n = new Set(prev); n.delete(renter.id); return n; });
    }
  }, [user?.id, shortlist]);

  const inviteToGroup = (renter: AgentRenter) => {
    try {
      if (activeGroup !== 'all') {
        nav.navigate('WebAgentGroupDetail', { groupId: activeGroup, addRenterId: renter.id });
      } else {
        nav.navigate('WebAgentBuildGroup', { renterId: renter.id });
      }
    } catch { /* no-op */ }
  };

  return (
    <AgentShell activeKey="WebAgentShortlists">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>Shortlists</H1>
          <Sub style={{ marginTop: 8 }}>Renters you've saved for upcoming groups.</Sub>
        </View>
        <Btn label="Browse Renters" feather="search" onPress={() => { try { nav.navigate('WebAgentBrowseRenters' as any); } catch { /* no-op */ } }} />
      </View>

      <View style={s.selectorRow}>
        <Pressable
          style={[s.selBtn, activeGroup === 'all' && s.selBtnActive]}
          onPress={() => setActiveGroup('all')}
        >
          <Text style={[s.selName, activeGroup === 'all' && { color: '#fff' }]}>All shortlisted</Text>
          <Text style={[s.selMeta, activeGroup === 'all' && { color: 'rgba(255,255,255,0.85)' }]}>
            {shortlist.length} renter{shortlist.length === 1 ? '' : 's'}
          </Text>
        </Pressable>
        {groups.map((g) => {
          const isActive = g.id === activeGroup;
          return (
            <Pressable
              key={g.id}
              style={[s.selBtn, isActive && s.selBtnActive]}
              onPress={() => setActiveGroup(g.id)}
            >
              <Text style={[s.selName, isActive && { color: '#fff' }]} numberOfLines={1}>{g.name}</Text>
              <Text style={[s.selMeta, isActive && { color: 'rgba(255,255,255,0.85)' }]}>
                {g.members.length} member{g.members.length === 1 ? '' : 's'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={s.twoCol}>
        <View style={{ flex: 2 }}>
          <View style={s.subHeaderRow}>
            <H3>{activeGroup === 'all' ? 'Your shortlist' : 'Ranked for this group'}</H3>
            <Small>{filtered.length} renter{filtered.length === 1 ? '' : 's'}</Small>
          </View>

          {loading && shortlist.length === 0 ? (
            <Card><View style={{ alignItems: 'center', paddingVertical: 32 }}><ActivityIndicator color={A.primary} /></View></Card>
          ) : error && shortlist.length === 0 ? (
            <Card>
              <H4>Couldn't load shortlist</H4>
              <Sub style={{ marginTop: 6, marginBottom: 14 }}>{error}</Sub>
              <Btn label="Try again" feather="refresh-cw" onPress={load} />
            </Card>
          ) : filtered.length === 0 ? (
            <Card>
              <View style={{ alignItems: 'center', paddingVertical: 32, gap: 10 }}>
                <Feather name="star" size={28} color={A.ink4} />
                <H4>No shortlisted renters yet</H4>
                <Sub>Save renters from Browse to keep track of strong candidates.</Sub>
                <Btn label="Browse renters" feather="search" onPress={() => { try { nav.navigate('WebAgentBrowseRenters' as any); } catch { /* no-op */ } }} />
              </View>
            </Card>
          ) : (
            <View style={s.grid}>
              {filtered.map((r) => {
                const isBusy = busy.has(r.id);
                const fit = fitFor(r);
                return (
                  <Card key={r.id} style={s.tile}>
                    <View style={{ alignItems: 'center', marginBottom: 10 }}>
                      <Avatar initials={initials(r.name)} size={56} color={colorFor(r.id)} />
                      {fit > 0 ? (
                        <View style={{ marginTop: 8 }}>
                          <Badge variant={fit >= 75 ? 'success' : fit >= 55 ? 'info' : 'warning'}>{fit}% group fit</Badge>
                        </View>
                      ) : null}
                    </View>
                    <H4 style={{ textAlign: 'center' }}>{r.name}{r.age ? `, ${r.age}` : ''}</H4>
                    <Small style={{ textAlign: 'center', marginTop: 2 }}>
                      {[r.occupation, r.neighborhood || r.city].filter(Boolean).join(' · ') || '—'}
                    </Small>
                    {(r.budgetMin || r.budgetMax) ? (
                      <Small style={{ textAlign: 'center', marginTop: 2, color: A.success, fontWeight: '700' }}>
                        ${(r.budgetMin ?? 0).toLocaleString()}-${(r.budgetMax ?? 0).toLocaleString()}/mo
                      </Small>
                    ) : null}
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 12 }}>
                      <Btn
                        label="Remove"
                        feather="x"
                        variant="outline"
                        size="sm"
                        style={{ flex: 1, opacity: isBusy ? 0.6 : 1 }}
                        onPress={() => !isBusy && handleRemove(r)}
                      />
                      <Btn
                        label={activeGroup === 'all' ? 'New group' : 'Add'}
                        feather={activeGroup === 'all' ? 'user-plus' : 'arrow-right'}
                        size="sm"
                        style={{ flex: 1 }}
                        onPress={() => inviteToGroup(r)}
                      />
                    </View>
                  </Card>
                );
              })}
            </View>
          )}
        </View>

        <Card style={{ flex: 1, padding: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Feather name="zap" size={16} color={A.info} />
            <H3>You might like</H3>
          </View>
          {suggestions.length === 0 ? (
            <Sub>{loading ? 'Loading…' : 'Add more renters from Browse to get suggestions.'}</Sub>
          ) : (
            <View style={{ gap: 12 }}>
              {suggestions.map((r) => (
                <View key={r.id} style={s.aiRow}>
                  <Avatar initials={initials(r.name)} size={36} color={colorFor(r.id)} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: A.ink }} numberOfLines={1}>{r.name}{r.age ? `, ${r.age}` : ''}</Text>
                    <Small style={{ marginTop: 2 }} numberOfLines={1}>
                      {[r.occupation, r.neighborhood || r.city].filter(Boolean).join(' · ')}
                    </Small>
                    <Btn
                      label="View"
                      feather="arrow-right"
                      size="sm"
                      variant="outline"
                      style={{ marginTop: 8, alignSelf: 'flex-start' }}
                      onPress={() => { try { nav.navigate('WebAgentBrowseRenters' as any); } catch { /* no-op */ } }}
                    />
                  </View>
                </View>
              ))}
            </View>
          )}
        </Card>
      </View>
    </AgentShell>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  selectorRow: { flexDirection: 'row', gap: 12, marginBottom: 24, flexWrap: 'wrap' },
  selBtn: { paddingHorizontal: 18, paddingVertical: 12, backgroundColor: A.bg, borderRadius: 12, borderWidth: 1, borderColor: A.line, maxWidth: 240 },
  selBtnActive: { backgroundColor: A.primary, borderColor: A.primary },
  selName: { fontSize: 14, fontWeight: '700', color: A.ink },
  selMeta: { fontSize: 12, color: A.ink3, marginTop: 2 },
  twoCol: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  subHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  tile: { width: 'calc(50% - 8px)' as any, padding: 18 },
  aiRow: { flexDirection: 'row', gap: 10, padding: 12, backgroundColor: A.bg2, borderRadius: 10, alignItems: 'flex-start' },
});
