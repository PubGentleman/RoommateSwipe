import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { A, R, AgentShell, Card, H1, H4, Sub, Small, Badge, Btn, Avatar } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import {
  AgentRenter,
  getDiscoverableRenters,
  getShortlistedRenterIds,
  addToShortlist,
  removeFromShortlist,
} from '../../../services/agentMatchmakerService';

const AREAS = ['All areas', 'Brooklyn', 'Manhattan', 'Queens', 'Bronx', 'Jersey City'];
const BUDGET: { label: string; min?: number; max?: number }[] = [
  { label: 'Any budget' },
  { label: '$1,500-$1,800', min: 1500, max: 1800 },
  { label: '$1,800-$2,200', min: 1800, max: 2200 },
  { label: '$2,200+', min: 2200 },
];

const PALETTE = ['#FF6B6B', '#4ECDC4', '#FFA500', '#A855F7', '#5B7FFF', '#3ECF8E'];
function colorFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function initials(name: string) {
  return name.split(' ').map(p => p[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';
}

export default function WebAgentBrowseRentersScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [renters, setRenters] = useState<AgentRenter[]>([]);
  const [shortlistIds, setShortlistIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [areaIdx, setAreaIdx] = useState(0);
  const [budgetIdx, setBudgetIdx] = useState(0);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setError(null);
    setLoading(true);
    try {
      const [list, ids] = await Promise.all([
        getDiscoverableRenters(user.id, { limit: 60 }),
        getShortlistedRenterIds(user.id),
      ]);
      if (reqId !== reqRef.current) return;
      setRenters(list);
      setShortlistIds(new Set(ids));
    } catch (e: any) {
      if (reqId === reqRef.current) setError(e?.message || 'Failed to load renters');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = useMemo(() => {
    const area = AREAS[areaIdx];
    const b = BUDGET[budgetIdx];
    const q = search.trim().toLowerCase();
    return renters.filter(r => {
      if (area !== 'All areas') {
        const hay = `${r.city || ''} ${r.neighborhood || ''} ${(r.preferred_neighborhoods || []).join(' ')}`.toLowerCase();
        if (!hay.includes(area.toLowerCase())) return false;
      }
      if (b.min != null && (r.budgetMax ?? 0) < b.min) return false;
      if (b.max != null && (r.budgetMin ?? 0) > b.max) return false;
      if (q) {
        const hay = `${r.name} ${r.occupation || ''} ${(r.interests || []).join(' ')} ${r.neighborhood || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [renters, areaIdx, budgetIdx, search]);

  const toggleShortlist = useCallback(async (renter: AgentRenter) => {
    if (!user?.id) return;
    const isOn = shortlistIds.has(renter.id);
    setBusy(prev => { const n = new Set(prev); n.add(renter.id); return n; });
    setShortlistIds(prev => {
      const n = new Set(prev);
      if (isOn) n.delete(renter.id); else n.add(renter.id);
      return n;
    });
    try {
      if (isOn) {
        await removeFromShortlist(user.id, renter.id);
      } else {
        const res = await addToShortlist(user.id, renter.id);
        if (!res.success) {
          setShortlistIds(prev => { const n = new Set(prev); n.delete(renter.id); return n; });
        }
      }
    } catch {
      setShortlistIds(prev => {
        const n = new Set(prev);
        if (isOn) n.add(renter.id); else n.delete(renter.id);
        return n;
      });
    } finally {
      setBusy(prev => { const n = new Set(prev); n.delete(renter.id); return n; });
    }
  }, [user?.id, shortlistIds]);

  return (
    <AgentShell activeKey="WebAgentBrowseRenters">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>Browse Renters</H1>
          <Sub style={{ marginTop: 8 }}>Discover renters who match your active groups.</Sub>
        </View>
        <Btn label="Build Group" feather="user-plus" onPress={() => { try { nav.navigate('WebAgentBuildGroup' as any); } catch { /* no-op */ } }} />
      </View>

      <View style={s.filterCard}>
        <View style={s.searchWrap}>
          <Feather name="search" size={16} color={A.ink4} style={{ marginRight: 8 }} />
          <TextInput
            placeholder="Search by name, neighborhood, or interest"
            placeholderTextColor={A.ink4}
            style={s.search}
            value={search}
            onChangeText={setSearch}
          />
        </View>
        <View style={s.filterRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.filterLabel}>AREA</Text>
            <View style={s.chipRow}>
              {AREAS.map((a, i) => (
                <Chip key={a} label={a} active={areaIdx === i} onPress={() => setAreaIdx(i)} />
              ))}
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.filterLabel}>BUDGET</Text>
            <View style={s.chipRow}>
              {BUDGET.map((b, i) => (
                <Chip key={b.label} label={b.label} active={budgetIdx === i} onPress={() => setBudgetIdx(i)} />
              ))}
            </View>
          </View>
        </View>
      </View>

      <View style={s.subHeader}>
        <H4>{filtered.length} renter{filtered.length === 1 ? '' : 's'}{loading ? ' · loading…' : ''}</H4>
      </View>

      {loading && renters.length === 0 ? (
        <Card><View style={{ alignItems: 'center', paddingVertical: 32 }}><ActivityIndicator color={A.primary} /></View></Card>
      ) : error && renters.length === 0 ? (
        <Card>
          <H4>Couldn't load renters</H4>
          <Sub style={{ marginTop: 6, marginBottom: 14 }}>{error}</Sub>
          <Btn label="Try again" onPress={load} feather="refresh-cw" />
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <View style={{ alignItems: 'center', paddingVertical: 32, gap: 8 }}>
            <Feather name="users" size={32} color={A.ink4} />
            <H4>No renters match these filters</H4>
            <Sub>Try widening your search.</Sub>
          </View>
        </Card>
      ) : (
        <View style={s.grid}>
          {filtered.map((r) => {
            const isOn = shortlistIds.has(r.id);
            const isBusy = busy.has(r.id);
            const photo = r.photos?.[0];
            const tags = (r.interests || []).slice(0, 3);
            return (
              <Card key={r.id} style={s.tile}>
                <View style={{ alignItems: 'center', marginBottom: 12 }}>
                  {photo ? (
                    <View style={{ width: 64, height: 64, borderRadius: 32, overflow: 'hidden', backgroundColor: colorFor(r.id) }}>
                      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                      <img src={photo} alt={r.name} style={{ width: '100%', height: '100%', objectFit: 'cover' } as any} />
                    </View>
                  ) : (
                    <Avatar initials={initials(r.name)} size={64} color={colorFor(r.id)} />
                  )}
                  {r.acceptAgentOffers !== false ? (
                    <View style={{ marginTop: 8 }}>
                      <Badge variant="success">Accepting offers</Badge>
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
                {tags.length > 0 ? (
                  <View style={s.tagRow}>
                    {tags.map((t) => (
                      <View key={t} style={s.tag}>
                        <Text style={{ fontSize: 11, color: A.ink3, fontWeight: '600' }}>{t}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 14 }}>
                  <Btn
                    label={isOn ? 'Shortlisted' : 'Shortlist'}
                    feather={isOn ? 'check' : 'star'}
                    variant={isOn ? 'success' : 'outline'}
                    size="sm"
                    style={{ flex: 1, opacity: isBusy ? 0.6 : 1 }}
                    onPress={() => !isBusy && toggleShortlist(r)}
                  />
                  <Btn
                    label="Invite"
                    feather="send"
                    size="sm"
                    style={{ flex: 1 }}
                    onPress={() => { try { nav.navigate('WebAgentBuildGroup', { renterId: r.id }); } catch { /* no-op */ } }}
                  />
                </View>
              </Card>
            );
          })}
        </View>
      )}
    </AgentShell>
  );
}

function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg },
        active && { backgroundColor: A.primary, borderColor: A.primary },
      ]}
    >
      <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#fff' : A.ink2 }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  filterCard: { padding: 20, backgroundColor: A.bg, borderRadius: R.lg, borderWidth: 1, borderColor: A.line, marginBottom: 24 },
  searchWrap: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 4, borderRadius: 10, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg2, marginBottom: 16 },
  search: { flex: 1, paddingVertical: 10, fontSize: 14, color: A.ink, ...(({ outlineStyle: 'none' } as any)) },
  filterRow: { flexDirection: 'row', gap: 24 },
  filterLabel: { fontSize: 11, fontWeight: '700', color: A.ink3, letterSpacing: 0.6, marginBottom: 8 },
  chipRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  subHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  tile: { width: 'calc(33.333% - 11px)' as any, padding: 18 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 10 },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: A.bg2, borderWidth: 1, borderColor: A.line },
});
