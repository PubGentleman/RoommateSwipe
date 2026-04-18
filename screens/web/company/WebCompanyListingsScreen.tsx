import React from 'react';
import { View, Text, Pressable, TextInput } from 'react-native';
import { notify, confirmAction } from '../_actions';
import { CompanyShell, Card, Btn, Badge, H1, H4, Sub, Small, C } from './_shell';

type Status = 'vacant' | 'active' | 'filled';
type Listing = { id: string; name: string; loc: string; emoji: string; price: string; status: Status; agent: string; views: number; inquiries: number };

const LISTINGS: Listing[] = [
  { id: 'l1', name: 'Unit 4B, 245 Madison', loc: 'Park Slope', emoji: '🏢', price: '$2,100', status: 'vacant', agent: 'Jessica Kim', views: 412, inquiries: 6 },
  { id: 'l2', name: 'Unit 3F, 128 Franklin', loc: 'Williamsburg', emoji: '🏠', price: '$1,750', status: 'vacant', agent: 'David Martinez', views: 388, inquiries: 4 },
  { id: 'l3', name: 'Unit 2C, 567 Clinton', loc: 'Clinton Hill', emoji: '🏙️', price: '$1,900', status: 'active', agent: 'Sarah Chen', views: 521, inquiries: 9 },
  { id: 'l4', name: 'Unit 1A, 890 Prospect', loc: 'Prospect Heights', emoji: '🌳', price: '$1,600', status: 'active', agent: 'Marcus Brown', views: 290, inquiries: 5 },
  { id: 'l5', name: 'Unit 5D, 412 Atlantic', loc: 'Fort Greene', emoji: '🎨', price: '$2,050', status: 'active', agent: 'Jessica Kim', views: 376, inquiries: 7 },
  { id: 'l6', name: 'Unit 1B, 678 Emerson', loc: 'Bay Ridge', emoji: '✨', price: '$1,700', status: 'filled', agent: 'Sarah Chen', views: 445, inquiries: 12 },
  { id: 'l7', name: 'Unit 3D, 901 Lafayette', loc: 'Bed-Stuy', emoji: '✨', price: '$1,850', status: 'filled', agent: 'David Martinez', views: 520, inquiries: 14 },
  { id: 'l8', name: 'Unit 4A, 345 Kent', loc: 'Greenpoint', emoji: '✨', price: '$2,100', status: 'filled', agent: 'Marcus Brown', views: 612, inquiries: 18 },
];

const STATUS = {
  vacant: { variant: 'warning' as const, label: 'Vacant' },
  active: { variant: 'info' as const, label: 'Active' },
  filled: { variant: 'success' as const, label: 'Filled' },
};

export default function WebCompanyListingsScreen() {
  const [filter, setFilter] = React.useState<'all' | Status>('all');
  const [q, setQ] = React.useState('');
  const list = LISTINGS.filter((l) => (filter === 'all' || l.status === filter) && (!q || (l.name + l.loc + l.agent).toLowerCase().includes(q.toLowerCase())));

  const counts = {
    all: LISTINGS.length,
    vacant: LISTINGS.filter((l) => l.status === 'vacant').length,
    active: LISTINGS.filter((l) => l.status === 'active').length,
    filled: LISTINGS.filter((l) => l.status === 'filled').length,
  };

  const onAdd = () => notify('Open the listing creator');
  const onView = (n: string) => notify(`Open details for ${n}`);
  const onEdit = (n: string) => notify(`Edit ${n}`);
  const onDelete = (n: string) => { if (confirmAction(`Delete ${n}? This cannot be undone.`)) notify(`${n} deleted`); };

  return (
    <CompanyShell activeKey="WebCompanyListings">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View>
          <H1>My Listings</H1>
          <Sub style={{ marginTop: 8 }}>{LISTINGS.length} units across the portfolio</Sub>
        </View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Btn label="Bulk Import" variant="outline" icon="⬆️" onPress={() => notify('Open bulk import')} />
          <Btn label="Add Listing" icon="➕" onPress={onAdd} />
        </View>
      </View>

      <Card style={{ marginBottom: 16, padding: 16 }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search by unit, neighborhood, or agent…"
            style={{ flex: 1, height: 38, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: C.line, fontSize: 14, color: C.ink }}
          />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {(['all', 'vacant', 'active', 'filled'] as const).map((f) => {
              const isActive = filter === f;
              return (
                <Pressable key={f} onPress={() => setFilter(f)} style={{
                  paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8,
                  backgroundColor: isActive ? C.ink : C.bg, borderWidth: 1, borderColor: isActive ? C.ink : C.line,
                }}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: isActive ? '#fff' : C.ink2, textTransform: 'capitalize' }}>{f} ({counts[f]})</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </Card>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 16, backgroundColor: C.bg2 }}>
          {[
            { l: 'PROPERTY', f: 3 },
            { l: 'AGENT', f: 1.4 },
            { l: 'PRICE', f: 1 },
            { l: 'STATUS', f: 1 },
            { l: 'VIEWS', f: 0.8 },
            { l: 'INQUIRIES', f: 1 },
            { l: 'ACTIONS', f: 1.4 },
          ].map((h) => (
            <Text key={h.l} style={{ flex: h.f, fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 0.6 }}>{h.l}</Text>
          ))}
        </View>
        {list.map((l) => (
          <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: C.lineLight }}>
            <View style={{ flex: 3, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text style={{ fontSize: 22 }}>{l.emoji}</Text>
              <View>
                <H4>{l.name}</H4>
                <Small>{l.loc}</Small>
              </View>
            </View>
            <Text style={{ flex: 1.4, fontSize: 13, color: C.ink2 }}>{l.agent}</Text>
            <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: C.primary }}>{l.price}<Text style={{ color: C.ink3, fontSize: 11, fontWeight: '500' }}>/mo</Text></Text>
            <View style={{ flex: 1 }}><Badge variant={STATUS[l.status].variant}>{STATUS[l.status].label}</Badge></View>
            <Text style={{ flex: 0.8, fontSize: 13, color: C.ink2 }}>{l.views}</Text>
            <Text style={{ flex: 1, fontSize: 13, fontWeight: '600', color: C.ink2 }}>{l.inquiries}</Text>
            <View style={{ flex: 1.4, flexDirection: 'row', gap: 6 }}>
              <Btn label="View" size="sm" variant="ghost" onPress={() => onView(l.name)} />
              <Btn label="Edit" size="sm" variant="ghost" onPress={() => onEdit(l.name)} />
              <Btn label="Del" size="sm" variant="ghost" onPress={() => onDelete(l.name)} />
            </View>
          </View>
        ))}
        {list.length === 0 ? (
          <View style={{ padding: 32, alignItems: 'center' }}>
            <Sub>No listings match your filters.</Sub>
          </View>
        ) : null}
      </Card>
    </CompanyShell>
  );
}
