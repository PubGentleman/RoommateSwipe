import { safeInitials } from '../../utils/displayName';
import { parseLocalDate } from '../../utils/dateUtils';
import React, { useCallback, useEffect, useState } from 'react';
import { recordPiBrowseContext } from '../../utils/piStarterPrompts';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { H, R, HostShell, Card } from './host/_shell';
import { notify } from './_actions';
import { getGroupById, getGroupMembers } from '../../services/preformedGroupService';
import { getOpenGroupPublic } from '../../services/groupService';
import type { PreformedGroup, PreformedGroupMember } from '../../types/models';

import { palette } from '../../constants/tokens';
const GREEN = '#4ADE80';
const RED = '#E04848';
const AMBER = '#B45309';

const GRADIENTS: [string, string][] = [
  ['#667EEA', '#764BA2'],
  ['#F59E0B', '#EF4444'],
  ['#4ADE80', '#3B82F6'],
  ['#EC4899', palette.amber],
  ['#06B6D4', '#3B82F6'],
];

function fmtDate(v?: string) {
  const d = parseLocalDate(v);
  return d ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : null;
}

function scoreFor(group: PreformedGroup, joined: number): number {
  let score = 60;
  if (joined >= group.group_size) score += 15;
  else if (joined >= Math.ceil(group.group_size * 0.66)) score += 8;
  if (group.combined_budget_min && group.combined_budget_max) score += 6;
  if (group.move_in_date) score += 6;
  if (group.preferred_neighborhoods && group.preferred_neighborhoods.length > 0) score += 5;
  if (group.desired_bedroom_count) score += 4;
  if (group.status === 'ready' || group.status === 'searching') score += 4;
  return Math.min(99, score);
}

export default function WebRenterGroupDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const groupId: string | undefined = route?.params?.groupId || route?.params?.id;
  const action: string | undefined = route?.params?.action;

  const [group, setGroup] = useState<PreformedGroup | null>(null);
  const [members, setMembers] = useState<PreformedGroupMember[]>([]);
  // Pi intelligent starter pills: remember that the user was browsing groups (no group data stored).
  useEffect(() => {
    if (!group?.id) return;
    recordPiBrowseContext(undefined, { topic: 'group' }).catch(() => { /* ignore */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group?.id]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const compose = () => {
    if (!groupId) return;
    try { navigation.navigate('WebMessages' as any, { groupId }); } catch { notify('Open Messages to compose'); }
  };

  const load = useCallback(async () => {
    if (!groupId) { setErr('No group selected'); setLoading(false); return; }
    setLoading(true); setErr(null);
    try {
      let [g, ms] = await Promise.all([
        getGroupById(groupId).catch(() => null),
        getGroupMembers(groupId).catch(() => []),
      ]);
      if (!g) {
        // Pass 22: discoverable renter groups live in `groups`, not preformed_groups. Use the public preview (no member list).
        const preview: any = await getOpenGroupPublic(groupId).catch(() => null);
        if (preview) {
          g = {
            id: preview.id,
            name: preview.name,
            group_size: preview.memberLimit || preview.memberCount || 0,
            combined_budget_min: preview.minBudget,
            combined_budget_max: null,
            move_in_date: null,
            preferred_neighborhoods: preview.targetNeighborhood ? [preview.targetNeighborhood] : [],
            city: preview.targetNeighborhood,
            status: 'searching',
            member_count: preview.memberCount,
          } as any;
          ms = [];
        }
      }
      setGroup(g); setMembers(g ? (ms || []) : []);
    } catch (e: any) {
      setErr(e?.message || 'Could not load group');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => { load(); }, [load]);

  const autoComposeRef = React.useRef(false);
  useEffect(() => {
    if (autoComposeRef.current) return;
    if (action === 'contact' && groupId && group) {
      autoComposeRef.current = true;
      compose();
    }
  }, [action, groupId, group]);

  const joined = members.filter(m => m.status === 'joined').length;
  const budgetLabel = group?.combined_budget_min && group?.combined_budget_max
    ? `$${group.combined_budget_min.toLocaleString()}–$${group.combined_budget_max.toLocaleString()}/mo`
    : 'Budget flexible';
  const moveIn = fmtDate(group?.move_in_date);
  const neigh = group?.preferred_neighborhoods?.[0] || group?.city || '';
  const bedrooms = group?.desired_bedroom_count;
  const score = group ? scoreFor(group, joined) : 0;

  return (
    <HostShell activeKey="WebBrowseRenterGroups" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back to Matches</Text></Pressable>

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={H.primary} /></View>
        ) : err || !group ? (
          <Card style={{ padding: 18 }}>
            <Text style={{ color: '#B91C1C', fontWeight: '700' }}>{err || 'Group not found'}</Text>
            {groupId ? (
              <Pressable onPress={load} style={{ marginTop: 10, alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: H.line }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: H.ink2 }}>Retry</Text>
              </Pressable>
            ) : null}
          </Card>
        ) : (
          <>
            <Card style={{ padding: 20, marginBottom: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
                <View
                  style={[
                    s.scoreBadge,
                    Platform.OS === 'web'
                      ? ({ backgroundImage: 'linear-gradient(135deg, #4ADE80, #22C55E)' } as any)
                      : { backgroundColor: GREEN },
                  ]}
                >
                  <Text style={s.scoreText}>{score}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.groupTitle}>
                    {group.name || `${group.group_size} Roommates${neigh ? ` · ${neigh}` : ''}`}
                  </Text>
                  <Text style={s.groupSubtitle}>
                    {group.status === 'forming' ? 'Forming' : group.status === 'ready' ? 'Ready' : group.status === 'searching' ? 'Searching' : group.status === 'applied' ? 'Applied' : 'Moved in'}
                    {bedrooms ? ` · ${bedrooms} bedroom${bedrooms === 1 ? '' : 's'}` : ''}
                  </Text>
                </View>
              </View>
              <View style={s.metaRow}>
                <Text style={s.metaItem}>{budgetLabel}</Text>
                {moveIn ? <Text style={s.metaItem}>Move-in: {moveIn}</Text> : null}
                <Text style={s.metaItem}>{joined}/{group.group_size} confirmed</Text>
              </View>
            </Card>

            <Section title={`MEMBERS (${members.length})`}>
              {members.length === 0 ? (
                <Card style={{ padding: 16 }}>
                  <Text style={{ fontSize: 13, color: H.ink3 }}>No members yet.</Text>
                </Card>
              ) : (
                members.map((m, idx) => <MemberCard key={m.id} m={m} idx={idx} />)
              )}
            </Section>

            <Section title="SEND A MESSAGE">
              <Card style={{ padding: 16 }}>
                <View style={s.outreachStatus}>
                  <Feather name="mail" size={14} color={H.ink2} />
                  <Text style={s.outreachStatusText}>
                    {group.open_to_requests === false
                      ? 'This group is not accepting new outreach'
                      : 'Reach out to the group lead with your listing'}
                  </Text>
                </View>
                <Text style={s.quotaText}>Outreach quota varies by plan · Upgrade for unlimited</Text>
                <Pressable
                  onPress={compose}
                  style={[
                    s.composeBtn,
                    Platform.OS === 'web'
                      ? ({ backgroundImage: `linear-gradient(90deg, ${H.primary}, #FF8A7A)` } as any)
                      : { backgroundColor: H.primary },
                  ]}
                >
                  <Text style={s.composeText}>Compose Message</Text>
                </Pressable>
              </Card>
            </Section>
          </>
        )}
      </View>
    </HostShell>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={s.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function MemberCard({ m, idx }: { m: PreformedGroupMember; idx: number }) {
  const grad = GRADIENTS[idx % GRADIENTS.length];
  const initial = safeInitials(m.name).charAt(0);
  const status = m.status;
  const sub = status === 'joined'
    ? `Confirmed${m.joined_at ? ` · ${fmtDate(m.joined_at)}` : ''}`
    : status === 'declined'
    ? 'Declined invite'
    : `Pending${m.invited_at ? ` · invited ${fmtDate(m.invited_at)}` : ''}`;
  const badgeBg = status === 'joined'
    ? 'rgba(74,222,128,0.12)'
    : status === 'declined'
    ? 'rgba(224,72,72,0.10)'
    : 'rgba(251,191,36,0.14)';
  const badgeColor = status === 'joined' ? GREEN : status === 'declined' ? RED : AMBER;
  const badgeLabel = status === 'joined' ? 'In' : status === 'declined' ? 'Out' : 'Pending';

  return (
    <Card style={{ padding: 16, marginBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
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
          <Text style={s.memberDetail}>{sub}</Text>
        </View>
        <View style={[s.tinyBadge, { backgroundColor: badgeBg }]}>
          <Text style={{ fontSize: 11, fontWeight: '800', color: badgeColor }}>{badgeLabel}</Text>
        </View>
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 600, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: H.ink2, fontSize: 14, marginBottom: 16 },

  scoreBadge: {
    width: 52, height: 52, borderRadius: 26,
    alignItems: 'center', justifyContent: 'center',
  },
  scoreText: { fontSize: 18, fontWeight: '800', color: '#fff' },
  groupTitle: { fontSize: 18, fontWeight: '800', color: H.ink },
  groupSubtitle: { fontSize: 13, color: H.ink2, marginTop: 2 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  metaItem: { fontSize: 13, color: H.ink2 },

  sectionTitle: { fontSize: 14, fontWeight: '800', color: H.ink, marginBottom: 10, letterSpacing: 0.5 },

  avatar: {
    width: 48, height: 48, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: '#667EEA',
  },
  avatarText: { color: '#fff', fontSize: 18, fontWeight: '800' },
  memberName: { fontSize: 15, fontWeight: '800', color: H.ink },
  memberDetail: { fontSize: 13, color: H.ink2, marginTop: 1 },

  tinyBadge: { paddingVertical: 3, paddingHorizontal: 8, borderRadius: 6 },

  outreachStatus: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 10, paddingHorizontal: 10, borderRadius: 10,
    backgroundColor: H.bg2, marginBottom: 12,
  },
  outreachStatusText: { fontSize: 13, color: H.ink2 },
  quotaText: { fontSize: 12, color: H.ink3, marginBottom: 10 },

  composeBtn: {
    width: '100%', paddingVertical: 14, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: H.primary,
  },
  composeText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
