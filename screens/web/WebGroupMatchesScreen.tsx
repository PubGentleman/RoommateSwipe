import React from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, TextInput } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { H, R, HostShell, Card } from './host/_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getAvailableGroups, getClaimsUsedThisMonth } from '../../services/piAutoMatchService';
import { claimsPill, claimsExhaustedText, isUnlimited } from '../../utils/hostPlanUsage';
import { getGroups } from '../../services/groupService';
// StorageService and PLAN_LIMITS no longer used here — plan resolved via getHostPlan + getAutoClaimLimits
import {
  getOutreachQuotaStatus,
  sendProactiveOutreach,
  getRecentlySentGroupIds,
  type OutreachQuotaStatus,
} from '../../services/hostOutreachService';
import { resolveEffectiveAgentPlan } from '../../utils/planResolver';
import { canUseProactiveOutreach, getAutoClaimLimits, type HostPlan, type AgentPlan } from '../../constants/planLimits';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { parseLocalDate } from '../../utils/dateUtils';

import { palette } from '../../constants/tokens';
const PI_ACCENT = palette.amber;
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
  hoods: string[];
  rationale?: string;
  state: CardState;
  unlockPrice?: string;
  createdDaysAgo: number;
};

const AVATAR_GRADIENTS = [palette.coral, '#4ECDC4', palette.amber, '#3ECF8E', '#FBBF24'];

const ringColorsFor = (score: number | null): [string, string] => {
  if (score == null) return ['#9CA3AF', '#6B7280'];
  if (score >= 85) return ['#4ADE80', '#22C55E'];
  if (score >= 70) return ['#FBBF24', '#F59E0B'];
  return [palette.coral, '#EF4444'];
};

const daysSince = (iso?: string | null) => {
  if (!iso) return 0;
  const ms = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(ms / (1000 * 60 * 60 * 24)));
};

const daysUntil = (iso?: string | null) => {
  if (!iso) return undefined;
  const d = parseLocalDate(iso);
  if (!d) return undefined;
  const ms = d.getTime() - Date.now();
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
  // qa12: 'YYYY-MM-DD' is a calendar date; new Date() reads it as UTC midnight and shows the previous day in US time zones.
  try {
    const d = parseLocalDate(iso);
    return d ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : undefined;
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
    .map((m: any) => displayNameOf(m, '') || m.name || (m.user_id ? `Member` : ''))
    .filter(Boolean)
    .slice(0, 4);
  const count = members.length || Number(g.member_count) || 0; // draft 133: open groups come with a count, not member ids
  const capacity = g.max_members || count || 0;
  const isPreformed = g.type === 'preformed';
  const score = typeof g.avg_compatibility === 'number' ? Math.round(g.avg_compatibility) : null;
  return {
    id: g.id,
    score,
    ringColors: ringColorsFor(score),
    title: g.name || `${capacity || '?'} roommates · ${g.bedrooms ?? capacity ?? '?'} BR`,
    origin: isPreformed ? 'preformed' : 'renter',
    memberNames: memberNames.length ? memberNames : Array.from({ length: count }, (_, i) => `M${i + 1}`),
    capacity,
    budget: fmtBudget(g.budget_min, g.budget_max),
    budgetMin: g.budget_min ?? 0,
    date: fmtMoveIn(g.move_in_date),
    moveInDays: daysUntil(g.move_in_date),
    hoods: Array.isArray(g.preferred_neighborhoods) ? g.preferred_neighborhoods : [],
    state: 'unlock-paid',
    createdDaysAgo: daysSince(g.created_at),
  };
}

const initialsOf = (name: string) => safeInitials(name);

const borderColorFor = (origin: Origin) =>
  origin === 'pi' ? PI_ACCENT : origin === 'renter' ? BLUE : origin === 'preformed' ? GREEN : GRAY;

const MIN_MSG_LENGTH = 50;

export default function WebGroupMatchesScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user, getHostPlan } = useAuth();
  const initialTab = (route.params?.tab as Tab) || 'all';
  const [tab, setTab] = React.useState<Tab>(initialTab);
  const [sort, setSort] = React.useState<Sort>('score');
  const [groups, setGroups] = React.useState<Group[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [freeUnlocks, setFreeUnlocks] = React.useState({ used: 0, total: 5 });
  const [outreachQuota, setOutreachQuota] = React.useState<OutreachQuotaStatus | null>(null);
  const [sentGroupIds, setSentGroupIds] = React.useState<Set<string>>(new Set());
  const [composeTarget, setComposeTarget] = React.useState<Group | null>(null);
  const [outreachMessage, setOutreachMessage] = React.useState('');
  const [sending, setSending] = React.useState(false);

  const hostPlan = (getHostPlan?.() ?? 'free') as string;
  const hostType = (user as any)?.hostType || 'individual';
  const agentPlan = (hostType === 'agent' ? resolveEffectiveAgentPlan(user as any) : undefined) as AgentPlan | undefined;
  const isFreePlan = hostType === 'agent'
    ? (!agentPlan || agentPlan === 'pay_per_use' || (agentPlan as any) === 'free')
    : (hostPlan === 'free' || hostPlan === 'none');
  const canOutreach = canUseProactiveOutreach((agentPlan || hostPlan) as HostPlan);

  // No per-group/per-match fee: unlocks come from the plan's monthly allowance; past it, only a plan upgrade.
  const allowanceLeft = isUnlimited(freeUnlocks.total) || freeUnlocks.used < freeUnlocks.total;
  const unlockFeeLabel = allowanceLeft ? 'Included in plan' : 'Upgrade for more';

  const back = () => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate('WebHostDashboard' as any); } catch { /* no-op */ } };

  const openCompose = React.useCallback((g: Group) => {
    if (!canOutreach) {
      try { navigation.navigate('WebHostPricing' as any); }
      catch { notify('Upgrade to message renter groups'); }
      return;
    }
    setComposeTarget(g);
    setOutreachMessage('');
  }, [canOutreach, navigation]);

  const sendOutreach = React.useCallback(async () => {
    if (!user?.id || !composeTarget) return;
    const trimmed = outreachMessage.trim();
    if (trimmed.length < MIN_MSG_LENGTH) {
      notify(`Message must be at least ${MIN_MSG_LENGTH} characters`);
      return;
    }
    setSending(true);
    try {
      await sendProactiveOutreach(user.id, composeTarget.id, trimmed, (agentPlan || hostPlan) as string);
      setSentGroupIds((prev) => { const n = new Set(prev); n.add(composeTarget.id); return n; });
      try {
        const fresh = await getOutreachQuotaStatus(user.id, (agentPlan || hostPlan) as string);
        setOutreachQuota(fresh);
      } catch { /* ignore quota refresh failure */ }
      setComposeTarget(null);
      setOutreachMessage('');
      notify('Message sent');
    } catch (e: any) {
      const code = e?.message || 'SEND_FAILED';
      const msgMap: Record<string, string> = {
        MESSAGE_TOO_SHORT: `Message must be at least ${MIN_MSG_LENGTH} characters`,
        DAILY_LIMIT_REACHED: 'Daily outreach limit reached',
        HOURLY_LIMIT_REACHED: 'Hourly outreach limit reached — try again later',
        GROUP_COOLDOWN: 'You already messaged this group recently',
        SUSPENDED: 'Outreach is suspended on your account',
      };
      notify(msgMap[code] || 'Could not send message');
    } finally {
      setSending(false);
    }
  }, [user?.id, composeTarget, outreachMessage, agentPlan, hostPlan]);

  const load = React.useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const [piGroupsRaw, renterGroupsRaw, claimsUsed, quota, sentIds] = await Promise.all([
        getAvailableGroups({ includeForming: true }).catch(() => []),
        getGroups(undefined, 'roommate').catch(() => []),
        getClaimsUsedThisMonth(user.id).catch(() => 0),
        getOutreachQuotaStatus(user.id, (agentPlan || hostPlan) as string).catch(() => null),
        getRecentlySentGroupIds(user.id).catch(() => [] as string[]),
      ]);
      const usedFree = typeof claimsUsed === 'number' ? claimsUsed : ((claimsUsed as any)?.free ?? 0);
      const claimLimits = getAutoClaimLimits(agentPlan || hostPlan, hostType);
      setFreeUnlocks({ used: usedFree, total: claimLimits.freePerMonth });
      setOutreachQuota(quota);
      setSentGroupIds(new Set(sentIds));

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
  }, [user?.id, agentPlan, hostPlan, hostType]);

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
  }, [groups, tab, sort]);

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
            <Feather name="unlock" size={16} color={PI_ACCENT} />
            <Text style={s.unlocksPillText}>
              Plan unlocks: <Text style={{ fontWeight: '800', color: PI_ACCENT }}>{claimsPill(freeUnlocks.used, freeUnlocks.total)}</Text>{isUnlimited(freeUnlocks.total) || freeUnlocks.total <= 0 ? '' : ' this month'}
            </Text>
          </View>
        </View>

        {/* Summary stats */}
        <View style={s.summaryStrip}>
          <StatCard num={String(summary.total)} label="Total Groups" />
          <StatCard num={String(summary.piCount)} label="Pi Matched" color={PI_ACCENT} />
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
          filtered.map((g) => (
            <GroupCard
              key={g.id}
              g={g}
              onCompose={openCompose}
              alreadySent={sentGroupIds.has(g.id)}
              unlockFeeLabel={unlockFeeLabel}
              allowanceLeft={allowanceLeft}
              claimsTotal={freeUnlocks.total}
              canOutreach={canOutreach}
            />
          ))
        )}

        {composeTarget ? (
          <View style={s.modalBackdrop}>
            <View style={s.modalCard}>
              <View style={s.modalHead}>
                <Text style={s.modalTitle}>Message renter group</Text>
                <Pressable onPress={() => { setComposeTarget(null); setOutreachMessage(''); }} hitSlop={10}>
                  <Feather name="x" size={20} color={H.ink3} />
                </Pressable>
              </View>
              <Text style={s.modalSub}>
                {composeTarget.title} · {composeTarget.budget}
              </Text>

              {outreachQuota ? (
                <View style={s.quotaRow}>
                  <Feather name="send" size={12} color={outreachQuota.canSend ? GREEN : '#EF4444'} />
                  <Text style={s.quotaText}>
                    {outreachQuota.canSend
                      ? `${outreachQuota.remaining} of ${outreachQuota.dailyCap + outreachQuota.paidExtra} outreach messages left today`
                      : outreachQuota.suspended
                        ? 'Outreach is currently suspended on your account'
                        : 'Daily outreach limit reached — try again tomorrow'}
                  </Text>
                </View>
              ) : null}

              <TextInput
                value={outreachMessage}
                onChangeText={setOutreachMessage}
                multiline
                placeholder={`Introduce yourself and your listing. Min ${MIN_MSG_LENGTH} characters.`}
                placeholderTextColor={H.ink4}
                style={s.modalInput}
                editable={!sending}
              />
              <View style={s.modalFootRow}>
                <Text style={[s.charCount, outreachMessage.trim().length < MIN_MSG_LENGTH && { color: '#EF4444' }]}>
                  {outreachMessage.trim().length}/{MIN_MSG_LENGTH} chars
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    onPress={() => { setComposeTarget(null); setOutreachMessage(''); }}
                    style={s.modalCancelBtn}
                    disabled={sending}
                  >
                    <Text style={s.modalCancelText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    onPress={sendOutreach}
                    style={[
                      s.modalSendBtn,
                      (sending || outreachMessage.trim().length < MIN_MSG_LENGTH || !(outreachQuota?.canSend ?? true)) && { opacity: 0.5 },
                    ]}
                    disabled={sending || outreachMessage.trim().length < MIN_MSG_LENGTH || !(outreachQuota?.canSend ?? true)}
                  >
                    {sending ? <ActivityIndicator color="#fff" size="small" /> : (
                      <>
                        <Feather name="send" size={14} color="#fff" />
                        <Text style={s.modalSendText}>Send</Text>
                      </>
                    )}
                  </Pressable>
                </View>
              </View>
            </View>
          </View>
        ) : null}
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
    pi: { bg: 'rgba(255,176,0,0.10)', color: PI_ACCENT, text: 'Pi Matched', icon: 'cpu' },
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

function GroupCard({
  g, onCompose, alreadySent, unlockFeeLabel, allowanceLeft, canOutreach, claimsTotal,
}: {
  g: Group;
  onCompose: (g: Group) => void;
  alreadySent: boolean;
  unlockFeeLabel: string;
  allowanceLeft: boolean;
  canOutreach: boolean;
  claimsTotal: number;
}) {
  const navigation = useNavigation<any>();
  const onMessage = () => {
    if (alreadySent) { notify('Already messaged this group within the cooldown window'); return; }
    if (!canOutreach) { try { navigation.navigate('WebHostPricing' as any); } catch { notify('Upgrade to message renter groups'); } return; }
    onCompose(g);
  };
  const openDetail = () => {
    const target = g.origin === 'pi' || g.origin === 'forming' ? 'WebPiGroupDetail' : 'WebRenterGroupDetail';
    try { navigation.navigate(target as any, { id: g.id, groupId: g.id }); } catch { /* no-op */ }
  };
  const onUnlock = () => {
    if (!allowanceLeft) {
      // No paid extra unlocks: explain the reset, then offer the plans.
      notify(claimsTotal > 0 ? claimsExhaustedText(claimsTotal) : 'Group unlocks are not on your plan. Upgrade to unlock groups.');
      try { navigation.navigate('WebHostPricing' as any); } catch { /* no-op */ }
      return;
    }
    // Pass 22: Host Free has a monthly group-claim allowance but no proactive outreach.
    // With allowance left, open the group instead of sending them to pricing.
    if (!canOutreach) { openDetail(); return; }
    onCompose(g);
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
            <Text style={[s.scoreText, g.score == null && { fontSize: 13 }]}>{g.score ?? 'New'}</Text>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Pressable onPress={openDetail} accessibilityRole="link" accessibilityLabel={`Open ${g.title}`} testID={`browse-group-name-${g.id}`}>
              <Text style={s.groupTitle}>{g.title}</Text>
            </Pressable>
            <OriginBadge origin={g.origin} />
          </View>
          <MemberAvatars names={g.memberNames} />
        </View>

        <View style={s.metaStats}>
          <MetaStat icon="users" label="Members" value={filledMembers} />
          <MetaStat icon="dollar-sign" label="Budget" value={g.budget} />
          {g.date ? <MetaStat icon="calendar" label="Move-in" value={g.date} /> : null}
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
              <Feather name="cpu" size={12} color={PI_ACCENT} />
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
            style={[s.unlockBtn, allowanceLeft ? { backgroundColor: PI_ACCENT } : { backgroundColor: H.primary }]}
          >
            <Feather name="unlock" size={16} color="#fff" />
            <Text style={s.unlockBtnText}>
              Unlock · {unlockFeeLabel}
            </Text>
          </Pressable>
          <Pressable onPress={onMessage} style={[s.messageBtn, alreadySent && { opacity: 0.5 }]} disabled={alreadySent}>
            <Feather name={alreadySent ? 'check' : 'message-circle'} size={16} color={H.ink2} />
            <Text style={s.messageBtnText}>{alreadySent ? 'Sent' : 'Message'}</Text>
          </Pressable>
        </View>
      ) : g.state === 'locked' ? (
        <View style={s.lockedBar}>
          <Feather name="lock" size={16} color={H.ink4} />
          <Text style={s.lockedText}>Unlock to see member details and send messages</Text>
          <Pressable onPress={onUnlock} style={[s.unlockBtn, { flex: 0, paddingHorizontal: 20, backgroundColor: H.primary }]}>
            <Text style={s.unlockBtnText}>Unlock · {unlockFeeLabel}</Text>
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
    backgroundColor: 'rgba(255,176,0,0.08)',
    borderWidth: 1, borderColor: 'rgba(255,176,0,0.15)',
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
    backgroundColor: 'rgba(255,176,0,0.04)',
    borderWidth: 1, borderColor: 'rgba(255,176,0,0.10)',
  },
  rationaleHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  rationaleLabel: { fontSize: 11, fontWeight: '800', color: PI_ACCENT, letterSpacing: 0.3 },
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

  modalBackdrop: {
    position: ('fixed' as any), top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center', justifyContent: 'center',
    zIndex: 1000, padding: 20,
  },
  modalCard: {
    width: '100%', maxWidth: 520, backgroundColor: H.bg, borderRadius: 16,
    padding: 24, gap: 12,
    borderWidth: 1, borderColor: H.line,
  },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { fontSize: 18, fontWeight: '800', color: H.ink },
  modalSub: { fontSize: 13, color: H.ink3 },
  quotaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, backgroundColor: H.bg2 },
  quotaText: { fontSize: 12, color: H.ink2, flex: 1 },
  modalInput: {
    minHeight: 140, padding: 14, borderWidth: 1, borderColor: H.line,
    borderRadius: 10, backgroundColor: H.bg, color: H.ink,
    fontSize: 14, lineHeight: 20,
    textAlignVertical: 'top',
  },
  modalFootRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  charCount: { fontSize: 12, color: H.ink3 },
  modalCancelBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg },
  modalCancelText: { fontSize: 13, fontWeight: '600', color: H.ink2 },
  modalSendBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10, backgroundColor: H.primary },
  modalSendText: { fontSize: 13, fontWeight: '700', color: '#fff' },
});
