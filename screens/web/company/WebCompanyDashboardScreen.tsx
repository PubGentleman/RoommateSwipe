import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { notify } from '../_actions';
import { CompanyShell, Card, Btn, Badge, H1, H3, H4, Sub, Small, Avatar, C } from './_shell';

const QUICK_STATS = [
  { value: '24', label: 'Active Listings' },
  { value: '156', label: 'New Inquiries', sub: 'this week' },
  { value: '8', label: 'Pi Matches', sub: 'this week', color: C.purpleDark },
  { value: '12', label: 'Tours Scheduled' },
];

const INQUIRIES = [
  { unit: 'Unit 4B, 245 Madison', loc: 'Park Slope', emoji: '🏢', group: 'The Brownstone Crew', members: 3, when: '2 hours ago', score: 94, agent: 'Jessica Kim' },
  { unit: 'Unit 3F, 128 Franklin', loc: 'Williamsburg', emoji: '🏠', group: 'Bushwick Buddies', members: 4, when: '5 hours ago', score: 88, agent: 'David Martinez' },
  { unit: 'Unit 2C, 567 Clinton', loc: 'Clinton Hill', emoji: '🏙️', group: 'Astoria Home Hunters', members: 3, when: '1 day ago', score: 82, agent: 'Sarah Chen' },
];

const ALERTS = [
  { unit: 'Unit 2C, 567 Clinton', detail: 'Clinton Hill · Sarah Chen hasn\'t replied in 14 hours', urgency: 'critical' },
  { unit: 'Unit 1A, 890 Prospect', detail: 'Prospect Heights · Marcus Brown hasn\'t replied in 8 hours', urgency: 'warning' },
];

const TEAM_ACTIVITY = [
  { who: 'Jessica Kim', initials: 'JK', color: '#FFB366', text: 'matched a group with Unit 5D, 412 Atlantic', time: '15 min ago' },
  { who: 'David Martinez', initials: 'DM', color: C.info, text: 'scheduled 3 tours for Williamsburg listings', time: '1 hour ago' },
  { who: 'Sarah Chen', initials: 'SC', color: C.success, text: 'closed a placement at 678 Emerson · $1,700', time: '3 hours ago' },
  { who: 'Marcus Brown', initials: 'MB', color: '#E85A5A', text: 'added 2 new properties to the portfolio', time: '6 hours ago' },
];

function PiPanel({ title, badge, children }: { title: string; badge?: string; children: React.ReactNode }) {
  return (
    <Card style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <H3>{title}</H3>
        {badge ? <Badge variant="primary">{badge}</Badge> : null}
      </View>
      {children}
    </Card>
  );
}

export default function WebCompanyDashboardScreen() {
  const nav = useNavigation<any>();
  return (
    <CompanyShell activeKey="WebCompanyDashboard">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <View>
          <H1>Welcome back, Brooklyn Property Group</H1>
          <Sub style={{ marginTop: 8 }}>You have 3 unassigned inquiries and 2 listings need attention</Sub>
        </View>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Pressable style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 18 }}>🔔</Text>
          </Pressable>
          <Avatar initials="EB" color={C.primary} />
        </View>
      </View>

      {/* Hero gradient stat card */}
      <View style={{ marginBottom: 24, padding: 28, borderRadius: 16, backgroundColor: C.success, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)', fontWeight: '600' }}>This Month's Performance</Text>
            <Text style={{ fontSize: 36, color: '#fff', fontWeight: '800', marginTop: 6, letterSpacing: -1 }}>$48,200</Text>
            <Text style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)', marginTop: 4 }}>Revenue · ↑ 12% from last month</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 32 }}>
            {[
              { v: '14', l: 'Placements' },
              { v: '92%', l: 'Occupancy' },
              { v: '8', l: 'Pi Matches' },
            ].map((s) => (
              <View key={s.l} style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 26, color: '#fff', fontWeight: '800' }}>{s.v}</Text>
                <Text style={{ fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 2, fontWeight: '600' }}>{s.l}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      {/* Quick stats */}
      <View style={{ flexDirection: 'row', gap: 16, marginBottom: 24 }}>
        {QUICK_STATS.map((s) => (
          <View key={s.label} style={{ flex: 1, padding: 18, backgroundColor: C.bg, borderRadius: 14, borderWidth: 1, borderColor: C.line }}>
            <Text style={{ fontSize: 26, fontWeight: '800', color: s.color || C.ink }}>{s.value}</Text>
            <Text style={{ fontSize: 12, color: C.ink3, marginTop: 6, fontWeight: '600' }}>{s.label}</Text>
            {s.sub ? <Small style={{ marginTop: 2 }}>{s.sub}</Small> : null}
          </View>
        ))}
      </View>

      <View style={{ flexDirection: 'row', gap: 24 }}>
        {/* Left column */}
        <View style={{ flex: 2 }}>
          {/* Unassigned inquiries alert */}
          <View style={{ marginBottom: 16, padding: 16, borderRadius: 12, backgroundColor: C.warningLight, borderLeftWidth: 4, borderLeftColor: C.warning, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text style={{ fontSize: 22 }}>⚠️</Text>
              <View>
                <H4>3 unassigned inquiries</H4>
                <Small>Assign an agent to follow up before the lead cools off</Small>
              </View>
            </View>
            <Btn label="Assign Agents" size="sm" onPress={() => notify('Open assignment modal')} />
          </View>

          <Card style={{ marginBottom: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <H3>Recent Inquiries</H3>
              <Pressable onPress={() => nav.navigate('WebCompanyPipeline' as any)}><Text style={{ fontSize: 12, fontWeight: '700', color: C.primary }}>View All →</Text></Pressable>
            </View>
            {INQUIRIES.map((q, i) => (
              <View key={q.unit} style={{ paddingVertical: 14, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.lineLight, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <Text style={{ fontSize: 26 }}>{q.emoji}</Text>
                <View style={{ flex: 1 }}>
                  <H4>{q.unit}</H4>
                  <Small>{q.loc} · Inquiry from <Text style={{ fontWeight: '700', color: C.ink2 }}>{q.group}</Text> ({q.members} members) · {q.when}</Small>
                  <Small style={{ marginTop: 2 }}>Agent: {q.agent}</Small>
                </View>
                <View style={{ alignItems: 'center' }}>
                  <Badge variant="success">Pi {q.score}%</Badge>
                </View>
                <Btn label="View" size="sm" variant="outline" onPress={() => notify(`Open inquiry for ${q.unit}`)} />
              </View>
            ))}
          </Card>

          <Card style={{ marginBottom: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <H3>Response Time Alerts</H3>
              <Badge variant="danger">{ALERTS.length} active</Badge>
            </View>
            {ALERTS.map((a, i) => (
              <View key={a.unit} style={{ paddingVertical: 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.lineLight, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: a.urgency === 'critical' ? C.danger : C.warning }} />
                <View style={{ flex: 1 }}>
                  <H4>{a.unit}</H4>
                  <Small>{a.detail}</Small>
                </View>
                <Btn label="Nudge Agent" size="sm" variant="outline" onPress={() => notify('Reminder sent to agent')} />
              </View>
            ))}
          </Card>

          <Card>
            <H3 style={{ marginBottom: 14 }}>Team Activity</H3>
            {TEAM_ACTIVITY.map((t, i) => (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.lineLight }}>
                <Avatar initials={t.initials} color={t.color} size={32} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, color: C.ink }}>
                    <Text style={{ fontWeight: '700' }}>{t.who}</Text> {t.text}
                  </Text>
                  <Small style={{ marginTop: 2 }}>{t.time}</Small>
                </View>
              </View>
            ))}
          </Card>
        </View>

        {/* Right column */}
        <View style={{ flex: 1 }}>
          <PiPanel title="Pi Matchmaker" badge="LIVE">
            <Sub style={{ marginBottom: 12 }}>Today's top recommended matches across your portfolio.</Sub>
            {[
              { group: 'The Brownstone Crew', unit: 'Unit 4B · Park Slope', score: 94 },
              { group: 'Bushwick Buddies', unit: 'Unit 3F · Williamsburg', score: 88 },
              { group: 'Crown Heights Crew', unit: 'Unit 2C · Clinton Hill', score: 82 },
            ].map((m) => (
              <View key={m.group} style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.lineLight, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <H4>{m.group}</H4>
                  <Small>{m.unit}</Small>
                </View>
                <Badge variant="success">{m.score}%</Badge>
              </View>
            ))}
            <Btn label="See all matches" variant="ghost" size="sm" onPress={() => nav.navigate('WebCompanyAIPair' as any)} style={{ marginTop: 8 }} />
          </PiPanel>

          <PiPanel title="AI Pipeline">
            <Sub style={{ marginBottom: 12 }}>Pi auto-prioritizes which listings need agent attention now.</Sub>
            {[
              { item: 'Unit 4B, 245 Madison', sub: 'Vacant 47 days · move now', color: C.danger },
              { item: 'Unit 3F, 128 Franklin', sub: '4 cold leads · re-engage', color: C.warning },
              { item: 'Unit 2C, 567 Clinton', sub: 'Hot tour interest · prioritize', color: C.success },
            ].map((p) => (
              <View key={p.item} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: p.color }} />
                <View style={{ flex: 1 }}>
                  <H4>{p.item}</H4>
                  <Small>{p.sub}</Small>
                </View>
              </View>
            ))}
          </PiPanel>

          <PiPanel title="Reviews">
            <Text style={{ fontSize: 32, fontWeight: '800', color: C.ink }}>4.8 <Text style={{ fontSize: 14, color: C.ink3, fontWeight: '500' }}>/ 5.0</Text></Text>
            <Small>Based on 124 verified renter reviews</Small>
            <View style={{ marginTop: 12, gap: 6 }}>
              {[5, 4, 3, 2, 1].map((s, i) => {
                const pct = [78, 18, 3, 1, 0][i];
                return (
                  <View key={s} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ fontSize: 11, color: C.ink3, width: 14 }}>{s}★</Text>
                    <View style={{ flex: 1, height: 6, backgroundColor: C.bg3, borderRadius: 3, overflow: 'hidden' }}>
                      <View style={{ height: '100%' as any, width: `${pct}%` as any, backgroundColor: C.warning }} />
                    </View>
                    <Text style={{ fontSize: 11, color: C.ink3, width: 30, textAlign: 'right' }}>{pct}%</Text>
                  </View>
                );
              })}
            </View>
          </PiPanel>

          <PiPanel title="Pi Matched Groups" badge="NEW">
            <Sub style={{ marginBottom: 10 }}>3 new groups invited you this week.</Sub>
            <Btn label="Open invitations" size="sm" onPress={() => nav.navigate('WebCompanyGroups' as any)} />
          </PiPanel>
        </View>
      </View>
    </CompanyShell>
  );
}
