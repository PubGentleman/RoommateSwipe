import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { H, R, HostShell, Card } from './host/_shell';
import { notify } from './_actions';

const VIOLET = '#A855F7';
const BLUE = '#3B82F6';
const GREEN = '#3ECF8E';

type Tab = 'all' | 'pi' | 'renter';
type Sort = 'score' | 'budget' | 'newest';
type Origin = 'pi' | 'renter' | 'preformed' | 'forming';

type Group = {
  id: string;
  score: number | null;
  ringColors: [string, string];
  title: string;
  origin: Origin;
  members: string;
  budget: string;
  date?: string;
  gender?: string;
  hoods: string[];
  rationale?: string;
  state: 'unlock-free' | 'unlock-paid' | 'locked' | 'forming';
  unlockPrice?: string;
  faded?: boolean;
};

const GROUPS: Group[] = [
  {
    id: 'g1',
    score: 92,
    ringColors: ['#4ADE80', '#22C55E'],
    title: '3 roommates · 3 BR',
    origin: 'pi',
    members: '3/3 members',
    budget: '$1,200–$1,800/mo',
    date: 'Jun 1',
    gender: 'Mixed (2M/1F)',
    hoods: ['East Village', 'Lower East Side', 'Alphabet City'],
    rationale: 'All three share similar schedules, lifestyle preferences, and budget range. Strong compatibility on cleanliness and noise tolerance.',
    state: 'unlock-free',
  },
  {
    id: 'g2',
    score: 74,
    ringColors: ['#FBBF24', '#F59E0B'],
    title: '2 roommates · 2 BR',
    origin: 'renter',
    members: '2/2 members',
    budget: '$1,500–$2,200/mo',
    date: 'Jul 1',
    hoods: ['Williamsburg', 'Greenpoint'],
    state: 'unlock-paid',
    unlockPrice: '$3.00',
  },
  {
    id: 'g3',
    score: 58,
    ringColors: ['#FF6B5B', '#EF4444'],
    title: '4 roommates · 4 BR',
    origin: 'preformed',
    members: '4/4 members',
    budget: '$900–$1,400/mo',
    date: 'Aug 1',
    hoods: ['Bushwick', 'Bed-Stuy', 'Crown Heights'],
    state: 'locked',
  },
  {
    id: 'g4',
    score: null,
    ringColors: ['#9CA3AF', '#6B7280'],
    title: '? roommates · 2 BR',
    origin: 'forming',
    members: '1/2 members',
    budget: '$1,600–$2,000/mo',
    hoods: ['Park Slope'],
    state: 'forming',
    faded: true,
  },
];

export default function WebGroupMatchesScreen() {
  const navigation = useNavigation<any>();
  const [tab, setTab] = React.useState<Tab>('all');
  const [sort, setSort] = React.useState<Sort>('score');
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const filtered = GROUPS.filter((g) => {
    if (tab === 'pi') return g.origin === 'pi' || g.origin === 'forming';
    if (tab === 'renter') return g.origin === 'renter' || g.origin === 'preformed';
    return true;
  });

  return (
    <HostShell activeKey="WebGroupMatches" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.pageTitle}>Group Matches</Text>
        <Text style={s.pageSubtitle}>Browse renter groups looking in your area</Text>

        {/* Tabs */}
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
          {([['all','All'],['pi','Pi Matched'],['renter','Renter Groups']] as const).map(([k,l]) => {
            const active = tab === k;
            return (
              <Pressable
                key={k}
                onPress={() => setTab(k as Tab)}
                style={[s.tabBtn, active && { backgroundColor: H.primary, borderColor: H.primary }]}
              >
                <Text style={[s.tabText, active && { color: '#fff' }]}>{l}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Sort */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 }}>
          <Text style={s.sortLabel}>Sort:</Text>
          {([['score','Score'],['budget','Budget'],['newest','Newest']] as const).map(([k,l]) => {
            const active = sort === k;
            return (
              <Pressable
                key={k}
                onPress={() => setSort(k as Sort)}
                style={[
                  s.sortBtn,
                  active && { backgroundColor: H.primaryLight ?? 'rgba(255,107,91,0.10)', borderColor: 'rgba(255,107,91,0.3)' },
                ]}
              >
                <Text style={[s.sortText, active && { color: H.primary }]}>{l}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Unlocks Banner */}
        <View style={s.unlocksBanner}>
          <Text style={{ fontSize: 18 }}>🔓</Text>
          <Text style={s.unlocksText}>Free unlocks remaining this month</Text>
          <Text style={s.unlocksCount}>2 / 5</Text>
        </View>

        {filtered.map((g) => <GroupCard key={g.id} g={g} />)}
      </View>
    </HostShell>
  );
}

function OriginBadge({ origin }: { origin: Origin }) {
  if (origin === 'pi') {
    return <Badge bg="rgba(168,85,247,0.12)" color={VIOLET} text="🤖 Pi Matched" />;
  }
  if (origin === 'renter') {
    return <Badge bg="rgba(59,130,246,0.12)" color={BLUE} text="👥 Renter Group" />;
  }
  if (origin === 'preformed') {
    return <Badge bg="rgba(62,207,142,0.12)" color={GREEN} text="🔗 Pre-formed" />;
  }
  return <Badge bg="rgba(168,85,247,0.06)" color={VIOLET} text="⏳ Forming" />;
}

function Badge({ bg, color, text }: { bg: string; color: string; text: string }) {
  return (
    <View style={{
      alignSelf: 'flex-start',
      paddingVertical: 2, paddingHorizontal: 8, borderRadius: 6,
      backgroundColor: bg, marginTop: 3,
    }}>
      <Text style={{ fontSize: 10, fontWeight: '800', color }}>{text}</Text>
    </View>
  );
}

function GroupCard({ g }: { g: Group }) {
  const navigation = useNavigation<any>();
  const onMessage = () => {
    try { navigation.navigate('WebMessages' as any); }
    catch { notify('Open Messages to compose'); }
  };
  const onUnlock = () => {
    if (g.state === 'unlock-paid') {
      try { navigation.navigate('WebHostPricing' as any); return; } catch { /* no-op */ }
    }
    try { navigation.navigate('WebMessages' as any); }
    catch { notify(`Unlock group ${g.id}`); }
  };
  return (
    <Card style={[{ padding: 16, marginBottom: 12 }, g.faded && { opacity: 0.75 }]}>
      <View style={s.groupTop}>
        <View
          style={[
            s.scoreRing,
            // backgroundImage gradient on web
            { backgroundImage: `linear-gradient(135deg, ${g.ringColors[0]}, ${g.ringColors[1]})` } as any,
          ]}
        >
          <Text style={s.scoreText}>{g.score ?? '--'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.groupTitle}>{g.title}</Text>
          <OriginBadge origin={g.origin} />
        </View>
      </View>

      <View style={s.metaRow}>
        <MetaTag text={`👥 ${g.members}`} />
        <MetaTag text={`💰 ${g.budget}`} />
        {g.date ? <MetaTag text={`📅 ${g.date}`} /> : null}
        {g.gender ? <MetaTag text={g.gender} /> : null}
      </View>

      <View style={s.hoodRow}>
        {g.hoods.map((h) => (
          <View key={h} style={s.hoodChip}>
            <Text style={s.hoodText}>{h}</Text>
          </View>
        ))}
      </View>

      {g.rationale ? (
        <View style={s.rationale}>
          <Text style={s.rationaleLabel}>Pi's Rationale</Text>
          <Text style={s.rationaleText}>{g.rationale}</Text>
        </View>
      ) : null}

      {g.state === 'unlock-free' || g.state === 'unlock-paid' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            onPress={onUnlock}
            style={[s.unlockBtn, { backgroundColor: H.primary }]}
          >
            <Text style={s.unlockText}>
              🔓 Unlock · {g.state === 'unlock-free' ? 'Free' : g.unlockPrice}
            </Text>
          </Pressable>
          <Pressable
            onPress={onMessage}
            style={[s.outreachBtn, { borderColor: H.primary }]}
          >
            <Text style={[s.outreachText, { color: H.primary }]}>✉ Message</Text>
          </Pressable>
        </View>
      ) : (
        <View style={s.lockedOverlay}>
          <Text style={s.lockedText}>
            {g.state === 'forming'
              ? '⏳ Group still forming — check back soon'
              : '🔒 Unlock to see member details and send messages'}
          </Text>
        </View>
      )}
    </Card>
  );
}

function MetaTag({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Text style={{ fontSize: 12, color: H.ink2 }}>{text}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 640, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: H.ink2, fontSize: 14, marginBottom: 16 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: H.ink, marginBottom: 6 },
  pageSubtitle: { fontSize: 14, color: H.ink2, marginBottom: 20 },

  tabBtn: {
    paddingVertical: 7, paddingHorizontal: 14, borderRadius: 20,
    borderWidth: 1, borderColor: H.line, backgroundColor: H.bg,
  },
  tabText: { fontSize: 13, fontWeight: '700', color: H.ink2 },

  sortLabel: { fontSize: 12, color: H.ink3 },
  sortBtn: {
    paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8,
    borderWidth: 1, borderColor: H.line, backgroundColor: H.bg,
  },
  sortText: { fontSize: 12, color: H.ink2, fontWeight: '700' },

  unlocksBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 12, paddingHorizontal: 12, borderRadius: R.md,
    backgroundColor: 'rgba(168,85,247,0.08)',
    borderWidth: 1, borderColor: 'rgba(168,85,247,0.15)',
    marginBottom: 16,
  },
  unlocksText: { fontSize: 13, color: H.ink, flex: 1 },
  unlocksCount: { fontSize: 14, fontWeight: '800', color: VIOLET },

  groupTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  scoreRing: {
    width: 48, height: 48, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center',
  },
  scoreText: { fontSize: 16, fontWeight: '800', color: '#fff' },
  groupTitle: { fontSize: 15, fontWeight: '800', color: H.ink },

  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },

  hoodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginBottom: 10 },
  hoodChip: { paddingVertical: 3, paddingHorizontal: 8, borderRadius: 6, backgroundColor: H.bg2 },
  hoodText: { fontSize: 11, color: H.ink2 },

  rationale: {
    paddingVertical: 10, paddingHorizontal: 10, borderRadius: 8,
    backgroundColor: 'rgba(168,85,247,0.06)',
    borderWidth: 1, borderColor: 'rgba(168,85,247,0.1)',
    marginBottom: 10,
  },
  rationaleLabel: { fontSize: 11, fontWeight: '800', color: VIOLET, marginBottom: 3 },
  rationaleText: { fontSize: 12, color: H.ink2, lineHeight: 17 },

  unlockBtn: {
    flex: 1, paddingVertical: 10, borderRadius: 10,
    alignItems: 'center', justifyContent: 'center',
  },
  unlockText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  outreachBtn: {
    flex: 1, paddingVertical: 10, borderRadius: 10,
    borderWidth: 1.5, alignItems: 'center', justifyContent: 'center',
  },
  outreachText: { fontSize: 13, fontWeight: '800' },

  lockedOverlay: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8,
    backgroundColor: H.bg2,
  },
  lockedText: { fontSize: 12, color: H.ink3 },
});
