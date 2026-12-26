import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { notify, confirmAction } from '../_actions';
import { CompanyShell, Card, Btn, Badge, H1, H3, H4, Sub, Small, Avatar, Chip, C } from './_shell';

import { palette } from '../../../constants/tokens';
type Invite = {
  id: string;
  group: string;
  size: number;
  budget: string;
  moveIn: string;
  area: string;
  unit: string;
  unitLoc: string;
  pi: number;
  reasoning: string[];
  members: { initials: string; color: string }[];
};

const INVITES: Invite[] = [
  {
    id: 'g1',
    group: 'The Brownstone Crew',
    size: 3,
    budget: '$2,100/mo',
    moveIn: 'May 1',
    area: 'Park Slope',
    unit: 'Unit 4B, 245 Madison',
    unitLoc: 'Park Slope · 2BR/1BA · $2,100',
    pi: 94,
    reasoning: [
      'Group budget aligns with listing price ($2,100)',
      'All 3 verified · stable employment',
      'Move-in date matches your vacancy window',
      'Highly compatible lifestyle: quiet, pet-friendly',
    ],
    members: [
      { initials: 'MP', color: C.info },
      { initials: 'JR', color: '#FFB366' },
      { initials: 'CR', color: C.success },
    ],
  },
  {
    id: 'g2',
    group: 'Bushwick Buddies',
    size: 4,
    budget: '$1,750/mo',
    moveIn: 'Jun 1',
    area: 'Williamsburg',
    unit: 'Unit 3F, 128 Franklin',
    unitLoc: 'Williamsburg · 3BR/1BA · $1,750',
    pi: 88,
    reasoning: [
      '4-person group fits 3BR + living-room split',
      'Average income 5.2× rent',
      'Move-in matches your June availability',
    ],
    members: [
      { initials: 'TB', color: palette.coral },
      { initials: 'PS', color: C.amber },
      { initials: 'MJ', color: '#6C9AD1' },
      { initials: 'AL', color: '#6C9AD1' },
    ],
  },
  {
    id: 'g3',
    group: 'Astoria Home Hunters',
    size: 3,
    budget: '$1,900/mo',
    moveIn: 'May 15',
    area: 'Clinton Hill',
    unit: 'Unit 2C, 567 Clinton',
    unitLoc: 'Clinton Hill · 2BR/1BA · $1,900',
    pi: 82,
    reasoning: [
      'Renter group already toured 1 of your listings',
      'Strong references from previous landlord',
      'Lifestyle match: quiet, working professionals',
    ],
    members: [
      { initials: 'JK', color: '#FFB366' },
      { initials: 'DM', color: C.info },
      { initials: 'SC', color: C.success },
    ],
  },
];

export default function WebCompanyGroupsScreen() {
  const [tab, setTab] = React.useState<'invites' | 'matched'>('invites');
  const accept = (g: string) => notify(`Accepted ${g} — chat opened`);
  const decline = async (g: string) => { if (await confirmAction(`Decline invitation from ${g}?`)) notify('Invitation declined'); };

  return (
    <CompanyShell activeKey="WebCompanyGroups">
      <View style={{ marginBottom: 24 }}>
        <H1>My Groups</H1>
        <Sub style={{ marginTop: 8 }}>Renter groups invited you to consider their application</Sub>
      </View>

      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 20 }}>
        {([
          { k: 'invites', l: `Pending Invitations (${INVITES.length})` },
          { k: 'matched', l: 'Active Matches (4)' },
        ] as const).map((t) => {
          const isActive = tab === t.k;
          return (
            <Pressable key={t.k} onPress={() => setTab(t.k)} style={{
              paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10,
              backgroundColor: isActive ? C.ink : C.bg, borderWidth: 1, borderColor: isActive ? C.ink : C.line,
            }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: isActive ? '#fff' : C.ink2 }}>{t.l}</Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'invites' ? (
        <View style={{ gap: 16 }}>
          {INVITES.map((inv) => (
            <Card key={inv.id} style={{ padding: 0, overflow: 'hidden' }}>
              <View style={{ padding: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: C.bg2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.amberTint, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 20 }}>👥</Text>
                  </View>
                  <View>
                    <H3>{inv.group}</H3>
                    <Small>{inv.size} renters · interested in {inv.unit}</Small>
                  </View>
                </View>
                <Badge variant="success">Pi Match {inv.pi}%</Badge>
              </View>

              <View style={{ padding: 20, flexDirection: 'row', gap: 24 }}>
                <View style={{ flex: 1 }}>
                  <H4 style={{ marginBottom: 10 }}>Group Details</H4>
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                    {inv.members.map((m, i) => <Avatar key={i} initials={m.initials} color={m.color} size={32} />)}
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
                    {[
                      { l: 'Combined Budget', v: inv.budget, c: C.primary },
                      { l: 'Move-in', v: inv.moveIn },
                      { l: 'Area', v: inv.area },
                    ].map((f) => (
                      <View key={f.l} style={{ minWidth: 100 }}>
                        <Small>{f.l}</Small>
                        <Text style={{ fontSize: 14, fontWeight: '700', color: f.c || C.ink, marginTop: 2 }}>{f.v}</Text>
                      </View>
                    ))}
                  </View>
                </View>

                <View style={{ flex: 1.4, padding: 16, borderRadius: 12, backgroundColor: C.amberTint, borderWidth: 1, borderColor: '#E0CCFF' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <Text style={{ fontSize: 16 }}>🔮</Text>
                    <H4 style={{ color: C.amberText }}>Why Pi recommends this match</H4>
                  </View>
                  <View style={{ gap: 6 }}>
                    {inv.reasoning.map((r, i) => (
                      <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
                        <Text style={{ color: C.amberText, fontWeight: '700' }}>✓</Text>
                        <Text style={{ flex: 1, fontSize: 12, color: C.ink2, lineHeight: 18 }}>{r}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              </View>

              <View style={{ paddingHorizontal: 20, paddingBottom: 20 }}>
                <View style={{ padding: 12, backgroundColor: C.bg2, borderRadius: 10, marginBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Text style={{ fontSize: 18 }}>🏠</Text>
                  <View style={{ flex: 1 }}>
                    <H4>Targeted listing: {inv.unit}</H4>
                    <Small>{inv.unitLoc}</Small>
                  </View>
                  <Chip label="View listing" icon="↗" />
                </View>
                <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
                  <Btn label="Decline" variant="ghost" onPress={() => decline(inv.group)} />
                  <Btn label="Message Group" variant="outline" onPress={() => notify(`Message ${inv.group}`)} />
                  <Btn label="Accept & Schedule Tour" onPress={() => accept(inv.group)} />
                </View>
              </View>
            </Card>
          ))}
        </View>
      ) : (
        <Card style={{ alignItems: 'center', padding: 48 }}>
          <Text style={{ fontSize: 36, marginBottom: 8 }}>🤝</Text>
          <H3>4 active matches</H3>
          <Sub style={{ marginTop: 6, textAlign: 'center' }}>You have 4 ongoing conversations with matched groups. Open Messages to continue.</Sub>
        </Card>
      )}
    </CompanyShell>
  );
}
