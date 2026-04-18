import React from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { A, R, Btn, H3, Sub, Small } from './_shell';

const BENEFITS = [
  { icon: '👥', text: 'Reach thousands of verified renters actively looking' },
  { icon: '💰', text: 'No listing fees — free to post and manage' },
  { icon: '⚡', text: 'Smart AI matching connects your listings to ideal tenants' },
  { icon: '🔔', text: 'Instant notifications when renters show interest' },
];

const STATES = [
  { v: 'NY', l: 'New York (NY)' }, { v: 'CA', l: 'California (CA)' }, { v: 'TX', l: 'Texas (TX)' },
  { v: 'FL', l: 'Florida (FL)' }, { v: 'IL', l: 'Illinois (IL)' },
];

export default function WebAgentOnboardingScreen() {
  const nav = useNavigation<any>();
  const [state, setState] = React.useState('NY');
  const [license, setLicense] = React.useState('NY-12345678');
  const [agency, setAgency] = React.useState('RE/MAX Metro');
  const [open, setOpen] = React.useState(false);

  return (
    <View style={{ flex: 1, backgroundColor: A.bg2, alignItems: 'center', justifyContent: 'center', minHeight: '100%' as any }}>
      <ScrollView contentContainerStyle={{ padding: 24, alignItems: 'center', flexGrow: 1, justifyContent: 'center' }} style={{ flex: 1, alignSelf: 'stretch' }}>
        <View style={s.container}>
          <Text style={s.step}>STEP 2 OF 4</Text>

          <View style={{ alignItems: 'center', marginBottom: 32 }}>
            <View style={s.iconBadge}><Text style={{ fontSize: 28 }}>🏆</Text></View>
            <Text style={{ fontSize: 24, fontWeight: '800', color: A.ink, marginBottom: 8 }}>Agent Details</Text>
            <Sub style={{ textAlign: 'center' }}>Verify your credentials to build trust with renters.</Sub>
          </View>

          <View style={s.verifiedBanner}>
            <Text style={{ fontSize: 18, color: '#1E9B5F' }}>✓</Text>
            <Text style={{ fontSize: 14, fontWeight: '700', color: '#1E9B5F' }}>License Verified</Text>
          </View>

          <Text style={s.label}>Licensing State</Text>
          <Pressable style={s.input} onPress={() => setOpen(!open)}>
            <Text style={{ fontSize: 15, color: A.ink, flex: 1 }}>{STATES.find((x) => x.v === state)?.l}</Text>
            <Text style={{ fontSize: 12, color: A.ink2 }}>▼</Text>
          </Pressable>
          {open ? (
            <View style={s.dropdown}>
              {STATES.map((st) => (
                <Pressable key={st.v} style={s.dropItem} onPress={() => { setState(st.v); setOpen(false); }}>
                  <Text style={{ fontSize: 14, color: A.ink }}>{st.l}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <Text style={s.label}>License Number</Text>
          <TextInput
            value={license}
            onChangeText={setLicense}
            placeholder="NY-12345678"
            placeholderTextColor={A.ink4}
            style={s.input}
          />
          <Small style={{ marginTop: 6, marginBottom: 24 }}>Enter your license number exactly as it appears on your license</Small>

          <Text style={s.label}>Agency / Brokerage</Text>
          <TextInput
            value={agency}
            onChangeText={setAgency}
            placeholder="RE/MAX Metro"
            placeholderTextColor={A.ink4}
            style={[s.input, { marginBottom: 24 }]}
          />

          <Text style={s.label}>License Document</Text>
          <View style={[s.uploadBox, s.uploadBoxDone]}>
            <Text style={{ fontSize: 32, color: A.success, marginBottom: 12 }}>✓</Text>
            <Text style={{ fontSize: 15, fontWeight: '700', color: A.success, marginBottom: 4 }}>License uploaded</Text>
            <Small>Photo or PDF — Optional but speeds up verification</Small>
          </View>

          <Btn label="Continue" onPress={() => { try { nav.navigate('WebAgentDashboard' as any); } catch { /* no-op */ } }} full style={{ marginTop: 32, paddingVertical: 14 }} />

          <View style={{ marginTop: 32, paddingTop: 32, borderTopWidth: 1, borderTopColor: A.line }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: A.ink, textAlign: 'center', marginBottom: 20 }}>Why list on Rhome?</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {BENEFITS.map((b) => (
                <View key={b.text} style={{ width: '50%', alignItems: 'center', padding: 8, gap: 8 }}>
                  <View style={s.benIcon}><Text style={{ fontSize: 20, color: '#6C63FF' }}>{b.icon}</Text></View>
                  <Text style={{ fontSize: 13, color: A.ink, textAlign: 'center', lineHeight: 18, fontWeight: '500' }}>{b.text}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { width: '100%', maxWidth: 480, backgroundColor: A.bg, borderRadius: R.lg, padding: 40, ...(Platform.OS === 'web' ? ({ boxShadow: '0 4px 16px rgba(15,23,42,0.06)' } as any) : {}) },
  step: { textAlign: 'center', marginBottom: 32, fontSize: 12, fontWeight: '700', color: A.ink2, letterSpacing: 1 },
  iconBadge: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(245,158,11,0.12)', marginBottom: 16 },
  verifiedBanner: { marginBottom: 32, padding: 16, borderRadius: R.md, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(62,207,142,0.12)' },
  label: { fontSize: 14, fontWeight: '700', color: A.ink, marginBottom: 8 },
  input: { width: '100%', paddingHorizontal: 16, paddingVertical: 12, borderRadius: R.sm, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg, fontSize: 15, color: A.ink, flexDirection: 'row', alignItems: 'center' },
  dropdown: { borderWidth: 1, borderColor: A.line, borderRadius: R.sm, backgroundColor: A.bg, marginTop: 4, marginBottom: 8 },
  dropItem: { padding: 12, borderBottomWidth: 1, borderBottomColor: A.lineLight },
  uploadBox: { borderWidth: 2, borderColor: A.line, borderRadius: R.md, padding: 32, alignItems: 'center', backgroundColor: A.bg, ...(Platform.OS === 'web' ? ({ borderStyle: 'dashed' as any } as any) : { borderStyle: 'dashed' }) },
  uploadBoxDone: { borderColor: A.success, backgroundColor: 'rgba(62,207,142,0.08)' },
  benIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(108,99,255,0.12)', alignItems: 'center', justifyContent: 'center' },
});
