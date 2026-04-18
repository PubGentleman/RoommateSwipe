import React from 'react';
import { View, Text } from 'react-native';
import { CompanyShell, Card, StatBox, H1, H3, Sub, Small, ProgressBar, C } from './_shell';

const NEIGHBORHOODS = [
  { name: 'Williamsburg', placements: 12, pct: 85 },
  { name: 'Crown Heights', placements: 9, pct: 70 },
  { name: 'Park Slope', placements: 7, pct: 55 },
  { name: 'Bed-Stuy', placements: 6, pct: 48 },
  { name: 'Fort Greene', placements: 4, pct: 35 },
];

export default function WebCompanyAnalyticsScreen() {
  return (
    <CompanyShell activeKey="WebCompanyAnalytics">
      <View style={{ marginBottom: 32 }}>
        <H1>Analytics</H1>
        <Sub style={{ marginTop: 8 }}>Performance metrics across your portfolio</Sub>
      </View>

      <View style={{ flexDirection: 'row', gap: 16, marginBottom: 32 }}>
        <StatBox value="38" label="Placements (YTD)" color={C.success} />
        <StatBox value="$24K" label="Commission Paid" />
        <StatBox value="14d" label="Avg. Time to Fill" />
        <StatBox value="4.6" label="Avg. Agent Rating" color={C.warning} />
      </View>

      <View style={{ flexDirection: 'row', gap: 24, marginBottom: 32 }}>
        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Top Neighborhoods</H3>
          <View style={{ gap: 16 }}>
            {NEIGHBORHOODS.map((n) => (
              <View key={n.name}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>{n.name}</Text>
                  <Small>{n.placements} placements</Small>
                </View>
                <ProgressBar pct={n.pct} color={C.info} h={8} />
              </View>
            ))}
          </View>
        </Card>

        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Conversion Funnel</H3>
          <View style={{ gap: 14 }}>
            {[
              { label: 'Listings Viewed', value: '8,421', pct: 100 },
              { label: 'Inquiries', value: '1,205', pct: 14 },
              { label: 'Tours Booked', value: '312', pct: 4 },
              { label: 'Placements', value: '38', pct: 0.5 },
            ].map((row) => (
              <View key={row.label}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>{row.label}</Text>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>{row.value}</Text>
                </View>
                <ProgressBar pct={row.pct} color={C.success} h={8} />
              </View>
            ))}
          </View>
        </Card>
      </View>

      <Card>
        <H3 style={{ marginBottom: 16 }}>Monthly Snapshot</H3>
        <View style={{ flexDirection: 'row', gap: 24 }}>
          {[
            { label: 'New Listings', value: '12' },
            { label: 'Tours This Month', value: '47' },
            { label: 'Placements', value: '11' },
            { label: 'Lost Revenue (Vacancy)', value: '$3,850', color: C.danger },
          ].map((s) => (
            <View key={s.label} style={{ flex: 1 }}>
              <Small>{s.label}</Small>
              <Text style={{ fontSize: 22, fontWeight: '800', color: s.color || C.ink, marginTop: 4 }}>{s.value}</Text>
            </View>
          ))}
        </View>
      </Card>
    </CompanyShell>
  );
}
