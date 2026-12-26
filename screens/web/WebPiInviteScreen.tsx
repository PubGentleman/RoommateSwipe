import { safeInitials } from '../../utils/displayName';
import { parseLocalDate } from '../../utils/dateUtils';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getGroupById, getGroupMembers, acceptGroupInvite, declineGroupInvite } from '../../services/preformedGroupService';
import type { PreformedGroup, PreformedGroupMember } from '../../types/models';

import { palette } from '../../constants/tokens';
const PI_AMBER = palette.amber;
const SCORE_GREEN = '#4ADE80';
const RED = '#F87171';
const GRADIENTS: [string, string][] = [
  ['#667EEA', '#764BA2'],
  ['#F59E0B', '#EF4444'],
  ['#4ADE80', '#3B82F6'],
  ['#EC4899', palette.amber],
];

function fmtDate(v?: string) {
  const d = parseLocalDate(v);
  return d ? d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : null;
}

function MemberRow({ m, idx }: { m: PreformedGroupMember; idx: number }) {
  const grad = GRADIENTS[idx % GRADIENTS.length];
  const initial = safeInitials(m.name).charAt(0);
  return (
    <View style={s.memberRow}>
      <View
        style={[
          s.memberPhoto,
          { backgroundColor: grad[0] },
          Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${grad[0]}, ${grad[1]})` } as any) : null,
        ]}
      >
        <Text style={s.memberPhotoText}>{initial}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.memberName}>{m.name || 'Member'}</Text>
        <Text style={s.memberSub}>
          {m.status === 'joined' ? 'Confirmed' : m.status === 'declined' ? 'Declined' : 'Pending'}
          {m.joined_at ? ` · joined ${fmtDate(m.joined_at)}` : ''}
        </Text>
      </View>
      <View style={[s.memberBadge, m.status === 'joined' ? { backgroundColor: 'rgba(74,222,128,0.12)' } : m.status === 'declined' ? { backgroundColor: 'rgba(248,113,113,0.12)' } : { backgroundColor: 'rgba(251,191,36,0.14)' }]}>
        <Text style={[s.memberBadgeText, { color: m.status === 'joined' ? SCORE_GREEN : m.status === 'declined' ? RED : '#B45309' }]}>
          {m.status === 'joined' ? 'In' : m.status === 'declined' ? 'Out' : 'Pending'}
        </Text>
      </View>
    </View>
  );
}

function SummaryRow({ icon, label, value, last }: { icon: keyof typeof Feather.glyphMap; label: string; value: string; last?: boolean }) {
  return (
    <View style={[s.summaryRow, !last && s.summaryDivider]}>
      <View style={s.summaryLabel}>
        <Feather name={icon} size={13} color={C.ink3} />
        <Text style={{ fontSize: 13, color: C.ink2 }}>{label}</Text>
      </View>
      <Text style={s.summaryValue}>{value}</Text>
    </View>
  );
}

export default function WebPiInviteScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const groupId: string | undefined = route?.params?.id || route?.params?.groupId;

  const [group, setGroup] = useState<PreformedGroup | null>(null);
  const [members, setMembers] = useState<PreformedGroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<'accept' | 'decline' | null>(null);

  const load = useCallback(async () => {
    if (!groupId) { setLoading(false); return; }
    setLoading(true);
    try {
      const [g, ms] = await Promise.all([getGroupById(groupId), getGroupMembers(groupId)]);
      setGroup(g);
      setMembers(ms || []);
    } catch (e: any) {
      notify(e?.message || 'Could not load invite');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => { load(); }, [load]);

  const myRow = useMemo(() => members.find((m) => m.user_id === user?.id), [members, user?.id]);
  const pendingCount = useMemo(() => members.filter((m) => m.status === 'invited').length, [members]);
  const joinedCount = useMemo(() => members.filter((m) => m.status === 'joined').length, [members]);

  const onDecline = async () => {
    if (!user || !groupId) return;
    if (!(await confirmAction('Decline this invite? Pi will look for another match.'))) return;
    setBusy('decline');
    try {
      const ok = await declineGroupInvite(user.id, groupId);
      if (!ok) throw new Error('Could not decline');
      notify('Invite declined');
      try { navigation.goBack(); } catch { /* no-op */ }
    } catch (e: any) {
      notify(e?.message || 'Could not decline');
    } finally {
      setBusy(null);
    }
  };

  const onAccept = async () => {
    if (!user || !groupId) return;
    setBusy('accept');
    try {
      const ok = await acceptGroupInvite(user.id, groupId);
      if (!ok) throw new Error('Could not join group');
      notify('You joined the group');
      try { navigation.navigate('WebMyGroup' as any, { groupId }); } catch { /* no-op */ }
    } catch (e: any) {
      notify(e?.message || 'Could not join');
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return (
      <WebPage>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 }}>
          <ActivityIndicator color={C.primary} />
        </View>
      </WebPage>
    );
  }

  if (!group) {
    return (
      <WebPage>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64, gap: 12 }}>
          <Feather name="users" size={28} color={C.ink3} />
          <Text style={{ color: C.ink, fontWeight: '700', fontSize: 16 }}>Invite not found</Text>
          <Text style={{ color: C.ink3, fontSize: 13 }}>This group may have been deleted or expired.</Text>
        </View>
      </WebPage>
    );
  }

  const alreadyJoined = myRow?.status === 'joined';
  const alreadyDeclined = myRow?.status === 'declined';
  const budget = group.combined_budget_min && group.combined_budget_max
    ? `$${group.combined_budget_min.toLocaleString()} – $${group.combined_budget_max.toLocaleString()} /mo`
    : 'Flexible';
  const moveIn = fmtDate(group.move_in_date) || 'Flexible';
  const beds = group.desired_bedroom_count ? `${group.desired_bedroom_count} Bedrooms` : 'Any size';

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 16, alignSelf: 'center', width: '100%', maxWidth: 680 }}
      >
        <View
          style={[
            s.hero,
            Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #1A1A2E 0%, #16213E 100%)' } as any) : null,
          ]}
        >
          <View style={s.heroIcon}>
            <Text style={{ fontSize: 28, color: palette.coral, fontWeight: '800' }}>π</Text>
          </View>
          <Text style={s.heroTitle}>{group.name || 'Pi found you a group!'}</Text>
          <Text style={s.heroSub}>
            Pi assembled this roommate group based on shared budget, neighborhoods, and lifestyle.
          </Text>
        </View>

        {pendingCount > 0 ? (
          <View style={s.risk}>
            <Feather name="alert-triangle" size={14} color="#B45309" />
            <Text style={s.riskText}>{pendingCount} member{pendingCount === 1 ? "" : "s"} haven&rsquo;t responded — group may change.</Text>
          </View>
        ) : null}

        <View style={s.section}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 }}>
            <Feather name="users" size={16} color={C.ink} />
            <Text style={s.sectionTitle}>Your group ({joinedCount} of {group.group_size} confirmed)</Text>
          </View>
          {members.length === 0 ? (
            <Text style={{ color: C.ink3, fontSize: 13 }}>No members yet.</Text>
          ) : members.map((m, i) => <MemberRow key={m.id} m={m} idx={i} />)}
        </View>

        <View style={s.summaryCard}>
          <Text style={s.summaryHeader}>Group details</Text>
          <SummaryRow icon="dollar-sign" label="Budget range" value={budget} />
          <SummaryRow icon="home" label="Apartment size" value={beds} />
          <SummaryRow icon="calendar" label="Move-in" value={moveIn} />
          <SummaryRow icon="map-pin" label="City" value={group.city || 'Flexible'} last />
        </View>

        {group.preferred_neighborhoods && group.preferred_neighborhoods.length > 0 ? (
          <View style={{ marginBottom: 16 }}>
            <Text style={s.subHeader}>Preferred neighborhoods</Text>
            <View style={s.tagRow}>
              {group.preferred_neighborhoods.map((n) => (
                <View key={n} style={s.tag}><Text style={s.tagText}>{n}</Text></View>
              ))}
            </View>
          </View>
        ) : null}

        <View style={s.piCard}>
          <Text style={s.piLabel}>π Why Pi built this group</Text>
          <Text style={s.piText}>
            Members share overlapping budgets, similar move-in windows, and target the same neighborhoods. Pi chose this combination from the highest-compatibility candidates available this week.
          </Text>
        </View>

        <View style={s.actionBar}>
          {alreadyJoined ? (
            <Pressable style={[s.acceptBtn, { backgroundColor: C.ink3 }]} disabled>
              <Text style={s.acceptText}>You&rsquo;re in this group</Text>
            </Pressable>
          ) : alreadyDeclined ? (
            <Pressable style={[s.acceptBtn, { backgroundColor: C.ink3 }]} disabled>
              <Text style={s.acceptText}>You declined this invite</Text>
            </Pressable>
          ) : (
            <>
              <Pressable style={s.declineBtn} onPress={onDecline} disabled={!!busy}>
                <Text style={s.declineText}>{busy === 'decline' ? '…' : 'Decline'}</Text>
              </Pressable>
              <Pressable style={s.acceptBtn} onPress={onAccept} disabled={!!busy}>
                <Text style={s.acceptText}>{busy === 'accept' ? 'Joining…' : 'Accept & join'}</Text>
              </Pressable>
            </>
          )}
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: '#1A1A2E', borderRadius: R.xl, padding: 32, marginBottom: 24, alignItems: 'center' },
  heroIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,107,91,0.2)', alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  heroTitle: { fontSize: 24, fontWeight: '800', color: '#fff', marginBottom: 8, textAlign: 'center' },
  heroSub: { fontSize: 14, color: 'rgba(255,255,255,0.6)', textAlign: 'center', maxWidth: 400, lineHeight: 22 },

  risk: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(251,191,36,0.1)', borderWidth: 1, borderColor: 'rgba(251,191,36,0.25)', borderRadius: R.md, paddingVertical: 10, paddingHorizontal: 14, marginBottom: 20 },
  riskText: { fontSize: 13, color: '#B45309', flex: 1 },

  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: C.ink },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: R.lg, padding: 16, marginBottom: 10 },
  memberPhoto: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  memberPhotoText: { color: '#fff', fontWeight: '700', fontSize: 18 },
  memberName: { fontSize: 15, fontWeight: '700', color: C.ink },
  memberSub: { fontSize: 13, color: C.ink2, marginTop: 2 },
  memberBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  memberBadgeText: { fontSize: 11, fontWeight: '800' },

  summaryCard: { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: R.lg, paddingHorizontal: 18, paddingVertical: 6, marginBottom: 16 },
  summaryHeader: { fontSize: 15, fontWeight: '700', color: C.ink, paddingTop: 12, paddingBottom: 8 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 },
  summaryDivider: { borderBottomWidth: 1, borderBottomColor: C.line },
  summaryLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  summaryValue: { fontSize: 14, fontWeight: '700', color: C.ink },

  subHeader: { fontSize: 14, fontWeight: '700', color: C.ink, marginBottom: 8 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, backgroundColor: C.bg2 },
  tagText: { fontSize: 12, color: C.ink2, fontWeight: '500' },

  piCard: { backgroundColor: 'rgba(255,176,0,0.06)', borderRadius: R.lg, paddingVertical: 16, paddingHorizontal: 18, marginBottom: 24 },
  piLabel: { fontSize: 12, fontWeight: '700', color: PI_AMBER, marginBottom: 6 },
  piText: { fontSize: 13, color: C.ink2, lineHeight: 21 },

  actionBar: { flexDirection: 'row', gap: 12, paddingVertical: 16 },
  declineBtn: { flex: 1, paddingVertical: 14, alignItems: 'center', justifyContent: 'center', borderRadius: R.md, borderWidth: 2, borderColor: RED, backgroundColor: 'transparent' },
  declineText: { fontSize: 15, color: RED, fontWeight: '700' },
  acceptBtn: { flex: 1, paddingVertical: 14, alignItems: 'center', justifyContent: 'center', borderRadius: R.md, backgroundColor: SCORE_GREEN },
  acceptText: { fontSize: 15, color: '#fff', fontWeight: '700' },
});
