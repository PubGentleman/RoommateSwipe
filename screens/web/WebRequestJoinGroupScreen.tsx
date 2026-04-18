import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';

const PI_PURPLE = '#8B5CF6';
const FRIENDS_GREEN = '#22C55E';
const FRIENDS_GREEN_DARK = '#16A34A';
const AMBER = '#F59E0B';

type Member = {
  initial: string;
  name: string;
  occupation: string;
  age: number;
  gradient: [string, string];
};

const MEMBERS: Member[] = [
  { initial: 'A', name: 'Alex Rivera', occupation: 'Software Engineer', age: 26, gradient: ['#667EEA', '#764BA2'] },
  { initial: 'J', name: 'Jordan Kim', occupation: 'Graduate Student', age: 24, gradient: ['#F59E0B', '#EF4444'] },
];

function MemberRow({ m }: { m: Member }) {
  return (
    <View style={s.memberRow}>
      <View
        style={[
          s.avatar,
          { backgroundColor: m.gradient[0] },
          Platform.OS === 'web'
            ? ({ backgroundImage: `linear-gradient(135deg, ${m.gradient[0]}, ${m.gradient[1]})` } as any)
            : null,
        ]}
      >
        <Text style={s.avatarText}>{m.initial}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.memberName}>{m.name}</Text>
        <Text style={s.memberOcc}>{m.occupation}</Text>
      </View>
      <Text style={s.memberAge}>{m.age}</Text>
    </View>
  );
}

export default function WebRequestJoinGroupScreen() {
  const navigation = useNavigation<any>();
  const [message, setMessage] = React.useState('');
  const MAX = 200;

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const onSend = () => {
    notify('Request sent — they\u2019ll be notified');
    back();
  };

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 560 }}
      >
        <Pressable onPress={back} style={s.back}>
          <Text style={{ color: C.ink2, fontSize: 14 }}>← Back</Text>
        </Pressable>
        <Text style={s.pageTitle}>Request to Join</Text>

        {/* Group card */}
        <View style={s.card}>
          <View style={s.cardTop}>
            <View style={[s.typeBadge, { backgroundColor: 'rgba(139,92,246,0.15)' }]}>
              <Text style={[s.typeBadgeText, { color: PI_PURPLE }]}>Pi Matched</Text>
            </View>
            <Text style={[s.spotsText, { color: C.primary }]}>1 spot open</Text>
          </View>

          <Text style={s.sectionLabel}>MEMBERS</Text>
          {MEMBERS.map((m) => <MemberRow key={m.name} m={m} />)}

          <View style={s.divider} />

          <View style={s.detailItem}>
            <Text style={s.detailIcon}>📍</Text>
            <Text style={s.detailText}>Park Slope, Prospect Heights</Text>
          </View>
          <View style={s.detailItem}>
            <Text style={s.detailIcon}>💰</Text>
            <Text style={s.detailText}>$1,200–$1,800/mo</Text>
          </View>
          <View style={s.detailItem}>
            <Text style={s.detailIcon}>🏠</Text>
            <Text style={s.detailText}>3 Bedrooms</Text>
          </View>
        </View>

        {/* Compatibility */}
        <View style={s.compat}>
          <View style={s.compatHeader}>
            <Text style={{ fontSize: 14 }}>⚡</Text>
            <Text style={[s.compatScore, { color: AMBER }]}>82% Compatible</Text>
          </View>
          <Text style={s.piTake}>
            Similar sleep schedules and cleanliness standards. Budget overlap is strong. You&rsquo;d balance the group&rsquo;s neighborhood preferences nicely.
          </Text>
        </View>

        {/* Message */}
        <Text style={[s.sectionLabel, { marginTop: 20 }]}>SAY HI (OPTIONAL)</Text>
        <TextInput
          value={message}
          onChangeText={(t) => setMessage(t.slice(0, MAX))}
          placeholder="Tell them a bit about yourself..."
          placeholderTextColor={C.ink4}
          multiline
          style={s.input}
        />
        <Text style={s.charCount}>{message.length}/{MAX}</Text>

        <Pressable style={[s.sendBtn, { backgroundColor: FRIENDS_GREEN }]} onPress={onSend}
          onHoverIn={() => { /* no-op */ }}>
          <Text style={s.sendBtnText}>✉  Send Request</Text>
        </Pressable>
        <Pressable style={s.cancelBtn} onPress={back}>
          <Text style={s.cancelText}>Cancel</Text>
        </Pressable>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  back: { marginBottom: 16, alignSelf: 'flex-start' },
  pageTitle: { fontSize: 18, fontWeight: '800', color: C.ink, marginBottom: 20, textAlign: 'center' },

  card: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.lg, padding: 16, marginBottom: 14,
  },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  typeBadge: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8 },
  typeBadgeText: { fontSize: 12, fontWeight: '800' },
  spotsText: { fontSize: 13, fontWeight: '700' },

  sectionLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: C.ink3, marginBottom: 8 },

  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  avatar: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  memberName: { fontSize: 15, fontWeight: '700', color: C.ink },
  memberOcc: { fontSize: 12, color: C.ink2, marginTop: 2 },
  memberAge: { fontSize: 13, color: C.ink3 },

  divider: { height: 1, backgroundColor: C.line, marginVertical: 14 },

  detailItem: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  detailIcon: { fontSize: 14 },
  detailText: { fontSize: 14, color: C.ink },

  compat: {
    backgroundColor: 'rgba(245,158,11,0.06)', borderWidth: 1, borderColor: 'rgba(245,158,11,0.2)',
    borderRadius: R.md, padding: 14, marginBottom: 14,
  },
  compatHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  compatScore: { fontSize: 16, fontWeight: '800' },
  piTake: { fontSize: 14, color: C.ink, lineHeight: 21 },

  input: {
    width: '100%', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: C.line,
    backgroundColor: '#fff', color: C.ink, fontSize: 15, minHeight: 80,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
  },
  charCount: { fontSize: 12, color: C.ink3, textAlign: 'right', marginTop: 4, marginBottom: 20 },

  sendBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 16, borderRadius: R.lg, marginBottom: 12,
  },
  sendBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  cancelBtn: { paddingVertical: 12, alignItems: 'center' },
  cancelText: { color: C.ink2, fontSize: 14 },
});
