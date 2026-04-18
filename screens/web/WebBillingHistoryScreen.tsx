import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { H, R, HostShell, Card } from './host/_shell';
import { WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';

const GREEN = '#3ECF8E';
const BLUE = '#3B82F6';
const PURPLE = '#6C5CE7';
const VIOLET = '#A855F7';
const PENDING = '#D4A500';

type Entry = {
  date: string;
  desc: string;
  amount: string;
  status: 'paid' | 'refunded' | 'pending';
  type?: 'subscription' | 'boost';
  receipt?: boolean;
};

const ENTRIES: Entry[] = [
  { date: 'Apr 1, 2026',  desc: 'Pro Plan — Monthly',          amount: '$49.00', status: 'paid',     type: 'subscription', receipt: true },
  { date: 'Mar 28, 2026', desc: '7-Day Boost — 5th Ave Listing', amount: '$29.00', status: 'paid',     type: 'boost',        receipt: true },
  { date: 'Mar 15, 2026', desc: 'Group Unlock Credit',         amount: '$5.00',  status: 'paid' },
  { date: 'Mar 1, 2026',  desc: 'Pro Plan — Monthly',          amount: '$49.00', status: 'paid',     type: 'subscription', receipt: true },
  { date: 'Feb 12, 2026', desc: 'Refund — Boost Not Delivered', amount: '$15.00', status: 'refunded' },
  { date: 'Feb 1, 2026',  desc: 'Pro Plan — Monthly',          amount: '$49.00', status: 'pending',  type: 'subscription' },
];

export default function WebBillingHistoryScreen() {
  const navigation = useNavigation<any>();
  const { activeMode } = useAuth();
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const isRenter = activeMode !== 'host';

  const body = (
    <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.pageTitle}>Billing History</Text>

        {/* Current Plan */}
        <Section title="CURRENT PLAN">
          <Card style={{ padding: 20 }}>
            <View style={s.planTop}>
              <View>
                <Text style={s.planName}>Pro</Text>
                <Text style={s.planCycle}>$49/month</Text>
                <Text style={s.planNext}>Next billing: May 1, 2026</Text>
              </View>
              <Text style={[s.planIcon, { color: H.primary }]}>💳</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <Pressable
                onPress={() => notify('Manage plan')}
                style={[s.planBtn, { backgroundColor: H.primary, borderColor: H.primary }]}
              >
                <Text style={[s.planBtnText, { color: '#fff' }]}>Manage Plan</Text>
              </Pressable>
              <Pressable
                onPress={() => { try { navigation.navigate('WebPlans' as any); } catch { /* no-op */ } }}
                style={[s.planBtn, { borderColor: 'rgba(59,130,246,0.3)' }]}
              >
                <Text style={[s.planBtnText, { color: BLUE }]}>Compare Plans</Text>
              </Pressable>
            </View>
          </Card>
        </Section>

        {/* Payment History */}
        <Section title="PAYMENT HISTORY">
          {ENTRIES.map((e, i) => (
            <View key={`${e.date}-${i}`} style={s.entryCard}>
              <View style={s.entryTop}>
                <View style={{ flex: 1 }}>
                  <Text style={s.entryDate}>{e.date}</Text>
                  <Text style={s.entryDesc}>{e.desc}</Text>
                </View>
                <Text style={s.entryAmount}>{e.amount}</Text>
              </View>
              <View style={s.entryBottom}>
                <StatusBadge status={e.status} />
                {e.type ? <TypeBadge type={e.type} /> : null}
                {e.receipt ? (
                  <Pressable onPress={() => notify('View receipt')} style={{ marginLeft: 'auto' }}>
                    <Text style={[s.receiptLink, { color: H.primary }]}>View Receipt</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))}
        </Section>
    </View>
  );

  if (isRenter) {
    return <WebPage>{body}</WebPage>;
  }
  return (
    <HostShell activeKey="WebSettings" noPadding>
      {body}
    </HostShell>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 24 }}>
      <Text style={s.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function StatusBadge({ status }: { status: Entry['status'] }) {
  if (status === 'paid') {
    return (
      <View style={[s.statusBadge, { backgroundColor: 'rgba(62,207,142,0.12)' }]}>
        <Text style={{ fontSize: 11, fontWeight: '700', color: GREEN }}>✓ Paid</Text>
      </View>
    );
  }
  if (status === 'refunded') {
    return (
      <View style={[s.statusBadge, { backgroundColor: 'rgba(59,130,246,0.12)' }]}>
        <Text style={{ fontSize: 11, fontWeight: '700', color: BLUE }}>↺ Refunded</Text>
      </View>
    );
  }
  return (
    <View style={[s.statusBadge, { backgroundColor: 'rgba(255,215,0,0.12)' }]}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: PENDING }}>⏱ Pending</Text>
    </View>
  );
}

function TypeBadge({ type }: { type: 'subscription' | 'boost' }) {
  const isBoost = type === 'boost';
  return (
    <View style={[s.typeBadge, { backgroundColor: isBoost ? 'rgba(168,85,247,0.10)' : 'rgba(108,92,231,0.10)' }]}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: isBoost ? VIOLET : PURPLE }}>
        {isBoost ? 'Boost' : 'Subscription'}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 580, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: H.ink2, fontSize: 14, marginBottom: 16 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: H.ink, marginBottom: 20, textAlign: 'center' },

  sectionTitle: {
    fontSize: 14, fontWeight: '800', color: H.ink, marginBottom: 10,
    letterSpacing: 0.5,
  },

  planTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  planName: { fontSize: 20, fontWeight: '800', color: H.ink },
  planCycle: { fontSize: 14, color: H.ink2, marginTop: 2 },
  planNext: { fontSize: 12, color: H.ink3, marginTop: 4 },
  planIcon: { fontSize: 24 },
  planBtn: {
    flex: 1, paddingVertical: 10, borderRadius: 10,
    borderWidth: 1.5, borderColor: H.primary,
    alignItems: 'center', justifyContent: 'center',
  },
  planBtnText: { fontSize: 13, fontWeight: '700' },

  entryCard: {
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    borderRadius: R.md, padding: 14, marginBottom: 8,
  },
  entryTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 8 },
  entryDate: { fontSize: 12, color: H.ink3 },
  entryDesc: { fontSize: 14, fontWeight: '700', color: H.ink, marginTop: 2 },
  entryAmount: { fontSize: 16, fontWeight: '800', color: H.ink },
  entryBottom: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },

  statusBadge: { paddingVertical: 3, paddingHorizontal: 8, borderRadius: 8 },
  typeBadge: { paddingVertical: 3, paddingHorizontal: 8, borderRadius: 8 },
  receiptLink: { fontSize: 12, fontWeight: '700' },
});
