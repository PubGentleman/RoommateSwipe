import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

const PI_PURPLE = '#A855F7';
const GREEN = '#4ADE80';
const GREEN_DARK = '#22C55E';
const GOLD = '#FBBF24';
const RED = '#F87171';

type Candidate = {
  id: string;
  initial: string;
  name: string;
  sub: string;
  score: number;
  scoreColor: string;
  insight: string;
  location: string;
  budget: string;
  baseApprovals: number;
  gradient: [string, string];
  initialVote?: 'approved' | 'passed';
};

const CANDIDATES: Candidate[] = [
  {
    id: 'morgan',
    initial: 'M',
    name: 'Morgan Lee',
    sub: '25 · Marketing Manager',
    score: 86,
    scoreColor: GREEN,
    insight:
      'Morgan has a similar early-morning routine and shares the group\u2019s preference for a clean, organized kitchen. Strong budget alignment at $1,400/mo.',
    location: 'Park Slope, Prospect Heights',
    budget: '$1,400/mo',
    baseApprovals: 1,
    gradient: ['#667EEA', '#764BA2'],
  },
  {
    id: 'riley',
    initial: 'R',
    name: 'Riley Patel',
    sub: '27 · UX Researcher',
    score: 71,
    scoreColor: GOLD,
    insight:
      'Riley\u2019s slightly later schedule balances the group. They bring flexibility on neighborhoods and have strong social skills for shared living.',
    location: 'Crown Heights',
    budget: '$1,300/mo',
    baseApprovals: 1,
    gradient: ['#F59E0B', '#EF4444'],
    initialVote: 'approved',
  },
  {
    id: 'kai',
    initial: 'K',
    name: 'Kai Nguyen',
    sub: '30 · Freelance Writer',
    score: 52,
    scoreColor: RED,
    insight:
      'Kai works night hours which creates a schedule gap. Budget is on the lower end of the range but livable.',
    location: 'Bushwick',
    budget: '$1,100/mo',
    baseApprovals: 0,
    gradient: ['#6B7280', '#374151'],
    initialVote: 'passed',
  },
];

type Vote = 'approved' | 'passed' | undefined;

function StatChip({ icon, label }: { icon: string; label: string }) {
  return (
    <View style={s.statChip}>
      <Text style={{ fontSize: 12 }}>{icon}</Text>
      <Text style={s.statChipText}>{label}</Text>
    </View>
  );
}

function CandidateCard({
  c,
  vote,
  onApprove,
  onPass,
}: {
  c: Candidate;
  vote: Vote;
  onApprove: () => void;
  onPass: () => void;
}) {
  const approvals = c.baseApprovals + (vote === 'approved' ? 1 : 0);
  return (
    <View style={s.card}>
      <View style={s.top}>
        <View
          style={[
            s.avatar,
            { backgroundColor: c.gradient[0] },
            Platform.OS === 'web'
              ? ({ backgroundImage: `linear-gradient(135deg, ${c.gradient[0]}, ${c.gradient[1]})` } as any)
              : null,
          ]}
        >
          <Text style={s.avatarText}>{c.initial}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.name}>{c.name}</Text>
          <Text style={s.sub}>{c.sub}</Text>
        </View>
        <View style={[s.scoreRing, { borderColor: c.scoreColor }]}>
          <Text style={[s.scoreVal, { color: c.scoreColor }]}>{c.score}%</Text>
        </View>
      </View>

      <View style={s.insightBox}>
        <Text style={s.insightLabel}>π What they bring to the group</Text>
        <Text style={s.insightText}>{c.insight}</Text>
      </View>

      <View style={s.chipRow}>
        <StatChip icon="📍" label={c.location} />
        <StatChip icon="💰" label={c.budget} />
      </View>

      {vote === undefined ? (
        <View style={s.voteRow}>
          <Pressable style={[s.voteBtn, { backgroundColor: GREEN }]} onPress={onApprove}>
            <Text style={[s.voteBtnText, { color: '#fff' }]}>✓  Approve</Text>
          </Pressable>
          <Pressable style={[s.voteBtn, { backgroundColor: C.bg2 }]} onPress={onPass}>
            <Text style={[s.voteBtnText, { color: C.ink2, fontWeight: '600' }]}>Pass</Text>
          </Pressable>
        </View>
      ) : null}

      {vote === 'approved' ? (
        <View style={[s.votedBanner, { backgroundColor: 'rgba(74,222,128,0.12)' }]}>
          <Text style={{ fontSize: 14 }}>✅</Text>
          <Text style={[s.votedText, { color: GREEN_DARK }]}>You approved</Text>
        </View>
      ) : null}

      {vote === 'passed' ? (
        <View style={[s.votedBanner, { backgroundColor: C.bg2 }]}>
          <Text style={{ fontSize: 14 }}>❌</Text>
          <Text style={[s.votedText, { color: C.ink3 }]}>You passed</Text>
        </View>
      ) : null}

      <Text style={s.voteCount}>
        {approvals} {approvals === 1 ? 'approval' : 'approvals'} so far
      </Text>
    </View>
  );
}

export default function WebPiReplacementVoteScreen() {
  const navigation = useNavigation<any>();
  const initialVotes: Record<string, Vote> = React.useMemo(() => {
    const map: Record<string, Vote> = {};
    CANDIDATES.forEach((c) => { map[c.id] = c.initialVote; });
    return map;
  }, []);
  const [votes, setVotes] = React.useState<Record<string, Vote>>(initialVotes);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const onApprove = (c: Candidate) => {
    setVotes((v) => ({ ...v, [c.id]: 'approved' }));
    notify(`Approved ${c.name}`);
  };
  const onPass = (c: Candidate) => {
    setVotes((v) => ({ ...v, [c.id]: 'passed' }));
    notify(`Passed on ${c.name}`);
  };
  const onDissolve = () => {
    if (confirmAction('Dissolve the group? Everyone will be notified and Pi will start fresh.')) {
      notify('Group dissolved');
      back();
    }
  };

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 32, alignSelf: 'center', width: '100%', maxWidth: 640 }}
      >
        <View style={s.header}>
          <Pressable onPress={back} style={s.backBtn}>
            <Text style={{ fontSize: 18, color: C.ink2 }}>←</Text>
          </Pressable>
          <View style={s.headerTitleRow}>
            <Text style={[s.headerTitle, { color: C.primary }]}>π</Text>
            <Text style={s.headerTitle}>Pi found a replacement</Text>
          </View>
        </View>
        <Text style={s.subheader}>Taylor passed — here&rsquo;s who Pi thinks would be a great fit</Text>

        <View style={s.deadline}>
          <Text style={{ fontSize: 16 }}>⏰</Text>
          <Text style={s.deadlineText}>22h 15m left to vote</Text>
        </View>

        {CANDIDATES.map((c) => (
          <CandidateCard
            key={c.id}
            c={c}
            vote={votes[c.id]}
            onApprove={() => onApprove(c)}
            onPass={() => onPass(c)}
          />
        ))}

        <Pressable onPress={onDissolve} style={s.dissolve}>
          <Text style={s.dissolveText}>Dissolve group — I&rsquo;d rather start fresh</Text>
        </Pressable>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  backBtn: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: C.bg2,
    alignItems: 'center', justifyContent: 'center',
  },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { fontSize: 20, fontWeight: '700', color: C.ink },
  subheader: { fontSize: 14, color: C.ink2, lineHeight: 22, marginBottom: 20, paddingLeft: 52 },

  deadline: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.md, paddingVertical: 12, paddingHorizontal: 16, marginBottom: 24,
  },
  deadlineText: { fontSize: 14, fontWeight: '700', color: PI_PURPLE },

  card: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.lg, padding: 20, marginBottom: 16,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 14 },
  avatar: {
    width: 56, height: 56, borderRadius: 28,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: '700', fontSize: 22 },
  name: { fontSize: 16, fontWeight: '700', color: C.ink },
  sub: { fontSize: 13, color: C.ink2, marginTop: 2 },
  scoreRing: {
    width: 50, height: 50, borderRadius: 25, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  scoreVal: { fontSize: 13, fontWeight: '800' },

  insightBox: {
    backgroundColor: 'rgba(168,85,247,0.08)', borderRadius: R.md,
    paddingVertical: 12, paddingHorizontal: 14, marginBottom: 14,
  },
  insightLabel: { fontSize: 12, fontWeight: '700', color: PI_PURPLE, marginBottom: 4 },
  insightText: { fontSize: 13, color: C.ink2, lineHeight: 21 },

  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  statChip: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 5, paddingHorizontal: 10, borderRadius: R.sm, backgroundColor: C.bg2,
  },
  statChipText: { fontSize: 12, color: C.ink2 },

  voteRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  voteBtn: {
    flex: 1, paddingVertical: 12, alignItems: 'center', justifyContent: 'center',
    borderRadius: R.md,
  },
  voteBtnText: { fontSize: 14, fontWeight: '700' },

  votedBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 10, paddingHorizontal: 14, borderRadius: R.md, marginTop: 4,
  },
  votedText: { fontSize: 14, fontWeight: '700' },

  voteCount: { textAlign: 'center', fontSize: 13, color: C.ink3, marginTop: 10 },

  dissolve: { paddingVertical: 20, alignItems: 'center', marginTop: 16 },
  dissolveText: { fontSize: 14, color: RED },
});
