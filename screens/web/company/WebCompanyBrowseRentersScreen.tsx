import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { notify } from '../_actions';
import { CompanyShell, Card, Btn, Badge, H1, H4, Sub, Small, Avatar, Chip, C } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import { getDiscoverableRenters, type AgentRenter } from '../../../services/agentMatchmakerService';
import {
  shortlistRenter,
  removeFromShortlist,
  getShortlistedRenters,
} from '../../../services/companyMatchmakerService';

const PALETTE = ['#FF6B6B', '#4ECDC4', '#FFA500', '#A855F7', '#5B7FFF', '#3ECF8E', '#FFB366', '#6C9AD1'];
function colorFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function initialsOf(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase() || '').join('') || '?';
}
function fmtMoney(n?: number) {
  if (n == null || !isFinite(n)) return '—';
  return `$${Math.round(n).toLocaleString()}`;
}
function fmtMoveIn(iso?: string) {
  if (!iso) return 'Flexible';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Flexible';
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

const FILTERS = ['All', 'Pet-friendly', 'Has photos', 'Recently active'] as const;
type FilterKey = typeof FILTERS[number];

export default function WebCompanyBrowseRentersScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [renters, setRenters] = useState<AgentRenter[]>([]);
  const [shortlistIds, setShortlistIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('All');

  const reqRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setLoading(true); setErr(null);
    try {
      const [list, shortlisted] = await Promise.all([
        getDiscoverableRenters(user.id, { limit: 60 }),
        getShortlistedRenters(user.id).catch(() => []),
      ]);
      if (reqId !== reqRef.current) return;
      setRenters(list);
      setShortlistIds(new Set(shortlisted.map(s => s.renterId)));
    } catch (e: any) {
      if (reqId === reqRef.current) setErr(e?.message || 'Failed to load renters');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const cutoff90 = Date.now() - 14 * 24 * 60 * 60 * 1000;
    return renters.filter(r => {
      if (q) {
        const hay = `${r.name} ${r.occupation || ''} ${r.neighborhood || ''} ${r.city || ''} ${(r.interests || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter === 'Pet-friendly') return r.pets === true || r.hasPets === true;
      if (filter === 'Has photos') return (r.photos || []).length > 0;
      if (filter === 'Recently active') {
        if (!r.lastActiveAt) return false;
        return new Date(r.lastActiveAt).getTime() >= cutoff90;
      }
      return true;
    });
  }, [renters, query, filter]);

  const onToggleShortlist = useCallback(async (r: AgentRenter) => {
    if (!user?.id) return;
    const isOn = shortlistIds.has(r.id);
    setBusy(prev => { const n = new Set(prev); n.add(r.id); return n; });
    setShortlistIds(prev => {
      const n = new Set(prev);
      if (isOn) n.delete(r.id); else n.add(r.id);
      return n;
    });
    try {
      if (isOn) {
        await removeFromShortlist(user.id, r.id);
        notify(`${r.name} removed from shortlist`);
      } else {
        const res = await shortlistRenter(user.id, r.id);
        if (!res.success) {
          setShortlistIds(prev => { const n = new Set(prev); n.delete(r.id); return n; });
          notify(res.error || 'Could not shortlist renter');
          return;
        }
        notify(`${r.name} added to shortlist`);
      }
    } catch (e: any) {
      setShortlistIds(prev => {
        const n = new Set(prev);
        if (isOn) n.add(r.id); else n.delete(r.id);
        return n;
      });
      notify(e?.message || 'Could not update shortlist');
    } finally {
      setBusy(prev => { const n = new Set(prev); n.delete(r.id); return n; });
    }
  }, [user?.id, shortlistIds]);

  const goToProfile = useCallback((r: AgentRenter) => {
    try { nav.navigate('WebRenterProfileDetail', { userId: r.id }); } catch { /* no-op */ }
  }, [nav]);

  return (
    <CompanyShell activeKey="WebCompanyBrowseRenters">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View>
          <H1>Browse Renters</H1>
          <Sub style={{ marginTop: 8 }}>Find quality renters who are open to offers from your team</Sub>
        </View>
        <Btn label="Refresh" variant="outline" onPress={load} />
      </View>

      <Card style={{ marginBottom: 20, padding: 16 }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 12 }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg }}>
            <Feather name="search" size={16} color={C.ink3} style={{ marginRight: 8 }} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search by name, neighborhood, occupation, or interest"
              placeholderTextColor={C.ink3}
              style={{ flex: 1, height: 40, fontSize: 14, color: C.ink, ...({ outlineStyle: 'none' } as any) }}
            />
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {FILTERS.map((f) => {
            const isActive = filter === f;
            return (
              <Pressable
                key={f}
                onPress={() => setFilter(f)}
                style={{
                  paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999,
                  backgroundColor: isActive ? C.ink : C.bg2, borderWidth: 1, borderColor: isActive ? C.ink : C.line,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: isActive ? '#fff' : C.ink2 }}>{f}</Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <View style={{ marginBottom: 14 }}>
        <H4>{filtered.length} renter{filtered.length === 1 ? '' : 's'}{loading ? ' · loading…' : ''}</H4>
      </View>

      {loading && renters.length === 0 ? (
        <Card><View style={{ alignItems: 'center', paddingVertical: 32 }}><ActivityIndicator color={C.primary} /></View></Card>
      ) : err && renters.length === 0 ? (
        <Card>
          <H4>Couldn't load renters</H4>
          <Sub style={{ marginTop: 6, marginBottom: 14 }}>{err}</Sub>
          <Btn label="Try again" onPress={load} />
        </Card>
      ) : filtered.length === 0 ? (
        <Card style={{ alignItems: 'center', padding: 48 }}>
          <Feather name="search" size={28} color={C.ink3} />
          <H4 style={{ marginTop: 10 }}>No renters match your filters</H4>
          <Sub style={{ marginTop: 6 }}>Try widening the search or clearing filters.</Sub>
        </Card>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          {filtered.map((r) => {
            const isOn = shortlistIds.has(r.id);
            const isBusy = busy.has(r.id);
            const photo = r.photos?.[0];
            const tags = (r.interests || []).slice(0, 3);
            const place = r.neighborhood || r.city || '—';
            return (
              <Card key={r.id} style={{ width: 'calc(50% - 8px)' as any, minWidth: 320 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
                  <View style={{ flexDirection: 'row', gap: 12, flex: 1 }}>
                    {photo ? (
                      <View style={{ width: 48, height: 48, borderRadius: 24, overflow: 'hidden', backgroundColor: colorFor(r.id) }}>
                        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                        <img src={photo} alt={r.name} style={{ width: '100%', height: '100%', objectFit: 'cover' } as any} />
                      </View>
                    ) : (
                      <Avatar initials={initialsOf(r.name)} color={colorFor(r.id)} size={48} />
                    )}
                    <View style={{ flex: 1 }}>
                      <H4>{r.name}{r.age ? `, ${r.age}` : ''}</H4>
                      <Small>{r.occupation || 'Renter'}</Small>
                      <Small style={{ marginTop: 2 }}>{place}</Small>
                    </View>
                  </View>
                  {r.acceptAgentOffers !== false ? (
                    <Badge variant="success">Open to offers</Badge>
                  ) : null}
                </View>

                <View style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
                  <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
                    <Small>Budget</Small>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: C.primary, marginTop: 2 }}>
                      {(r.budgetMin || r.budgetMax) ? `${fmtMoney(r.budgetMin)}-${fmtMoney(r.budgetMax)}` : '—'}
                    </Text>
                  </View>
                  <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
                    <Small>Move-in</Small>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, marginTop: 2 }}>{fmtMoveIn(r.moveInDate)}</Text>
                  </View>
                  <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
                    <Small>Pets</Small>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, marginTop: 2 }}>
                      {r.pets === true || r.hasPets === true ? 'Yes' : 'No'}
                    </Text>
                  </View>
                </View>

                {tags.length > 0 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                    {tags.map((t) => <Chip key={t} label={t} />)}
                  </View>
                ) : null}

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Btn
                    label={isBusy ? '…' : (isOn ? 'Shortlisted' : 'Shortlist')}
                    size="sm"
                    variant={isOn ? 'success' : 'primary'}
                    style={{ opacity: isBusy ? 0.6 : 1 }}
                    onPress={() => !isBusy && onToggleShortlist(r)}
                  />
                  <Btn label="View Profile" size="sm" variant="outline" onPress={() => goToProfile(r)} />
                </View>
              </Card>
            );
          })}
        </View>
      )}
    </CompanyShell>
  );
}
