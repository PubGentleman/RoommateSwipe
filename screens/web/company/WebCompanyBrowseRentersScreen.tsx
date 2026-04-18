import React from 'react';
import { View, Text, Pressable, TextInput } from 'react-native';
import { notify } from '../_actions';
import { CompanyShell, Card, Btn, Badge, H1, H4, Sub, Small, Avatar, Chip, C } from './_shell';

type Renter = {
  id: string;
  name: string;
  initials: string;
  color: string;
  age: number;
  job: string;
  budget: string;
  moveIn: string;
  area: string;
  group?: string;
  groupSize?: number;
  tags: string[];
  pi: number;
};

const RENTERS: Renter[] = [
  { id: 'r1', name: 'Maya Patel', initials: 'MP', color: C.info, age: 27, job: 'UX Designer at Figma', budget: '$1,800', moveIn: 'May 1', area: 'Williamsburg', group: 'The Brownstone Crew', groupSize: 3, tags: ['Quiet', 'Verified', 'Pet-friendly'], pi: 94 },
  { id: 'r2', name: 'Jordan Reed', initials: 'JR', color: '#FFB366', age: 24, job: 'Software Engineer', budget: '$1,600', moveIn: 'Jun 1', area: 'Bushwick', group: 'Bushwick Buddies', groupSize: 4, tags: ['Social', 'Verified'], pi: 88 },
  { id: 'r3', name: 'Camila Reyes', initials: 'CR', color: C.success, age: 29, job: 'Pediatric Nurse', budget: '$2,000', moveIn: 'May 15', area: 'Park Slope', tags: ['Quiet', 'Verified', 'Non-smoker'], pi: 86 },
  { id: 'r4', name: 'Tyler Brooks', initials: 'TB', color: '#E85A5A', age: 26, job: 'Marketing Manager', budget: '$1,750', moveIn: 'Jun 15', area: 'Clinton Hill', group: 'Astoria Home Hunters', groupSize: 3, tags: ['Social', 'Verified'], pi: 82 },
  { id: 'r5', name: 'Priya Singh', initials: 'PS', color: C.purple, age: 31, job: 'Data Scientist', budget: '$2,100', moveIn: 'May 1', area: 'Fort Greene', tags: ['Verified', 'Pet-friendly', 'Remote'], pi: 90 },
  { id: 'r6', name: 'Marcus Johnson', initials: 'MJ', color: '#6C9AD1', age: 28, job: 'Architect', budget: '$1,900', moveIn: 'Jul 1', area: 'Bed-Stuy', group: 'Crown Heights Crew', groupSize: 4, tags: ['Quiet', 'Verified'], pi: 84 },
];

const FILTERS = ['All', 'Solo', 'In a Group', 'Verified', 'Pet-friendly', 'Williamsburg', 'Park Slope'];

export default function WebCompanyBrowseRentersScreen() {
  const [query, setQuery] = React.useState('');
  const [filter, setFilter] = React.useState('All');

  const filtered = RENTERS.filter((r) => {
    const matchesQ = !query || (r.name + r.area + r.job).toLowerCase().includes(query.toLowerCase());
    const matchesF =
      filter === 'All' ||
      (filter === 'Solo' && !r.group) ||
      (filter === 'In a Group' && !!r.group) ||
      (filter === 'Verified' && r.tags.includes('Verified')) ||
      (filter === 'Pet-friendly' && r.tags.includes('Pet-friendly')) ||
      r.area === filter;
    return matchesQ && matchesF;
  });

  return (
    <CompanyShell activeKey="WebCompanyBrowseRenters">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View>
          <H1>Browse Renters</H1>
          <Sub style={{ marginTop: 8 }}>Find quality renters and groups looking for properties like yours</Sub>
        </View>
        <Btn label="Save Search" variant="outline" icon="🔖" onPress={() => notify('Saved this search')} />
      </View>

      <Card style={{ marginBottom: 20, padding: 16 }}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 12 }}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search by name, neighborhood, or profession…"
            style={{ flex: 1, height: 40, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: C.line, fontSize: 14, color: C.ink }}
          />
          <Btn label="🔮 Pi Suggest" onPress={() => notify('Pi will suggest 5 best-fit renters')} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {FILTERS.map((f) => {
            const isActive = filter === f;
            return (
              <Pressable key={f} onPress={() => setFilter(f)} style={{
                paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999,
                backgroundColor: isActive ? C.ink : C.bg2, borderWidth: 1, borderColor: isActive ? C.ink : C.line,
              }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: isActive ? '#fff' : C.ink2 }}>{f}</Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        {filtered.map((r) => (
          <Card key={r.id} style={{ width: 'calc(50% - 8px)' as any, minWidth: 320 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', gap: 12, flex: 1 }}>
                <Avatar initials={r.initials} color={r.color} size={48} />
                <View style={{ flex: 1 }}>
                  <H4>{r.name}, {r.age}</H4>
                  <Small>{r.job}</Small>
                  {r.group ? <Small style={{ marginTop: 2 }}>👥 {r.group} ({r.groupSize})</Small> : <Small style={{ marginTop: 2 }}>Solo renter</Small>}
                </View>
              </View>
              <Badge variant="success">Pi {r.pi}%</Badge>
            </View>

            <View style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
              <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
                <Small>Budget</Small>
                <Text style={{ fontSize: 14, fontWeight: '800', color: C.primary, marginTop: 2 }}>{r.budget}<Text style={{ fontSize: 11, color: C.ink3, fontWeight: '500' }}>/mo</Text></Text>
              </View>
              <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
                <Small>Move-in</Small>
                <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, marginTop: 2 }}>{r.moveIn}</Text>
              </View>
              <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
                <Small>Area</Small>
                <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, marginTop: 2 }}>{r.area}</Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
              {r.tags.map((t) => <Chip key={t} label={t} />)}
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn label="Shortlist" size="sm" onPress={() => notify(`${r.name} added to shortlist`)} />
              <Btn label="View Profile" size="sm" variant="outline" onPress={() => notify(`Open ${r.name}'s profile`)} />
              <Btn label="Message" size="sm" variant="ghost" onPress={() => notify(`Message ${r.name}`)} />
            </View>
          </Card>
        ))}
      </View>

      {filtered.length === 0 ? (
        <Card style={{ alignItems: 'center', padding: 48 }}>
          <Text style={{ fontSize: 38, marginBottom: 12 }}>🔎</Text>
          <H4>No renters match your filters</H4>
          <Sub style={{ marginTop: 6 }}>Try widening the filters or ask Pi for suggestions.</Sub>
        </Card>
      ) : null}
    </CompanyShell>
  );
}
