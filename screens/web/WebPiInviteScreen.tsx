import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

const PI_PURPLE = '#A855F7';
const SCORE_GREEN = '#4ADE80';
const SCORE_GOLD = '#FBBF24';
const RED = '#F87171';

type Member = {
  initial: string;
  name: string;
  sub: string;
  insight: string;
  score: number;
  scoreColor: string;
  gradient: [string, string];
};

const MEMBERS: Member[] = [
  {
    initial: 'A',
    name: 'Alex Rivera',
    sub: '26 · Software Engineer',
    insight:
      'Shares your early-bird schedule and moderate cleanliness preferences. Both of you prefer Park Slope.',
    score: 91,
    scoreColor: SCORE_GREEN,
    gradient: ['#667EEA', '#764BA2'],
  },
  {
    initial: 'J',
    name: 'Jordan Kim',
    sub: '24 · Graduate Student',
    insight:
      'Very compatible study/work schedule. Prefers quiet evenings, which aligns with the group\u2019s lifestyle.',
    score: 85,
    scoreColor: SCORE_GREEN,
    gradient: ['#F59E0B', '#EF4444'],
  },
  {
    initial: 'S',
    name: 'Sam Chen',
    sub: '28 · Product Designer',
    insight:
      'Freelance schedule means slightly different hours, but shared cleanliness values and Park Slope interest.',
    score: 72,
    scoreColor: SCORE_GOLD,
    gradient: ['#4ADE80', '#3B82F6'],
  },
];

function MemberRow({ m }: { m: Member }) {
  return (
    <View style={s.memberRow}>
      <View
        style={[
          s.memberPhoto,
          { backgroundColor: m.gradient[0] },
          Platform.OS === 'web'
            ? ({ backgroundImage: `linear-gradient(135deg, ${m.gradient[0]}, ${m.gradient[1]})` } as any)
            : null,
        ]}
      >
        <Text style={s.memberPhotoText}>{m.initial}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.memberName}>{m.name}</Text>
        <Text style={s.memberSub}>{m.sub}</Text>
        <View style={s.memberInsight}>
          <Text style={s.memberInsightText}>
            <Text style={{ color: PI_PURPLE, fontWeight: '700', fontSize: 11 }}>π Insight: </Text>
            {m.insight}
          </Text>
        </View>
      </View>
      <View style={[s.memberScore, { borderColor: m.scoreColor }]}>
        <Text style={[s.memberScoreText, { color: m.scoreColor }]}>{m.score}%</Text>
      </View>
    </View>
  );
}

function SummaryRow({ icon, label, value, last }: { icon: string; label: string; value: string; last?: boolean }) {
  return (
    <View style={[s.summaryRow, !last && s.summaryDivider]}>
      <View style={s.summaryLabel}>
        <Text style={{ fontSize: 13 }}>{icon}</Text>
        <Text style={{ fontSize: 13, color: C.ink2 }}>{label}</Text>
      </View>
      <Text style={s.summaryValue}>{value}</Text>
    </View>
  );
}

export default function WebPiInviteScreen() {
  const navigation = useNavigation<any>();
  const onDecline = () => {
    if (confirmAction('Decline this invite? Pi will look for another match.')) {
      notify('Invite declined');
      try { navigation.goBack(); } catch { /* no-op */ }
    }
  };
  const onAccept = () => {
    notify('You joined the group — opening group chat');
    try { navigation.navigate('WebGroups' as any); } catch { /* no-op */ }
  };
  const onExtend = () => notify('Got it — you have 24 more hours to respond');

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 16, alignSelf: 'center', width: '100%', maxWidth: 680 }}
      >
        {/* Hero */}
        <View
          style={[
            s.hero,
            Platform.OS === 'web'
              ? ({ backgroundImage: 'linear-gradient(135deg, #1A1A2E 0%, #16213E 100%)' } as any)
              : null,
          ]}
        >
          <View style={s.heroIcon}>
            <Text style={{ fontSize: 28, color: '#FF6B5B', fontWeight: '800' }}>π</Text>
          </View>
          <Text style={s.heroTitle}>Pi found you a group!</Text>
          <Text style={s.heroSub}>
            Based on your profile, lifestyle, and preferences, Pi assembled a roommate group that&rsquo;s a great fit for you.
          </Text>
        </View>

        {/* Score gauge */}
        <View style={s.scoreGauge}>
          <View style={s.scoreCircle}>
            <Text style={s.scoreValue}>87</Text>
            <Text style={s.scoreLabel}>MATCH</Text>
          </View>
          <Text style={s.scoreCaption}>Group compatibility score</Text>
        </View>

        {/* Countdown */}
        <View style={s.countdown}>
          <View style={s.countdownLeft}>
            <Text style={{ fontSize: 16 }}>⏰</Text>
            <Text style={s.countdownText}>36h 24m left to respond</Text>
          </View>
          <Pressable onPress={onExtend}>
            <Text style={s.countdownExtend}>I need more time (+24h)</Text>
          </Pressable>
        </View>

        {/* Risk banner */}
        <View style={s.risk}>
          <Text style={{ fontSize: 14 }}>⚠️</Text>
          <Text style={s.riskText}>1 member hasn&rsquo;t responded yet — group may change if they decline</Text>
        </View>

        {/* Members */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>👥 Your Group (3 members)</Text>
          {MEMBERS.map((m) => <MemberRow key={m.name} m={m} />)}
        </View>

        {/* Summary */}
        <View style={s.summaryCard}>
          <Text style={s.summaryHeader}>Group Details</Text>
          <SummaryRow icon="💰" label="Budget range" value="$1,200 – $1,800 /mo each" />
          <SummaryRow icon="🛏" label="Apartment size" value="3 Bedrooms" />
          <SummaryRow icon="📅" label="Move-in window" value="Jun 1 – Jul 15" />
          <SummaryRow icon="⚥" label="Gender" value="Mixed" last />
        </View>

        {/* Neighborhoods */}
        <View style={{ marginBottom: 16 }}>
          <Text style={s.subHeader}>Preferred Neighborhoods</Text>
          <View style={s.tagRow}>
            {['Park Slope', 'Prospect Heights', 'Crown Heights'].map((n) => (
              <View key={n} style={s.tag}>
                <Text style={s.tagText}>{n}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Pi rationale */}
        <View style={s.piCard}>
          <Text style={s.piLabel}>π Why Pi built this group</Text>
          <Text style={s.piText}>
            All three members share early-bird schedules and moderate cleanliness preferences. Budget overlap is strong with a shared interest in Park Slope. High lifestyle compatibility across the board — this group has one of the highest match scores Pi has assembled this week.
          </Text>
        </View>

        {/* Actions */}
        <View style={s.actionBar}>
          <Pressable style={s.declineBtn} onPress={onDecline}>
            <Text style={s.declineText}>Decline</Text>
          </Pressable>
          <Pressable style={s.acceptBtn} onPress={onAccept}>
            <Text style={s.acceptText}>Accept &amp; Join</Text>
          </Pressable>
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  hero: {
    backgroundColor: '#1A1A2E',
    borderRadius: R.xl, padding: 32, marginBottom: 24, alignItems: 'center',
  },
  heroIcon: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: 'rgba(255,107,91,0.2)',
    alignItems: 'center', justifyContent: 'center', marginBottom: 16,
  },
  heroTitle: { fontSize: 24, fontWeight: '800', color: '#fff', marginBottom: 8, textAlign: 'center' },
  heroSub: {
    fontSize: 14, color: 'rgba(255,255,255,0.6)', textAlign: 'center',
    maxWidth: 400, lineHeight: 22,
  },

  scoreGauge: { alignItems: 'center', marginBottom: 24 },
  scoreCircle: {
    width: 100, height: 100, borderRadius: 50, borderWidth: 4, borderColor: SCORE_GREEN,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(74,222,128,0.06)',
  },
  scoreValue: { fontSize: 32, fontWeight: '800', color: SCORE_GREEN },
  scoreLabel: { fontSize: 11, color: C.ink3, letterSpacing: 1, fontWeight: '700' },
  scoreCaption: { fontSize: 13, color: C.ink2, marginTop: 8 },

  countdown: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.md, paddingVertical: 12, paddingHorizontal: 16, marginBottom: 20, gap: 12,
  },
  countdownLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  countdownText: { fontSize: 14, fontWeight: '700', color: C.ink },
  countdownExtend: { fontSize: 13, color: C.info, fontWeight: '600' },

  risk: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(251,191,36,0.1)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.25)',
    borderRadius: R.md, paddingVertical: 10, paddingHorizontal: 14, marginBottom: 20,
  },
  riskText: { fontSize: 13, color: '#B45309', flex: 1 },

  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: C.ink, marginBottom: 12 },
  memberRow: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 14,
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.lg, padding: 16, marginBottom: 10,
  },
  memberPhoto: {
    width: 48, height: 48, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center',
  },
  memberPhotoText: { color: '#fff', fontWeight: '700', fontSize: 18 },
  memberName: { fontSize: 15, fontWeight: '700', color: C.ink },
  memberSub: { fontSize: 13, color: C.ink2, marginTop: 2 },
  memberInsight: {
    marginTop: 8, paddingVertical: 8, paddingHorizontal: 10,
    backgroundColor: 'rgba(168,85,247,0.06)', borderRadius: R.sm,
  },
  memberInsightText: { fontSize: 12, color: C.ink2, lineHeight: 19 },
  memberScore: {
    width: 44, height: 44, borderRadius: 22, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  memberScoreText: { fontSize: 13, fontWeight: '800' },

  summaryCard: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.lg, paddingHorizontal: 18, paddingVertical: 6, marginBottom: 16,
  },
  summaryHeader: { fontSize: 15, fontWeight: '700', color: C.ink, paddingTop: 12, paddingBottom: 8 },
  summaryRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 10,
  },
  summaryDivider: { borderBottomWidth: 1, borderBottomColor: C.line },
  summaryLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryValue: { fontSize: 14, fontWeight: '700', color: C.ink },

  subHeader: { fontSize: 14, fontWeight: '700', color: C.ink, marginBottom: 8 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, backgroundColor: C.bg2 },
  tagText: { fontSize: 12, color: C.ink2, fontWeight: '500' },

  piCard: {
    backgroundColor: 'rgba(168,85,247,0.06)', borderRadius: R.lg,
    paddingVertical: 16, paddingHorizontal: 18, marginBottom: 24,
  },
  piLabel: { fontSize: 12, fontWeight: '700', color: PI_PURPLE, marginBottom: 6 },
  piText: { fontSize: 13, color: C.ink2, lineHeight: 21 },

  actionBar: { flexDirection: 'row', gap: 12, paddingVertical: 16 },
  declineBtn: {
    flex: 1, paddingVertical: 14, alignItems: 'center', justifyContent: 'center',
    borderRadius: R.md, borderWidth: 2, borderColor: RED, backgroundColor: 'transparent',
  },
  declineText: { fontSize: 15, color: RED, fontWeight: '700' },
  acceptBtn: {
    flex: 1, paddingVertical: 14, alignItems: 'center', justifyContent: 'center',
    borderRadius: R.md, backgroundColor: SCORE_GREEN,
  },
  acceptText: { fontSize: 15, color: '#fff', fontWeight: '700' },
});
