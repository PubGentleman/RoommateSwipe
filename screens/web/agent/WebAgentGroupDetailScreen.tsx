import { safeInitials, firstNameOf } from '../../../utils/displayName';
import { parseLocalDate } from '../../../utils/dateUtils';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { A, R, AgentShell, Card, Btn, H1, H3, H4, Sub, Small, Badge } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import {
  AgentGroup,
  getAgentGroups,
  getGroupInviteStatuses,
  analyzeGroupDynamics,
  scoreGroupForListing,
  calculatePairMatrix,
  removeMemberFromGroup,
  addMemberToGroup,
  recordGroupCompletion,
  updateAgentGroupStatus,
  sendAgentInvites,
} from '../../../services/agentMatchmakerService';

import { palette } from '../../../constants/tokens';
const PAIR_COLORS = {
  high: { bg: 'rgba(34,197,94,0.15)', fg: '#15803d' },
  medium: { bg: 'rgba(255,193,7,0.15)', fg: '#9C5500' },
  low: { bg: 'rgba(255,87,34,0.15)', fg: '#c4391a' },
};

const STATUS_BADGE: Record<string, { label: string; bg: string; fg: string; icon: string }> = {
  assembling: { label: 'Assembling', bg: 'rgba(148,163,184,0.18)', fg: '#475569', icon: 'edit-3' },
  invited: { label: 'Invited', bg: 'rgba(59,130,246,0.15)', fg: '#1e40af', icon: 'send' },
  active: { label: 'Active', bg: 'rgba(34,197,94,0.15)', fg: '#15803d', icon: 'zap' },
  complete: { label: 'Completed', bg: 'rgba(236,72,153,0.15)', fg: '#be185d', icon: 'check-circle' },
  dissolved: { label: 'Dissolved', bg: 'rgba(239,68,68,0.15)', fg: '#b91c1c', icon: 'x-circle' },
};

const PALETTE = ['#3b82f6', '#f59e0b', '#ef4444', '#22c55e', palette.amber, '#0ea5e9'];
function colorFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export default function WebAgentGroupDetailScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const groupId: string | undefined = route.params?.groupId;
  const addRenterId: string | undefined = route.params?.addRenterId;

  const [group, setGroup] = useState<AgentGroup | null>(null);
  const [invites, setInvites] = useState<Awaited<ReturnType<typeof getGroupInviteStatuses>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const reqRef = useRef(0);
  const addedRef = useRef(false);

  const load = useCallback(async () => {
    if (!user?.id || !groupId) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setError(null);
    setLoading(true);
    try {
      const [{ groups }, statuses] = await Promise.all([
        getAgentGroups(user.id),
        getGroupInviteStatuses(groupId),
      ]);
      if (reqId !== reqRef.current) return;
      const g = groups.find(x => x.id === groupId) || null;
      setGroup(g);
      setInvites(statuses);
    } catch (e: any) {
      if (reqId === reqRef.current) setError(e?.message || 'Failed to load group');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id, groupId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Auto-add a renter when arriving from Shortlists with addRenterId
  useEffect(() => {
    if (!addRenterId || !groupId || !user?.id || !group || addedRef.current) return;
    if (group.memberIds.includes(addRenterId)) { addedRef.current = true; return; }
    addedRef.current = true;
    (async () => {
      setBusy(`add-${addRenterId}`);
      const res = await addMemberToGroup(groupId, addRenterId, user.id);
      if (res.success) { setActionMsg('Renter invited to group'); await load(); }
      else { setActionErr(res.error || 'Failed to invite'); }
      setBusy(null);
    })();
  }, [addRenterId, groupId, user?.id, group, load]);

  const dynamics = useMemo(() => group ? analyzeGroupDynamics(group.members) : null, [group]);
  const pairMatrix = useMemo(() => group ? calculatePairMatrix(group.members) : [], [group]);
  const fitScore = useMemo(() => {
    if (!group?.targetListing || group.members.length === 0) return null;
    return scoreGroupForListing(group.members, group.targetListing, pairMatrix);
  }, [group, pairMatrix]);

  const statusInfo = group ? STATUS_BADGE[group.groupStatus] || STATUS_BADGE.assembling : STATUS_BADGE.assembling;
  const acceptedCount = invites.filter(i => i.status === 'accepted').length;
  const totalInvites = invites.length;
  const acceptedPct = totalInvites > 0 ? (acceptedCount / totalInvites) * 100 : 0;
  const inviteByRenter = useMemo(() => {
    const map = new Map<string, typeof invites[number]>();
    invites.forEach(i => map.set(i.renterId, i));
    return map;
  }, [invites]);

  const handleRemoveMember = async (renterId: string) => {
    if (!groupId) return;
    setBusy(`rm-${renterId}`);
    setActionErr(null);
    const res = await removeMemberFromGroup(groupId, renterId);
    if (!res.success) setActionErr(res.error || 'Failed to remove');
    else { setActionMsg('Member removed'); await load(); }
    setBusy(null);
  };

  const handleSendReminder = async () => {
    if (!group || !user?.id) return;
    const pendingIds = invites.filter(i => i.status === 'pending').map(i => i.renterId);
    if (pendingIds.length === 0) { setActionMsg('No pending invites to remind'); return; }
    setBusy('remind');
    setActionErr(null);
    try {
      await sendAgentInvites(
        user.id,
        user.name || 'Your agent',
        group.id,
        pendingIds,
        group.targetListing || null,
        `Reminder: please respond to "${group.name}"`,
        group.members.map(m => ({ id: m.id, name: m.name, photo: m.photos?.[0] })),
      );
      setActionMsg(`Reminder sent to ${pendingIds.length} renter${pendingIds.length === 1 ? '' : 's'}`);
    } catch (e: any) {
      setActionErr(e?.message || 'Failed to send reminder');
    }
    setBusy(null);
  };

  const handleRecordMoveIn = async () => {
    if (!group || !user?.id) return;
    if (!group.targetListingId || !group.targetListing) {
      setActionErr('Add a target listing before recording a move-in');
      return;
    }
    setBusy('place');
    setActionErr(null);
    try {
      // No placement fee (Errol, Dec 1 2026: permanent): this only records the agent's own move-in note; nothing is charged, nothing is tied to rent, and Rhome does not place renters.
      await recordGroupCompletion(user.id, group.id, group.targetListingId);
      await updateAgentGroupStatus(group.id, 'complete');
      setActionMsg('Move-in recorded');
      await load();
    } catch (e: any) {
      setActionErr(e?.message || 'Could not record the move-in');
    }
    setBusy(null);
  };

  const handleStatusBump = async (next: AgentGroup['groupStatus']) => {
    if (!group) return;
    setBusy(`status-${next}`);
    setActionErr(null);
    try {
      await updateAgentGroupStatus(group.id, next);
      setActionMsg(`Group set to ${next}`);
      await load();
    } catch (e: any) {
      setActionErr(e?.message || 'Failed to update status');
    }
    setBusy(null);
  };

  if (!groupId) {
    return (
      <AgentShell activeKey="WebAgentGroups">
        <Card>
          <H3>Group not specified</H3>
          <Sub style={{ marginTop: 6, marginBottom: 14 }}>Open a group from the Groups list.</Sub>
          <Btn label="Back to Groups" feather="arrow-left" onPress={() => { try { nav.navigate('WebAgentGroups' as any); } catch { /* no-op */ } }} />
        </Card>
      </AgentShell>
    );
  }

  if (loading) {
    return (
      <AgentShell activeKey="WebAgentGroups">
        <Card><View style={{ alignItems: 'center', paddingVertical: 40 }}><ActivityIndicator color={A.primary} /></View></Card>
      </AgentShell>
    );
  }

  if (error || !group) {
    return (
      <AgentShell activeKey="WebAgentGroups">
        <Card>
          <H3>Couldn't load this group</H3>
          <Sub style={{ marginTop: 6, marginBottom: 14 }}>{error || 'Group not found'}</Sub>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label="Try again" feather="refresh-cw" onPress={load} />
            <Btn label="Back" variant="outline" feather="arrow-left" onPress={() => { try { nav.goBack(); } catch { /* no-op */ } }} />
          </View>
        </Card>
      </AgentShell>
    );
  }

  return (
    <AgentShell activeKey="WebAgentGroups">
      <View style={{ maxWidth: 900, alignSelf: 'stretch' }}>
        <Card style={{ marginBottom: 24 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 }}>
            <View style={{ flex: 1 }}>
              <H1>{group.name}</H1>
              <View style={[s.statusPill, { backgroundColor: statusInfo.bg, marginTop: 12, marginBottom: 8 }]}>
                <Feather name={statusInfo.icon as any} size={13} color={statusInfo.fg} />
                <Text style={{ fontSize: 13, fontWeight: '700', color: statusInfo.fg, marginLeft: 6 }}>{statusInfo.label}</Text>
              </View>
              <Small>Created {new Date(group.createdAt).toLocaleDateString()}</Small>
            </View>
            <Pressable style={s.backBtn} onPress={() => { try { nav.goBack(); } catch { /* no-op */ } }}>
              <Feather name="arrow-left" size={18} color={A.ink2} />
            </Pressable>
          </View>

          {group.targetListing ? (
            <Pressable style={s.targetCard}>
              <Feather name="home" size={22} color={A.primary} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: A.ink, marginBottom: 2 }} numberOfLines={1}>
                  {group.targetListing.title || 'Target listing'}
                </Text>
                <Text style={{ fontSize: 16, fontWeight: '800', color: A.primary }}>
                  ${group.targetListing.price?.toLocaleString() || '—'}/mo
                </Text>
              </View>
              <Feather name="chevron-right" size={18} color={A.ink2} />
            </Pressable>
          ) : (
            <View style={[s.targetCard, { backgroundColor: A.warningLight }]}>
              <Feather name="alert-circle" size={20} color="#9C5500" />
              <Text style={{ flex: 1, fontSize: 13, color: '#9C5500', fontWeight: '600' }}>
                No target listing yet — add one to mark the group complete.
              </Text>
            </View>
          )}
        </Card>

        {actionMsg ? (
          <View style={[s.toast, { backgroundColor: A.successLight, borderColor: A.success }]}>
            <Feather name="check-circle" size={16} color={A.success} />
            <Text style={{ flex: 1, fontSize: 13, color: A.ink, fontWeight: '600' }}>{actionMsg}</Text>
            <Pressable onPress={() => setActionMsg(null)}><Feather name="x" size={14} color={A.ink2} /></Pressable>
          </View>
        ) : null}
        {actionErr ? (
          <View style={[s.toast, { backgroundColor: 'rgba(239,68,68,0.1)', borderColor: '#ef4444' }]}>
            <Feather name="alert-triangle" size={16} color="#b91c1c" />
            <Text style={{ flex: 1, fontSize: 13, color: '#7f1d1d', fontWeight: '600' }}>{actionErr}</Text>
            <Pressable onPress={() => setActionErr(null)}><Feather name="x" size={14} color="#7f1d1d" /></Pressable>
          </View>
        ) : null}

        <H3 style={{ marginBottom: 16 }}>Members ({group.members.length})</H3>
        {group.members.length === 0 ? (
          <Card style={{ marginBottom: 24 }}>
            <View style={{ alignItems: 'center', paddingVertical: 20, gap: 10 }}>
              <Feather name="users" size={26} color={A.ink4} />
              <H4>No members yet</H4>
              <Sub>Invite renters from your shortlist or browse to add some.</Sub>
              <Btn label="Browse Renters" feather="search" onPress={() => { try { nav.navigate('WebAgentBrowseRenters' as any); } catch { /* no-op */ } }} />
            </View>
          </Card>
        ) : (
          <View style={{ backgroundColor: A.bg, borderRadius: R.lg, borderWidth: 1, borderColor: A.line, marginBottom: 24, overflow: 'hidden' }}>
            {group.members.map((m, i) => {
              const inv = inviteByRenter.get(m.id);
              const status = inv?.status || 'pending';
              const pairs = pairMatrix
                .filter(p => p.a === m.id || p.b === m.id)
                .map(p => {
                  const otherId = p.a === m.id ? p.b : p.a;
                  const other = group.members.find(x => x.id === otherId);
                  const level: 'high' | 'medium' | 'low' = p.score >= 75 ? 'high' : p.score >= 50 ? 'medium' : 'low';
                  return { name: firstNameOf(other?.name, 'Other'), score: p.score, level };
                });
              const isBusy = busy === `rm-${m.id}`;
              return (
                <View key={m.id} style={[s.memberRow, i < group.members.length - 1 && { borderBottomWidth: 1, borderBottomColor: A.line }]}>
                  <View style={[s.memberAvatar, { backgroundColor: colorFor(m.id) }]}>
                    <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>{safeInitials(m.name).charAt(0)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: A.ink, marginBottom: 4 }}>
                      {m.name}{m.age ? `, ${m.age}` : ''}
                    </Text>
                    <Text style={{ fontSize: 13, color: A.ink2 }}>
                      Budget: ${(m.budgetMin ?? 0).toLocaleString()}-${(m.budgetMax ?? 0).toLocaleString()}
                      {m.moveInDate ? `   •   Move-in: ${(parseLocalDate(m.moveInDate)?.toLocaleDateString() || String(m.moveInDate))}` : ''}
                    </Text>
                    {pairs.length > 0 ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                        {pairs.map((p) => (
                          <View key={p.name + p.score} style={[s.pairBadge, { backgroundColor: PAIR_COLORS[p.level].bg }]}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: PAIR_COLORS[p.level].fg }}>{p.name}: {p.score}%</Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 8 }}>
                    <View style={[s.invBadge, status === 'accepted' ? { backgroundColor: 'rgba(34,197,94,0.15)' } : status === 'declined' ? { backgroundColor: 'rgba(239,68,68,0.15)' } : { backgroundColor: 'rgba(245,158,11,0.15)' }]}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: status === 'accepted' ? '#15803d' : status === 'declined' ? '#b91c1c' : '#b45309' }}>
                        {status === 'accepted' ? 'Accepted' : status === 'declined' ? 'Declined' : 'Pending'}
                      </Text>
                    </View>
                    <Pressable
                      style={[s.iconBtn, isBusy && { opacity: 0.5 }]}
                      disabled={isBusy}
                      onPress={() => handleRemoveMember(m.id)}
                    >
                      <Feather name="x" size={14} color={A.ink2} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {totalInvites > 0 ? (
          <Card style={{ marginBottom: 24 }}>
            <H3 style={{ marginBottom: 16 }}>Invite Responses</H3>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, height: 12, backgroundColor: A.bg2, borderRadius: 6, overflow: 'hidden' }}>
                <View style={{ width: `${acceptedPct}%`, height: '100%', backgroundColor: '#22c55e', borderRadius: 6 }} />
              </View>
              <Text style={{ fontSize: 14, fontWeight: '700', color: A.ink }}>{acceptedCount}/{totalInvites} accepted</Text>
            </View>
          </Card>
        ) : null}

        {dynamics && group.members.length >= 2 ? (
          <Card style={{ marginBottom: 24 }}>
            <H3 style={{ marginBottom: 16 }}>Group Dynamics</H3>
            <View style={s.metricsRow}>
              <View style={s.metric}>
                <Text style={s.metricVal}>{dynamics.avgScore}%</Text>
                <Text style={s.metricLbl}>AVG SCORE</Text>
              </View>
              <View style={s.metric}>
                <Text style={s.metricVal}>{dynamics.minPairScore}%</Text>
                <Text style={s.metricLbl}>MIN PAIR</Text>
              </View>
              <View style={s.metric}>
                <Text style={s.metricVal}>{group.coversRent ? 'Yes' : '—'}</Text>
                <Text style={s.metricLbl}>COVERS RENT</Text>
              </View>
            </View>
            <Text style={{ fontSize: 13, color: A.ink2, paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: A.line, marginBottom: 16 }}>
              <Text style={{ fontWeight: '700', color: A.ink }}>Combined Budget:</Text> ${group.combinedBudgetMin.toLocaleString()} - ${group.combinedBudgetMax.toLocaleString()}/mo
            </Text>
            {dynamics.conflicts.length === 0 && dynamics.strengths.length === 0 ? (
              <Sub>No notable signals yet.</Sub>
            ) : (
              <View style={{ gap: 12 }}>
                {dynamics.conflicts.map((c, i) => (
                  <View key={'c' + i} style={[s.dynItem, { backgroundColor: 'rgba(255,193,7,0.1)' }]}>
                    <Feather name="alert-triangle" size={15} color="#9C5500" />
                    <Text style={{ flex: 1, fontSize: 13, color: A.ink }}>{c}</Text>
                  </View>
                ))}
                {dynamics.strengths.map((c, i) => (
                  <View key={'s' + i} style={[s.dynItem, { backgroundColor: 'rgba(34,197,94,0.1)' }]}>
                    <Feather name="check" size={15} color="#15803d" />
                    <Text style={{ flex: 1, fontSize: 13, color: A.ink }}>{c}</Text>
                  </View>
                ))}
              </View>
            )}
          </Card>
        ) : null}

        {fitScore ? (
          <Card style={{ marginBottom: 24 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingBottom: 16, borderBottomWidth: 1, borderBottomColor: A.line, marginBottom: 20 }}>
              <View>
                <Text style={{ fontSize: 14, fontWeight: '600', color: A.ink2 }}>Listing Fit Score</Text>
                <Text style={{ fontSize: 28, fontWeight: '800', color: A.ink, marginTop: 4 }}>{fitScore.total}/100</Text>
              </View>
              <Badge variant={fitScore.total >= 80 ? 'success' : fitScore.total >= 60 ? 'info' : 'warning'}>
                {fitScore.total >= 80 ? 'Excellent fit' : fitScore.total >= 60 ? 'Good fit' : 'Needs work'}
              </Badge>
            </View>
            <View style={{ gap: 12 }}>
              {[
                { label: 'Compatibility', pct: fitScore.compatibility },
                { label: 'Budget Fit', pct: fitScore.budgetFit },
                { label: 'Location Fit', pct: fitScore.locationFit },
                { label: 'Timeline Fit', pct: fitScore.timelineFit },
              ].map((f) => {
                const color = f.pct >= 70 ? '#22c55e' : f.pct >= 45 ? '#f59e0b' : '#ef4444';
                return (
                  <View key={f.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Text style={{ fontSize: 13, fontWeight: '600', color: A.ink2, width: 120, textAlign: 'right' }}>{f.label}</Text>
                    <View style={{ flex: 1, height: 10, backgroundColor: A.bg2, borderRadius: 5, overflow: 'hidden' }}>
                      <View style={{ width: `${f.pct}%`, height: '100%', backgroundColor: color, borderRadius: 5 }} />
                    </View>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: A.ink2, width: 40, textAlign: 'right' }}>{f.pct}%</Text>
                  </View>
                );
              })}
            </View>
          </Card>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 12, justifyContent: 'flex-end', flexWrap: 'wrap', marginBottom: 24 }}>
          <Btn label="Message Group" variant="outline" feather="message-circle" onPress={() => { try { nav.navigate('WebAgentChat' as any, { groupId: group.id }); } catch { /* no-op */ } }} />
          <Btn
            label={busy === 'remind' ? 'Sending…' : 'Send Reminder'}
            variant="outline"
            feather="bell"
            onPress={() => busy !== 'remind' && handleSendReminder()}
          />
          {group.groupStatus === 'invited' && acceptedCount >= 2 ? (
            <Btn
              label={busy === 'status-active' ? 'Updating…' : 'Activate Group'}
              variant="outline"
              feather="zap"
              onPress={() => busy !== 'status-active' && handleStatusBump('active')}
            />
          ) : null}
          {group.groupStatus !== 'complete' ? (
            <Btn
              label={busy === 'place' ? 'Saving…' : 'Record move-in'}
              feather="check"
              onPress={() => busy !== 'place' && handleRecordMoveIn()}
            />
          ) : null}
        </View>
      </View>
    </AgentShell>
  );
}

const s = StyleSheet.create({
  backBtn: { width: 40, height: 40, borderRadius: 999, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg, alignItems: 'center', justifyContent: 'center' },
  statusPill: { alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, flexDirection: 'row', alignItems: 'center' },
  targetCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: A.bg2, borderRadius: R.md },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: R.md, borderWidth: 1, marginBottom: 16 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 16, paddingHorizontal: 20 },
  memberAvatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pairBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  invBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  iconBtn: { width: 32, height: 32, borderRadius: R.sm, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg, alignItems: 'center', justifyContent: 'center' },
  metricsRow: { flexDirection: 'row', gap: 16, marginBottom: 20, paddingBottom: 20, borderBottomWidth: 1, borderBottomColor: A.line },
  metric: { flex: 1, alignItems: 'center' },
  metricVal: { fontSize: 22, fontWeight: '800', color: A.ink, marginBottom: 4 },
  metricLbl: { fontSize: 11, fontWeight: '700', color: A.ink2, letterSpacing: 0.5 },
  dynItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 10, borderRadius: R.sm },
});
