import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { HostShell, Card, Btn, Badge, H1, Small, H } from './host/_shell';
import { notify } from './_actions';

const ROWS = [
  { name: 'Sunny 2BR in Crown Heights', size: '2 bed • 1 bath', addr: '123 Nostrand Ave', price: '$1,850', status: 'Active', v: 142, i: 8, when: '2 days ago', g: ['#FFE5B4', '#FFD9A0'] },
  { name: 'Modern Loft in Williamsburg', size: '1 bed • 1 bath', addr: '456 N 7th St', price: '$2,200', status: 'Active', v: 156, i: 12, when: '1 day ago', g: ['#E0D5FF', '#D0C5FF'] },
  { name: 'Garden 2BR in Bed-Stuy', size: '2 bed • 1 bath', addr: '789 Greene St', price: '$1,650', status: 'Active', v: 98, i: 4, when: '3 days ago', g: ['#B4FFE5', '#A0FFD9'] },
  { name: 'Pre-war 1BR in Park Slope', size: '1 bed • 1 bath', addr: '321 Prospect Pl', price: '$2,100', status: 'Draft', v: 0, i: 0, when: 'Today', g: ['#FFB4E5', '#FFA0D9'] },
];

const TABS = ['All', 'Active', 'Draft', 'Paused'];

export default function WebMyListingsScreen() {
  const navigation = useNavigation<any>();
  const [active, setActive] = React.useState('All');
  const [view, setView] = React.useState<'list' | 'grid'>('list');
  const filtered = active === 'All' ? ROWS : ROWS.filter((r) => r.status === active);
  const go = (k: string) => { try { navigation.navigate(k as any); } catch { /* no-op */ } };

  return (
    <HostShell activeKey="WebMyListings">
      <View style={s.header}>
        <H1>My Listings</H1>
        <Btn label="Add New Listing" icon="➕" onPress={() => go('WebCreateListing')} />
      </View>

      <View style={s.toolbar}>
        <View style={s.tabs}>
          {TABS.map((t) => (
            <Pressable key={t} onPress={() => setActive(t)} style={[s.tab, active === t && s.tabActive]}>
              <Text style={[s.tabText, active === t && { color: H.primaryDark }]}>{t}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={() => setView('list')} style={[s.iconBtn, view === 'list' && { borderColor: H.primary }]}><Text>☰</Text></Pressable>
          <Pressable onPress={() => setView('grid')} style={[s.iconBtn, view === 'grid' && { borderColor: H.primary }]}><Text>⊞</Text></Pressable>
        </View>
      </View>

      <Card style={{ padding: 0 }}>
        <View style={[s.row, s.headRow]}>
          <Text style={[s.cell, s.cellHead, { flex: 3 }]}>Listing</Text>
          <Text style={[s.cell, s.cellHead, { flex: 1.5 }]}>Address</Text>
          <Text style={[s.cell, s.cellHead, { flex: 1 }]}>Price</Text>
          <Text style={[s.cell, s.cellHead, { flex: 1 }]}>Status</Text>
          <Text style={[s.cell, s.cellHead, { flex: 0.6 }]}>Views</Text>
          <Text style={[s.cell, s.cellHead, { flex: 0.8 }]}>Inquiries</Text>
          <Text style={[s.cell, s.cellHead, { flex: 1.2 }]}>Last Updated</Text>
          <Text style={[s.cell, s.cellHead, { flex: 1.2, textAlign: 'center' }]}>Actions</Text>
        </View>
        {filtered.map((r) => (
          <View key={r.name} style={s.row}>
            <View style={[s.cell, { flex: 3, flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
              <View style={[s.thumb, Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${r.g[0]}, ${r.g[1]})` } as any) : { backgroundColor: r.g[0] }]} />
              <View>
                <Text style={{ fontSize: 13, fontWeight: '700', color: H.ink }}>{r.name}</Text>
                <Text style={{ fontSize: 12, color: H.ink4, marginTop: 2 }}>{r.size}</Text>
              </View>
            </View>
            <Text style={[s.cell, { flex: 1.5, color: H.ink2, fontSize: 13 }]}>{r.addr}</Text>
            <Text style={[s.cell, { flex: 1, fontWeight: '700', color: H.ink, fontSize: 14 }]}>{r.price}</Text>
            <View style={[s.cell, { flex: 1 }]}>
              {r.status === 'Active' ? <Badge variant="success">Active</Badge> : <Badge variant="warning">Draft</Badge>}
            </View>
            <Text style={[s.cell, { flex: 0.6, fontSize: 13, color: H.ink2 }]}>{r.v}</Text>
            <Text style={[s.cell, { flex: 0.8, fontSize: 13, color: H.ink2 }]}>{r.i}</Text>
            <Text style={[s.cell, { flex: 1.2, fontSize: 12, color: H.ink4 }]}>{r.when}</Text>
            <View style={[s.cell, { flex: 1.2, flexDirection: 'row', justifyContent: 'center', gap: 6 }]}>
              <Btn label="Edit" size="sm" variant="ghost" onPress={() => go('WebCreateListing', { id: r.name })} />
              <Btn label="⋮" size="sm" variant="ghost" onPress={() => notify(`Options for ${r.name}`)} />
            </View>
          </View>
        ))}
      </Card>
    </HostShell>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 },
  toolbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 },
  tabs: { flexDirection: 'row', gap: 4, backgroundColor: H.bg, borderRadius: 12, padding: 4, borderWidth: 1, borderColor: H.line },
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  tabActive: { backgroundColor: H.primaryLight },
  tabText: { fontSize: 13, fontWeight: '600', color: H.ink3 },
  iconBtn: { width: 36, height: 36, borderRadius: 8, borderWidth: 1, borderColor: H.line, alignItems: 'center', justifyContent: 'center', backgroundColor: H.bg },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: H.lineLight },
  headRow: { backgroundColor: H.bg2, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingVertical: 12 },
  cell: { paddingHorizontal: 6 },
  cellHead: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, color: H.ink3, textTransform: 'uppercase' as any },
  thumb: { width: 48, height: 48, borderRadius: 10 },
});
