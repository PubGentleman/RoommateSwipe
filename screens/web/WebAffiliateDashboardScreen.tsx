import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Badge, Button, Avatar, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const REFERRALS = [
  { id: '1', name: 'Sarah C.', initials: 'SC', plan: 'Plus', joined: 'Apr 14', earned: '$18.00', status: 'paid' as const },
  { id: '2', name: 'Marcus J.', initials: 'MJ', plan: 'Elite', joined: 'Apr 12', earned: '$36.00', status: 'paid' as const },
  { id: '3', name: 'Priya K.', initials: 'PK', plan: 'Plus', joined: 'Apr 8', earned: '$18.00', status: 'pending' as const },
  { id: '4', name: 'Tom W.', initials: 'TW', plan: 'Free', joined: 'Apr 5', earned: '—', status: 'free' as const },
  { id: '5', name: 'Marina S.', initials: 'MS', plan: 'Plus', joined: 'Apr 1', earned: '$18.00', status: 'paid' as const },
];

const PAYOUTS = [
  { id: 'p1', date: 'Apr 1, 2026', amt: '$216.00', method: 'Stripe ••••4242', status: 'paid' },
  { id: 'p2', date: 'Mar 1, 2026', amt: '$144.00', method: 'Stripe ••••4242', status: 'paid' },
  { id: 'p3', date: 'Feb 1, 2026', amt: '$72.00', method: 'Stripe ••••4242', status: 'paid' },
];

export default function WebAffiliateDashboardScreen() {
  const navigation = useNavigation<any>();
  const code = 'JANE-RHOME';
  const link = `https://rhomeapp.io/?ref=${code}`;

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 1100, alignSelf: 'center', width: '100%' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 18 }}>
          <View>
            <H2>Affiliate dashboard</H2>
            <Sub style={{ marginTop: 6 }}>Track referrals, earnings, and payouts</Sub>
          </View>
          <Badge variant="warning">Pro tier · 20% commission</Badge>
        </View>

        {/* KPIs */}
        <View style={s.kpiRow}>
          <Kpi label="Total earned" value="$432.00" sub="Lifetime" tone={C.success} />
          <Kpi label="This month" value="$108.00" sub="6 referrals" />
          <Kpi label="Pending payout" value="$54.00" sub="Pays Apr 30" tone={C.warning} />
          <Kpi label="Conversion rate" value="14.2%" sub="Last 30 days" />
        </View>

        {/* Referral link */}
        <Card style={{ marginTop: 18 }}>
          <H3>Your referral link</H3>
          <Sub style={{ marginTop: 4, marginBottom: 12 }}>Share anywhere — every paid signup pays you 20%.</Sub>
          <View style={s.linkBox}>
            <Text style={{ flex: 1, color: C.ink, fontFamily: Platform.OS === 'web' ? 'monospace' : undefined, fontSize: 13 }}>{link}</Text>
            <Button label="Copy" size="sm" onPress={() => notify('Link copied')} />
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <Button label="Share on X" variant="outline" size="sm" onPress={() => notify('Share opened')} />
            <Button label="Share on Instagram" variant="outline" size="sm" onPress={() => notify('Share opened')} />
            <Button label="Email link" variant="outline" size="sm" onPress={() => notify('Email opened')} />
          </View>
        </Card>

        {/* Referrals */}
        <Card style={{ marginTop: 18 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <H3>Recent referrals</H3>
            <Pressable onPress={() => notify('Filters')}><Sub style={{ color: C.primary, fontWeight: '700' }}>All time ▾</Sub></Pressable>
          </View>
          <View style={s.tableHead}>
            <Text style={[s.th, { flex: 2 }]}>User</Text>
            <Text style={s.th}>Plan</Text>
            <Text style={s.th}>Joined</Text>
            <Text style={s.th}>You earned</Text>
            <Text style={s.th}>Status</Text>
          </View>
          {REFERRALS.map((r, i) => (
            <View key={r.id} style={[s.tr, i === REFERRALS.length - 1 && { borderBottomWidth: 0 }]}>
              <View style={[s.td, { flex: 2, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
                <Avatar initials={r.initials} size={32} />
                <Text style={{ fontWeight: '700', color: C.ink }}>{r.name}</Text>
              </View>
              <Text style={s.td}>{r.plan}</Text>
              <Text style={s.td}>{r.joined}</Text>
              <Text style={[s.td, { fontWeight: '700', color: r.status === 'free' ? C.ink3 : C.success }]}>{r.earned}</Text>
              <View style={s.td}>
                {r.status === 'paid' ? <Badge variant="success">Paid</Badge> : r.status === 'pending' ? <Badge variant="warning">Pending</Badge> : <Badge variant="neutral">Free user</Badge>}
              </View>
            </View>
          ))}
        </Card>

        {/* Payouts */}
        <Card style={{ marginTop: 18 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <H3>Payout history</H3>
            <Button label="Update payout method" variant="outline" size="sm" onPress={() => notify('Payout method')} />
          </View>
          <View style={s.tableHead}>
            <Text style={s.th}>Date</Text>
            <Text style={s.th}>Amount</Text>
            <Text style={[s.th, { flex: 2 }]}>Method</Text>
            <Text style={s.th}>Status</Text>
          </View>
          {PAYOUTS.map((p, i) => (
            <View key={p.id} style={[s.tr, i === PAYOUTS.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={s.td}>{p.date}</Text>
              <Text style={[s.td, { fontWeight: '700', color: C.ink }]}>{p.amt}</Text>
              <Text style={[s.td, { flex: 2 }]}>{p.method}</Text>
              <View style={s.td}><Badge variant="success">Paid</Badge></View>
            </View>
          ))}
        </Card>
      </ScrollView>
    </WebPage>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: string }) {
  return (
    <View style={s.kpi}>
      <Sub style={{ fontSize: 12, fontWeight: '700', color: C.ink3, textTransform: 'uppercase', letterSpacing: 0.4 }}>{label}</Sub>
      <Text style={{ fontSize: 26, fontWeight: '800', color: tone ?? C.ink, marginTop: 6 }}>{value}</Text>
      <Sub style={{ fontSize: 12, marginTop: 2 }}>{sub}</Sub>
    </View>
  );
}

const s = StyleSheet.create({
  kpiRow: { flexDirection: 'row', gap: 14, flexWrap: 'wrap' },
  kpi: { flex: 1, minWidth: 200, backgroundColor: C.bg, padding: 18, borderRadius: R.md, borderWidth: 1, borderColor: C.line },
  linkBox: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2 },
  tableHead: { flexDirection: 'row', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  th: { flex: 1, fontSize: 12, fontWeight: '700', color: C.ink3, textTransform: 'uppercase', letterSpacing: 0.4 },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.lineLight },
  td: { flex: 1, fontSize: 14, color: C.ink2 },
});
