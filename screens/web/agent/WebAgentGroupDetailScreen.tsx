import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { A, R, AgentShell, Card, Btn, H1, H3, H4, Sub, Small } from './_shell';

const MEMBERS = [
  {
    initial: 'S', name: 'Sarah, 28', budget: '$1,400-$1,800', moveIn: 'Jun 1, 2026',
    color: '#3b82f6', status: 'Accepted',
    pairs: [{ to: 'Alex', score: 85, level: 'high' as const }, { to: 'Jordan', score: 72, level: 'medium' as const }],
  },
  {
    initial: 'A', name: 'Alex, 26', budget: '$1,300-$1,700', moveIn: 'Jun 15, 2026',
    color: '#f59e0b', status: 'Pending',
    pairs: [{ to: 'Sarah', score: 85, level: 'high' as const }, { to: 'Jordan', score: 58, level: 'low' as const }],
  },
  {
    initial: 'J', name: 'Jordan, 27', budget: '$1,500-$1,900', moveIn: 'Jun 1, 2026',
    color: '#ef4444', status: 'Accepted',
    pairs: [{ to: 'Sarah', score: 72, level: 'medium' as const }, { to: 'Alex', score: 58, level: 'low' as const }],
  },
];

const FIT = [
  { label: 'Compatibility', pct: 78, color: '#22c55e' },
  { label: 'Budget Fit', pct: 95, color: '#22c55e' },
  { label: 'Location Fit', pct: 88, color: '#22c55e' },
  { label: 'Timeline Fit', pct: 65, color: '#f59e0b' },
];

const TIMELINE = [
  { title: 'Group Created', text: 'Apr 8, 2026' },
  { title: 'Invites Sent', text: 'Apr 9, 2026 to 3 renters' },
  { title: 'First Acceptance', text: 'Apr 10, 2026 — Sarah accepted' },
  { title: 'Second Acceptance', text: 'Apr 12, 2026 — Jordan accepted' },
];

const PAIR_COLORS = {
  high: { bg: 'rgba(34,197,94,0.15)', fg: '#15803d' },
  medium: { bg: 'rgba(255,193,7,0.15)', fg: '#9C5500' },
  low: { bg: 'rgba(255,87,34,0.15)', fg: '#c4391a' },
};

export default function WebAgentGroupDetailScreen() {
  const nav = useNavigation<any>();
  return (
    <AgentShell activeKey="WebAgentGroups">
      <View style={{ maxWidth: 900, alignSelf: 'stretch' }}>
        <Card style={{ marginBottom: 24 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 }}>
            <View style={{ flex: 1 }}>
              <H1>Crown Heights Crew</H1>
              <View style={[s.statusPill, { backgroundColor: 'rgba(59,130,246,0.15)', marginTop: 12, marginBottom: 8 }]}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#1e40af' }}>✉️  Invited</Text>
              </View>
              <Small>Created Apr 8, 2026</Small>
            </View>
            <Pressable style={s.backBtn} onPress={() => { try { nav.goBack(); } catch { /* no-op */ } }}>
              <Text style={{ fontSize: 18 }}>←</Text>
            </Pressable>
          </View>

          <Pressable style={s.targetCard}>
            <Text style={{ fontSize: 24 }}>🏠</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: A.ink, marginBottom: 2 }}>Brownstone in Crown Heights</Text>
              <Text style={{ fontSize: 16, fontWeight: '800', color: A.primary }}>$4,200/mo</Text>
            </View>
            <Text style={{ fontSize: 18, color: A.ink2 }}>›</Text>
          </Pressable>
        </Card>

        <H3 style={{ marginBottom: 16 }}>👥  Members (3)</H3>
        <View style={{ backgroundColor: A.bg, borderRadius: R.lg, borderWidth: 1, borderColor: A.line, marginBottom: 24, overflow: 'hidden' }}>
          {MEMBERS.map((m, i) => (
            <View key={m.name} style={[s.memberRow, i < MEMBERS.length - 1 && { borderBottomWidth: 1, borderBottomColor: A.line }]}>
              <View style={[s.memberAvatar, { backgroundColor: m.color }]}>
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>{m.initial}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 15, fontWeight: '700', color: A.ink, marginBottom: 4 }}>{m.name}</Text>
                <Text style={{ fontSize: 13, color: A.ink2 }}>Budget: {m.budget}    •    Move-in: {m.moveIn}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                  {m.pairs.map((p) => (
                    <View key={p.to} style={[s.pairBadge, { backgroundColor: PAIR_COLORS[p.level].bg }]}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: PAIR_COLORS[p.level].fg }}>{p.to}: {p.score}%</Text>
                    </View>
                  ))}
                </View>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 8 }}>
                <View style={[s.invBadge, m.status === 'Accepted' ? { backgroundColor: 'rgba(34,197,94,0.15)' } : { backgroundColor: 'rgba(245,158,11,0.15)' }]}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: m.status === 'Accepted' ? '#15803d' : '#b45309' }}>
                    {m.status === 'Accepted' ? '✓ Accepted' : '⏳ Pending'}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable style={s.iconBtn}><Text style={{ fontSize: 14 }}>💬</Text></Pressable>
                  <Pressable style={s.iconBtn}><Text style={{ fontSize: 14 }}>✕</Text></Pressable>
                </View>
              </View>
            </View>
          ))}
        </View>

        <Card style={{ marginBottom: 24 }}>
          <H3 style={{ marginBottom: 16 }}>Invite Responses</H3>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, height: 12, backgroundColor: A.bg2, borderRadius: 6, overflow: 'hidden' }}>
              <View style={{ width: '66.67%', height: '100%', backgroundColor: '#22c55e', borderRadius: 6 }} />
            </View>
            <Text style={{ fontSize: 14, fontWeight: '700', color: A.ink }}>2/3 accepted</Text>
          </View>
        </Card>

        <Card style={{ marginBottom: 24 }}>
          <H3 style={{ marginBottom: 16 }}>Group Dynamics</H3>
          <View style={s.metricsRow}>
            <View style={s.metric}>
              <Text style={s.metricVal}>78%</Text>
              <Text style={s.metricLbl}>AVG SCORE</Text>
            </View>
            <View style={s.metric}>
              <Text style={s.metricVal}>65%</Text>
              <Text style={s.metricLbl}>MIN PAIR</Text>
            </View>
            <View style={s.metric}>
              <Text style={s.metricVal}>Yes</Text>
              <Text style={s.metricLbl}>COVERS RENT</Text>
            </View>
          </View>
          <Text style={{ fontSize: 13, color: A.ink2, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: A.line, marginBottom: 16 }}>
            <Text style={{ fontWeight: '700', color: A.ink }}>Combined Budget Range:</Text> $4,200 - $5,400/mo
          </Text>
          <View style={{ gap: 12 }}>
            <View style={[s.dynItem, { backgroundColor: 'rgba(255,193,7,0.1)' }]}>
              <Text style={{ fontSize: 16 }}>⚠️</Text>
              <Text style={{ flex: 1, fontSize: 13, color: A.ink }}>Different sleep schedules between Sarah and Alex</Text>
            </View>
            <View style={[s.dynItem, { backgroundColor: 'rgba(34,197,94,0.1)' }]}>
              <Text style={{ fontSize: 16 }}>✓</Text>
              <Text style={{ flex: 1, fontSize: 13, color: A.ink }}>All members prefer similar neighborhoods</Text>
            </View>
            <View style={[s.dynItem, { backgroundColor: 'rgba(34,197,94,0.1)' }]}>
              <Text style={{ fontSize: 16 }}>✓</Text>
              <Text style={{ flex: 1, fontSize: 13, color: A.ink }}>Compatible budget ranges across all members</Text>
            </View>
          </View>
        </Card>

        <Card style={{ marginBottom: 24 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: A.line, marginBottom: 20 }}>
            <View>
              <Text style={{ fontSize: 14, fontWeight: '600', color: A.ink2 }}>Listing Fit Score</Text>
              <Text style={{ fontSize: 28, fontWeight: '800', color: A.ink, marginTop: 4 }}>82/100</Text>
            </View>
          </View>
          <View style={{ gap: 12 }}>
            {FIT.map((f) => (
              <View key={f.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: A.ink2, width: 120, textAlign: 'right' }}>{f.label}</Text>
                <View style={{ flex: 1, height: 10, backgroundColor: A.bg2, borderRadius: 5, overflow: 'hidden' }}>
                  <View style={{ width: `${f.pct}%`, height: '100%', backgroundColor: f.color, borderRadius: 5 }} />
                </View>
                <Text style={{ fontSize: 12, fontWeight: '700', color: A.ink2, width: 40, textAlign: 'right' }}>{f.pct}%</Text>
              </View>
            ))}
          </View>
        </Card>

        <Card style={{ marginBottom: 24 }}>
          <H3 style={{ marginBottom: 16 }}>Timeline</H3>
          <View style={{ gap: 16 }}>
            {TIMELINE.map((t, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: A.primary, marginTop: 5 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: A.ink }}>{t.title}</Text>
                  <Text style={{ fontSize: 12, color: A.ink2, marginTop: 2 }}>{t.text}</Text>
                </View>
              </View>
            ))}
          </View>
        </Card>

        <View style={{ flexDirection: 'row', gap: 12, justifyContent: 'flex-end', marginBottom: 24 }}>
          <Btn label="Message Group" variant="outline" icon="💬" onPress={() => { try { nav.navigate('WebAgentChat' as any); } catch { /* no-op */ } }} />
          <Btn label="Send Reminder" variant="outline" icon="🔔" />
          <Btn label="Mark Placed" icon="✓" />
        </View>
      </View>
    </AgentShell>
  );
}

const s = StyleSheet.create({
  backBtn: { width: 40, height: 40, borderRadius: 999, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg, alignItems: 'center', justifyContent: 'center' },
  statusPill: { alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  targetCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: A.bg2, borderRadius: R.md },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 16, paddingHorizontal: 20 },
  memberAvatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pairBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  invBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  iconBtn: { width: 32, height: 32, borderRadius: R.sm, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg, alignItems: 'center', justifyContent: 'center' },
  metricsRow: { flexDirection: 'row', gap: 16, marginBottom: 20, paddingBottom: 20, borderBottomWidth: 1, borderBottomColor: A.line },
  metric: { flex: 1, alignItems: 'center' },
  metricVal: { fontSize: 22, fontWeight: '800', color: A.ink, marginBottom: 4 },
  metricLbl: { fontSize: 11, fontWeight: '700', color: A.ink2, letterSpacing: 0.5 },
  dynItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 10, borderRadius: R.sm },
});
