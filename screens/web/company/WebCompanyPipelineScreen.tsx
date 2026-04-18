import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { CompanyShell, Card, H1, H3, H4, Sub, Small, Badge, C } from './_shell';

type Card = {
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
};

const URGENT: Card[] = [
  { title: 'Unit 4B, 245 Madison', loc: 'Park Slope', emoji: '🏢', loss: '$2,100/month', vacant: '47 days', assigned: 'Jessica Kim' },
  { title: 'Unit 3F, 128 Franklin', loc: 'Williamsburg', emoji: '🏠', loss: '$1,750/month', vacant: '32 days', assigned: 'David Martinez' },
];
const ACTIVE: Card[] = [
  { title: 'Unit 2C, 567 Clinton', loc: 'Clinton Hill', emoji: '🏙️', price: '$1,900/month', interested: '3 groups', tours: '2 scheduled', agent: 'Sarah Chen' },
  { title: 'Unit 1A, 890 Prospect', loc: 'Prospect Heights', emoji: '🌳', price: '$1,600/month', interested: '2 groups', tours: '1 scheduled', agent: 'Marcus Brown' },
  { title: 'Unit 5D, 412 Atlantic', loc: 'Fort Greene', emoji: '🎨', price: '$2,050/month', interested: '1 group', tours: 'Tour tomorrow', agent: 'Jessica Kim' },
  { title: 'Unit 2B, 234 Myrtle', loc: 'Williamsburg', emoji: '🏘️', price: '$2,200/month', interested: '4 groups', tours: '3 scheduled', agent: 'David Martinez' },
];
const FILLED: Card[] = [
  { title: 'Unit 1B, 678 Emerson', loc: 'Bay Ridge', emoji: '✨', price: '$1,700/month', tenant: 'Bay Ridge Bunch', leaseStart: 'Apr 15' },
  { title: 'Unit 3D, 901 Lafayette', loc: 'Bed-Stuy', emoji: '✨', price: '$1,850/month', tenant: 'Crown Heights Crew', leaseStart: 'Apr 8' },
  { title: 'Unit 4A, 345 Kent', loc: 'Greenpoint', emoji: '✨', price: '$2,100/month', tenant: 'Downtown Developers', leaseStart: 'Apr 1' },
];

function SummaryItem({ icon, bg, label, value, border }: { icon: string; bg: string; label: string; value: string; border?: boolean }) {
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 24, borderRightWidth: border ? 1 : 0, borderRightColor: C.line }}>
      <View style={{ width: 48, height: 48, borderRadius: 12, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 24 }}>{icon}</Text>
      </View>
      <View>
        <Small>{label}</Small>
        <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink, marginTop: 2 }}>{value}</Text>
      </View>
    </View>
  );
}

function KCard({ card, accent }: { card: Card; accent: string }) {
  return (
    <View style={{ backgroundColor: C.bg, borderRadius: 12, padding: 14, marginBottom: 12, borderLeftWidth: 3, borderLeftColor: accent }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
        <View style={{ flex: 1 }}>
          <H4 style={card.tenant ? { color: C.success } : null}>{card.title}</H4>
          <Small>{card.loc}</Small>
        </View>
        <Text style={{ fontSize: 20 }}>{card.emoji}</Text>
      </View>

      {card.loss ? (
        <View style={{ padding: 8, backgroundColor: C.bg, borderRadius: 8, marginBottom: 12, borderWidth: 1, borderColor: C.lineLight }}>
          <Small>Monthly Loss</Small>
          <Text style={{ fontSize: 16, fontWeight: '800', color: C.danger, marginTop: 2 }}>{card.loss}</Text>
        </View>
      ) : null}

      {card.price ? (
        <Text style={{ color: C.primary, fontWeight: '700', fontSize: 14, marginBottom: 8 }}>{card.price}</Text>
      ) : null}

      {(card.vacant || card.interested) ? (
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          <View style={{ flex: 1 }}>
            <Small>{card.vacant ? 'Vacant' : 'Interested'}</Small>
            <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink, marginTop: 2 }}>{card.vacant || card.interested}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Small>{card.assigned ? 'Assigned' : 'Tours'}</Small>
            <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink, marginTop: 2 }}>{card.assigned || card.tours}</Text>
          </View>
        </View>
      ) : null}

      {card.tenant ? (
        <View style={{ padding: 8, backgroundColor: C.bg, borderRadius: 8, marginBottom: 8, borderWidth: 1, borderColor: C.lineLight }}>
          <Small>Tenant Group</Small>
          <Text style={{ fontSize: 12, fontWeight: '700', color: C.success, marginTop: 2 }}>{card.tenant}</Text>
        </View>
      ) : null}

      {card.agent ? <Small>Agent: {card.agent}</Small> : null}
      {card.leaseStart ? <Small>Lease started: {card.leaseStart}</Small> : null}
      {card.loss ? <View style={{ marginTop: 8 }}><Badge variant="primary">Priority</Badge></View> : null}
    </View>
  );
}

function Column({ title, color, bg, count, cards }: { title: string; color: string; bg: string; count: number; cards: Card[] }) {
  return (
    <View style={{ flex: 1, backgroundColor: bg, borderRadius: 12, padding: 14, borderTopWidth: 3, borderTopColor: color }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <Text style={{ fontWeight: '700', color }}>{title}</Text>
        <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: color }}>
          <Text style={{ fontSize: 11, fontWeight: '700', color: '#fff' }}>{count}</Text>
        </View>
      </View>
      {cards.map((c) => <KCard key={c.title} card={c} accent={color} />)}
    </View>
  );
}

export default function WebCompanyPipelineScreen() {
  return (
    <CompanyShell activeKey="WebCompanyPipeline">
      <View style={{ marginBottom: 32 }}>
        <H1>Fill Pipeline</H1>
        <Sub style={{ marginTop: 8 }}>AI-powered vacancy tracker</Sub>
      </View>

      <Card style={{ marginBottom: 32 }}>
        <View style={{ flexDirection: 'row' }}>
          <SummaryItem icon="⚠️" bg={C.dangerLight} label="Urgent" value="2" border />
          <SummaryItem icon="📊" bg={C.infoLight} label="Active" value="4" border />
          <SummaryItem icon="✅" bg={C.successLight} label="Filled" value="38" />
        </View>
      </Card>

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', gap: 16, minWidth: 900 }}>
          <Column title="⚠️ Urgent" color={C.danger} bg="#FFF5F5" count={URGENT.length} cards={URGENT} />
          <Column title="📊 Active" color={C.info} bg="#F0F4FF" count={ACTIVE.length} cards={ACTIVE} />
          <Column title="✅ Filled" color={C.success} bg="#F0FFF4" count={FILLED.length} cards={FILLED} />
        </View>
      </ScrollView>
    </CompanyShell>
  );
}
