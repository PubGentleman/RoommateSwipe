import React from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, ScrollView, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { HostShell, Card, Btn, H1, H4, Sub, Small, H, R } from './host/_shell';
import { notify } from './_actions';

type GroupCard = {
  id: string;
  size: string;
  bedrooms: string;
  status?: 'forming' | 'preformed';
  score: number;
  scoreColor: 'green' | 'gold' | 'coral';
  city: string;
  budget: string;
  moveIn: string;
  gender: string;
  neighborhoods: string[];
  amenities: string[];
  rationale: string;
  forming?: { accepted: number; total: number };
  listing?: { title: string; meta: string };
  primaryAction?: 'claim' | 'contact' | 'watch';
};

const GROUPS: GroupCard[] = [
  {
    id: 'g1',
    size: '3 members',
    bedrooms: '3 BR',
    score: 92,
    scoreColor: 'green',
    city: 'Brooklyn, NY',
    budget: '$1,200 – $1,800 /mo each',
    moveIn: 'Jun 1 – Jul 15',
    gender: 'Mixed',
    neighborhoods: ['Park Slope', 'Prospect Heights'],
    amenities: ['Dishwasher', 'Laundry', 'Pet-friendly'],
    rationale:
      'All three members share early-bird schedules and moderate cleanliness preferences. Budget overlap is strong with a shared interest in Park Slope.',
    listing: { title: '3BR on 5th Ave · $4,200/mo', meta: 'Park Slope · 88% listing match' },
    primaryAction: 'claim',
  },
  {
    id: 'g2',
    size: '2 / 3',
    bedrooms: '2 BR',
    status: 'forming',
    score: 74,
    scoreColor: 'gold',
    city: 'Queens, NY',
    budget: '$900 – $1,400 /mo each',
    moveIn: 'Jul 1 – Aug 1',
    gender: 'Male only',
    neighborhoods: ['Astoria', 'Long Island City'],
    amenities: ['Gym', 'Doorman'],
    forming: { accepted: 2, total: 3 },
    rationale:
      'Two members accepted so far. Both are night owls with similar work schedules. Waiting on the third invite.',
    primaryAction: 'watch',
  },
  {
    id: 'g3',
    size: '4 members',
    bedrooms: '4 BR',
    status: 'preformed',
    score: 88,
    scoreColor: 'green',
    city: 'Brooklyn, NY',
    budget: '$1,000 – $1,500 /mo each',
    moveIn: 'Jun 15 – Jul 1',
    gender: 'Female only',
    neighborhoods: ['Bushwick', 'Bed-Stuy', 'Williamsburg'],
    amenities: ['Outdoor space', 'Laundry', 'Natural light'],
    rationale:
      'This group came in together already — friends who need a 4BR. Strong budget alignment and flexible on exact neighborhood.',
    primaryAction: 'contact',
  },
  {
    id: 'g4',
    size: '2 members',
    bedrooms: '2 BR',
    score: 56,
    scoreColor: 'coral',
    city: 'Manhattan, NY',
    budget: '$1,800 – $2,500 /mo each',
    moveIn: 'Aug 1 – Sep 1',
    gender: 'Mixed',
    neighborhoods: ['East Village', 'LES'],
    amenities: ['Elevator', 'A/C'],
    rationale:
      'Lower match score due to differing sleep schedules. Budget overlap is solid though. May suit flexible tenants.',
    primaryAction: 'claim',
  },
];

const PI_PURPLE = '#A855F7';
const PI_PURPLE_DARK = '#9333EA';

const SCORE_COLORS = {
  green: '#4ADE80',
  gold: '#FBBF24',
  coral: H.primary,
};

function ScoreRing({ value, color }: { value: number; color: 'green' | 'gold' | 'coral' }) {
  const c = SCORE_COLORS[color];
  return (
    <View style={[s.scoreRing, { borderColor: c }]}>
      <Text style={[s.scoreValue, { color: c }]}>{value}</Text>
      <Text style={s.scoreLabel}>MATCH</Text>
    </View>
  );
}

function Chip({ label, bg, fg }: { label: string; bg: string; fg: string }) {
  return (
    <View style={[s.chip, { backgroundColor: bg }]}>
      <Text style={[s.chipText, { color: fg }]}>{label}</Text>
    </View>
  );
}

function MetaRow({ icon, text }: { icon: string; text: string }) {
  return (
    <View style={s.metaRow}>
      <Text style={{ fontSize: 13 }}>{icon}</Text>
      <Text style={s.metaText}>{text}</Text>
    </View>
  );
}

function GroupCardView({ g, onClaim, onContact, onDetails, onWatch }: {
  g: GroupCard;
  onClaim: () => void;
  onContact: () => void;
  onDetails: () => void;
  onWatch: () => void;
}) {
  return (
    <View style={s.card}>
      <View style={s.cardTop}>
        <View style={s.badges}>
          <Chip label={`👥 ${g.size}`} bg="rgba(168,85,247,0.15)" fg={PI_PURPLE} />
          <Chip label={`🛏 ${g.bedrooms}`} bg="rgba(59,130,246,0.15)" fg="#3B82F6" />
          {g.status === 'forming' ? <Chip label="⏳ Forming" bg="rgba(245,158,11,0.15)" fg="#F59E0B" /> : null}
          {g.status === 'preformed' ? <Chip label="✓ Pre-formed" bg="rgba(46,204,113,0.15)" fg="#2ECC71" /> : null}
        </View>
        <ScoreRing value={g.score} color={g.scoreColor} />
      </View>

      <View style={s.cardBody}>
        <MetaRow icon="📍" text={g.city} />
        <MetaRow icon="💰" text={g.budget} />
        <MetaRow icon="📅" text={`Move-in: ${g.moveIn}`} />
        <View style={[s.metaRow, { marginBottom: 10 }]}>
          <Text style={{ fontSize: 12, color: H.ink4 }}>⚥ {g.gender}</Text>
        </View>

        <View style={s.tagRow}>
          {g.neighborhoods.map((n) => (
            <View key={n} style={s.neighborhoodTag}>
              <Text style={s.neighborhoodTagText}>{n}</Text>
            </View>
          ))}
        </View>

        <View style={s.tagRow}>
          {g.amenities.map((a) => (
            <View key={a} style={s.amenityChip}>
              <Text style={s.amenityChipText}>{a}</Text>
            </View>
          ))}
        </View>

        {g.forming ? (
          <View style={{ marginBottom: 12 }}>
            <View style={s.formingLabelRow}>
              <Text style={s.formingLabel}>Acceptance</Text>
              <Text style={s.formingLabel}>{g.forming.accepted} of {g.forming.total} accepted</Text>
            </View>
            <View style={s.formingBar}>
              <View style={[s.formingBarFill, { width: `${(g.forming.accepted / g.forming.total) * 100}%` }]} />
            </View>
          </View>
        ) : null}

        <View style={s.rationale}>
          <Text style={s.rationaleLabel}>π Pi&rsquo;s take</Text>
          <Text style={s.rationaleText}>{g.rationale}</Text>
        </View>

        {g.listing ? (
          <View style={s.listingMatch}>
            <View style={s.listingThumb} />
            <View style={{ flex: 1 }}>
              <Text style={s.listingTitle}>{g.listing.title}</Text>
              <Text style={s.listingMeta}>{g.listing.meta}</Text>
            </View>
          </View>
        ) : null}
      </View>

      <View style={s.cardFooter}>
        {g.primaryAction === 'claim' ? (
          <>
            <Pressable style={[s.footerBtn, { backgroundColor: PI_PURPLE }]} onPress={onClaim}>
              <Text style={[s.footerBtnText, { color: '#fff' }]}>Claim Group</Text>
            </Pressable>
            <Pressable style={[s.footerBtn, { backgroundColor: H.bg2 }]} onPress={onDetails}>
              <Text style={[s.footerBtnText, { color: H.ink2 }]}>Details</Text>
            </Pressable>
          </>
        ) : null}
        {g.primaryAction === 'contact' ? (
          <>
            <Pressable style={[s.footerBtn, { backgroundColor: 'rgba(46,204,113,0.12)' }]} onPress={onContact}>
              <Text style={[s.footerBtnText, { color: '#2ECC71' }]}>Contact Group</Text>
            </Pressable>
            <Pressable style={[s.footerBtn, { backgroundColor: H.bg2 }]} onPress={onDetails}>
              <Text style={[s.footerBtnText, { color: H.ink2 }]}>Details</Text>
            </Pressable>
          </>
        ) : null}
        {g.primaryAction === 'watch' ? (
          <Pressable style={[s.footerBtn, { backgroundColor: H.bg2, flex: 1 }]} onPress={onWatch}>
            <Text style={[s.footerBtnText, { color: H.ink2 }]}>Watch · Not Claimable Yet</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const SELECT_BOXES: { label: string; w?: number }[] = [
  { label: 'All Cities' },
  { label: 'All Neighborhoods' },
  { label: 'Any Size' },
];

export default function WebPiGroupsScreen() {
  const navigation = useNavigation<any>();
  const [minBudget, setMinBudget] = React.useState('');
  const [maxBudget, setMaxBudget] = React.useState('');

  const onClaim = () => notify('Group claimed — opening checkout');
  const onContact = () => notify('Opening message thread with group');
  const onWatch = () => notify('You will be notified when this group is ready');
  const onDetails = (id: string) => {
    try { navigation.navigate('WebPiGroupDetail' as any, { id }); } catch { /* no-op */ }
  };

  return (
    <HostShell activeKey="WebPiGroups">
      <View style={s.header}>
        <View style={s.headerTitleRow}>
          <View style={s.piIcon}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: H.primary }}>π</Text>
          </View>
          <H1>Pi Matched Groups</H1>
        </View>
      </View>

      <View style={s.claimsBanner}>
        <View style={s.claimsLeft}>
          <Text style={{ fontSize: 16 }}>⚡</Text>
          <Text style={s.claimsText}>
            You have <Text style={{ color: H.info, fontWeight: '700' }}>2 free claims</Text> remaining this month · 3 paid overflow available
          </Text>
        </View>
        <Btn label="Upgrade Plan" size="sm" onPress={() => notify('Opening plans')} />
      </View>

      <View style={s.filterBar}>
        {SELECT_BOXES.map((b) => (
          <Pressable key={b.label} style={s.selectBox} onPress={() => notify(`${b.label} filter`)}>
            <Text style={s.selectText}>{b.label}</Text>
            <Text style={s.selectChevron}>▾</Text>
          </Pressable>
        ))}
        <TextInput
          value={minBudget}
          onChangeText={setMinBudget}
          placeholder="Min Budget"
          placeholderTextColor={H.ink4}
          style={[s.input, { width: 110 }]}
        />
        <TextInput
          value={maxBudget}
          onChangeText={setMaxBudget}
          placeholder="Max Budget"
          placeholderTextColor={H.ink4}
          style={[s.input, { width: 110 }]}
        />
        <Pressable style={s.sortBtn} onPress={() => notify('Sort options')}>
          <Text style={{ color: H.ink2, fontSize: 13 }}>⇅ Sort: Match Score</Text>
        </Pressable>
      </View>

      <View style={s.grid}>
        {GROUPS.map((g) => (
          <View key={g.id} style={s.gridItem}>
            <GroupCardView
              g={g}
              onClaim={onClaim}
              onContact={onContact}
              onWatch={onWatch}
              onDetails={() => onDetails(g.id)}
            />
          </View>
        ))}
      </View>

      <View style={{ height: 32 }} />
    </HostShell>
  );
}

const s = StyleSheet.create({
  header: { marginBottom: 24 },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  piIcon: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: 'rgba(255,107,107,0.15)',
    alignItems: 'center', justifyContent: 'center',
  },

  claimsBanner: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: H.infoLight, borderWidth: 1, borderColor: 'rgba(91,127,255,0.25)',
    borderRadius: R.md, paddingVertical: 14, paddingHorizontal: 18, marginBottom: 24, gap: 12,
  },
  claimsLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  claimsText: { fontSize: 14, color: H.ink, flex: 1 },

  filterBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 24, alignItems: 'center' },
  selectBox: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: R.sm, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg,
  },
  selectText: { fontSize: 14, color: H.ink },
  selectChevron: { fontSize: 10, color: H.ink3 },
  input: {
    paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: R.sm, borderWidth: 1, borderColor: H.line,
    backgroundColor: H.bg, color: H.ink, fontSize: 14,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  sortBtn: {
    marginLeft: 'auto',
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 14, paddingVertical: 8,
    borderRadius: R.sm, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg,
  },

  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -10 },
  gridItem: { width: '50%', paddingHorizontal: 10, marginBottom: 20 },

  card: {
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    borderRadius: R.lg, overflow: 'hidden',
  },
  cardTop: {
    paddingTop: 16, paddingHorizontal: 18, paddingBottom: 12,
    flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12,
  },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, flex: 1 },
  chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: R.sm },
  chipText: { fontSize: 11, fontWeight: '700' },

  scoreRing: {
    width: 52, height: 52, borderRadius: 26, borderWidth: 3,
    alignItems: 'center', justifyContent: 'center',
  },
  scoreValue: { fontSize: 16, fontWeight: '800', lineHeight: 18 },
  scoreLabel: { fontSize: 8, color: H.ink3, letterSpacing: 0.5, fontWeight: '700' },

  cardBody: { paddingHorizontal: 18, paddingBottom: 16 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  metaText: { fontSize: 13, color: H.ink2 },

  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  neighborhoodTag: {
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: H.bg2,
  },
  neighborhoodTagText: { fontSize: 11, color: H.ink2, fontWeight: '500' },
  amenityChip: {
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: R.sm, backgroundColor: '#E6F8F6',
  },
  amenityChipText: { fontSize: 11, color: '#0E8A80', fontWeight: '600' },

  formingLabelRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  formingLabel: { fontSize: 12, color: H.ink3 },
  formingBar: { height: 6, borderRadius: 3, backgroundColor: H.bg3, overflow: 'hidden' },
  formingBarFill: { height: '100%', backgroundColor: '#F59E0B', borderRadius: 3 },

  rationale: {
    backgroundColor: 'rgba(168,85,247,0.08)', borderRadius: R.sm,
    paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12,
  },
  rationaleLabel: { fontSize: 11, fontWeight: '700', color: PI_PURPLE, marginBottom: 4 },
  rationaleText: { fontSize: 13, color: H.ink2, lineHeight: 19 },

  listingMatch: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    padding: 10, backgroundColor: H.bg2, borderRadius: R.sm,
  },
  listingThumb: {
    width: 48, height: 36, borderRadius: 6, backgroundColor: H.secondary,
    ...(Platform.OS === 'web'
      ? ({ backgroundImage: `linear-gradient(135deg, ${H.secondary}, ${H.info})` } as any)
      : {}),
  },
  listingTitle: { fontSize: 12, fontWeight: '700', color: H.ink },
  listingMeta: { fontSize: 11, color: H.ink3, marginTop: 2 },

  cardFooter: {
    paddingHorizontal: 18, paddingVertical: 12,
    borderTopWidth: 1, borderTopColor: H.line,
    flexDirection: 'row', gap: 8,
  },
  footerBtn: {
    flex: 1, paddingVertical: 10, paddingHorizontal: 12,
    borderRadius: R.sm, alignItems: 'center', justifyContent: 'center',
  },
  footerBtnText: { fontSize: 13, fontWeight: '700' },
});
