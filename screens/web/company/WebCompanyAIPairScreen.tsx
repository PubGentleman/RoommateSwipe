import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { notify } from '../_actions';
import { CompanyShell, Card, Btn, Badge, H1, H3, H4, Sub, Small, Avatar, Chip, C } from './_shell';

import { palette } from '../../../constants/tokens';
const LISTING = {
  unit: 'Unit 4B, 245 Madison',
  loc: 'Park Slope · 2BR / 1BA',
  emoji: '🏢',
  price: '$2,100/mo',
  vacant: '47 days',
  agent: 'Jessica Kim',
};

type Candidate = { id: string; group: string; size: number; budget: string; moveIn: string; pi: number; reasons: string[]; members: { initials: string; color: string }[] };

const CANDIDATES: Candidate[] = [
  {
    id: 'c1',
    group: 'The Brownstone Crew',
    size: 3,
    budget: '$2,100',
    moveIn: 'May 1',
    pi: 94,
    reasons: ['Budget = listing price', '3/3 verified', 'Move-in within 14 days'],
    members: [{ initials: 'MP', color: C.info }, { initials: 'JR', color: '#FFB366' }, { initials: 'CR', color: C.success }],
  },
  {
    id: 'c2',
    group: 'Bushwick Buddies',
    size: 4,
    budget: '$2,000',
    moveIn: 'May 15',
    pi: 88,
    reasons: ['Group income 5.2× rent', 'Strong references', 'Lifestyle match: quiet'],
    members: [{ initials: 'TB', color: palette.coral }, { initials: 'PS', color: C.amber }, { initials: 'MJ', color: '#6C9AD1' }, { initials: 'AL', color: '#6C9AD1' }],
  },
  {
    id: 'c3',
    group: 'Astoria Home Hunters',
    size: 3,
    budget: '$1,950',
    moveIn: 'Jun 1',
    pi: 82,
    reasons: ['Budget within 7%', 'Pet-friendly aligned', 'Already inquired'],
    members: [{ initials: 'JK', color: '#FFB366' }, { initials: 'DM', color: C.info }, { initials: 'SC', color: C.success }],
  },
];

const PI_PICK = CANDIDATES[0];

export default function WebCompanyAIPairScreen() {
  const nav = useNavigation<any>();
  const askPi = () => notify('Pi is reanalyzing matches…');

  return (
    <CompanyShell activeKey="WebCompanyAIPair">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable onPress={() => nav.navigate('WebCompanyPipeline' as any)} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line }}>
            <Text style={{ fontSize: 18 }}>←</Text>
          </Pressable>
          <View>
            <H1>AI Pair</H1>
            <Sub style={{ marginTop: 4 }}>Pi recommends the best renter group for your listing</Sub>
          </View>
        </View>
        <Btn label="🔮 Ask Pi Again" onPress={askPi} />
      </View>

      {/* Listing context */}
      <Card style={{ marginBottom: 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <View style={{ width: 64, height: 64, borderRadius: 12, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 32 }}>{LISTING.emoji}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <H3>{LISTING.unit}</H3>
            <Small>{LISTING.loc} · Agent: {LISTING.agent}</Small>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ fontSize: 22, fontWeight: '800', color: C.primary }}>{LISTING.price}</Text>
            <Badge variant="warning">Vacant {LISTING.vacant}</Badge>
          </View>
        </View>
      </Card>

      {/* Pi's top recommendation */}
      <Card style={{ marginBottom: 24, borderColor: C.amber, borderWidth: 2 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={{ fontSize: 22 }}>🔮</Text>
            <View>
              <H3>Pi's Top Recommendation</H3>
              <Small>Based on lifestyle, budget, and timeline alignment</Small>
            </View>
          </View>
          <Badge variant="success">Pi {PI_PICK.pi}% match</Badge>
        </View>

        <View style={{ flexDirection: 'row', gap: 24 }}>
          <View style={{ flex: 1 }}>
            <H4 style={{ marginBottom: 10 }}>{PI_PICK.group}</H4>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
              {PI_PICK.members.map((m, i) => <Avatar key={i} initials={m.initials} color={m.color} size={36} />)}
            </View>
            <View style={{ flexDirection: 'row', gap: 12, marginBottom: 14 }}>
              <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
                <Small>Group Budget</Small>
                <Text style={{ fontSize: 14, fontWeight: '800', color: C.primary, marginTop: 2 }}>{PI_PICK.budget}/mo</Text>
              </View>
              <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
                <Small>Move-in</Small>
                <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, marginTop: 2 }}>{PI_PICK.moveIn}</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn label="Send Match Invite" onPress={() => notify(`Match invitation sent to ${PI_PICK.group}`)} />
              <Btn label="View Group" variant="outline" onPress={() => notify(`Open ${PI_PICK.group} profile`)} />
            </View>
          </View>

          <View style={{ flex: 1, padding: 16, backgroundColor: C.amberTint, borderRadius: 12, borderWidth: 1, borderColor: '#E0CCFF' }}>
            <H4 style={{ color: C.amberText, marginBottom: 10 }}>Why this match wins</H4>
            <View style={{ gap: 8 }}>
              {PI_PICK.reasons.map((r, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
                  <Text style={{ color: C.amberText, fontWeight: '700' }}>✓</Text>
                  <Text style={{ flex: 1, fontSize: 13, color: C.ink2, lineHeight: 19 }}>{r}</Text>
                </View>
              ))}
            </View>
            <View style={{ marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: '#E0CCFF', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontSize: 16 }}>⚡</Text>
              <Small>Estimated time-to-fill: <Text style={{ color: C.amberText, fontWeight: '700' }}>4–7 days</Text></Small>
            </View>
          </View>
        </View>
      </Card>

      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <H3>Other Shortlisted Renters</H3>
          <Small>{CANDIDATES.length - 1} more candidates</Small>
        </View>
        {CANDIDATES.slice(1).map((c) => (
          <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderTopWidth: 1, borderTopColor: C.lineLight }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {c.members.map((m, i) => <Avatar key={i} initials={m.initials} color={m.color} size={28} />)}
            </View>
            <View style={{ flex: 1 }}>
              <H4>{c.group}</H4>
              <Small>{c.size} renters · {c.budget}/mo · move-in {c.moveIn}</Small>
              <View style={{ flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                {c.reasons.slice(0, 2).map((r) => <Chip key={r} label={r} icon="✓" />)}
              </View>
            </View>
            <Badge variant="success">Pi {c.pi}%</Badge>
            <Btn label="Invite" size="sm" variant="outline" onPress={() => notify(`Invitation sent to ${c.group}`)} />
          </View>
        ))}
      </Card>
    </CompanyShell>
  );
}
