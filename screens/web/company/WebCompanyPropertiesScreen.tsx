import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { notify } from '../_actions';
import { CompanyShell, Card, Btn, Badge, H1, H3, H4, Sub, Small, C } from './_shell';

const PROPS = [
  { name: 'Unit 4B, 245 Madison', loc: 'Park Slope', emoji: '🏢', price: '$2,100', status: 'vacant', agent: 'Jessica Kim' },
  { name: 'Unit 3F, 128 Franklin', loc: 'Williamsburg', emoji: '🏠', price: '$1,750', status: 'vacant', agent: 'David Martinez' },
  { name: 'Unit 2C, 567 Clinton', loc: 'Clinton Hill', emoji: '🏙️', price: '$1,900', status: 'active', agent: 'Sarah Chen' },
  { name: 'Unit 1A, 890 Prospect', loc: 'Prospect Heights', emoji: '🌳', price: '$1,600', status: 'active', agent: 'Marcus Brown' },
  { name: 'Unit 5D, 412 Atlantic', loc: 'Fort Greene', emoji: '🎨', price: '$2,050', status: 'active', agent: 'Jessica Kim' },
  { name: 'Unit 1B, 678 Emerson', loc: 'Bay Ridge', emoji: '✨', price: '$1,700', status: 'filled', agent: 'Sarah Chen' },
  { name: 'Unit 3D, 901 Lafayette', loc: 'Bed-Stuy', emoji: '✨', price: '$1,850', status: 'filled', agent: 'David Martinez' },
  { name: 'Unit 4A, 345 Kent', loc: 'Greenpoint', emoji: '✨', price: '$2,100', status: 'filled', agent: 'Marcus Brown' },
];

const STATUS = {
  vacant: { variant: 'warning' as const, label: 'Vacant' },
  active: { variant: 'info' as const, label: 'Active' },
  filled: { variant: 'success' as const, label: 'Filled' },
};

export default function WebCompanyPropertiesScreen() {
  const [filter, setFilter] = React.useState<'all' | 'vacant' | 'active' | 'filled'>('all');
  const list = filter === 'all' ? PROPS : PROPS.filter((p) => p.status === filter);

  return (
    <CompanyShell activeKey="WebCompanyProperties">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View>
          <H1>Properties</H1>
          <Sub style={{ marginTop: 8 }}>{PROPS.length} units across the portfolio</Sub>
        </View>
        <Btn label="Add Property" icon="➕" onPress={() => notify('Open the listing creator')} />
      </View>

      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 24 }}>
        {(['all', 'vacant', 'active', 'filled'] as const).map((f) => (
          <Pressable key={f} onPress={() => setFilter(f)} style={{
            paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
            backgroundColor: filter === f ? C.ink : C.bg, borderWidth: 1, borderColor: filter === f ? C.ink : C.line,
          }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: filter === f ? '#fff' : C.ink2, textTransform: 'capitalize' }}>{f}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        {list.map((p) => (
          <Card key={p.name} style={{ width: 'calc(33.333% - 11px)' as any, minWidth: 260 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
              <View style={{ flex: 1 }}>
                <H4>{p.name}</H4>
                <Small>{p.loc}</Small>
              </View>
              <Text style={{ fontSize: 28 }}>{p.emoji}</Text>
            </View>
            <Text style={{ fontSize: 18, fontWeight: '800', color: C.primary, marginBottom: 12 }}>{p.price}<Text style={{ fontSize: 12, color: C.ink3, fontWeight: '500' }}>/month</Text></Text>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Badge variant={STATUS[p.status as keyof typeof STATUS].variant}>{STATUS[p.status as keyof typeof STATUS].label}</Badge>
              <Small>Agent: {p.agent}</Small>
            </View>
            <Btn label="View" variant="outline" size="sm" full onPress={() => notify(`Open ${p.name} details`)} />
          </Card>
        ))}
      </View>
    </CompanyShell>
  );
}
