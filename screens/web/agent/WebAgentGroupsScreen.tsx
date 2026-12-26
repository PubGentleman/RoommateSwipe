import { safeInitials } from '../../../utils/displayName';
import React, { useCallback, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { A, R, AgentShell, Card, H1, H4, Sub, Small, Badge, Btn, Avatar, ProgressBar } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import { getAgentGroups, AgentGroup } from '../../../services/agentMatchmakerService';

import { palette } from '../../../constants/tokens';
type Stage = 'assembling' | 'invited' | 'active';

const COLS: { key: Stage; label: string; tint: string }[] = [
  { key: 'assembling', label: 'Assembling', tint: A.info },
  { key: 'invited', label: 'Invited', tint: A.warning },
  { key: 'active', label: 'Active', tint: A.success },
];

const PALETTE = [palette.coral, '#4ECDC4', '#FFA500', palette.amber, '#5B7FFF', '#3ECF8E'];
function colorFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function initials(name: string) {
  return safeInitials(name);
}

export default function WebAgentGroupsScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [filter, setFilter] = useState<'all' | 'week' | 'month'>('all');
  const [groups, setGroups] = useState<AgentGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setError(null);
    setLoading(true);
    try {
      const { groups: gs, isStale } = await getAgentGroups(user.id);
      if (reqId !== reqRef.current) return;
      setGroups(gs);
      setStale(isStale);
    } catch (e: any) {
      if (reqId === reqRef.current) setError(e?.message || 'Failed to load groups');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const now = Date.now();
  const cutoff = filter === 'week' ? now - 7 * 86400000 : filter === 'month' ? now - 30 * 86400000 : 0;
  const filtered = cutoff > 0 ? groups.filter(g => new Date(g.createdAt).getTime() >= cutoff) : groups;

  return (
    <AgentShell activeKey="WebAgentGroups">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>My Groups</H1>
          <Sub style={{ marginTop: 8 }}>Manage your renter groups across the pipeline.</Sub>
          {stale ? <Small style={{ marginTop: 6, color: A.warning }}>Showing cached data — couldn't reach the server.</Small> : null}
        </View>
        <Btn label="New Group" feather="plus" onPress={() => { try { nav.navigate('WebAgentBuildGroup' as any); } catch { /* no-op */ } }} />
      </View>

      <View style={s.filterRow}>
        {(['all', 'week', 'month'] as const).map((f) => (
          <Pressable key={f} style={[s.filterBtn, filter === f && s.filterBtnActive]} onPress={() => setFilter(f)}>
            <Text style={[s.filterText, filter === f && s.filterTextActive]}>
              {f === 'all' ? 'All Groups' : f === 'week' ? 'This Week' : 'This Month'}
            </Text>
          </Pressable>
        ))}
      </View>

      {loading && groups.length === 0 ? (
        <Card><View style={{ alignItems: 'center', paddingVertical: 32 }}><ActivityIndicator color={A.primary} /></View></Card>
      ) : error && groups.length === 0 ? (
        <Card>
          <H4>Couldn't load groups</H4>
          <Sub style={{ marginTop: 6, marginBottom: 14 }}>{error}</Sub>
          <Btn label="Try again" onPress={load} feather="refresh-cw" />
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <View style={{ alignItems: 'center', paddingVertical: 32, gap: 12 }}>
            <Feather name="users" size={36} color={A.ink4} />
            <H4>No groups yet</H4>
            <Sub>Build your first roommate group to get started.</Sub>
            <Btn label="Build a group" feather="user-plus" onPress={() => { try { nav.navigate('WebAgentBuildGroup' as any); } catch { /* no-op */ } }} />
          </View>
        </Card>
      ) : (
        <View style={s.kanban}>
          {COLS.map((col) => {
            const items = filtered.filter((g) => g.groupStatus === col.key);
            return (
              <View key={col.key} style={s.col}>
                <View style={s.colHeader}>
                  <View style={[s.colDot, { backgroundColor: col.tint }]} />
                  <Text style={s.colTitle}>{col.label}</Text>
                  <View style={[s.colCount, { backgroundColor: col.tint + '22' }]}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: col.tint }}>{items.length}</Text>
                  </View>
                </View>
                <View style={{ gap: 12 }}>
                  {items.length === 0 ? (
                    <View style={s.emptyCol}>
                      <Small>No {col.label.toLowerCase()} groups</Small>
                    </View>
                  ) : items.map((g) => {
                    const cap = 4;
                    const size = g.members.length;
                    const match = Math.round(g.avgCompatibility || 0);
                    const listing = g.targetListing as any;
                    return (
                      <Pressable
                        key={g.id}
                        onPress={() => { try { nav.navigate('WebAgentGroupDetail', { groupId: g.id }); } catch { /* no-op */ } }}
                      >
                        <Card style={{ padding: 16 }}>
                          <View style={s.gHeader}>
                            <View style={{ flex: 1 }}>
                              <H4>{g.name}</H4>
                              <Small style={{ marginTop: 2 }}>{new Date(g.createdAt).toLocaleDateString()}</Small>
                            </View>
                            <Badge variant={col.key === 'active' ? 'success' : col.key === 'invited' ? 'warning' : 'info'}>
                              {size}/{cap}
                            </Badge>
                          </View>

                          {size > 0 ? (
                            <View style={{ flexDirection: 'row', marginTop: 10, marginBottom: 10 }}>
                              {g.members.slice(0, 5).map((m, i) => (
                                <Avatar
                                  key={m.id}
                                  initials={initials(m.name)}
                                  size={28}
                                  color={colorFor(m.id)}
                                  style={{ marginRight: -6, borderWidth: 2, borderColor: '#fff', zIndex: 5 - i }}
                                />
                              ))}
                              {size > 5 ? (
                                <View style={[{ width: 28, height: 28, borderRadius: 14, backgroundColor: A.bg3, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' }]}>
                                  <Text style={{ fontSize: 11, fontWeight: '700', color: A.ink2 }}>+{size - 5}</Text>
                                </View>
                              ) : null}
                            </View>
                          ) : null}

                          {listing?.neighborhood ? (
                            <View style={s.metaRow}><Feather name="map-pin" size={11} color={A.ink3} /><Small>{listing.neighborhood}</Small></View>
                          ) : null}
                          {(g.combinedBudgetMin || g.combinedBudgetMax) ? (
                            <View style={s.metaRow}>
                              <Feather name="dollar-sign" size={11} color={A.ink3} />
                              <Small>${g.combinedBudgetMin?.toLocaleString() || 0}-${g.combinedBudgetMax?.toLocaleString() || 0}/mo</Small>
                            </View>
                          ) : null}

                          {match > 0 ? (
                            <View style={{ marginTop: 10, marginBottom: 4 }}>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                                <Text style={{ fontSize: 11, color: A.ink3, fontWeight: '600' }}>Compatibility</Text>
                                <Text style={{ fontSize: 11, color: A.success, fontWeight: '700' }}>{match}%</Text>
                              </View>
                              <ProgressBar pct={match} h={5} />
                            </View>
                          ) : null}

                          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                            <Btn label="Manage" variant="outline" size="sm" style={{ flex: 1 }} onPress={() => { try { nav.navigate('WebAgentGroupDetail', { groupId: g.id }); } catch { /* no-op */ } }} />
                            <Btn label={col.key === 'assembling' ? 'Add' : col.key === 'invited' ? 'Nudge' : 'Tour'} size="sm" style={{ flex: 1 }} onPress={() => { try { nav.navigate('WebAgentGroupDetail', { groupId: g.id }); } catch { /* no-op */ } }} />
                          </View>
                        </Card>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      )}
    </AgentShell>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 24 },
  filterBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg },
  filterBtnActive: { backgroundColor: A.primary, borderColor: A.primary },
  filterText: { fontSize: 13, color: A.ink2, fontWeight: '600' },
  filterTextActive: { color: '#fff' },
  kanban: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  col: { flex: 1, minWidth: 0 },
  colHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14, paddingHorizontal: 4 },
  colDot: { width: 8, height: 8, borderRadius: 4 },
  colTitle: { fontSize: 14, fontWeight: '700', color: A.ink, flex: 1 },
  colCount: { paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999 },
  gHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  emptyCol: { padding: 16, backgroundColor: A.bg2, borderRadius: R.md, borderWidth: 1, borderStyle: 'dashed' as any, borderColor: A.line, alignItems: 'center' },
});
