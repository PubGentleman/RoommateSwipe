import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { notify } from '../_actions';
import { CompanyShell, Card, Btn, Badge, H1, H3, H4, Sub, Small, C } from './_shell';

type Card = {
  id: string;
  title: string;
  loc: string;
  emoji: string;
  loss?: string;
  price?: string;
  vacant?: string;
  assigned?: string;
  interested?: string;
  tours?: string;
  agent?: string;
  tenant?: string;
  leaseStart?: string;
  pi?: number;
};

const URGENT: Card[] = [
  { id: 'u1', title: 'Unit 4B, 245 Madison', loc: 'Park Slope', emoji: '🏢', loss: '$2,100/month', vacant: '47 days', assigned: 'Jessica Kim', pi: 92 },
  { id: 'u2', title: 'Unit 3F, 128 Franklin', loc: 'Williamsburg', emoji: '🏠', loss: '$1,750/month', vacant: '32 days', assigned: 'David Martinez', pi: 88 },
];
const ACTIVE: Card[] = [
  { id: 'a1', title: 'Unit 2C, 567 Clinton', loc: 'Clinton Hill', emoji: '🏙️', price: '$1,900/month', interested: '3 groups', tours: '2 scheduled', agent: 'Sarah Chen', pi: 84 },
  { id: 'a2', title: 'Unit 1A, 890 Prospect', loc: 'Prospect Heights', emoji: '🌳', price: '$1,600/month', interested: '2 groups', tours: '1 scheduled', agent: 'Marcus Brown', pi: 79 },
  { id: 'a3', title: 'Unit 5D, 412 Atlantic', loc: 'Fort Greene', emoji: '🎨', price: '$2,050/month', interested: '1 group', tours: 'Tour tomorrow', agent: 'Jessica Kim', pi: 86 },
  { id: 'a4', title: 'Unit 2B, 234 Myrtle', loc: 'Williamsburg', emoji: '🏘️', price: '$2,200/month', interested: '4 groups', tours: '3 scheduled', agent: 'David Martinez', pi: 91 },
];
const FILLED: Card[] = [
  { id: 'f1', title: 'Unit 1B, 678 Emerson', loc: 'Bay Ridge', emoji: '✨', price: '$1,700/month', tenant: 'Bay Ridge Bunch', leaseStart: 'Apr 15' },
  { id: 'f2', title: 'Unit 3D, 901 Lafayette', loc: 'Bed-Stuy', emoji: '✨', price: '$1,850/month', tenant: 'Crown Heights Crew', leaseStart: 'Apr 8' },
  { id: 'f3', title: 'Unit 4A, 345 Kent', loc: 'Greenpoint', emoji: '✨', price: '$2,100/month', tenant: 'Downtown Developers', leaseStart: 'Apr 1' },
];

function SummaryItem({ icon, bg, label, value, border, color }: { icon: string; bg: string; label: string; value: string; border?: boolean; color?: string }) {
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 24, borderRightWidth: border ? 1 : 0, borderRightColor: C.line }}>
      <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 22 }}>{icon}</Text>
      </View>
      <View>
        <Small>{label}</Small>
        <Text style={{ fontSize: 22, fontWeight: '800', color: color || C.ink, marginTop: 2 }}>{value}</Text>
      </View>
    </View>
  );
}

function PipelineCard({ card, accent, onAIPair }: { card: Card; accent: string; onAIPair: () => void }) {
  return (
    <View style={{ backgroundColor: C.bg, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: C.line, borderLeftWidth: 4, borderLeftColor: accent, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
        <View style={{ flex: 1, flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
          <Text style={{ fontSize: 22 }}>{card.emoji}</Text>
          <View style={{ flex: 1 }}>
            <H4 style={card.tenant ? { color: C.success } : null}>{card.title}</H4>
            <Small>{card.loc}</Small>
          </View>
        </View>
        {card.pi ? <Badge variant="success">Pi {card.pi}%</Badge> : null}
        {card.tenant ? <Badge variant="success">Filled</Badge> : null}
      </View>

      {card.loss ? (
        <View style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.dangerLight, borderRadius: 8 }}>
            <Small>Monthly Loss</Small>
            <Text style={{ fontSize: 16, fontWeight: '800', color: C.danger, marginTop: 2 }}>{card.loss}</Text>
          </View>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
            <Small>Vacant</Small>
            <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 2 }}>{card.vacant}</Text>
          </View>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
            <Small>Assigned</Small>
            <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, marginTop: 4 }}>{card.assigned}</Text>
          </View>
        </View>
      ) : null}

      {card.price && card.interested ? (
        <View style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
            <Small>Price</Small>
            <Text style={{ fontSize: 14, fontWeight: '800', color: C.primary, marginTop: 2 }}>{card.price}</Text>
          </View>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
            <Small>Interested</Small>
            <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, marginTop: 4 }}>{card.interested}</Text>
          </View>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
            <Small>Tours</Small>
            <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, marginTop: 4 }}>{card.tours}</Text>
          </View>
        </View>
      ) : null}

      {card.tenant ? (
        <View style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.successLight, borderRadius: 8 }}>
            <Small>Tenant Group</Small>
            <Text style={{ fontSize: 13, fontWeight: '700', color: C.successDark, marginTop: 2 }}>{card.tenant}</Text>
          </View>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
            <Small>Lease Started</Small>
            <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink, marginTop: 2 }}>{card.leaseStart}</Text>
          </View>
          <View style={{ flex: 1, padding: 10, backgroundColor: C.bg2, borderRadius: 8 }}>
            <Small>Price</Small>
            <Text style={{ fontSize: 13, fontWeight: '700', color: C.primary, marginTop: 2 }}>{card.price}</Text>
          </View>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {card.tenant ? (
          <Btn label="View Lease" variant="outline" size="sm" onPress={() => notify(`Open lease for ${card.title}`)} />
        ) : (
          <>
            <Btn label="🔮 Ask Pi for Matches" size="sm" onPress={onAIPair} />
            <Btn label="View" variant="outline" size="sm" onPress={() => notify(`Open ${card.title}`)} />
            <Btn label="Reassign" variant="ghost" size="sm" onPress={() => notify(`Reassign ${card.title}`)} />
          </>
        )}
      </View>
    </View>
  );
}

function Section({ title, accent, count, hint, children }: { title: string; accent: string; count: number; hint: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 24 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 4, height: 22, backgroundColor: accent, borderRadius: 2 }} />
          <H3>{title}</H3>
          <View style={{ paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999, backgroundColor: accent }}>
            <Text style={{ fontSize: 11, fontWeight: '800', color: '#fff' }}>{count}</Text>
          </View>
        </View>
        <Small>{hint}</Small>
      </View>
      {children}
    </View>
  );
}

export default function WebCompanyPipelineScreen() {
  const nav = useNavigation<any>();
  const goAI = () => nav.navigate('WebCompanyAIPair' as any);

  return (
    <CompanyShell activeKey="WebCompanyPipeline">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View>
          <H1>Fill Pipeline</H1>
          <Sub style={{ marginTop: 8 }}>AI-powered vacancy tracker · Pi suggests next-best actions</Sub>
        </View>
        <Btn label="🔮 Ask Pi to Pair All" onPress={goAI} />
      </View>

      <Card style={{ marginBottom: 24, padding: 16 }}>
        <View style={{ flexDirection: 'row' }}>
          <SummaryItem icon="⚠️" bg={C.dangerLight} label="Urgent" value="2" border color={C.danger} />
          <SummaryItem icon="📊" bg={C.infoLight} label="Active" value="4" border color={C.info} />
          <SummaryItem icon="✅" bg={C.successLight} label="Filled (YTD)" value="38" color={C.successDark} />
        </View>
      </Card>

      <Section title="⚠️ Urgent · 30+ days vacant" accent={C.danger} count={URGENT.length} hint="Losing revenue every day">
        {URGENT.map((c) => <PipelineCard key={c.id} card={c} accent={C.danger} onAIPair={goAI} />)}
      </Section>

      <Section title="📊 Active · accepting inquiries" accent={C.info} count={ACTIVE.length} hint="Touring scheduled">
        {ACTIVE.map((c) => <PipelineCard key={c.id} card={c} accent={C.info} onAIPair={goAI} />)}
      </Section>

      <Section title="✅ Filled · this month" accent={C.success} count={FILLED.length} hint="Recently leased">
        {FILLED.map((c) => <PipelineCard key={c.id} card={c} accent={C.success} onAIPair={goAI} />)}
      </Section>
    </CompanyShell>
  );
}
