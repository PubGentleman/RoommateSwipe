import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { A, R, AgentShell, Card, Btn, H1, H3, H4, Sub, Small, StatBox, ProgressBar, Badge } from './_shell';

const ACTIVITY = [
  { icon: '👤', text: 'New renter added to Williamsburg Creatives', time: '1 hour ago' },
  { icon: '🎯', text: 'Group match found — Park Slope Squad matched with listing', time: '3 hours ago' },
  { icon: '✅', text: 'Invite accepted by Alex Johnson (Crown Heights Crew)', time: '6 hours ago' },
  { icon: '📋', text: 'Lease signed by Astoria Home Hunters at 3BR listing', time: '2 days ago' },
  { icon: '💰', text: 'Commission earned — $1,200 from recent placement', time: '3 days ago' },
];

const TOP = [
  { name: 'Crown Heights Crew', members: '3 members', emoji: '👥', score: 88, budget: '$6,500/mo', listing: 'Park Slope 3BR • $1,950/person', comm: '$3,600' },
  { name: 'Park Slope Squad', members: '4 members', emoji: '👥', score: 76, budget: '$8,200/mo', listing: 'Williamsburg 4BR • $2,050/person', comm: '$2,800' },
  { name: 'Williamsburg Creatives', members: '2 members', emoji: '🎨', score: 65, budget: '$4,100/mo', listing: 'Astoria 2BR • $2,050/person', comm: '$2,200' },
];

export default function WebAgentDashboardScreen() {
  const nav = useNavigation<any>();
  const go = (k: string) => { try { nav.navigate(k as any); } catch { /* no-op */ } };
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
        <StatBox value="12" label="TOTAL PLACEMENTS" color={A.secondary} />
        <StatBox value="3" label="PENDING INVITES" color={A.info} />
        <StatBox value="$2,400" label="COMMISSION THIS MONTH" color={A.success} />
      </View>

      <View style={s.twoCol}>
        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Pipeline Overview</H3>
          <View style={{ gap: 16 }}>
            <PipelineRow label="Assembling" count={2} pct={25} color={A.warning} variant="warning" />
            <PipelineRow label="Invited" count={3} pct={37.5} color={A.info} variant="info" />
            <PipelineRow label="Active" count={3} pct={37.5} color={A.success} variant="success" />
            <PipelineRow label="Placed" count={0} pct={0} color="#A855F7" variant="neutral" />
          </View>
        </Card>

        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Commission Tracker</H3>
          <View style={{ padding: 20, backgroundColor: A.bg2, borderRadius: R.md, marginBottom: 16 }}>
            <Small style={{ marginBottom: 8 }}>MONTHLY PROGRESS</Small>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 }}>
              <Text style={{ fontSize: 32, fontWeight: '800', color: A.success }}>$2,400</Text>
              <Small>of $6,000 goal</Small>
            </View>
            <ProgressBar pct={40} color={A.success} />
          </View>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={s.miniStat}>
              <Small style={{ marginBottom: 4 }}>PLACEMENTS THIS MONTH</Small>
              <Text style={{ fontSize: 24, fontWeight: '800', color: A.ink }}>4</Text>
            </View>
            <View style={s.miniStat}>
              <Small style={{ marginBottom: 4 }}>AVG / PLACEMENT</Small>
              <Text style={{ fontSize: 24, fontWeight: '800', color: A.ink }}>$600</Text>
            </View>
          </View>
        </Card>
      </View>

      <View style={s.twoCol}>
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

        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Quick Actions</H3>
          <View style={{ gap: 12 }}>
            <Btn label="Build New Group" feather="user-plus" onPress={() => go('WebAgentBuildGroup')} full />
            <Btn label="Browse Renters" feather="home" variant="outline" onPress={() => go('WebAgentBrowseRenters')} full />
            <Btn label="View Shortlists" feather="star" variant="outline" onPress={() => go('WebAgentShortlists')} full />
          </View>
          <View style={{ marginTop: 24, paddingTop: 24, borderTopWidth: 1, borderTopColor: A.line }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: A.ink3, marginBottom: 12, letterSpacing: 0.4 }}>YOUR CURRENT PLAN</Text>
            <View style={{ padding: 16, backgroundColor: A.bg2, borderRadius: R.md }}>
              <H4 style={{ marginBottom: 4 }}>Pro Plan</H4>
              <Small style={{ marginBottom: 12 }}>$299/month • $99 placement fee • AI Pairing</Small>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Btn label="View Plans" size="sm" variant="ghost" onPress={() => go('WebAgentRevenue')} style={{ flex: 1 }} />
                <Btn label="Upgrade" size="sm" onPress={() => go('WebAgentRevenue')} style={{ flex: 1 }} />
              </View>
            </View>
          </View>
        </Card>
      </View>

      <Card>
        <H3 style={{ marginBottom: 16 }}>Top Performing Groups</H3>
        <View style={s.topRow}>
          {TOP.map((g) => (
            <Pressable key={g.name} style={s.topCard} onPress={() => go('WebAgentGroupDetail')}>
              <View style={s.topHeader}>
                <View style={{ flex: 1 }}>
                  <H4>{g.name}</H4>
                  <Small style={{ marginTop: 2 }}>{g.members}</Small>
                </View>
                <Text style={{ fontSize: 24 }}>{g.emoji}</Text>
              </View>
              <View style={s.topMid}>
                <Small style={{ marginBottom: 4 }}>COMPATIBILITY SCORE</Small>
                <Text style={{ fontSize: 18, fontWeight: '800', color: A.success, marginBottom: 8 }}>{g.score}%</Text>
                <Small style={{ marginBottom: 4 }}>COMBINED BUDGET</Small>
                <Text style={{ fontSize: 14, fontWeight: '700', color: A.ink }}>{g.budget}</Text>
              </View>
              <View>
                <Small style={{ marginBottom: 4 }}>TARGET LISTING</Small>
                <Text style={{ fontSize: 13, color: A.ink2, marginBottom: 12 }}>{g.listing}</Text>
                <Small style={{ marginBottom: 2 }}>COMMISSION POTENTIAL</Small>
                <Text style={{ fontSize: 18, fontWeight: '800', color: A.warning }}>{g.comm}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </Card>
    </AgentShell>
  );
}

function PipelineRow({ label, count, pct, color, variant }: { label: string; count: number; pct: number; color: string; variant: 'info' | 'success' | 'warning' | 'neutral' }) {
  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: A.ink2 }}>{label}</Text>
        <Badge variant={variant}>{String(count)}</Badge>
      </View>
      <ProgressBar pct={pct} color={color} h={8} />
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
  miniStat: { flex: 1, padding: 12, backgroundColor: A.bg2, borderRadius: R.sm, alignItems: 'center' },
});
