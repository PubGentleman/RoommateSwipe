import { safeInitials } from '../../utils/displayName';
import { parseLocalDate } from '../../utils/dateUtils';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { HostShell, H4, H, R } from './host/_shell';
import { notify, confirmAction } from './_actions';
import { getGroupById, getGroupMembers, getShortlist } from '../../services/preformedGroupService';
import { getOpenGroupPublic } from '../../services/groupService';
import type { PreformedGroup, PreformedGroupMember, GroupShortlistItem } from '../../types/models';

import { palette } from '../../constants/tokens';
const PI_AMBER = palette.amber;
const SCORE_GREEN = '#4ADE80';
const RED = '#E04848';

const GRADIENTS: [string, string][] = [
  ['#667EEA', '#764BA2'],
  ['#F59E0B', '#EF4444'],
  ['#4ADE80', '#3B82F6'],
  ['#EC4899', palette.amber],
  ['#06B6D4', '#3B82F6'],
];

const STATUS_FLOW: PreformedGroup['status'][] = ['forming', 'ready', 'searching', 'applied', 'placed'];
const STATUS_LABELS: Record<PreformedGroup['status'], string> = {
  forming: 'Forming',
  ready: 'Ready',
  searching: 'Searching',
  applied: 'Applied',
  placed: 'Moved in',
};

function fmtDate(v?: string) {
  const d = parseLocalDate(v);
  return d ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : null;
}

function StatusTracker({ status }: { status: PreformedGroup['status'] }) {
  const activeIdx = STATUS_FLOW.indexOf(status);
  return (
    <View style={s.tracker}>
      {STATUS_FLOW.map((step, i) => {
        const state: 'done' | 'active' | 'pending' = i < activeIdx ? 'done' : i === activeIdx ? 'active' : 'pending';
        return (
          <React.Fragment key={step}>
            <View style={s.step}>
              <View
                style={[
                  s.dot,
                  state === 'done' && { backgroundColor: SCORE_GREEN, borderColor: SCORE_GREEN },
                  state === 'active' && { backgroundColor: PI_AMBER, borderColor: PI_AMBER },
                ]}
              >
                <Text
                  style={[
                    s.dotText,
                    state === 'pending' && { color: H.ink3 },
                    (state === 'done' || state === 'active') && { color: '#fff' },
                  ]}
                >
                  {state === 'done' ? '✓' : i + 1}
                </Text>
              </View>
              <Text
                style={[
                  s.stepLabel,
                  state === 'active' && { color: PI_AMBER, fontWeight: '700' },
                  state === 'done' && { color: SCORE_GREEN, fontWeight: '600' },
                ]}
              >
                {STATUS_LABELS[step]}
              </Text>
            </View>
            {i < STATUS_FLOW.length - 1 ? (
              <View style={[s.line, state === 'done' && { backgroundColor: SCORE_GREEN }]} />
            ) : null}
          </React.Fragment>
        );
      })}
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
  return <View style={s.tagPill}><Text style={s.tagPillText}>{label}</Text></View>;
}

function MemberCard({ m, idx }: { m: PreformedGroupMember; idx: number }) {
  const grad = GRADIENTS[idx % GRADIENTS.length];
  const initial = safeInitials(m.name).charAt(0);
  const status = m.status;
  return (
    <View style={s.memberCard}>
      <View style={s.memberTop}>
        <View
          style={[
            s.avatar,
            { backgroundColor: grad[0] },
            Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${grad[0]}, ${grad[1]})` } as any) : null,
          ]}
        >
          <Text style={s.avatarText}>{initial}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.memberName}>{m.name || 'Member'}</Text>
          <Text style={s.memberSub}>
            {status === 'joined' ? `Confirmed${m.joined_at ? ` · ${fmtDate(m.joined_at)}` : ''}` : status === 'declined' ? 'Declined invite' : `Pending${m.invited_at ? ` · invited ${fmtDate(m.invited_at)}` : ''}`}
          </Text>
        </View>
        <View style={[s.memberBadge, status === 'joined' ? { backgroundColor: 'rgba(74,222,128,0.12)' } : status === 'declined' ? { backgroundColor: 'rgba(224,72,72,0.10)' } : { backgroundColor: 'rgba(251,191,36,0.14)' }]}>
          <Text style={[s.memberBadgeText, { color: status === 'joined' ? SCORE_GREEN : status === 'declined' ? RED : '#B45309' }]}>
            {status === 'joined' ? 'In' : status === 'declined' ? 'Out' : 'Pending'}
          </Text>
        </View>
      </View>
    </View>
  );
}

import WebTransitRow from '../../components/web/WebTransitRow';
import { useMyTransit } from '../../hooks/useMyTransit';
import { transitForCard } from '../../utils/transitFit';

export default function WebPiGroupDetailScreen() {
  const myTransit = useMyTransit();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const groupId: string | undefined = route?.params?.id || route?.params?.groupId;

  const [group, setGroup] = useState<PreformedGroup | null>(null);
  const [members, setMembers] = useState<PreformedGroupMember[]>([]);
  const [shortlist, setShortlist] = useState<GroupShortlistItem[]>([]);
  const [loading, setLoading] = useState(true);

  const back = () => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate('WebGroupMatches' as any); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!groupId) { setLoading(false); return; }
    setLoading(true);
    try {
      let [g, ms, sl] = await Promise.all([
        getGroupById(groupId).catch(() => null),
        getGroupMembers(groupId).catch(() => []),
        getShortlist(groupId).catch(() => []),
      ]);
      if (!g) {
        // Pass 22: discoverable renter groups are not preformed_groups; show the public preview without member details.
        const preview: any = await getOpenGroupPublic(groupId).catch(() => null);
        if (preview) {
          g = {
            id: preview.id,
            name: preview.name,
            group_size: preview.memberLimit || preview.memberCount || 0,
            combined_budget_min: preview.minBudget,
            preferred_neighborhoods: preview.targetNeighborhood ? [preview.targetNeighborhood] : [],
            city: preview.targetNeighborhood,
            status: 'searching',
          } as any;
          ms = [];
          sl = [];
        }
      }
      setGroup(g);
      setMembers(ms || []);
      setShortlist(sl || []);
    } catch (e: any) {
      notify(e?.message || 'Could not load group');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => { load(); }, [load]);

  const onIntro = () => {
    if (!groupId) return;
    try { navigation.navigate('WebMessages' as any, { groupId }); } catch { notify('Open Messages to introduce yourself'); }
  };
  const onMatch = () => { try { navigation.navigate('WebMyListings' as any, { groupId }); } catch { notify('Open My Listings to pick a listing for this group'); } };
  const onRelease = async () => {
    if (await confirmAction('Release this group? It will return to the Pi pool for other hosts.')) {
      notify('Group released');
      back();
    }
  };

  if (loading) {
    return (
      <HostShell activeKey="WebPiGroups">
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 }}>
          <ActivityIndicator color={H.primary} />
        </View>
      </HostShell>
    );
  }

  if (!group) {
    return (
      <HostShell activeKey="WebPiGroups">
        <View style={{ alignItems: 'center', padding: 48, gap: 12 }}>
          <Feather name="users" size={28} color={H.ink3} />
          <Text style={{ color: H.ink, fontWeight: '700', fontSize: 16 }}>Group not found</Text>
          <Pressable onPress={back}><Text style={{ color: H.primary, fontWeight: '700' }}>← Back to Pi Groups</Text></Pressable>
        </View>
      </HostShell>
    );
  }

  const joined = members.filter((m) => m.status === 'joined').length;
  const budgetLabel = group.combined_budget_min && group.combined_budget_max
    ? `$${group.combined_budget_min.toLocaleString()} – $${group.combined_budget_max.toLocaleString()}`
    : 'Flexible';
  const featuredListing = shortlist[0]?.listing;

  return (
    <HostShell activeKey="WebPiGroups">
      <Pressable onPress={back} style={s.backRow}>
        <Text style={{ color: H.ink2, fontSize: 14 }}>← Back to Pi Groups</Text>
      </Pressable>

      <StatusTracker status={group.status} />

      <View style={s.grid}>
        {/* Left column */}
        <View style={s.left}>
          <View style={s.card}>
            <View style={s.summaryHeader}>
              <Text style={{ fontSize: 18, color: PI_AMBER, fontWeight: '700' }}>π</Text>
              <Text style={s.cardTitle}>{group.name || 'Group Summary'}</Text>
            </View>

            <View style={s.statsRow}>
              <StatBox value={`${joined}/${group.group_size}`} label="Members" color={PI_AMBER} />
              <StatBox value={budgetLabel} label="Budget / mo" color="#3B82F6" />
              <StatBox value={group.desired_bedroom_count ? `${group.desired_bedroom_count} BR` : 'Any'} label="Target" color={H.primary} />
              <StatBox value={STATUS_LABELS[group.status]} label="Stage" color={SCORE_GREEN} />
            </View>

            {group.preferred_neighborhoods && group.preferred_neighborhoods.length > 0 ? (
              <View style={s.tagList}>
                {group.preferred_neighborhoods.map((n) => <TagPill key={n} label={n} />)}
              </View>
            ) : null}

            <View style={s.piBox}>
              <Text style={s.piBoxLabel}>π Pi&rsquo;s Rationale</Text>
              <Text style={s.piBoxText}>
                Pi assembled this group from candidates with overlapping budgets, similar move-in timing, and shared neighborhood preferences. Reach out before another host claims them.
              </Text>
            </View>

            <View style={s.detailsList}>
              <View style={s.detailRow}>
                <Feather name="calendar" size={13} color={H.ink3} />
                <Text style={s.detailLabel}>Move-in</Text>
                <Text style={s.detailValue}>{fmtDate(group.move_in_date) || 'Flexible'}</Text>
              </View>
              <View style={s.detailRow}>
                <Feather name="map-pin" size={13} color={H.ink3} />
                <Text style={s.detailLabel}>City</Text>
                <Text style={s.detailValue}>{group.city || '—'}</Text>
              </View>
              <View style={s.detailRow}>
                <Feather name="hash" size={13} color={H.ink3} />
                <Text style={s.detailLabel}>Invite code</Text>
                <Text style={[s.detailValue, { fontFamily: Platform.OS === 'web' ? 'monospace' : undefined }]}>{group.invite_code}</Text>
              </View>
            </View>
          </View>

          <Text style={s.sectionTitle}>Group Members ({members.length})</Text>
          {members.length === 0 ? (
            <Text style={{ color: H.ink3, fontSize: 13 }}>No members yet.</Text>
          ) : members.map((m, i) => <MemberCard key={m.id} m={m} idx={i} />)}
        </View>

        {/* Right column */}
        <View style={s.right}>
          <H4 style={{ marginBottom: 12 }}>Shortlist</H4>
          {featuredListing ? (
            <View style={s.listingCard}>
              <View
                style={[
                  s.listingImg,
                  Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${H.secondary} 0%, ${H.info} 100%)` } as any) : null,
                ]}
              />
              <View style={s.listingBody}>
                <Text style={s.listingTitle}>{featuredListing.title}</Text>
                <Text style={s.listingMeta}>{featuredListing.address}</Text>
                <Text style={s.listingMeta}>{featuredListing.bedrooms} bed · {featuredListing.bathrooms} bath</Text>
                {(() => { const fl: any = featuredListing; const t = transitForCard({ coordinates: fl.coordinates, neighborhood: fl.neighborhood, transitInfo: fl.transit_info ?? fl.transitInfo }, myTransit); return <WebTransitRow view={t.view} myLines={myTransit.preferredLines} commuteMin={t.commuteMin} commuteApprox={t.commuteApprox} />; })()}
                <Text style={s.listingPrice}>${(featuredListing as any).price?.toLocaleString() || (featuredListing as any).rent?.toLocaleString() || '—'}/mo</Text>
              </View>
            </View>
          ) : (
            <View style={[s.listingCard, { padding: 18, alignItems: 'center', gap: 8 }]}>
              <Feather name="home" size={20} color={H.ink3} />
              <Text style={{ color: H.ink2, fontSize: 13, textAlign: 'center' }}>No listings shortlisted yet.</Text>
            </View>
          )}

          {shortlist.length > 1 ? (
            <Text style={{ fontSize: 12, color: H.ink3, marginBottom: 16 }}>+{shortlist.length - 1} more on shortlist</Text>
          ) : null}

          <View style={s.actionStack}>
            <Pressable style={[s.actionBtn, { backgroundColor: PI_AMBER }]} onPress={onIntro}>
              <Feather name="mail" size={14} color="#fff" />
              <Text style={[s.actionBtnText, { color: '#fff' }]}>Send Introduction</Text>
            </Pressable>
            <Pressable style={[s.actionBtn, { backgroundColor: 'transparent', borderWidth: 2, borderColor: PI_AMBER }]} onPress={onMatch}>
              <Feather name="home" size={14} color={PI_AMBER} />
              <Text style={[s.actionBtnText, { color: PI_AMBER }]}>Manage Shortlist</Text>
            </Pressable>
            <Pressable style={[s.actionBtn, { backgroundColor: 'transparent', borderWidth: 2, borderColor: RED }]} onPress={onRelease}>
              <Feather name="unlock" size={14} color={RED} />
              <Text style={[s.actionBtnText, { color: RED }]}>Release Group</Text>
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

  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 16, flexWrap: 'wrap' },
  statBox: {
    flex: 1, minWidth: 110, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center',
    backgroundColor: H.bg2, borderRadius: R.sm,
  },
  statValue: { fontSize: 16, fontWeight: '800', textAlign: 'center' },
  statLabel: { fontSize: 11, color: H.ink3, marginTop: 4, textAlign: 'center' },

  tagList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  tagPill: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, backgroundColor: H.bg2 },
  tagPillText: { fontSize: 12, color: H.ink2, fontWeight: '500' },

  piBox: {
    backgroundColor: 'rgba(255,176,0,0.06)', borderRadius: R.md,
    paddingVertical: 14, paddingHorizontal: 16, marginBottom: 16,
  },
  piBoxLabel: { fontSize: 12, fontWeight: '700', color: PI_AMBER, marginBottom: 6 },
  piBoxText: { fontSize: 13, color: H.ink2, lineHeight: 21 },

  detailsList: { gap: 8 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detailLabel: { fontSize: 13, color: H.ink3, width: 90 },
  detailValue: { fontSize: 13, color: H.ink, fontWeight: '600', flex: 1 },

  sectionTitle: { fontSize: 18, fontWeight: '700', color: H.ink, marginBottom: 16 },

  memberCard: {
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    borderRadius: R.lg, padding: 16, marginBottom: 12,
  },
  memberTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: '700', fontSize: 18 },
  memberName: { fontSize: 15, fontWeight: '700', color: H.ink },
  memberSub: { fontSize: 12, color: H.ink2, marginTop: 2 },
  memberBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  memberBadgeText: { fontSize: 11, fontWeight: '800' },

  listingCard: {
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    borderRadius: R.lg, overflow: 'hidden', marginBottom: 12,
  },
  listingImg: { height: 140, backgroundColor: H.secondary },
  listingBody: { padding: 16 },
  listingTitle: { fontSize: 15, fontWeight: '700', color: H.ink, marginBottom: 4 },
  listingMeta: { fontSize: 13, color: H.ink2, marginBottom: 4 },
  listingPrice: { fontSize: 18, fontWeight: '800', color: H.primary, marginTop: 4 },

  actionStack: { gap: 10 },
  actionBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    width: '100%', paddingVertical: 12, paddingHorizontal: 16,
    borderRadius: 10,
  },
  actionBtnText: { fontSize: 14, fontWeight: '700' },
});
