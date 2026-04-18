import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';

const GREEN = '#22C55E';
const PINK = '#EC4899';

type Member = { name: string; status: 'joined' | 'pending' };

const MEMBERS: Member[] = [
  { name: 'Alex Rivera (Group Lead)', status: 'joined' },
  { name: 'Jordan Kim', status: 'joined' },
  { name: 'You (pending)', status: 'pending' },
];

export default function WebGroupInviteScreen() {
  const navigation = useNavigation<any>();
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const onAccept = () => { notify('Joined Park Slope Crew'); back(); };
  const onDecline = () => { notify('Invite declined'); back(); };

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 60, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 480, alignItems: 'center' }}
      >
        <View style={s.logo}>
          <View style={[s.logoDot, { backgroundColor: C.primary }]} />
          <Text style={s.logoText}>Rhome</Text>
        </View>

        <View style={s.card}>
          <View style={s.iconCircle}>
            <Text style={{ fontSize: 28 }}>👥</Text>
          </View>
          <Text style={s.headline}>You&rsquo;ve been invited!</Text>
          <Text style={[s.groupName, { color: GREEN }]}>Park Slope Crew</Text>
          <Text style={s.lead}>Created by Alex Rivera</Text>

          <View style={s.detailRow}>
            <Text style={s.detailIcon}>👥</Text>
            <Text style={s.detailText}>2/3 members joined</Text>
          </View>
          <View style={s.detailRow}>
            <Text style={s.detailIcon}>📍</Text>
            <Text style={s.detailText}>Brooklyn, NY</Text>
          </View>

          <View style={s.membersList}>
            {MEMBERS.map((m) => (
              <View key={m.name} style={s.memberRow}>
                <View style={[s.dot, { backgroundColor: m.status === 'joined' ? GREEN : C.ink3 }]} />
                <Text style={s.memberName}>{m.name}</Text>
              </View>
            ))}
          </View>
        </View>

        <Pressable style={[s.acceptBtn, { backgroundColor: GREEN }]} onPress={onAccept}>
          <Text style={s.acceptText}>✓  Join Group</Text>
        </Pressable>
        <Pressable style={s.declineBtn} onPress={onDecline}>
          <Text style={s.declineText}>Decline</Text>
        </Pressable>

        {/* Pink reference for couple_badge tone, kept minimal — not shown */}
        {false ? <Text style={{ color: PINK }}>couple</Text> : null}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  logo: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 24 },
  logoDot: { width: 10, height: 10, borderRadius: 5 },
  logoText: { fontSize: 18, fontWeight: '800', color: C.ink },

  card: {
    width: '100%', backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: 20, padding: 24, alignItems: 'center', marginBottom: 28,
  },
  iconCircle: {
    width: 60, height: 60, borderRadius: 30,
    backgroundColor: 'rgba(34,197,94,0.12)',
    alignItems: 'center', justifyContent: 'center', marginBottom: 16,
  },
  headline: { fontSize: 22, fontWeight: '800', color: C.ink, marginBottom: 4, textAlign: 'center' },
  groupName: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  lead: { fontSize: 13, color: C.ink2, marginBottom: 16 },

  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  detailIcon: { fontSize: 14 },
  detailText: { fontSize: 13, color: C.ink2 },

  membersList: {
    width: '100%', marginTop: 16, borderTopWidth: 1, borderTopColor: C.line, paddingTop: 12,
  },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  memberName: { fontSize: 14, color: C.ink },

  acceptBtn: {
    width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 16, borderRadius: R.lg, marginBottom: 12,
  },
  acceptText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  declineBtn: { paddingVertical: 12, alignItems: 'center' },
  declineText: { color: C.ink3, fontSize: 14 },
});
