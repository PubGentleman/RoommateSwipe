import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { C, R, Card, Avatar, Badge, Button, H2, H3, WebPage } from './_shell';

const NAV = ['Account', 'Preferences', 'Notifications', 'Privacy', 'Subscription', 'Payment methods', 'Security', 'Danger zone'];

export default function WebSettingsScreen() {
  const [active, setActive] = useState('Account');
  const { user, logout } = useAuth();

  const first = user?.profileData?.first_name || 'Errol';
  const last = user?.profileData?.last_name || 'Brown';
  const email = user?.email || 'etbrownjr@gmail.com';

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
      <H2 style={{ marginBottom: 24 }}>Settings</H2>
      <View style={s.layout}>
        <View style={s.nav}>
          {NAV.map((n) => (
            <Pressable
              key={n}
              style={[s.navItem, active === n && s.navItemActive]}
              onPress={() => setActive(n)}
            >
              <Text style={[s.navText, active === n && s.navTextActive, n === 'Danger zone' && { color: C.error }]}>{n}</Text>
            </Pressable>
          ))}
        </View>

        <View style={{ flex: 1, gap: 24 }}>
          <Card>
            <H3 style={{ marginBottom: 8 }}>Account</H3>
            <Row label="Profile photo" sub="Your avatar visible to matches">
              <Avatar initials={first[0] + (last[0] || '')} size={48} />
            </Row>
            <Row label="Name" sub={`${first} ${last}`}><Button label="Edit" variant="outline" size="sm" /></Row>
            <Row label="Email" sub={`${email} · ✓ Verified`}><Button label="Change" variant="outline" size="sm" /></Row>
            <Row label="Phone" sub="+1 (•••) •••-4891 · ✓ Verified"><Button label="Change" variant="outline" size="sm" /></Row>
            <Row label="Mode" sub="Switch between renter and host">
              <View style={{ flexDirection: 'row', backgroundColor: C.bg2, borderRadius: 999, padding: 4 }}>
                <View style={[s.modeTab, { backgroundColor: C.primary }]}><Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>Renter</Text></View>
                <View style={s.modeTab}><Text style={{ color: C.ink3, fontSize: 13, fontWeight: '600' }}>Host</Text></View>
              </View>
            </Row>
          </Card>

          <Card>
            <H3 style={{ marginBottom: 8 }}>Preferences</H3>
            <Row label="Theme" sub="Choose your color scheme">
              <View style={{ flexDirection: 'row', backgroundColor: C.bg2, borderRadius: 999, padding: 4 }}>
                <View style={[s.modeTab, { backgroundColor: C.primary }]}><Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>Auto</Text></View>
                <View style={s.modeTab}><Text style={{ color: C.ink3, fontSize: 13, fontWeight: '600' }}>Light</Text></View>
                <View style={s.modeTab}><Text style={{ color: C.ink3, fontSize: 13, fontWeight: '600' }}>Dark</Text></View>
              </View>
            </Row>
            <Row label="Language" sub="English (US)"><Button label="Change" variant="outline" size="sm" /></Row>
            <Row label="City" sub="New York, NY"><Button label="Change" variant="outline" size="sm" /></Row>
          </Card>

          <Card>
            <H3 style={{ marginBottom: 8 }}>Notifications</H3>
            <ToggleRow label="New matches" sub="When someone likes you back" defaultOn />
            <ToggleRow label="Messages" sub="New messages from your chats" defaultOn />
            <ToggleRow label="Host activity" sub="Hosts replying or new listings" defaultOn />
            <ToggleRow label="Weekly digest" sub="Summary of new matches and listings" defaultOn />
            <ToggleRow label="Marketing emails" sub="Tips, updates, and new features" />
          </Card>

          <Card>
            <H3 style={{ marginBottom: 16 }}>Subscription</H3>
            <View style={s.subCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View>
                  <Text style={{ fontSize: 14, color: 'rgba(255,255,255,0.9)' }}>Current plan</Text>
                  <Text style={{ fontSize: 24, fontWeight: '800', color: '#fff', marginVertical: 4 }}>⭐ Premium</Text>
                  <Text style={{ fontSize: 14, color: 'rgba(255,255,255,0.9)' }}>$14/mo · Renews Feb 15, 2026</Text>
                </View>
                <Pressable style={s.subManage}><Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Manage</Text></Pressable>
              </View>
            </View>
            <Row label="Boosts remaining" sub="This month">
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: 16 }}>2 of 3</Text>
            </Row>
          </Card>

          <Card style={{ borderColor: C.error, backgroundColor: 'rgba(255, 71, 87, 0.05)' }}>
            <H3 style={{ marginBottom: 8, color: C.error }}>Danger zone</H3>
            <Row label="Log out" sub="Sign out on this device">
              <Button label="Log out" variant="outline" size="sm" onPress={() => logout?.()} />
            </Row>
            <Row label="Delete account" labelColor={C.error} sub="Permanently remove your data">
              <Button label="Delete" variant="danger" size="sm" />
            </Row>
          </Card>
        </View>
      </View>
    </ScrollView>
    </WebPage>
  );
}

const Row = ({ label, sub, labelColor, children }: { label: string; sub?: string; labelColor?: string; children?: React.ReactNode }) => (
  <View style={s.row}>
    <View style={{ flex: 1 }}>
      <Text style={{ fontWeight: '600', color: labelColor || C.ink, marginBottom: 2 }}>{label}</Text>
      {sub ? <Text style={{ fontSize: 13, color: C.ink3 }}>{sub}</Text> : null}
    </View>
    {children}
  </View>
);

const ToggleRow = ({ label, sub, defaultOn }: { label: string; sub: string; defaultOn?: boolean }) => {
  const [on, setOn] = useState(!!defaultOn);
  return (
    <Row label={label} sub={sub}>
      <Pressable onPress={() => setOn(!on)} style={[s.toggle, on && { backgroundColor: C.primary }]}>
        <View style={[s.toggleDot, on && { transform: [{ translateX: 20 }] }]} />
      </Pressable>
    </Row>
  );
};

const s = StyleSheet.create({
  layout: { flexDirection: 'row', gap: 40 },
  nav: { width: 240, gap: 2 },
  navItem: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10 },
  navItemActive: { backgroundColor: C.primaryLight },
  navText: { fontSize: 14, color: C.ink2, fontWeight: '500' },
  navTextActive: { color: C.primaryDark, fontWeight: '700' },
  row: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: C.lineLight, gap: 16,
  },
  toggle: {
    width: 44, height: 24, borderRadius: 12, backgroundColor: C.bg3,
    padding: 2, justifyContent: 'center',
  },
  toggleDot: {
    width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 3px rgba(0,0,0,0.2)' } as any) : {}),
  },
  modeTab: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  subCard: {
    padding: 24, borderRadius: R.md, marginBottom: 16,
    backgroundColor: C.primary,
    ...(Platform.OS === 'web' ? ({ background: 'linear-gradient(135deg, #FF6B6B, #4ECDC4)' } as any) : {}),
  },
  subManage: { backgroundColor: 'rgba(255,255,255,0.25)', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
});
