import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { CompanyShell, Card, StatBox, H1, H3, Sub, Small, Avatar, C } from './_shell';

const AGENTS = [
  { name: 'David Martinez', initials: 'DM', color: C.info, groups: 8, placements: 4, commission: '$2,400', rating: 5 },
  { name: 'Jessica Kim', initials: 'JK', color: '#FFB366', groups: 7, placements: 3, commission: '$1,800', rating: 4 },
  { name: 'Sarah Chen', initials: 'SC', color: C.success, groups: 6, placements: 2, commission: '$1,200', rating: 4 },
  { name: 'Marcus Brown', initials: 'MB', color: '#E85A5A', groups: 5, placements: 2, commission: '$1,200', rating: 3 },
];

const ACTIVITY = [
  { icon: '✅', text: 'New placement', detail: 'Astoria Home Hunters matched with Bay Ridge unit', time: '2 hours ago' },
  { icon: '📅', text: '4 tours scheduled', detail: 'this week across portfolio', time: '4 hours ago' },
  { icon: '👥', text: 'New agent invited', detail: 'Pending acceptance', time: '1 day ago' },
  { icon: '💰', text: 'Revenue milestone', detail: 'Surpassed $125K monthly revenue', time: '2 days ago' },
  { icon: '🎯', text: 'Occupancy update', detail: 'One unit just became vacant', time: '3 days ago' },
];

function Stars({ n }: { n: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Text key={i} style={{ opacity: i <= n ? 1 : 0.25 }}>⭐</Text>
      ))}
    </View>
  );
}

function VacancyDonut() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 32 }}>
      <View style={{
        width: 200, height: 200, borderRadius: 100, alignItems: 'center', justifyContent: 'center',
        backgroundColor: C.success, borderWidth: 24, borderColor: C.success,
      }}>
        <View style={{ width: 152, height: 152, borderRadius: 76, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 32, fontWeight: '800', color: C.success }}>92%</Text>
          <Small>Occupied</Small>
        </View>
      </View>
      <View style={{ flex: 1, gap: 14 }}>
        {[
          { dot: C.success, label: 'Occupied: 41 units' },
          { dot: C.info, label: 'Pending: 3 units' },
          { dot: C.warning, label: 'Vacant: 1 unit' },
        ].map((row) => (
          <View key={row.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 12, height: 12, borderRadius: 2, backgroundColor: row.dot }} />
            <Small><Text style={{ color: C.ink2 }}>{row.label}</Text></Small>
          </View>
        ))}
      </View>
    </View>
  );
}

function RevenueBars() {
  const months = [
    { m: 'Nov', h: 45 }, { m: 'Dec', h: 60 }, { m: 'Jan', h: 75 },
    { m: 'Feb', h: 85 }, { m: 'Mar', h: 90 }, { m: 'Apr', h: 100, hi: true },
  ];
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, height: 200, paddingVertical: 16 }}>
        {months.map((mo) => (
          <View key={mo.m} style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ width: '100%', height: `${mo.h}%` as any, backgroundColor: mo.hi ? C.warning : '#E8F5F0', borderRadius: 6 }} />
            <Text style={{ marginTop: 8, fontSize: 11, color: mo.hi ? C.warning : C.ink4, fontWeight: mo.hi ? '700' : '500' }}>{mo.m}</Text>
          </View>
        ))}
      </View>
      <View style={{ paddingTop: 16, marginTop: 16, borderTopWidth: 1, borderTopColor: C.line, alignItems: 'center' }}>
        <Small>Apr: $128,000 <Text style={{ color: C.success }}>↑ 8% from last month</Text></Small>
      </View>
    </View>
  );
}

export default function WebCompanyDashboardScreen() {
  return (
    <CompanyShell activeKey="WebCompanyDashboard">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 32 }}>
        <View>
          <H1>Company Dashboard</H1>
          <Sub style={{ marginTop: 8 }}>Brooklyn Property Group</Sub>
        </View>
        <Pressable style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 20 }}>🔔</Text>
        </Pressable>
      </View>

      <View style={{ flexDirection: 'row', gap: 16, marginBottom: 32 }}>
        <StatBox value="45" label="Total Units" />
        <StatBox value="92%" label="Occupancy" color={C.success} />
        <StatBox value="8" label="Agents" />
        <StatBox value="$128K" label="Monthly Revenue" />
      </View>

      <View style={{ flexDirection: 'row', gap: 24, marginBottom: 32 }}>
        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Vacancy Overview</H3>
          <VacancyDonut />
        </Card>
        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Revenue Trend (Last 6 Months)</H3>
          <RevenueBars />
        </Card>
      </View>

      <Card style={{ marginBottom: 32 }}>
        <H3 style={{ marginBottom: 16 }}>Agent Performance</H3>
        <View style={{ borderTopWidth: 1, borderTopColor: C.line }}>
          <View style={{ flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 8, backgroundColor: C.bg2 }}>
            {['Agent', 'Groups', 'Placements', 'Commission', 'Rating'].map((h, i) => (
              <Text key={h} style={{ flex: i === 0 ? 2 : 1, fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 0.6 }}>
                {h.toUpperCase()}
              </Text>
            ))}
          </View>
          {AGENTS.map((a) => (
            <View key={a.name} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: C.lineLight }}>
              <View style={{ flex: 2, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar initials={a.initials} color={a.color} />
                <Text style={{ fontSize: 14, fontWeight: '500', color: C.ink }}>{a.name}</Text>
              </View>
              <Text style={{ flex: 1, fontSize: 14, color: C.ink2 }}>{a.groups}</Text>
              <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: C.ink }}>{a.placements}</Text>
              <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: C.success }}>{a.commission}</Text>
              <View style={{ flex: 1 }}><Stars n={a.rating} /></View>
            </View>
          ))}
        </View>
      </Card>

      <Card>
        <H3 style={{ marginBottom: 16 }}>Recent Activity</H3>
        <View style={{ gap: 16 }}>
          {ACTIVITY.map((a, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 12, paddingBottom: 16, borderBottomWidth: i < ACTIVITY.length - 1 ? 1 : 0, borderBottomColor: C.lineLight }}>
              <Text style={{ fontSize: 20 }}>{a.icon}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, color: C.ink }}>
                  <Text style={{ fontWeight: '700' }}>{a.text}</Text> — {a.detail}
                </Text>
                <Small style={{ marginTop: 4 }}>{a.time}</Small>
              </View>
            </View>
          ))}
        </View>
      </Card>
    </CompanyShell>
  );
}
