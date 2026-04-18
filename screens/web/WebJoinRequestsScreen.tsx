import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';

const PI_PURPLE = '#8B5CF6';
const GREEN = '#22C55E';
const AMBER = '#F59E0B';

type Decision = 'approved' | 'declined' | undefined;

type Request = {
  id: string;
  initial: string;
  name: string;
  detail: string;
  timeRemaining: string;
  bio?: string;
  compat: number;
  piTake?: string;
  message?: string;
  votingProgress?: string;
  initialDecision?: Decision;
  gradient: [string, string];
};

const REQUESTS: Request[] = [
  {
    id: 'r1',
    initial: 'M',
    name: 'Morgan Lee',
    detail: '25 · Marketing Manager',
    timeRemaining: '36h remaining',
    bio: 'Looking for a chill roommate situation in Brooklyn. Early riser, clean, and love cooking for the house.',
    compat: 84,
    piTake:
      'Morgan\u2019s schedule aligns well with the group. Budget is mid-range and cleanliness expectations match. Would fill the cooking-lover gap.',
    message:
      '\u201CHey! I saw your group is looking for a 3rd. I\u2019m super tidy and love Park Slope. Would be great to connect!\u201D',
    votingProgress: '1 of 2 members voted',
    gradient: ['#667EEA', '#764BA2'],
  },
  {
    id: 'r2',
    initial: 'R',
    name: 'Riley Patel',
    detail: '27 · UX Researcher',
    timeRemaining: '12h remaining',
    bio: 'Night owl creative type. I keep my space clean and love board game nights.',
    compat: 71,
    piTake:
      'Schedule mismatch with the group\u2019s early risers. But strong cleanliness fit and social compatibility.',
    initialDecision: 'approved',
    gradient: ['#F59E0B', '#EF4444'],
  },
  {
    id: 'r3',
    initial: 'K',
    name: 'Kai Nguyen',
    detail: '30 · Freelance Writer',
    timeRemaining: '44h remaining',
    compat: 65,
    gradient: ['#4ADE80', '#3B82F6'],
  },
];

function Avatar({ initial, gradient }: { initial: string; gradient: [string, string] }) {
  return (
    <View
      style={[
        s.photo,
        { backgroundColor: gradient[0] },
        Platform.OS === 'web'
          ? ({ backgroundImage: `linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})` } as any)
          : null,
      ]}
    >
      <Text style={s.photoText}>{initial}</Text>
    </View>
  );
}

function RequestCard({ r }: { r: Request }) {
  const [decision, setDecision] = React.useState<Decision>(r.initialDecision);

  const onDecide = (d: 'approved' | 'declined') => {
    setDecision(d);
    notify(d === 'approved' ? `Approved ${r.name}` : `Declined ${r.name}`);
  };

  return (
    <View style={s.card}>
      <View style={s.header}>
        <Avatar initial={r.initial} gradient={r.gradient} />
        <View style={{ flex: 1 }}>
          <Text style={s.name}>{r.name}</Text>
          <Text style={s.detail}>{r.detail}</Text>
        </View>
        <Text style={s.timeRemaining}>{r.timeRemaining}</Text>
      </View>

      {r.bio ? <Text style={s.bio}>{r.bio}</Text> : null}

      <View style={s.compatRow}>
        <Text style={{ fontSize: 13 }}>⚡</Text>
        <Text style={[s.compatText, { color: AMBER }]}>{r.compat}% compatible</Text>
      </View>

      {r.piTake ? (
        <View style={s.piBox}>
          <Text style={[s.piLabel, { color: PI_PURPLE }]}>PI&rsquo;S TAKE</Text>
          <Text style={s.piText}>{r.piTake}</Text>
        </View>
      ) : null}

      {r.message ? (
        <View style={s.messageBox}>
          <Text style={[s.messageIcon, { color: C.ink3 }]}>💬</Text>
          <Text style={s.messageText}>{r.message}</Text>
        </View>
      ) : null}

      {r.votingProgress && !decision ? (
        <Text style={s.votingProgress}>{r.votingProgress}</Text>
      ) : null}

      {decision ? (
        <View style={s.votedBanner}>
          <Text style={{ fontSize: 14 }}>✅</Text>
          <Text style={[s.votedText, { color: GREEN }]}>You&rsquo;ve voted</Text>
        </View>
      ) : (
        <View style={s.actionRow}>
          <Pressable style={s.declineBtn} onPress={() => onDecide('declined')}>
            <Text style={s.declineText}>Decline</Text>
          </Pressable>
          <Pressable style={[s.approveBtn, { backgroundColor: GREEN }]} onPress={() => onDecide('approved')}>
            <Text style={s.approveText}>Approve</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

export default function WebJoinRequestsScreen() {
  const navigation = useNavigation<any>();
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 640 }}
      >
        <Pressable onPress={back} style={s.back}>
          <Text style={{ color: C.ink2, fontSize: 14 }}>← Back</Text>
        </Pressable>
        <Text style={s.pageTitle}>Join Requests</Text>

        {REQUESTS.map((r) => <RequestCard key={r.id} r={r} />)}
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

  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  photo: {
    width: 50, height: 50, borderRadius: 25,
    alignItems: 'center', justifyContent: 'center',
  },
  photoText: { color: '#fff', fontWeight: '700', fontSize: 20 },
  name: { fontSize: 17, fontWeight: '700', color: C.ink },
  detail: { fontSize: 13, color: C.ink2, marginTop: 2 },
  timeRemaining: { fontSize: 12, color: C.ink3 },

  bio: { fontSize: 14, color: C.ink, lineHeight: 21, marginBottom: 10 },

  compatRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  compatText: { fontSize: 13, fontWeight: '700' },

  piBox: { backgroundColor: C.bg2, borderRadius: 10, padding: 12, marginBottom: 10 },
  piLabel: { fontSize: 12, fontWeight: '800', marginBottom: 4, letterSpacing: 0.4 },
  piText: { fontSize: 14, color: C.ink, lineHeight: 21 },

  messageBox: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    backgroundColor: C.bg2, borderRadius: 10, padding: 12, marginBottom: 10,
  },
  messageIcon: { fontSize: 14, marginTop: 2 },
  messageText: { fontSize: 14, color: C.ink, lineHeight: 21, fontStyle: 'italic', flex: 1 },

  votingProgress: { fontSize: 12, color: C.ink3, marginBottom: 12 },

  votedBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: C.bg2, borderRadius: 12, padding: 12,
  },
  votedText: { fontSize: 14, fontWeight: '700' },

  actionRow: { flexDirection: 'row', gap: 10 },
  declineBtn: {
    flex: 1, paddingVertical: 12, borderRadius: 12,
    borderWidth: 1, borderColor: C.line, backgroundColor: 'transparent',
    alignItems: 'center',
  },
  declineText: { color: C.ink2, fontSize: 15, fontWeight: '600' },
  approveBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
  approveText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
