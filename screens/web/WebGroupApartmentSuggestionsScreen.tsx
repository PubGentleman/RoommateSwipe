import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';

const PRIMARY_LIGHT = 'rgba(255,107,107,0.10)';
const PRIMARY_BORDER = 'rgba(255,107,107,0.35)';
const GREEN = '#4CAF50';
const AMBER = '#FFB800';
const RED = '#F44336';
const BLUE = '#60A5FA';

type VoteState = 'yes' | 'maybe' | 'no' | undefined;
type Listing = {
  id: string;
  title: string;
  price: string;
  perPerson: string;
  score: number;
  trains?: string;
  transit: number;
  budget: number;
  amenities: number;
  reason: string;
  pinned?: boolean;
  promoted?: boolean;
  initialVote?: VoteState;
  initialCount?: number;
  photo: 'mint' | 'sky' | 'sand';
};

const PINNED: Listing = {
  id: 'pinned',
  title: '3BR · 1 open in Park Slope',
  price: '$4,200/mo',
  perPerson: '$1,400/person',
  score: 88,
  trains: 'F, G, R trains nearby',
  transit: 92,
  budget: 85,
  amenities: 78,
  reason:
    'Great transit access for all members. Budget fits comfortably within every member\u2019s range. Pet-friendly and has in-unit laundry.',
  pinned: true,
  initialVote: 'yes',
  initialCount: 2,
  photo: 'mint',
};

const SUGGESTIONS: Listing[] = [
  {
    id: 's1',
    title: '2BR · 2 open in Prospect Heights',
    price: '$3,400/mo',
    perPerson: '$1,700/person',
    score: 82,
    trains: '2, 3, B, Q trains nearby',
    transit: 88,
    budget: 75,
    amenities: 81,
    reason:
      'Solid transit coverage for both members. Natural light and quiet street match stated preferences.',
    promoted: true,
    initialVote: 'maybe',
    initialCount: 1,
    photo: 'sky',
  },
  {
    id: 's2',
    title: '3BR in Crown Heights',
    price: '$3,900/mo',
    perPerson: '$1,300/person',
    score: 76,
    trains: 'A, C trains nearby',
    transit: 70,
    budget: 90,
    amenities: 65,
    reason:
      'Best budget fit for the group. Slightly longer commute for Jordan but well within Sam\u2019s range.',
    initialVote: 'no',
    initialCount: 1,
    photo: 'sand',
  },
  {
    id: 's3',
    title: '4BR · 3 open in Bushwick',
    price: '$4,000/mo',
    perPerson: '$1,000/person',
    score: 68,
    transit: 55,
    budget: 95,
    amenities: 60,
    reason:
      'Most affordable option. Transit is weaker but budget savings are significant for the whole group.',
    photo: 'mint',
  },
];

const PHOTO_GRADIENTS: Record<Listing['photo'], [string, string]> = {
  mint: ['#4ECDC4', '#5B7FFF'],
  sky: ['#5B7FFF', '#A855F7'],
  sand: ['#FFA500', '#FF6B6B'],
};

const NEIGHBORHOODS: { name: string; trains: string }[] = [
  { name: 'Park Slope', trains: 'F/G/R' },
  { name: 'Prospect Heights', trains: '2/3/B/Q' },
  { name: 'Crown Heights', trains: 'A/C/3/4' },
];

function Photo({ kind, h = 140 }: { kind: Listing['photo']; h?: number }) {
  const [a, b] = PHOTO_GRADIENTS[kind];
  return (
    <View
      style={[
        { width: '100%', height: h, borderRadius: 12, marginBottom: 12, backgroundColor: a },
        Platform.OS === 'web'
          ? ({ backgroundImage: `linear-gradient(135deg, ${a} 0%, ${b} 100%)` } as any)
          : null,
      ]}
    />
  );
}

function Breakdown({ transit, budget, amenities }: { transit: number; budget: number; amenities: number }) {
  return (
    <View style={s.breakdownRow}>
      {[
        { label: 'Transit', value: transit },
        { label: 'Budget', value: budget },
        { label: 'Amenities', value: amenities },
      ].map((b) => (
        <View key={b.label} style={s.breakdownItem}>
          <Text style={s.breakdownLabel}>{b.label}</Text>
          <Text style={s.breakdownValue}>{b.value}%</Text>
        </View>
      ))}
    </View>
  );
}

function VoteRow({
  vote,
  count,
  onVote,
}: {
  vote: VoteState;
  count: number;
  onVote: (v: VoteState) => void;
}) {
  return (
    <View style={s.voteRow}>
      <Pressable
        style={[s.voteBtn, vote === 'yes' && { backgroundColor: 'rgba(76,175,80,0.15)', borderColor: GREEN }]}
        onPress={() => onVote('yes')}
      >
        <Text style={[s.voteBtnText, vote === 'yes' && { color: GREEN }]}>
          👍 {vote === 'yes' && count > 0 ? count : 'Love it'}
        </Text>
      </Pressable>
      <Pressable
        style={[s.voteBtn, vote === 'maybe' && { backgroundColor: 'rgba(255,184,0,0.12)', borderColor: AMBER }]}
        onPress={() => onVote('maybe')}
      >
        <Text style={[s.voteBtnText, vote === 'maybe' && { color: '#B45309' }]}>
          😐 {vote === 'maybe' && count > 0 ? count : 'Maybe'}
        </Text>
      </Pressable>
      <Pressable
        style={[s.voteBtn, vote === 'no' && { backgroundColor: 'rgba(244,67,54,0.12)', borderColor: RED }]}
        onPress={() => onVote('no')}
      >
        <Text style={[s.voteBtnText, vote === 'no' && { color: RED }]}>
          👎 {vote === 'no' && count > 0 ? count : 'Not for us'}
        </Text>
      </Pressable>
    </View>
  );
}

function ListingBlock({ l }: { l: Listing }) {
  const [vote, setVote] = React.useState<VoteState>(l.initialVote);
  const baseCount = l.initialCount ?? 0;
  const baseVote = l.initialVote;
  const count = vote === baseVote && baseVote ? baseCount : (vote ? 1 : 0);

  const onVote = (v: VoteState) => {
    const next = vote === v ? undefined : v;
    setVote(next);
    if (next) notify(`Vote recorded — ${v}`);
  };

  return (
    <View style={[s.card, l.pinned && s.pinnedCard]}>
      {l.promoted ? (
        <View style={s.promotedBadge}>
          <Text style={[s.promotedText, { color: BLUE }]}>⚡ Promoted</Text>
        </View>
      ) : null}
      <Photo kind={l.photo} h={l.pinned ? 140 : (l.promoted ? 120 : 0)} />
      <View style={s.cardHeader}>
        <View style={{ flex: 1 }}>
          <Text style={s.cardTitle}>{l.title}</Text>
          <Text style={s.cardPrice}>{l.price}</Text>
        </View>
        <View style={s.scoreBadge}>
          <Text style={[s.scoreBadgeText, { color: C.primary }]}>{l.score}%</Text>
        </View>
      </View>
      <Text style={[s.perPerson, { color: GREEN }]}>{l.perPerson}</Text>
      {l.trains ? (
        <View style={s.trainRow}>
          <Text style={[s.trainIcon, { color: C.primary }]}>🚉</Text>
          <Text style={s.trainText}>{l.trains}</Text>
        </View>
      ) : null}
      <Breakdown transit={l.transit} budget={l.budget} amenities={l.amenities} />
      <View style={s.aiReason}>
        <Text style={[s.aiIcon, { color: C.primary }]}>🤖</Text>
        <Text style={s.aiText}>{l.reason}</Text>
      </View>
      <VoteRow vote={vote} count={count} onVote={onVote} />
    </View>
  );
}

export default function WebGroupApartmentSuggestionsScreen() {
  const navigation = useNavigation<any>();
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 720 }}
      >
        <Pressable onPress={back} style={s.back}>
          <Text style={{ color: C.ink2, fontSize: 14 }}>← Back to Group</Text>
        </Pressable>
        <Text style={s.pageTitle}>Apartment Suggestions</Text>

        {/* New group banner */}
        <View style={s.newGroupBanner}>
          <Text style={[s.bannerIcon, { color: C.primary }]}>⚡</Text>
          <Text style={[s.bannerText, { color: C.primary }]}>
            Your group just formed! Here are apartments AI found for you.
          </Text>
        </View>

        {/* Pinned listing */}
        <View style={s.pinnedHeader}>
          <Text style={{ fontSize: 14, color: C.primary }}>⚡</Text>
          <Text style={[s.pinnedLabel, { color: C.primary }]}>
            PROPERTY MANAGER SELECTED THIS FOR YOUR GROUP
          </Text>
        </View>
        <ListingBlock l={PINNED} />

        {/* Conflict banner */}
        <View style={s.conflict}>
          <View style={s.conflictHeader}>
            <Text style={{ fontSize: 14 }}>⚠️</Text>
            <Text style={[s.conflictTitle, { color: AMBER }]}>Potential Conflicts</Text>
          </View>
          <Text style={s.conflictText}>Alex needs pet-friendly but Jordan prefers no-pet buildings</Text>
          <Text style={s.conflictText}>Budget gap: Sam max $1,200 vs Alex min $1,500</Text>
        </View>

        {/* Shared neighborhoods */}
        <View style={{ marginBottom: 20 }}>
          <Text style={s.sharedTitle}>Neighborhoods that work for everyone</Text>
          <View style={s.sharedChips}>
            {NEIGHBORHOODS.map((n) => (
              <View key={n.name} style={s.sharedChip}>
                <Text style={s.sharedChipName}>{n.name}</Text>
                <Text style={[s.sharedChipTrains, { color: C.primary }]}>{n.trains}</Text>
              </View>
            ))}
          </View>
        </View>

        <Text style={s.resultsLabel}>Top 3 matches for your group</Text>
        {SUGGESTIONS.map((l) => <ListingBlock key={l.id} l={l} />)}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  back: { marginBottom: 16, alignSelf: 'flex-start' },
  pageTitle: { fontSize: 20, fontWeight: '800', color: C.ink, marginBottom: 20 },

  newGroupBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: PRIMARY_LIGHT, borderWidth: 1, borderColor: 'rgba(255,107,91,0.25)',
    borderRadius: R.md, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 20,
  },
  bannerIcon: { fontSize: 16 },
  bannerText: { fontSize: 14, fontWeight: '700', flex: 1 },

  pinnedHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  pinnedLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },

  card: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.lg, padding: 20, marginBottom: 14,
  },
  pinnedCard: { borderWidth: 1.5, borderColor: PRIMARY_BORDER, marginBottom: 24 },

  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 },
  cardTitle: { fontSize: 17, fontWeight: '700', color: C.ink },
  cardPrice: { fontSize: 14, color: C.ink2, marginTop: 2 },
  scoreBadge: {
    backgroundColor: PRIMARY_LIGHT, borderRadius: 10,
    paddingVertical: 6, paddingHorizontal: 12,
  },
  scoreBadgeText: { fontSize: 16, fontWeight: '800' },
  perPerson: { fontSize: 15, fontWeight: '700', marginTop: 8 },
  trainRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  trainIcon: { fontSize: 14 },
  trainText: { fontSize: 13, color: C.ink2 },

  breakdownRow: {
    flexDirection: 'row', gap: 16, marginTop: 12, paddingTop: 12,
    borderTopWidth: 1, borderTopColor: C.line,
  },
  breakdownItem: { flex: 1, alignItems: 'center' },
  breakdownLabel: { fontSize: 11, color: C.ink3 },
  breakdownValue: { fontSize: 14, fontWeight: '800', color: C.ink, marginTop: 2 },

  aiReason: {
    flexDirection: 'row', gap: 8, marginTop: 12,
    backgroundColor: PRIMARY_LIGHT, borderRadius: 10, padding: 12,
  },
  aiIcon: { fontSize: 14 },
  aiText: { fontSize: 13, color: C.ink2, lineHeight: 20, flex: 1 },

  voteRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  voteBtn: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    paddingVertical: 10, borderRadius: 10,
    borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2,
  },
  voteBtnText: { fontSize: 13, color: C.ink2, fontWeight: '600' },

  promotedBadge: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingVertical: 3, paddingHorizontal: 8, borderRadius: 6,
    backgroundColor: 'rgba(96,165,250,0.1)', borderWidth: 1, borderColor: 'rgba(96,165,250,0.2)',
    marginBottom: 8,
  },
  promotedText: { fontSize: 11, fontWeight: '700' },

  conflict: {
    backgroundColor: 'rgba(255,184,0,0.08)', borderWidth: 1, borderColor: 'rgba(255,184,0,0.25)',
    borderRadius: R.md, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 20,
  },
  conflictHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  conflictTitle: { fontSize: 15, fontWeight: '800' },
  conflictText: { fontSize: 13, color: C.ink2, marginTop: 4 },

  sharedTitle: { fontSize: 14, fontWeight: '700', color: C.ink2, marginBottom: 10 },
  sharedChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sharedChip: {
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10,
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
  },
  sharedChipName: { fontSize: 13, fontWeight: '700', color: C.ink },
  sharedChipTrains: { fontSize: 11, marginTop: 2, fontWeight: '700' },

  resultsLabel: { fontSize: 14, fontWeight: '700', color: C.ink2, marginBottom: 14 },
});
