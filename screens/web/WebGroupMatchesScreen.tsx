import React from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { H, R, HostShell, Card } from './host/_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getAvailableGroups, getClaimsUsedThisMonth } from '../../services/piAutoMatchService';
import { getGroups } from '../../services/groupService';
import { StorageService } from '../../utils/storage';
import { PLAN_LIMITS } from '../../constants/planLimits';

const VIOLET = '#A855F7';
const BLUE = '#3B82F6';
const GREEN = '#3ECF8E';
const GRAY = '#D1D5DB';

type Tab = 'all' | 'pi' | 'renter' | 'preformed';
type Sort = 'score' | 'budget' | 'movein' | 'newest';
type Origin = 'pi' | 'renter' | 'preformed' | 'forming';
type CardState = 'unlock-free' | 'unlock-paid' | 'locked' | 'forming';

type Group = {
  id: string;
  score: number | null;
  ringColors: [string, string];
  title: string;
  origin: Origin;
  memberNames: string[];
  capacity: number;
  budget: string;
  budgetMin: number;
  date?: string;
  moveInDays?: number;
  gender?: string;
  hoods: string[];
  rationale?: string;
  state: CardState;
  unlockPrice?: string;
  createdDaysAgo: number;
};

const AVATAR_GRADIENTS = ['#FF6B6B', '#4ECDC4', '#A855F7', '#3ECF8E', '#FBBF24'];

const ringColorsFor = (score: number | null): [string, string] => {
  if (score == null) return ['#9CA3AF', '#6B7280'];
  if (score >= 85) return ['#4ADE80', '#22C55E'];
  if (score >= 70) return ['#FBBF24', '#F59E0B'];
  return ['#FF6B5B', '#EF4444'];
};

const daysSince = (iso?: string | null) => {
  if (!iso) return 0;
  const ms = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(ms / (1000 * 60 * 60 * 24)));
};

const daysUntil = (iso?: string | null) => {
  if (!iso) return undefined;
  const ms = new Date(iso).getTime() - Date.now();
  return Math.max(0, Math.floor(ms / (1000 * 60 * 60 * 24)));
};

const fmtBudget = (min?: number | null, max?: number | null) => {
  if (!min && !max) return '—';
  const lo = min ? `$${min.toLocaleString()}` : '?';
  const hi = max ? `$${max.toLocaleString()}` : '?';
  return `${lo}–${hi}/mo`;
};

const fmtMoveIn = (iso?: string | null) => {
  if (!iso) return undefined;
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch { return undefined; }
};

function mapPiGroup(g: any): Group {
  const score = typeof g.match_score === 'number' ? Math.round(g.match_score) : null;
  const isForming = g.status === 'forming' || g.status === 'pending_acceptance' || g.status === 'partial';
  const memberCount = g.member_count ?? 0;
  const capacity = g.max_members ?? memberCount ?? 0;
  const memberNames = Array.from({ length: Math.min(memberCount, 4) }, (_, i) => `M${i + 1}`);
  return {
    id: g.id,
    score,
    ringColors: ringColorsFor(score),
    title: `${capacity || '?'} roommates · ${g.desired_bedrooms ?? capacity ?? '?'} BR`,
    origin: isForming ? 'forming' : 'pi',
    memberNames,
    capacity,
    budget: fmtBudget(g.budget_min, g.budget_max),
    budgetMin: g.budget_min ?? 0,
    date: fmtMoveIn(g.move_in_window_start),
    moveInDays: daysUntil(g.move_in_window_start),
    gender: g.gender_composition || undefined,
    hoods: Array.isArray(g.neighborhoods) ? g.neighborhoods : [],
    rationale: g.pi_rationale || undefined,
    state: isForming ? 'forming' : 'unlock-free',
    createdDaysAgo: daysSince(g.created_at),
  };
}

function mapRenterGroup(g: any): Group {
  const members = Array.isArray(g.members)
    ? g.members.filter((m: any) => m.status === 'active' || !m.status)
    : [];
  const memberNames = members
    .map((m: any) => m.full_name || m.name || (m.user_id ? `Member` : ''))
    .filter(Boolean)
    .slice(0, 4);
  const capacity = g.max_members || members.length || 0;
  const isPreformed = g.type === 'preformed';
  const score = typeof g.avg_compatibility === 'number' ? Math.round(g.avg_compatibility) : null;
  return {
    id: g.id,
    score,
    ringColors: ringColorsFor(score),
    title: `${capacity || '?'} roommates · ${g.bedrooms ?? capacity ?? '?'} BR`,
    origin: isPreformed ? 'preformed' : 'renter',
    memberNames: memberNames.length ? memberNames : Array.from({ length: members.length }, (_, i) => `M${i + 1}`),
    capacity,
    budget: fmtBudget(g.budget_min, g.budget_max),
    budgetMin: g.budget_min ?? 0,
    date: fmtMoveIn(g.move_in_date),
    moveInDays: daysUntil(g.move_in_date),
    hoods: Array.isArray(g.preferred_neighborhoods) ? g.preferred_neighborhoods : [],
    state: 'unlock-paid',
    unlockPrice: '$3.00',
    createdDaysAgo: daysSince(g.created_at),
  };
}

const initialsOf = (name: string) =>
  name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();

const borderColorFor = (origin: Origin) =>
  origin === 'pi' ? VIOLET : origin === 'renter' ? BLUE : origin === 'preformed' ? GREEN : GRAY;

export default function WebGroupMatchesScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const initialTab = (route.params?.tab as Tab) || 'all';
  const [tab, setTab] = React.useState<Tab>(initialTab);
  const [sort, setSort] = React.useState<Sort>('score');
  const [groups, setGroups] = React.useState<Group[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [freeUnlocks, setFreeUnlocks] = React.useState({ used: 0, total: 5 });
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const load = React.useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const [piGroupsRaw, renterGroupsRaw, claimsUsed, sub] = await Promise.all([
        getAvailableGroups({ includeForming: true }).catch(() => []),
        getGroups(undefined, 'roommate').catch(() => []),
        getClaimsUsedThisMonth(user.id).catch(() => 0),
        StorageService.getHostSubscription(user.id).catch(() => ({ plan: 'free' as const })),
      ]);
      const planLimits = (PLAN_LIMITS as any)[(sub as any)?.plan || 'free'] || PLAN_LIMITS.free;
      const usedFree = typeof claimsUsed === 'number' ? claimsUsed : (claimsUsed?.free ?? 0);
      setFreeUnlocks({
        used: usedFree,
        total: planLimits?.freeAutoClaimsPerMonth ?? 0,
      });

      const unified: Group[] = [
        ...piGroupsRaw.map(mapPiGroup),
        ...renterGroupsRaw.map(mapRenterGroup),
      ];
      const seen = new Set<string>();
      setGroups(unified.filter((g) => {
        if (seen.has(g.id)) return false;
        seen.add(g.id);
        return true;
      }));
    } catch (e: any) {
      console.warn('[WebGroupMatches] load failed', e?.message || e);
      notify(e?.message || 'Could not load groups');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(React.useCallback(() => { load(); }, [load]));

  const summary = React.useMemo(() => {
    const total = groups.length;
    const piCount = groups.filter((g) => g.origin === 'pi').length;
    const scores = groups.map((g) => g.score).filter((v): v is number => v != null);
    const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
    const ready = groups.filter(
      (g) => g.memberNames.length >= g.capacity && (g.moveInDays ?? 999) <= 60,
    ).length;
    return { total, piCount, avg, ready };
  }, [groups]);

  const filtered = React.useMemo(() => {
    const f = groups.filter((g) => {
      if (tab === 'pi') return g.origin === 'pi' || g.origin === 'forming';
      if (tab === 'renter') return g.origin === 'renter';
      if (tab === 'preformed') return g.origin === 'preformed';
      return true;
    });
    const sorted = [...f];
    if (sort === 'score') sorted.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    else if (sort === 'budget') sorted.sort((a, b) => a.budgetMin - b.budgetMin);
    else if (sort === 'movein') sorted.sort((a, b) => (a.moveInDays ?? 9999) - (b.moveInDays ?? 9999));
    else sorted.sort((a, b) => a.createdDaysAgo - b.createdDaysAgo);
    return sorted;
  }, [tab, sort]);

  return (
    <HostShell activeKey="WebGroupMatches" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>

        {/* Page header w/ unlocks pill */}
        <View style={s.pageHead}>
          <View style={{ flex: 1, minWidth: 240 }}>
            <Text style={s.pageTitle}>Group Matches</Text>
            <Text style={s.pageSubtitle}>Renter groups looking for apartments in your area</Text>
          </View>
          <View style={s.unlocksPill}>
            <Feather name="unlock" size={16} color={VIOLET} />
            <Text style={s.unlocksPillText}>
              Free unlocks: <Text style={{ fontWeight: '800', color: VIOLET }}>{freeUnlocks.used} / {freeUnlocks.total}</Text> this month
            </Text>
          </View>
        </View>

        {/* Summary stats */}
        <View style={s.summaryStrip}>
          <StatCard num={String(summary.total)} label="Total Groups" />
          <StatCard num={String(summary.piCount)} label="Pi Matched" color={VIOLET} />
          <StatCard num={`${summary.avg}%`} label="Avg Compatibility" color={H.primary} />
          <StatCard num={String(summary.ready)} label="Ready to Move" color={GREEN} />
        </View>

        {/* Filters + sort */}
        <View style={s.filters}>
          <View style={s.tabGroup}>
            {([['all','All'],['pi','Pi Matched'],['renter','Renter Groups'],['preformed','Pre-formed']] as const).map(([k,l], i, arr) => {
              const active = tab === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => setTab(k as Tab)}
                  style={[
                    s.tabBtn,
                    i < arr.length - 1 && { borderRightWidth: 1, borderRightColor: H.line },
                    active && { backgroundColor: H.primary },
                  ]}
                >
                  <Text style={[s.tabText, active && { color: '#fff' }]}>{l}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={s.sortGroup}>
            <Text style={s.sortLabel}>Sort:</Text>
            {([['score','Score'],['budget','Budget'],['movein','Move-in'],['newest','Newest']] as const).map(([k,l]) => {
              const active = sort === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => setSort(k as Sort)}
                  style={[s.sortBtn, active && s.sortBtnActive]}
                >
                  <Text style={[s.sortText, active && { color: H.primary }]}>{l}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {loading ? (
          <View style={{ paddingVertical: 48, alignItems: 'center' }}>
            <ActivityIndicator color={H.primary} />
          </View>
        ) : filtered.length === 0 ? (
          <Card style={{ padding: 32, alignItems: 'center' }}>
            <Feather name="users" size={32} color={H.ink4} />
            <Text style={{ marginTop: 12, fontSize: 15, fontWeight: '700', color: H.ink }}>No groups found</Text>
            <Text style={{ marginTop: 4, fontSize: 13, color: H.ink3, textAlign: 'center' }}>
              {tab === 'all' ? 'No renter groups are active in your area yet.' : 'Try a different filter to see more groups.'}
            </Text>
          </Card>
        ) : (
          filtered.map((g) => <GroupCard key={g.id} g={g} />)
        )}
      </View>
    </HostShell>
  );
}

function StatCard({ num, label, color }: { num: string; label: string; color?: string }) {
  return (
    <View style={s.statCard}>
      <Text style={[s.statNum, color ? { color } : null]}>{num}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

function OriginBadge({ origin }: { origin: Origin }) {
  const map: Record<Origin, { bg: string; color: string; text: string; icon: any }> = {
    pi: { bg: 'rgba(168,85,247,0.10)', color: VIOLET, text: 'Pi Matched', icon: 'cpu' },
    renter: { bg: 'rgba(59,130,246,0.10)', color: BLUE, text: 'Renter Group', icon: 'users' },
    preformed: { bg: 'rgba(62,207,142,0.10)', color: GREEN, text: 'Pre-formed', icon: 'link' },
    forming: { bg: 'rgba(156,163,175,0.15)', color: '#6B7280', text: 'Forming', icon: 'clock' },
  };
  const v = map[origin];
  return (
    <View style={[s.originBadge, { backgroundColor: v.bg }]}>
      <Feather name={v.icon} size={11} color={v.color} />
      <Text style={[s.originBadgeText, { color: v.color }]}>{v.text}</Text>
    </View>
  );
}

function MemberAvatars({ names }: { names: string[] }) {
  const visible = names.slice(0, 3);
  const extra = names.length - visible.length;
  return (
    <View style={s.memberAvatars}>
      {visible.map((n, i) => (
        <View
          key={i}
          style={[
            s.avatarCircle,
            { backgroundColor: AVATAR_GRADIENTS[i % AVATAR_GRADIENTS.length], marginLeft: i > 0 ? -8 : 0 },
          ]}
        >
          <Text style={s.avatarText}>{initialsOf(n)}</Text>
        </View>
      ))}
      {extra > 0 ? (
        <View style={[s.avatarCircle, s.moreAvatar, { marginLeft: -8 }]}>
          <Text style={s.moreText}>+{extra}</Text>
        </View>
      ) : null}
    </View>
  );
}

function MetaStat({ icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <View style={s.metaStat}>
      <Feather name={icon} size={14} color={H.ink4} />
      <View>
        <Text style={s.metaStatLabel}>{label}</Text>
        <Text style={s.metaStatValue}>{value}</Text>
      </View>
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
    if (g.state === 'unlock-paid' || g.state === 'locked') {
      try { navigation.navigate('WebHostPricing' as any); return; } catch { /* no-op */ }
    }
    try { navigation.navigate('WebMessages' as any); }
    catch { notify(`Unlock group ${g.id}`); }
  };

  const filledMembers = `${g.memberNames.length}/${g.capacity}`;

  return (
    <Card style={[s.groupCard, { borderLeftWidth: 4, borderLeftColor: borderColorFor(g.origin) }, g.state === 'forming' && { opacity: 0.75 }]}>
      <View style={s.cardBody}>
        <View style={s.cardTop}>
          <View
            style={[
              s.scoreRing,
              { backgroundImage: `linear-gradient(135deg, ${g.ringColors[0]}, ${g.ringColors[1]})` } as any,
              { backgroundColor: g.ringColors[1] },
            ]}
          >
            <Text style={s.scoreText}>{g.score ?? '--'}</Text>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={s.groupTitle}>{g.title}</Text>
            <OriginBadge origin={g.origin} />
          </View>
          <MemberAvatars names={g.memberNames} />
        </View>

        <View style={s.metaStats}>
          <MetaStat icon="users" label="Members" value={filledMembers} />
          <MetaStat icon="dollar-sign" label="Budget" value={g.budget} />
          {g.date ? <MetaStat icon="calendar" label="Move-in" value={g.date} /> : null}
          {g.gender ? <MetaStat icon="user" label="Gender" value={g.gender} /> : null}
        </View>

        <View style={s.hoodRow}>
          {g.hoods.map((h) => (
            <View key={h} style={s.hoodChip}>
              <Feather name="map-pin" size={12} color={H.primary} />
              <Text style={s.hoodText}>{h}</Text>
            </View>
          ))}
        </View>

        {g.rationale ? (
          <View style={s.rationale}>
            <View style={s.rationaleHead}>
              <Feather name="cpu" size={12} color={VIOLET} />
              <Text style={s.rationaleLabel}>PI'S RATIONALE</Text>
            </View>
            <Text style={s.rationaleText}>{g.rationale}</Text>
          </View>
        ) : null}
      </View>

      {g.state === 'unlock-free' || g.state === 'unlock-paid' ? (
        <View style={s.cardActions}>
          <Pressable
            onPress={onUnlock}
            style={[s.unlockBtn, g.state === 'unlock-free' ? { backgroundColor: VIOLET } : { backgroundColor: H.primary }]}
          >
            <Feather name="unlock" size={16} color="#fff" />
            <Text style={s.unlockBtnText}>
              Unlock · {g.state === 'unlock-free' ? 'Free' : g.unlockPrice}
            </Text>
          </Pressable>
          <Pressable onPress={onMessage} style={s.messageBtn}>
            <Feather name="message-circle" size={16} color={H.ink2} />
            <Text style={s.messageBtnText}>Message</Text>
          </Pressable>
        </View>
      ) : g.state === 'locked' ? (
        <View style={s.lockedBar}>
          <Feather name="lock" size={16} color={H.ink4} />
          <Text style={s.lockedText}>Unlock to see member details and send messages</Text>
          <Pressable onPress={onUnlock} style={[s.unlockBtn, { flex: 0, paddingHorizontal: 20, backgroundColor: H.primary }]}>
            <Text style={s.unlockBtnText}>Unlock · {g.unlockPrice ?? '$3.00'}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={s.lockedBar}>
          <Feather name="clock" size={16} color={H.ink4} />
          <Text style={s.lockedText}>Group still forming — check back soon</Text>
        </View>
      )}
    </Card>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 960, width: '100%', alignSelf: 'center', paddingHorizontal: 32, paddingVertical: 36 },
  back: { color: H.ink3, fontSize: 14, marginBottom: 16 },

  pageHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 24 },
  pageTitle: { fontSize: 26, fontWeight: '800', color: H.ink, letterSpacing: -0.5 },
  pageSubtitle: { fontSize: 14, color: H.ink3, marginTop: 4 },
  unlocksPill: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 8, paddingHorizontal: 16, borderRadius: 99,
    backgroundColor: 'rgba(168,85,247,0.08)',
    borderWidth: 1, borderColor: 'rgba(168,85,247,0.15)',
  },
  unlocksPillText: { fontSize: 13, color: H.ink2 },

  summaryStrip: { flexDirection: 'row', gap: 12, marginBottom: 24, flexWrap: 'wrap' },
  statCard: {
    flex: 1, minWidth: 140, padding: 16, borderRadius: 12,
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.lineLight, alignItems: 'center',
  },
  statNum: { fontSize: 28, fontWeight: '900', color: H.ink },
  statLabel: { fontSize: 12, color: H.ink4, fontWeight: '500', marginTop: 2 },

  filters: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 24, flexWrap: 'wrap' },
  tabGroup: {
    flexDirection: 'row', backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    borderRadius: 10, overflow: 'hidden',
  },
  tabBtn: { paddingVertical: 8, paddingHorizontal: 16, backgroundColor: 'transparent' },
  tabText: { fontSize: 13, fontWeight: '600', color: H.ink3 },

  sortGroup: { flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 'auto' as any },
  sortLabel: { fontSize: 12, color: H.ink4, fontWeight: '500' },
  sortBtn: {
    paddingVertical: 5, paddingHorizontal: 12, borderRadius: 8,
    borderWidth: 1, borderColor: H.line, backgroundColor: H.bg,
  },
  sortBtnActive: { backgroundColor: 'rgba(255,107,91,0.08)', borderColor: 'rgba(255,107,91,0.2)' },
  sortText: { fontSize: 12, color: H.ink3, fontWeight: '600' },

  groupCard: { padding: 0, marginBottom: 16, overflow: 'hidden' },
  cardBody: { padding: 24 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 14 },
  scoreRing: {
    width: 56, height: 56, borderRadius: 28,
    alignItems: 'center', justifyContent: 'center',
  },
  scoreText: { fontSize: 20, fontWeight: '900', color: '#fff' },
  groupTitle: { fontSize: 17, fontWeight: '800', color: H.ink },

  originBadge: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingVertical: 3, paddingHorizontal: 10, borderRadius: 6,
  },
  originBadgeText: { fontSize: 11, fontWeight: '700' },

  memberAvatars: { flexDirection: 'row' },
  avatarCircle: {
    width: 36, height: 36, borderRadius: 18,
    borderWidth: 2, borderColor: '#fff',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { fontSize: 12, fontWeight: '700', color: '#fff' },
  moreAvatar: { backgroundColor: H.line },
  moreText: { fontSize: 11, fontWeight: '700', color: H.ink3 },

  metaStats: {
    flexDirection: 'row', flexWrap: 'wrap', gap: 20,
    paddingVertical: 12, paddingHorizontal: 16, marginBottom: 14,
    backgroundColor: H.bg2, borderRadius: 10,
  },
  metaStat: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaStatLabel: { fontSize: 11, color: H.ink4, fontWeight: '500' },
  metaStatValue: { fontSize: 13, color: H.ink, fontWeight: '600' },

  hoodRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  hoodChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8,
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.lineLight,
  },
  hoodText: { fontSize: 12, color: H.ink2, fontWeight: '500' },

  rationale: {
    paddingVertical: 12, paddingHorizontal: 14, borderRadius: 10,
    backgroundColor: 'rgba(168,85,247,0.04)',
    borderWidth: 1, borderColor: 'rgba(168,85,247,0.10)',
  },
  rationaleHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  rationaleLabel: { fontSize: 11, fontWeight: '800', color: VIOLET, letterSpacing: 0.3 },
  rationaleText: { fontSize: 13, color: H.ink2, lineHeight: 19 },

  cardActions: {
    flexDirection: 'row', gap: 10,
    paddingVertical: 16, paddingHorizontal: 24,
    backgroundColor: '#FAFBFC',
    borderTopWidth: 1, borderTopColor: H.lineLight,
  },
  unlockBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 12, borderRadius: 10,
  },
  unlockBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  messageBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 12, paddingHorizontal: 20, borderRadius: 10,
    borderWidth: 1.5, borderColor: H.line, backgroundColor: H.bg,
  },
  messageBtnText: { fontSize: 14, fontWeight: '600', color: H.ink2 },

  lockedBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 14, paddingHorizontal: 24,
    backgroundColor: '#FAFBFC',
    borderTopWidth: 1, borderTopColor: H.lineLight,
  },
  lockedText: { flex: 1, fontSize: 13, color: H.ink4 },
});
