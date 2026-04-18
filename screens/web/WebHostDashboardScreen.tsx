import React from 'react';
import { View, Text, Pressable, StyleSheet, useWindowDimensions, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { HostShell, Card, Btn, Badge, StatBox, H1, H4, Sub, Small, H } from './host/_shell';

const ACTIVITY = [
  { e: '💌', t: 'New inquiry', d: 'from Crown Heights Crew on Sunny 2BR', when: '2 hours ago' },
  { e: '👥', t: 'Group outreach', d: 'from Brooklyn Property Group', when: '5 hours ago' },
  { e: '🎯', t: 'Listing milestone', d: 'Modern Loft reached 100 views', when: '1 day ago' },
  { e: '⭐', t: 'Review received', d: '5 stars from Sarah Chen', when: '2 days ago' },
  { e: '⏰', t: 'Boost expiring', d: 'Garden 2BR boost ends in 3 days', when: '3 days ago' },
];

const LISTINGS = [
  { name: 'Sunny 2BR in Crown Heights', price: '$1,850/month', emoji: '🏙️', g: ['#FFE5B4', '#FFD9A0'], v: 142, i: 8 },
  { name: 'Modern Loft in Williamsburg', price: '$2,200/month', emoji: '🏢', g: ['#E0D5FF', '#D0C5FF'], v: 156, i: 12 },
  { name: 'Garden 2BR in Bed-Stuy', price: '$1,650/month', emoji: '🌿', g: ['#B4FFE5', '#A0FFD9'], v: 98, i: 4 },
];

export default function WebHostDashboardScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const showRail = width >= 1180;
  const first = user?.profileData?.first_name || 'Errol';
  const go = (k: string) => { try { navigation.navigate(k as any); } catch { /* no-op */ } };

  return (
    <HostShell activeKey="WebHostDashboard">
      <View style={s.headerRow}>
        <View>
          <H1>Dashboard</H1>
          <Sub style={{ marginTop: 6 }}>Welcome back, {first}</Sub>
        </View>
        <Pressable style={s.iconBtn}><Text style={{ fontSize: 18 }}>🔔</Text></Pressable>
      </View>

      <View style={s.kpiRow}>
        <StatBox value="3" label="Active Listings" />
        <StatBox value="24" label="Inquiries (This Month)" />
        <StatBox value="156" label="Views" />
        <StatBox value="$5,550" label="Revenue (Monthly)" />
      </View>

      <View style={[s.layout, !showRail && { flexDirection: 'column' }]}>
        <View style={{ flex: 1, gap: 24 }}>
          <Card>
            <H4 style={{ marginBottom: 16 }}>Recent Activity</H4>
            <View style={{ gap: 14 }}>
              {ACTIVITY.map((a, i) => (
                <View key={i} style={[s.actRow, i < ACTIVITY.length - 1 && { borderBottomWidth: 1, borderBottomColor: H.lineLight, paddingBottom: 14 }]}>
                  <Text style={{ fontSize: 20 }}>{a.e}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, color: H.ink2 }}><Text style={{ fontWeight: '700', color: H.ink }}>{a.t}</Text> {a.d}</Text>
                    <Text style={{ fontSize: 12, color: H.ink4, marginTop: 4 }}>{a.when}</Text>
                  </View>
                </View>
              ))}
            </View>
          </Card>

          <Card>
            <H4 style={{ marginBottom: 16 }}>Your Listings</H4>
            <View style={s.listingGrid}>
              {LISTINGS.map((p) => (
                <Pressable key={p.name} style={s.listingTile} onPress={() => go('WebHostListingDetail')}>
                  <View style={[s.listingThumb, Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${p.g[0]}, ${p.g[1]})` } as any) : { backgroundColor: p.g[0] }]}>
                    <Text style={{ fontSize: 40 }}>{p.emoji}</Text>
                  </View>
                  <View style={{ padding: 14 }}>
                    <Text style={{ fontWeight: '700', color: H.ink, fontSize: 14, marginBottom: 6 }}>{p.name}</Text>
                    <Text style={{ color: H.primary, fontWeight: '700', fontSize: 14, marginBottom: 8 }}>{p.price}</Text>
                    <View style={{ marginBottom: 10 }}><Badge variant="success">Active</Badge></View>
                    <Small>👁 {p.v} views • 💌 {p.i} inquiries</Small>
                  </View>
                </Pressable>
              ))}
            </View>
          </Card>
        </View>

        {showRail ? (
          <View style={{ width: 320, gap: 16 }}>
            <Card>
              <H4 style={{ marginBottom: 14 }}>Quick Actions</H4>
              <View style={{ gap: 10 }}>
                <Btn label="Add Listing" feather="plus" full onPress={() => go('WebCreateListing')} />
                <Btn label="View Analytics" feather="bar-chart-2" variant="outline" full onPress={() => go('WebHostAnalytics')} />
                <Btn label="Browse Groups" feather="users" variant="outline" full onPress={() => go('WebBrowseRenterGroups')} />
              </View>
            </Card>
            <Card>
              <H4 style={{ marginBottom: 8 }}>💡 Tip</H4>
              <Sub style={{ marginBottom: 12 }}>Listings with photos get 3x more views. Add photos to your Garden 2BR listing.</Sub>
              <Btn label="Add Photos" size="sm" full onPress={() => go('WebMyListings')} />
            </Card>
          </View>
        ) : null}
      </View>
    </HostShell>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 },
  iconBtn: { width: 40, height: 40, borderRadius: 10, borderWidth: 1, borderColor: H.line, alignItems: 'center', justifyContent: 'center', backgroundColor: H.bg },
  kpiRow: { flexDirection: 'row', gap: 16, marginBottom: 32 },
  layout: { flexDirection: 'row', gap: 32, alignItems: 'flex-start' },
  actRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  listingGrid: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  listingTile: { width: 'calc(33.333% - 11px)' as any, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: H.line, backgroundColor: H.bg },
  listingThumb: { aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center' },
});
