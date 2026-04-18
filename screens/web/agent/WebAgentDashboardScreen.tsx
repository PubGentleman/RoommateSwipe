import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { A, R, AgentShell, Card, H1, H3, H4, Sub, Small, StatBox, ProgressBar, Badge } from './_shell';

const ACTIVITY = [
  { icon: '👤', text: 'New renter added to Williamsburg Creatives', time: '1 hour ago' },
  { icon: '🎯', text: 'Group match found — Park Slope Squad matched with listing', time: '3 hours ago' },
  { icon: '📅', text: 'Tour scheduled for Crown Heights Crew at 2BR listing', time: 'Today' },
  { icon: '✅', text: 'Lease signed by Astoria Home Hunters', time: '2 days ago' },
  { icon: '💰', text: 'Commission earned — $1,200 from recent placement', time: '3 days ago' },
];

const TOP = [
  { name: 'Crown Heights Crew', members: '3 members', emoji: '👥', match: 88, comm: '$3,600' },
  { name: 'Park Slope Squad', members: '4 members', emoji: '👥', match: 76, comm: '$2,800' },
  { name: 'Williamsburg Creatives', members: '2 members', emoji: '🎨', match: 65, comm: '$2,200' },
];

export default function WebAgentDashboardScreen() {
  return (
    <AgentShell activeKey="WebAgentDashboard">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>Agent Dashboard</H1>
          <Sub style={{ marginTop: 8 }}>Welcome back, David. You're on pace for $8,400 commission this month.</Sub>
        </View>
        <Pressable style={s.bell}><Text style={{ fontSize: 18 }}>🔔</Text></Pressable>
      </View>

      <View style={s.statsRow}>
        <StatBox value="8" label="ACTIVE GROUPS" color={A.primary} />
        <StatBox value="12" label="PLACEMENTS (TOTAL)" color={A.secondary} />
        <StatBox value="3" label="PENDING TOURS" color={A.info} />
        <StatBox value="$2,400" label="COMMISSION (THIS MONTH)" color={A.success} />
      </View>

      <View style={s.twoCol}>
        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Pipeline Overview</H3>
          <View style={{ gap: 16 }}>
            <PipelineRow label="Assembling" count={2} pct={25} color={A.info} />
            <PipelineRow label="Invited" count={3} pct={37.5} color={A.info} />
            <PipelineRow label="Active" count={3} pct={37.5} color={A.success} />
          </View>
        </Card>

        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Recent Activity</H3>
          <View>
            {ACTIVITY.map((a, i) => (
              <View
                key={i}
                style={[s.actRow, i < ACTIVITY.length - 1 && { borderBottomWidth: 1, borderBottomColor: A.lineLight }]}
              >
                <Text style={{ fontSize: 18 }}>{a.icon}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, color: A.ink2, lineHeight: 18 }}>{a.text}</Text>
                  <Text style={{ fontSize: 12, color: A.ink4, marginTop: 2 }}>{a.time}</Text>
                </View>
              </View>
            ))}
          </View>
        </Card>
      </View>

      <Card>
        <H3 style={{ marginBottom: 16 }}>Top Performing Groups</H3>
        <View style={s.topRow}>
          {TOP.map((g) => (
            <View key={g.name} style={s.topCard}>
              <View style={s.topHeader}>
                <View style={{ flex: 1 }}>
                  <H4>{g.name}</H4>
                  <Small style={{ marginTop: 2 }}>{g.members}</Small>
                </View>
                <Text style={{ fontSize: 22 }}>{g.emoji}</Text>
              </View>
              <View style={s.topMid}>
                <Small style={{ marginBottom: 6 }}>Property Match</Small>
                <ProgressBar pct={g.match} />
              </View>
              <View>
                <Small>Commission Potential</Small>
                <Text style={{ fontSize: 18, fontWeight: '800', color: A.warning, marginTop: 2 }}>{g.comm}</Text>
              </View>
            </View>
          ))}
        </View>
      </Card>
    </AgentShell>
  );
}

function PipelineRow({ label, count, pct, color }: { label: string; count: number; pct: number; color: string }) {
  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: A.ink2 }}>{label}</Text>
        <Badge variant={color === A.success ? 'success' : 'info'}>{String(count)}</Badge>
      </View>
      <ProgressBar pct={pct} color={color} h={6} />
    </View>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  bell: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: A.bg, borderWidth: 1, borderColor: A.line },
  statsRow: { flexDirection: 'row', gap: 16, marginBottom: 32 },
  twoCol: { flexDirection: 'row', gap: 32, marginBottom: 32 },
  actRow: { flexDirection: 'row', gap: 12, paddingVertical: 12 },
  topRow: { flexDirection: 'row', gap: 16 },
  topCard: { flex: 1, padding: 16, backgroundColor: A.bg2, borderRadius: R.md, borderWidth: 1, borderColor: A.line },
  topHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  topMid: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: A.line, borderBottomWidth: 1, borderBottomColor: A.line, marginBottom: 12 },
});
