import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '../../../components/VectorIcons';
import { H, R, HostShell, Card, H1, H4, Sub, Small, Badge, Btn } from './_shell';
import { notify } from '../_actions';

type Renter = {
  i: string; n: string; age: number; job: string; area: string; budget: number;
  match: number; verified: boolean; pets: boolean; tags: string[]; income: string;
  c: string;
};

const RENTERS: Renter[] = [
  { i: 'AK', n: 'Alex K.', age: 27, job: 'Designer', area: 'Brooklyn', budget: 1800, match: 94, verified: true, pets: false, tags: ['Quiet', 'Clean'], income: '$85k/yr', c: '#FF6B6B' },
  { i: 'JT', n: 'Jordan T.', age: 29, job: 'Engineer', area: 'Queens', budget: 2000, match: 91, verified: true, pets: true, tags: ['Cooks', 'Social'], income: '$120k/yr', c: '#4ECDC4' },
  { i: 'MR', n: 'Maya R.', age: 26, job: 'Marketing', area: 'Brooklyn', budget: 1750, match: 88, verified: true, pets: false, tags: ['Plants', 'Quiet'], income: '$72k/yr', c: '#FFA500' },
  { i: 'NK', n: 'Nora K.', age: 30, job: 'Doctor', area: 'Manhattan', budget: 2200, match: 86, verified: true, pets: false, tags: ['Clean'], income: '$180k/yr', c: '#A855F7' },
  { i: 'TC', n: 'Tara C.', age: 25, job: 'Writer', area: 'Brooklyn', budget: 1600, match: 84, verified: false, pets: true, tags: ['Creative'], income: '$58k/yr', c: '#5B7FFF' },
  { i: 'SR', n: 'Sam R.', age: 28, job: 'Architect', area: 'Brooklyn', budget: 2100, match: 82, verified: true, pets: false, tags: ['Tidy', 'Coffee'], income: '$95k/yr', c: '#3ECF8E' },
  { i: 'EL', n: 'Eli L.', age: 31, job: 'PM', area: 'Queens', budget: 1900, match: 79, verified: true, pets: false, tags: ['Yoga', 'Quiet'], income: '$110k/yr', c: '#FF6B6B' },
  { i: 'PA', n: 'Priya A.', age: 27, job: 'Founder', area: 'Brooklyn', budget: 2400, match: 77, verified: false, pets: true, tags: ['Hosts', 'Social'], income: '$140k/yr', c: '#4ECDC4' },
  { i: 'OL', n: 'Omar L.', age: 26, job: 'Teacher', area: 'Bronx', budget: 1500, match: 75, verified: true, pets: false, tags: ['Calm'], income: '$62k/yr', c: '#FFA500' },
];

const AREAS = ['All areas', 'Brooklyn', 'Manhattan', 'Queens', 'Bronx'];
const BUDGETS: { label: string; min: number; max: number }[] = [
  { label: 'Any budget', min: 0, max: 99999 },
  { label: '$1,500-$1,800', min: 1500, max: 1800 },
  { label: '$1,800-$2,200', min: 1800, max: 2200 },
  { label: '$2,200+', min: 2200, max: 99999 },
];
const SORTS = ['Match score', 'Budget (high → low)', 'Most recent'];

export default function WebHostBrowseRentersScreen() {
  const navigation = useNavigation<any>();
  const [search, setSearch] = useState('');
  const [area, setArea] = useState('All areas');
  const [budget, setBudget] = useState(BUDGETS[0]);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [petsOk, setPetsOk] = useState(false);
  const [sort, setSort] = useState(SORTS[0]);
  const [view, setView] = useState<'grid' | 'list'>('grid');

  const filtered = useMemo(() => {
    let list = RENTERS.filter((r) => {
      if (search && !`${r.n} ${r.area} ${r.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase())) return false;
      if (area !== 'All areas' && r.area !== area) return false;
      if (r.budget < budget.min || r.budget > budget.max) return false;
      if (verifiedOnly && !r.verified) return false;
      if (petsOk && !r.pets) return false;
      return true;
    });
    if (sort === 'Budget (high → low)') list = [...list].sort((a, b) => b.budget - a.budget);
    else if (sort === 'Match score') list = [...list].sort((a, b) => b.match - a.match);
    return list;
  }, [search, area, budget, verifiedOnly, petsOk, sort]);

  const onProfile = (r: Renter) => {
    try { navigation.navigate('WebRenterProfileDetail', { id: r.i }); } catch { /* no-op */ }
  };
  const onInvite = (r: Renter) => notify(`Invitation sent to ${r.n}`);
  const onMessage = (r: Renter) => notify(`Opening chat with ${r.n}`);

  return (
    <HostShell activeKey="WebHostBrowseRenters">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>Browse Renters</H1>
          <Sub style={{ marginTop: 8 }}>Find qualified tenants for your listings.</Sub>
        </View>
        <Btn label="Pi-suggested" icon="✨" />
      </View>

      <View style={s.filterCard}>
        <View style={s.searchRow}>
          <Feather name="search" size={16} color={H.ink3} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search by name, neighborhood, or trait"
            placeholderTextColor={H.ink4}
            style={s.search}
          />
        </View>
        <View style={s.filterGrid}>
          <View style={{ flex: 1 }}>
            <Text style={s.filterLabel}>AREA</Text>
            <View style={s.chipRow}>
              {AREAS.map((a) => (
                <Chip key={a} label={a} active={area === a} onPress={() => setArea(a)} />
              ))}
            </View>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.filterLabel}>BUDGET</Text>
            <View style={s.chipRow}>
              {BUDGETS.map((b) => (
                <Chip key={b.label} label={b.label} active={budget.label === b.label} onPress={() => setBudget(b)} />
              ))}
            </View>
          </View>
        </View>
        <View style={s.filterToggleRow}>
          <ToggleChip icon="check-circle" label="Verified ID only" active={verifiedOnly} onPress={() => setVerifiedOnly((v) => !v)} />
          <ToggleChip icon="heart" label="Pet-friendly" active={petsOk} onPress={() => setPetsOk((v) => !v)} />
        </View>
      </View>

      <View style={s.subHeader}>
        <H4>{filtered.length} renter{filtered.length === 1 ? '' : 's'}</H4>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <View style={s.sortPill}>
            <Feather name="sliders" size={12} color={H.ink2} />
            <select
              value={sort}
              onChange={(e) => setSort((e.target as HTMLSelectElement).value)}
              style={{
                fontSize: 12, fontWeight: 600, color: H.ink2 as any, border: 'none',
                backgroundColor: 'transparent', outline: 'none', cursor: 'pointer',
              } as any}
            >
              {SORTS.map((opt) => <option key={opt}>{opt}</option>)}
            </select>
          </View>
          <Btn label="Grid" variant={view === 'grid' ? 'primary' : 'outline'} size="sm" onPress={() => setView('grid')} />
          <Btn label="List" variant={view === 'list' ? 'primary' : 'outline'} size="sm" onPress={() => setView('list')} />
        </View>
      </View>

      {filtered.length === 0 ? (
        <Card style={{ alignItems: 'center', padding: 48 }}>
          <Feather name="users" size={36} color={H.ink4} />
          <H4 style={{ marginTop: 12 }}>No renters match these filters</H4>
          <Sub style={{ marginTop: 4, textAlign: 'center' }}>Try widening your search or clearing some filters.</Sub>
        </Card>
      ) : view === 'grid' ? (
        <View style={s.grid}>
          {filtered.map((r) => (
            <Card key={r.i} style={s.tile}>
              <View style={{ alignItems: 'center' }}>
                <View style={[s.avatar, { backgroundColor: r.c }]}>
                  <Text style={{ color: '#fff', fontWeight: '700', fontSize: 22 }}>{r.i}</Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, alignItems: 'center' }}>
                  <Badge variant="success">{r.match}% match</Badge>
                  {r.verified ? (
                    <View style={s.verifiedDot}>
                      <Feather name="check" size={10} color="#fff" />
                    </View>
                  ) : null}
                </View>
              </View>
              <H4 style={{ textAlign: 'center', marginTop: 8 }}>{r.n}, {r.age}</H4>
              <Small style={{ textAlign: 'center', marginTop: 2 }}>{r.job} · {r.area}</Small>
              <View style={s.budgetRow}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: H.ink }}>${r.budget.toLocaleString()}</Text>
                <Small>/mo · {r.income}</Small>
              </View>
              <View style={s.tagRow}>
                {r.tags.map((t) => (
                  <View key={t} style={s.tag}>
                    <Text style={{ fontSize: 11, color: H.ink3, fontWeight: '600' }}>{t}</Text>
                  </View>
                ))}
              </View>
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 14 }}>
                <Btn label="Profile" variant="outline" size="sm" style={{ flex: 1 }} onPress={() => onProfile(r)} />
                <Btn label="Message" size="sm" style={{ flex: 1 }} onPress={() => onMessage(r)} />
              </View>
              <Btn label="Invite to listing" variant="ghost" size="sm" style={{ marginTop: 6 }} onPress={() => onInvite(r)} />
            </Card>
          ))}
        </View>
      ) : (
        <Card style={{ padding: 0 }}>
          {filtered.map((r, idx) => (
            <View key={r.i} style={[s.listRow, idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: H.lineLight }]}>
              <View style={[s.avatarSm, { backgroundColor: r.c }]}>
                <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>{r.i}</Text>
              </View>
              <View style={{ flex: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: H.ink }}>{r.n}, {r.age}</Text>
                  {r.verified ? <Feather name="check-circle" size={12} color={H.success || '#3ECF8E'} /> : null}
                </View>
                <Small>{r.job} · {r.area}</Small>
              </View>
              <Text style={{ flex: 1, fontSize: 13, color: H.ink2, fontWeight: '700' }}>${r.budget.toLocaleString()}/mo</Text>
              <Text style={{ flex: 1, fontSize: 12, color: H.ink3 }}>{r.income}</Text>
              <Badge variant="success">{r.match}%</Badge>
              <Btn label="Profile" variant="outline" size="sm" onPress={() => onProfile(r)} />
              <Btn label="Invite" size="sm" onPress={() => onInvite(r)} />
            </View>
          ))}
        </Card>
      )}
    </HostShell>
  );
}

function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg },
        active && { backgroundColor: H.primary, borderColor: H.primary },
      ]}
    >
      <Text style={{ fontSize: 12, fontWeight: '600', color: active ? '#fff' : H.ink2 }}>{label}</Text>
    </Pressable>
  );
}

function ToggleChip({ icon, label, active, onPress }: { icon: string; label: string; active?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg },
        active && { backgroundColor: H.primaryLight, borderColor: H.primary },
      ]}
    >
      <Feather name={icon as any} size={12} color={active ? H.primary : H.ink2} />
      <Text style={{ fontSize: 12, fontWeight: '600', color: active ? H.primary : H.ink2 }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  filterCard: { padding: 20, backgroundColor: H.bg, borderRadius: R.lg, borderWidth: 1, borderColor: H.line, marginBottom: 24 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg2, marginBottom: 16 },
  search: { flex: 1, paddingVertical: 12, fontSize: 14, color: H.ink, ...(({ outlineStyle: 'none' } as any)) },
  filterGrid: { flexDirection: 'row', gap: 24 },
  filterLabel: { fontSize: 11, fontWeight: '700', color: H.ink3, letterSpacing: 0.6, marginBottom: 8 },
  chipRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  filterToggleRow: { flexDirection: 'row', gap: 8, marginTop: 16 },
  subHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  sortPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  tile: { width: 'calc(33.333% - 11px)' as any, padding: 18 },
  avatar: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  avatarSm: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  verifiedDot: { width: 16, height: 16, borderRadius: 8, backgroundColor: '#3ECF8E', alignItems: 'center', justifyContent: 'center' },
  budgetRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 4, marginTop: 8 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 10 },
  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: H.bg2, borderWidth: 1, borderColor: H.line },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
});
