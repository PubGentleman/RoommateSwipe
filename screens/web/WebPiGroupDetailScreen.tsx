import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { HostShell, H4, Sub, H, R } from './host/_shell';
import { notify, confirmAction } from './_actions';

const PI_PURPLE = '#A855F7';
const PI_PURPLE_DARK = '#9333EA';
const SCORE_GREEN = '#4ADE80';
const SCORE_GOLD = '#FBBF24';

type Step = { label: string; state: 'done' | 'active' | 'pending' };
const STEPS: Step[] = [
  { label: 'Claimed', state: 'done' },
  { label: 'Contacted', state: 'active' },
  { label: 'Applied', state: 'pending' },
  { label: 'Placed', state: 'pending' },
];

type Member = {
  initial: string;
  name: string;
  sub: string;
  score: number;
  scoreColor: string;
  bio: string;
  reason: string;
  avatarGradient: [string, string];
};

const MEMBERS: Member[] = [
  {
    initial: 'A',
    name: 'Alex Rivera',
    sub: '26 · Software Engineer · Brooklyn',
    score: 94,
    scoreColor: SCORE_GREEN,
    bio: 'Early riser, works from home 3 days a week. Loves cooking and having a clean shared kitchen.',
    reason:
      'Highest budget in the group, balances the other members\u2019 ranges. Schedule aligns perfectly with the other two early birds.',
    avatarGradient: ['#667EEA', '#764BA2'],
  },
  {
    initial: 'J',
    name: 'Jordan Kim',
    sub: '24 · Graduate Student · Manhattan',
    score: 89,
    scoreColor: SCORE_GREEN,
    bio: 'Studying data science at NYU. Quiet and organized, prefers a calm living environment.',
    reason:
      'Very compatible sleep and study habits with Alex. Prefers same neighborhoods, moderate budget stretches well.',
    avatarGradient: ['#F59E0B', '#EF4444'],
  },
  {
    initial: 'S',
    name: 'Sam Chen',
    sub: '28 · Product Designer · Brooklyn',
    score: 76,
    scoreColor: SCORE_GOLD,
    bio: 'Freelance designer who works odd hours but keeps shared spaces tidy. Has a small dog.',
    reason:
      'Slightly different schedule but strong cleanliness alignment. The pet-friendly requirement comes from Sam.',
    avatarGradient: ['#4ADE80', '#3B82F6'],
  },
];

function StatusTracker() {
  return (
    <View style={s.tracker}>
      {STEPS.map((step, i) => (
        <React.Fragment key={step.label}>
          <View style={s.step}>
            <View
              style={[
                s.dot,
                step.state === 'done' && { backgroundColor: SCORE_GREEN, borderColor: SCORE_GREEN },
                step.state === 'active' && { backgroundColor: PI_PURPLE, borderColor: PI_PURPLE },
              ]}
            >
              <Text
                style={[
                  s.dotText,
                  step.state === 'pending' && { color: H.ink3 },
                  (step.state === 'done' || step.state === 'active') && { color: '#fff' },
                ]}
              >
                {step.state === 'done' ? '✓' : i + 1}
              </Text>
            </View>
            <Text
              style={[
                s.stepLabel,
                step.state === 'active' && { color: PI_PURPLE, fontWeight: '700' },
                step.state === 'done' && { color: SCORE_GREEN, fontWeight: '600' },
              ]}
            >
              {step.label}
            </Text>
          </View>
          {i < STEPS.length - 1 ? (
            <View style={[s.line, step.state === 'done' && { backgroundColor: SCORE_GREEN }]} />
          ) : null}
        </React.Fragment>
      ))}
    </View>
  );
}

function StatBox({ value, label, color }: { value: string; label: string; color: string }) {
  return (
    <View style={s.statBox}>
      <Text style={[s.statValue, { color }]}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

function TagPill({ label }: { label: string }) {
  return (
    <View style={s.tagPill}>
      <Text style={s.tagPillText}>{label}</Text>
    </View>
  );
}

function AmenityItem({ icon, label }: { icon: string; label: string }) {
  return (
    <View style={s.amenityItem}>
      <Text style={{ fontSize: 12 }}>{icon}</Text>
      <Text style={s.amenityText}>{label}</Text>
    </View>
  );
}

function MemberCard({ m }: { m: Member }) {
  return (
    <View style={s.memberCard}>
      <View style={s.memberTop}>
        <View
          style={[
            s.avatar,
            { backgroundColor: m.avatarGradient[0] },
            Platform.OS === 'web'
              ? ({
                  backgroundImage: `linear-gradient(135deg, ${m.avatarGradient[0]}, ${m.avatarGradient[1]})`,
                } as any)
              : null,
          ]}
        >
          <Text style={s.avatarText}>{m.initial}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.memberName}>{m.name}</Text>
          <Text style={s.memberSub}>{m.sub}</Text>
        </View>
        <View style={[s.memberScore, { borderColor: m.scoreColor }]}>
          <Text style={[s.memberScoreVal, { color: m.scoreColor }]}>{m.score}%</Text>
        </View>
      </View>
      <Text style={s.memberBio}>{m.bio}</Text>
      <View style={s.memberPiReason}>
        <Text style={s.memberPiReasonText}>
          <Text style={{ color: PI_PURPLE, fontWeight: '700', fontSize: 11 }}>π Why Pi picked them: </Text>
          {m.reason}
        </Text>
      </View>
    </View>
  );
}

export default function WebPiGroupDetailScreen() {
  const navigation = useNavigation<any>();
  const back = () => { try { navigation.navigate('WebPiGroups' as any); } catch { /* no-op */ } };
  const onIntro = () => notify('Introduction message sent to the group');
  const onMatch = () => notify('Choose a listing to match this group with');
  const onRelease = () => {
    if (confirmAction('Release this group? It will return to the Pi pool for other hosts.')) {
      notify('Group released');
      back();
    }
  };

  return (
    <HostShell activeKey="WebPiGroups">
      <Pressable onPress={back} style={s.backRow}>
        <Text style={{ color: H.ink2, fontSize: 14 }}>← Back to Pi Groups</Text>
      </Pressable>

      <StatusTracker />

      <View style={s.grid}>
        {/* Left column */}
        <View style={s.left}>
          {/* Group Summary */}
          <View style={s.card}>
            <View style={s.summaryHeader}>
              <Text style={{ fontSize: 18, color: PI_PURPLE, fontWeight: '700' }}>π</Text>
              <Text style={s.cardTitle}>Group Summary</Text>
            </View>

            <View style={s.statsRow}>
              <StatBox value="3" label="Members" color={PI_PURPLE} />
              <StatBox value="$1,200 – $1,800" label="Budget / mo" color="#3B82F6" />
              <StatBox value="3 BR" label="Target" color={H.primary} />
              <StatBox value="92%" label="Match" color={SCORE_GREEN} />
            </View>

            <View style={s.tagList}>
              <TagPill label="Park Slope" />
              <TagPill label="Prospect Heights" />
            </View>

            <View style={s.piBox}>
              <Text style={s.piBoxLabel}>π Pi&rsquo;s Rationale</Text>
              <Text style={s.piBoxText}>
                All three members share early-bird schedules and moderate cleanliness preferences. Budget overlap is strong with a shared interest in Park Slope. High lifestyle compatibility across the board.
              </Text>
            </View>

            <View style={s.amenityGrid}>
              <AmenityItem icon="💧" label="Dishwasher" />
              <AmenityItem icon="👕" label="Laundry" />
              <AmenityItem icon="🐶" label="Pet-friendly" />
              <AmenityItem icon="🌳" label="Outdoor space" />
            </View>

            <View>
              <Text style={s.subsectionTitle}>Location Preferences</Text>
              <View style={s.tagList}>
                <TagPill label="Near subway" />
                <TagPill label="Quiet street" />
                <TagPill label="Near parks" />
              </View>
            </View>
          </View>

          {/* Members */}
          <Text style={s.sectionTitle}>Group Members</Text>
          {MEMBERS.map((m) => <MemberCard key={m.name} m={m} />)}
        </View>

        {/* Right column */}
        <View style={s.right}>
          <H4 style={{ marginBottom: 12 }}>Matched Listing</H4>
          <View style={s.listingCard}>
            <View
              style={[
                s.listingImg,
                Platform.OS === 'web'
                  ? ({ backgroundImage: `linear-gradient(135deg, ${H.secondary} 0%, ${H.info} 100%)` } as any)
                  : null,
              ]}
            />
            <View style={s.listingBody}>
              <Text style={s.listingTitle}>Bright 3BR on 5th Ave</Text>
              <Text style={s.listingMeta}>Park Slope, Brooklyn · 3 bed / 1 bath</Text>
              <Text style={s.listingMeta}>88% listing match</Text>
              <Text style={s.listingPrice}>$4,200/mo</Text>
            </View>
          </View>

          <View style={s.actionStack}>
            <Pressable style={[s.actionBtn, { backgroundColor: PI_PURPLE }]} onPress={onIntro}>
              <Text style={[s.actionBtnText, { color: '#fff' }]}>✉  Send Introduction</Text>
            </Pressable>
            <Pressable style={[s.actionBtn, { backgroundColor: 'transparent', borderWidth: 2, borderColor: PI_PURPLE }]} onPress={onMatch}>
              <Text style={[s.actionBtnText, { color: PI_PURPLE }]}>🏠  Match to Listing</Text>
            </Pressable>
            <Pressable style={[s.actionBtn, { backgroundColor: 'transparent', borderWidth: 2, borderColor: '#E04848' }]} onPress={onRelease}>
              <Text style={[s.actionBtnText, { color: '#E04848' }]}>🔓  Release Group</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <View style={{ height: 32 }} />
    </HostShell>
  );
}

const s = StyleSheet.create({
  backRow: { marginBottom: 20, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6 },

  tracker: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    paddingVertical: 20, paddingHorizontal: 20, marginBottom: 32,
    backgroundColor: H.bg, borderRadius: R.lg, borderWidth: 1, borderColor: H.line,
  },
  step: { alignItems: 'center', gap: 6 },
  dot: {
    width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: H.line,
    alignItems: 'center', justifyContent: 'center', backgroundColor: H.bg,
  },
  dotText: { fontSize: 14, fontWeight: '700', color: H.ink3 },
  stepLabel: { fontSize: 12, color: H.ink3, fontWeight: '500' },
  line: { width: 60, height: 2, backgroundColor: H.line, marginHorizontal: 8, marginBottom: 22 },

  grid: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  left: { flex: 1, minWidth: 0 },
  right: { width: 360 },

  card: {
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    borderRadius: R.lg, padding: 20, marginBottom: 20,
  },
  summaryHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: H.ink },

  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  statBox: {
    flex: 1, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center',
    backgroundColor: H.bg2, borderRadius: R.sm,
  },
  statValue: { fontSize: 18, fontWeight: '800' },
  statLabel: { fontSize: 11, color: H.ink3, marginTop: 4, textAlign: 'center' },

  tagList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  tagPill: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, backgroundColor: H.bg2 },
  tagPillText: { fontSize: 12, color: H.ink2, fontWeight: '500' },

  piBox: {
    backgroundColor: 'rgba(168,85,247,0.06)', borderRadius: R.md,
    paddingVertical: 14, paddingHorizontal: 16, marginBottom: 16,
  },
  piBoxLabel: { fontSize: 12, fontWeight: '700', color: PI_PURPLE, marginBottom: 6 },
  piBoxText: { fontSize: 13, color: H.ink2, lineHeight: 21 },

  amenityGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  amenityItem: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 6, paddingHorizontal: 12,
    backgroundColor: '#E6F8F6', borderRadius: R.sm,
  },
  amenityText: { fontSize: 12, color: '#0E8A80', fontWeight: '600' },

  subsectionTitle: { fontSize: 14, fontWeight: '700', color: H.ink, marginBottom: 8 },

  sectionTitle: { fontSize: 18, fontWeight: '700', color: H.ink, marginBottom: 16 },

  memberCard: {
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    borderRadius: R.lg, padding: 18, marginBottom: 14,
  },
  memberTop: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 12 },
  avatar: {
    width: 52, height: 52, borderRadius: 26,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontWeight: '700', fontSize: 20 },
  memberName: { fontSize: 16, fontWeight: '700', color: H.ink },
  memberSub: { fontSize: 13, color: H.ink2, marginTop: 2 },
  memberScore: {
    width: 48, height: 48, borderRadius: 24, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  memberScoreVal: { fontSize: 13, fontWeight: '800' },
  memberBio: { fontSize: 13, color: H.ink2, lineHeight: 20, marginBottom: 10 },
  memberPiReason: {
    backgroundColor: 'rgba(168,85,247,0.06)', borderRadius: R.sm,
    paddingVertical: 8, paddingHorizontal: 12,
  },
  memberPiReasonText: { fontSize: 12, color: H.ink2, lineHeight: 19 },

  listingCard: {
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    borderRadius: R.lg, overflow: 'hidden', marginBottom: 16,
  },
  listingImg: { height: 140, backgroundColor: H.secondary },
  listingBody: { padding: 16 },
  listingTitle: { fontSize: 15, fontWeight: '700', color: H.ink, marginBottom: 4 },
  listingMeta: { fontSize: 13, color: H.ink2, marginBottom: 4 },
  listingPrice: { fontSize: 18, fontWeight: '800', color: H.primary, marginTop: 4 },

  actionStack: { gap: 10 },
  actionBtn: {
    width: '100%', paddingVertical: 12, paddingHorizontal: 16,
    borderRadius: 10, alignItems: 'center', justifyContent: 'center',
  },
  actionBtnText: { fontSize: 14, fontWeight: '700' },
});
