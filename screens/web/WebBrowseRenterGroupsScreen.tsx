import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { HostShell, Card, Btn, H1, H4, Sub, Small, H } from './host/_shell';
import { AgentShell } from './agent/_shell';
import { CompanyShell } from './company/_shell';
import { notify } from './_actions';
import { getGroups } from '../../services/groupService';
import { useAuth } from '../../contexts/AuthContext';

type Group = {
  id: string;
  name: string;
  membersCount: number;
  budgetMin: number | null;
  budgetMax: number | null;
  moveInDate: string | null;
  neighborhoods: string[];
  verified: boolean;
};

const SIZE_FILTERS = [
  { id: 'all', label: 'All sizes', min: 0, max: Infinity },
  { id: '2-3', label: '2-3 People', min: 2, max: 3 },
  { id: '4+',  label: '4+ People', min: 4, max: Infinity },
];

const BUDGET_FILTERS = [
  { id: 'any', label: 'Any budget', min: 0, max: Infinity },
  { id: 'lt3', label: 'Under $3,000', min: 0, max: 2999 },
  { id: '3-5', label: '$3,000 – $5,000', min: 3000, max: 5000 },
  { id: 'gt5', label: '$5,000+', min: 5000, max: Infinity },
];

function fmtMoney(n: number | null) {
  if (n == null) return '—';
  return `$${Math.round(n).toLocaleString()}`;
}

function fmtMoveIn(iso: string | null) {
  if (!iso) return 'Flexible';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Flexible';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function rowToGroup(g: any): Group {
  const members = Array.isArray(g.members) ? g.members.filter((m: any) => m.status === 'active') : [];
  const neighborhoods: string[] = Array.isArray(g.preferred_neighborhoods)
    ? g.preferred_neighborhoods.slice(0, 3)
    : Array.isArray(g.neighborhoods) ? g.neighborhoods.slice(0, 3) : [];
  return {
    id: g.id,
    name: g.name || 'Untitled group',
    membersCount: members.length || g.member_count || 0,
    budgetMin: g.budget_min ?? null,
    budgetMax: g.budget_max ?? null,
    moveInDate: g.move_in_date ?? null,
    neighborhoods,
    verified: !!g.is_verified,
  };
}

export default function WebBrowseRenterGroupsScreen() {
  const navigation = useNavigation<any>();
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sizeId, setSizeId] = useState('all');
  const [budgetId, setBudgetId] = useState('any');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const reqIdRef = useRef(0);

  const load = useCallback(async () => {
    const myReq = ++reqIdRef.current;
    setError(null);
    try {
      const rows = await getGroups(undefined, 'roommate' as any);
      if (myReq !== reqIdRef.current) return;
      setGroups((rows || []).map(rowToGroup));
    } catch (e: any) {
      console.warn('[WebBrowseRenterGroups] load failed', e?.message || e);
      if (myReq === reqIdRef.current) setError(e?.message || 'Could not load groups');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = useMemo(() => {
    const size = SIZE_FILTERS.find(s => s.id === sizeId)!;
    const budget = BUDGET_FILTERS.find(b => b.id === budgetId)!;
    const q = search.trim().toLowerCase();
    return groups.filter(g => {
      if (g.membersCount < size.min || g.membersCount > size.max) return false;
      const groupBudget = g.budgetMax ?? g.budgetMin ?? 0;
      if (groupBudget < budget.min || groupBudget > budget.max) return false;
      if (verifiedOnly && !g.verified) return false;
      if (q) {
        const hay = `${g.name} ${g.neighborhoods.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [groups, sizeId, budgetId, verifiedOnly, search]);

  const { user } = useAuth();
  const ht = (user as any)?.hostType;
  const role = (user as any)?.role;
  const isCompany = ht === 'company' || role === 'company';
  const isAgent = ht === 'agent' || role === 'agent';
  const Shell: any = isCompany ? CompanyShell : isAgent ? AgentShell : HostShell;
  const shellProps: any = isCompany
    ? { activeKey: 'WebBrowseRenterGroups' }
    : isAgent
    ? { activeKey: 'WebBrowseRenterGroups' }
    : { activeKey: 'WebBrowseRenterGroups' };

  return (
    <Shell {...shellProps}>
      <View style={{ marginBottom: 32 }}>
        <H1>Browse Groups</H1>
        <Sub style={{ marginTop: 8 }}>Find qualified tenant groups to match with your listings</Sub>
      </View>

      <View style={{ marginBottom: 24 }}>
        <View style={s.search}>
          <Feather name="search" size={16} color={H.ink3} />
          <TextInput
            placeholder="Search groups by name or neighborhood..."
            placeholderTextColor={H.ink4}
            value={search}
            onChangeText={setSearch}
            style={s.searchInput}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          {SIZE_FILTERS.map(c => (
            <Chip key={c.id} label={c.label} active={sizeId === c.id} onPress={() => setSizeId(c.id)} />
          ))}
          {BUDGET_FILTERS.map(c => (
            <Chip key={c.id} label={c.label} active={budgetId === c.id} onPress={() => setBudgetId(c.id)} />
          ))}
          <Chip label="Verified only" active={verifiedOnly} onPress={() => setVerifiedOnly(v => !v)} />
        </View>
      </View>

      {error ? (
        <Card style={{ marginBottom: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
          <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Couldn’t load groups</Text>
          <Text style={{ color: '#B91C1C', marginTop: 4, fontSize: 13 }}>{error}</Text>
          <View style={{ flexDirection: 'row', marginTop: 12 }}>
            <Btn label="Retry" variant="outline" onPress={() => load()} />
          </View>
        </Card>
      ) : null}

      {loading ? (
        <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={H.primary} /></View>
      ) : filtered.length === 0 ? (
        <Card>
          <View style={{ alignItems: 'center', paddingVertical: 32 }}>
            <Feather name="users" size={28} color={H.ink3} />
            <H4 style={{ marginTop: 10 }}>No groups match those filters</H4>
            <Sub style={{ marginTop: 4 }}>Try widening your budget or member count.</Sub>
          </View>
        </Card>
      ) : (
        <View style={s.grid}>
          {filtered.map(g => {
            const budget = g.budgetMax != null && g.budgetMin != null && g.budgetMax !== g.budgetMin
              ? `${fmtMoney(g.budgetMin)} – ${fmtMoney(g.budgetMax)}`
              : fmtMoney(g.budgetMax ?? g.budgetMin);
            return (
              <Card key={g.id} style={s.gCard}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <H4 style={{ marginBottom: 6 }}>{g.name}</H4>
                    <Small>{g.membersCount} member{g.membersCount === 1 ? '' : 's'}{g.verified ? ' · Verified' : ''}</Small>
                  </View>
                  <View style={s.iconCircle}><Feather name="users" size={18} color={H.primaryDark} /></View>
                </View>

                <View style={s.statsBox}>
                  <View style={{ flex: 1 }}>
                    <Small style={{ marginBottom: 4 }}>Combined Budget</Small>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: H.success }}>{budget}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Small style={{ marginBottom: 4 }}>Move-in Date</Small>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: H.ink }}>{fmtMoveIn(g.moveInDate)}</Text>
                  </View>
                </View>

                {g.neighborhoods.length > 0 ? (
                  <View style={{ marginBottom: 16 }}>
                    <Small style={{ marginBottom: 8 }}>Preferred Neighborhoods</Small>
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                      {g.neighborhoods.map(n => (
                        <View key={n} style={s.nbChip}><Text style={{ color: H.primaryDark, fontSize: 12, fontWeight: '600' }}>{n}</Text></View>
                      ))}
                    </View>
                  </View>
                ) : null}

                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Btn
                    label="View"
                    variant="outline"
                    onPress={() => { try { navigation.navigate('WebRenterGroupDetail' as any, { groupId: g.id }); } catch { /* no-op */ } }}
                  />
                  <Btn
                    label="Contact"
                    full
                    onPress={() => { try { navigation.navigate('WebRenterGroupDetail' as any, { groupId: g.id, action: 'contact' }); notify(`Opening ${g.name}`); } catch { /* no-op */ } }}
                  />
                </View>
              </Card>
            );
          })}
        </View>
      )}
    </HostShell>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, active && s.chipActive]}>
      <Text style={[s.chipText, active && { color: '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, height: 46, backgroundColor: H.bg, borderRadius: 12, borderWidth: 1, borderColor: H.line },
  searchInput: { flex: 1, fontSize: 14, color: H.ink, ...(({ outlineStyle: 'none' } as any)) },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg },
  chipActive: { backgroundColor: H.primary, borderColor: H.primary },
  chipText: { fontSize: 12, fontWeight: '700', color: H.ink2 },
  grid: { flexDirection: 'row', gap: 24, flexWrap: 'wrap' },
  gCard: { width: 'calc(50% - 12px)' as any, minWidth: 320 },
  statsBox: { flexDirection: 'row', gap: 16, padding: 16, backgroundColor: H.bg2, borderRadius: 12, marginBottom: 16 },
  nbChip: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: H.primaryLight },
  iconCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: H.primaryLight, alignItems: 'center', justifyContent: 'center' },
});
