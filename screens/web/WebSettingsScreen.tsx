import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

type Toggles = { push: boolean; email: boolean; matches: boolean; group: boolean; host: boolean; show: boolean; online: boolean; receipts: boolean };

export default function WebSettingsScreen() {
  const navigation = useNavigation<any>();
  const { user, logout } = useAuth();
  const [t, setT] = React.useState<Toggles>({ push: true, email: true, matches: true, group: true, host: true, show: true, online: false, receipts: true });
  const set = (k: keyof Toggles) => setT((s) => ({ ...s, [k]: !s[k] }));
  const go = (k: string, p?: any) => { try { navigation.navigate(k as any, p); } catch { /* no-op */ } };

  const onLogout = () => {
    if (confirmAction('Log out of all devices?')) {
      try { logout(); } catch { /* no-op */ }
    }
  };
  const onDelete = () => {
    if (confirmAction('Permanently delete your account? This cannot be undone.')) {
      notify('Account deletion requested');
    }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 800, alignSelf: 'center', width: '100%' }}>
        <H2 style={{ marginBottom: 24 }}>Settings</H2>

        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 14 }}>Account</H3>
          <Field label="Name" value={`${user?.profileData?.first_name || 'Errol'} ${user?.profileData?.last_name || 'Brown'}`} action="Edit" onPress={() => go('Profile', { screen: 'EditProfile' })} />
          <Field label="Email" value={user?.email || 'errol@example.com'} action="Edit" onPress={() => notify('Email change requires verification')} />
          <Field label="Phone" value="Verify your phone number" action="Verify" actionVariant="outline" onPress={() => notify('Verification code sent')} />
          <Field label="Password" value="Last changed 3 months ago" action="Change" onPress={() => notify('Password reset email sent')} last />
        </Card>

        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 14 }}>Notifications</H3>
          <Toggle label="Push notifications" value={t.push} onPress={() => set('push')} />
          <Toggle label="Email updates" value={t.email} onPress={() => set('email')} />
          <Toggle label="Match alerts" value={t.matches} onPress={() => set('matches')} />
          <Toggle label="Group activity" value={t.group} onPress={() => set('group')} />
          <Toggle label="Host messages" value={t.host} onPress={() => set('host')} last />
        </Card>

        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 14 }}>Privacy</H3>
          <Toggle label="Show profile in search" value={t.show} onPress={() => set('show')} />
          <Toggle label="Show online status" value={t.online} onPress={() => set('online')} />
          <Toggle label="Read receipts" value={t.receipts} onPress={() => set('receipts')} last />
        </Card>

        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 14 }}>Subscription</H3>
          <View style={s.subBox}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>Renter Plus</Text>
                <Sub style={{ marginTop: 2 }}>$9.99/month</Sub>
              </View>
              <Badge variant="success">Active</Badge>
            </View>
            <Sub style={{ marginVertical: 12 }}>Unlimited matches, priority support, and advanced filters</Sub>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label="Manage" variant="outline" size="sm" onPress={() => go('Profile', { screen: 'ManageSubscription' })} style={{ flex: 1 }} />
              <Button label="Cancel" variant="ghost" size="sm" onPress={() => { if (confirmAction('Cancel your subscription?')) notify('Subscription will end on the next billing date'); }} style={{ flex: 1 }} />
            </View>
          </View>
        </Card>

        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 14 }}>Support</H3>
          {[
            { l: 'Help center', f: () => notify('Opening help center') },
            { l: 'Report a bug', f: () => notify('Bug report form coming up') },
            { l: 'Terms of service', f: () => notify('Opening terms') },
            { l: 'Privacy policy', f: () => notify('Opening privacy policy') },
          ].map((it, i, arr) => (
            <Pressable key={it.l} onPress={it.f} style={[s.linkRow, i < arr.length - 1 && { borderBottomWidth: 1, borderBottomColor: C.lineLight }]}>
              <Text style={{ fontWeight: '600', color: C.ink, fontSize: 14 }}>{it.l}</Text>
              <Text style={{ color: C.ink4, fontSize: 16 }}>→</Text>
            </Pressable>
          ))}
        </Card>

        <Card style={{ borderColor: C.error }}>
          <H3 style={{ marginBottom: 14, color: C.error }}>Danger Zone</H3>
          <View style={{ gap: 8 }}>
            <Button label="Log out of all devices" variant="outline" full onPress={onLogout} />
            <Button label="Delete account" variant="danger" full onPress={onDelete} />
          </View>
        </Card>
      </ScrollView>
    </WebPage>
  );
}

function Field({ label, value, action, actionVariant = 'ghost', onPress, last }: { label: string; value: string; action: string; actionVariant?: 'ghost' | 'outline'; onPress: () => void; last?: boolean }) {
  return (
    <View style={[s.fieldRow, !last && { borderBottomWidth: 1, borderBottomColor: C.lineLight }]}>
      <View>
        <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>{label}</Text>
        <Sub style={{ marginTop: 2 }}>{value}</Sub>
      </View>
      <Button label={action} size="sm" variant={actionVariant} onPress={onPress} />
    </View>
  );
}

function Toggle({ label, value, onPress, last }: { label: string; value: boolean; onPress: () => void; last?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[s.fieldRow, !last && { borderBottomWidth: 1, borderBottomColor: C.lineLight }]}>
      <Text style={{ fontWeight: '500', color: C.ink, fontSize: 14 }}>{label}</Text>
      <View style={[s.switch, value && { backgroundColor: C.primary }]}>
        <View style={[s.knob, value ? { right: 2 } : { left: 2 }]} />
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  fieldRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14 },
  switch: { width: 44, height: 24, borderRadius: 12, backgroundColor: C.line, position: 'relative' as any },
  knob: { position: 'absolute' as any, top: 2, width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff' },
  subBox: { padding: 16, backgroundColor: C.bg2, borderRadius: 12 },
  linkRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14 },
});
