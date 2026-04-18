import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Switch } from 'react-native';
import { A, R, AgentShell, Card, H1, H3, H4, Sub, Small, Btn, Avatar, Badge } from './_shell';

export default function WebAgentSettingsScreen() {
  const [notifyMatches, setNotifyMatches] = useState(true);
  const [notifyTours, setNotifyTours] = useState(true);
  const [notifyCommission, setNotifyCommission] = useState(true);
  const [notifyMarketing, setNotifyMarketing] = useState(false);

  return (
    <AgentShell activeKey="WebAgentSettings">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>Settings</H1>
          <Sub style={{ marginTop: 8 }}>Manage your agent profile, payouts, and preferences.</Sub>
        </View>
      </View>

      <View style={s.twoCol}>
        <View style={{ flex: 1, gap: 24 }}>
          <Card>
            <H3 style={{ marginBottom: 16 }}>Agent Profile</H3>
            <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center', marginBottom: 20 }}>
              <Avatar initials="DC" size={64} color={A.info} />
              <View style={{ flex: 1 }}>
                <H4>David Chen</H4>
                <Small>Licensed NY Agent · 4.9★ rating</Small>
                <View style={{ marginTop: 6 }}>
                  <Badge variant="success">✓ Verified License</Badge>
                </View>
              </View>
              <Btn label="Change photo" variant="outline" size="sm" />
            </View>
            <Field label="Full name">
              <TextInput defaultValue="David Chen" placeholderTextColor={A.ink4} style={s.input} />
            </Field>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Field label="Email" style={{ flex: 1 }}>
                <TextInput defaultValue="david@rhome.io" placeholderTextColor={A.ink4} style={s.input} />
              </Field>
              <Field label="Phone" style={{ flex: 1 }}>
                <TextInput defaultValue="+1 (917) 555-0182" placeholderTextColor={A.ink4} style={s.input} />
              </Field>
            </View>
            <Field label="Bio">
              <TextInput
                defaultValue="Brooklyn-based agent specializing in group leases and creative housemates."
                multiline
                placeholderTextColor={A.ink4}
                style={[s.input, { minHeight: 80, paddingTop: 10 }]}
              />
            </Field>
            <Btn label="Save changes" />
          </Card>

          <Card>
            <H3 style={{ marginBottom: 16 }}>License & Brokerage</H3>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Field label="License #" style={{ flex: 1 }}>
                <TextInput defaultValue="NY-RE-449201" placeholderTextColor={A.ink4} style={s.input} />
              </Field>
              <Field label="Brokerage" style={{ flex: 1 }}>
                <TextInput defaultValue="Citywide Realty" placeholderTextColor={A.ink4} style={s.input} />
              </Field>
            </View>
            <Field label="Service area">
              <TextInput defaultValue="Brooklyn, Queens" placeholderTextColor={A.ink4} style={s.input} />
            </Field>
          </Card>
        </View>

        <View style={{ flex: 1, gap: 24 }}>
          <Card>
            <H3 style={{ marginBottom: 16 }}>Payouts</H3>
            <View style={s.payoutBox}>
              <View style={{ flex: 1 }}>
                <Small>Pending commission</Small>
                <Text style={{ fontSize: 26, fontWeight: '800', color: A.success, marginTop: 4 }}>
                  $4,800
                </Text>
              </View>
              <Btn label="Request payout" />
            </View>
            <Field label="Payout method" style={{ marginTop: 16 }}>
              <TextInput defaultValue="Stripe Connect · ••••4429" placeholderTextColor={A.ink4} style={s.input} />
            </Field>
            <Btn label="Update payout method" variant="outline" full />
          </Card>

          <Card>
            <H3 style={{ marginBottom: 16 }}>Notifications</H3>
            <ToggleRow
              label="New group matches"
              sub="When a renter group matches a listing"
              value={notifyMatches}
              onChange={setNotifyMatches}
            />
            <ToggleRow
              label="Tour requests"
              sub="When a group requests a tour"
              value={notifyTours}
              onChange={setNotifyTours}
            />
            <ToggleRow
              label="Commission updates"
              sub="When a placement closes or pays out"
              value={notifyCommission}
              onChange={setNotifyCommission}
            />
            <ToggleRow
              label="Product news"
              sub="Tips, new features, marketing"
              value={notifyMarketing}
              onChange={setNotifyMarketing}
              last
            />
          </Card>

          <Card>
            <H3 style={{ marginBottom: 16 }}>Account</H3>
            <Btn label="Export my data" variant="outline" full style={{ marginBottom: 10 }} />
            <Btn label="Sign out" variant="outline" full />
          </Card>
        </View>
      </View>
    </AgentShell>
  );
}

function Field({ label, children, style }: { label: string; children: React.ReactNode; style?: any }) {
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: A.ink2, marginBottom: 6, letterSpacing: 0.4 }}>
        {label.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

function ToggleRow({
  label, sub, value, onChange, last,
}: { label: string; sub: string; value: boolean; onChange: (v: boolean) => void; last?: boolean }) {
  return (
    <View
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
        !last && { borderBottomWidth: 1, borderBottomColor: A.lineLight },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: A.ink }}>{label}</Text>
        <Small style={{ marginTop: 2 }}>{sub}</Small>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: A.line, true: A.primary }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  twoCol: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  input: {
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: A.line,
    backgroundColor: A.bg2, fontSize: 14, color: A.ink,
    outlineStyle: 'none',
  } as any,
  payoutBox: {
    flexDirection: 'row', alignItems: 'center', gap: 16,
    padding: 16, backgroundColor: A.bg2, borderRadius: R.md, borderWidth: 1, borderColor: A.line,
  },
});
