import React, { useCallback, useRef, useState } from 'react';
import { firstNameOf } from '../../../utils/displayName';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { A, R, AgentShell, Card, Btn, H1, H3, H4, Sub, Small, StatBox, ProgressBar, Badge } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import {
  getAgentGroups,
  getMonthlyCompletedGroupCount,
  AgentGroup,
} from '../../../services/agentMatchmakerService';
import { supabase, isSupabaseConfigured } from '../../../lib/supabase';

import { palette } from '../../../constants/tokens';
type Activity = { icon: any; text: string; time: string };

function timeAgo(iso?: string | null): string {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

export default function WebAgentDashboardScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const go = (k: string) => { try { nav.navigate(k as any); } catch { /* no-op */ } };

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [groups, setGroups] = useState<AgentGroup[]>([]);
  const [stale, setStale] = useState(false);
  const [placementsThisMonth, setPlacementsThisMonth] = useState(0);
  const [activity, setActivity] = useState<Activity[]>([]);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setError(null);
    setLoading(true);
    try {
      const [{ groups: gs, isStale }, monthly] = await Promise.all([
        getAgentGroups(user.id),
        getMonthlyCompletedGroupCount(user.id),
      ]);
      if (reqId !== reqRef.current) return;
      setGroups(gs);
      setStale(isStale);
      setPlacementsThisMonth(monthly);

      const acts: Activity[] = [];
      if (isSupabaseConfigured) {
        const { data: invites } = await supabase
          .from('agent_group_invites')
          .select('id, status, sent_at, responded_at, group_members')
          .eq('agent_id', user.id)
          .order('sent_at', { ascending: false })
          .limit(8);
        (invites || []).forEach((inv: any) => {
          const names = (inv.group_members || []).map((m: any) => m.name).filter(Boolean).join(', ');
          if (inv.status === 'accepted') {
            acts.push({ icon: 'check-circle', text: `Invite accepted${names ? ` by ${names.split(',')[0]}` : ''}`, time: timeAgo(inv.responded_at || inv.sent_at) });
          } else if (inv.status === 'declined') {
            acts.push({ icon: 'x-circle', text: `Invite declined${names ? ` by ${names.split(',')[0]}` : ''}`, time: timeAgo(inv.responded_at || inv.sent_at) });
          } else {
            acts.push({ icon: 'send', text: `Invite sent${names ? ` to ${names.split(',')[0]}` : ''}`, time: timeAgo(inv.sent_at) });
          }
        });
      }
      gs.slice(0, 3).forEach(g => {
        acts.push({ icon: 'users', text: `Group "${g.name}" • ${g.members.length} member${g.members.length === 1 ? '' : 's'}`, time: timeAgo(g.createdAt) });
      });
      if (reqId !== reqRef.current) return;
      setActivity(acts.slice(0, 6));
    } catch (e: any) {
      if (reqId === reqRef.current) setError(e?.message || 'Failed to load dashboard');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const counts = {
    assembling: groups.filter(g => g.groupStatus === 'assembling').length,
    invited: groups.filter(g => g.groupStatus === 'invited').length,
    active: groups.filter(g => g.groupStatus === 'active').length,
    placed: groups.filter(g => g.groupStatus === 'complete').length,
  };
  const total = Math.max(1, counts.assembling + counts.invited + counts.active + counts.placed);
  const totalPlacements = counts.placed;
  const pendingInvites = counts.invited;
  const top = [...groups].sort((a, b) => (b.avgCompatibility || 0) - (a.avgCompatibility || 0)).slice(0, 3);
  const firstName = firstNameOf(user?.name, 'there');

  return (
    <AgentShell activeKey="WebAgentDashboard">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>Agent Dashboard</H1>
          <Sub style={{ marginTop: 8 }}>Welcome back, {firstName}. You have {counts.active} active group{counts.active === 1 ? '' : 's'} in your pipeline.</Sub>
          {stale ? <Small style={{ marginTop: 6, color: A.warning }}>Showing cached data — couldn't reach the server.</Small> : null}
        </View>
        <Pressable style={s.bell} onPress={() => go('WebNotifications')}>
          <Feather name="bell" size={18} color={A.ink2} />
        </Pressable>
      </View>

      {loading && groups.length === 0 ? (
        <Card><View style={{ alignItems: 'center', paddingVertical: 32 }}><ActivityIndicator color={A.primary} /></View></Card>
      ) : error && groups.length === 0 ? (
        <Card>
          <H4>Couldn't load dashboard</H4>
          <Sub style={{ marginTop: 6, marginBottom: 14 }}>{error}</Sub>
          <Btn label="Try again" onPress={load} feather="refresh-cw" />
        </Card>
      ) : (
        <>
          <View style={s.statsRow}>
            <StatBox value={String(counts.active)} label="ACTIVE GROUPS" color={A.primary} />
            <StatBox value={String(totalPlacements)} label="GROUPS COMPLETED" color={A.secondary} />
            <StatBox value={String(pendingInvites)} label="PENDING INVITES" color={A.info} />
            <StatBox value={String(placementsThisMonth)} label="COMPLETED THIS MONTH" color={A.success} />
          </View>

          <View style={s.twoCol}>
            <Card style={{ flex: 1 }}>
              <H3 style={{ marginBottom: 16 }}>Pipeline Overview</H3>
              <View style={{ gap: 16 }}>
                <PipelineRow label="Assembling" count={counts.assembling} pct={(counts.assembling / total) * 100} color={A.warning} variant="warning" />
                <PipelineRow label="Invited" count={counts.invited} pct={(counts.invited / total) * 100} color={A.info} variant="info" />
                <PipelineRow label="Active" count={counts.active} pct={(counts.active / total) * 100} color={A.success} variant="success" />
                <PipelineRow label="Completed" count={counts.placed} pct={(counts.placed / total) * 100} color={palette.amber} variant="neutral" />
              </View>
            </Card>

            <Card style={{ flex: 1 }}>
              <H3 style={{ marginBottom: 16 }}>Quick Actions</H3>
              <View style={{ gap: 12 }}>
                <Btn label="Build New Group" feather="user-plus" onPress={() => go('WebAgentBuildGroup')} full />
                <Btn label="Browse Renters" feather="home" variant="outline" onPress={() => go('WebAgentBrowseRenters')} full />
                <Btn label="View Shortlists" feather="star" variant="outline" onPress={() => go('WebAgentShortlists')} full />
              </View>
              <View style={{ marginTop: 24, paddingTop: 24, borderTopWidth: 1, borderTopColor: A.line }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: A.ink3, marginBottom: 12, letterSpacing: 0.4 }}>YOUR CURRENT PLAN</Text>
                <View style={{ padding: 16, backgroundColor: A.bg2, borderRadius: R.md }}>
                  <H4 style={{ marginBottom: 4 }}>Pro Plan</H4>
                  <Small style={{ marginBottom: 12 }}>Unlimited groups • AI Pairing</Small>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Btn label="View Plans" size="sm" variant="ghost" onPress={() => go('WebAgentRevenue')} style={{ flex: 1 }} />
                    <Btn label="Upgrade" size="sm" onPress={() => go('WebAgentRevenue')} style={{ flex: 1 }} />
                  </View>
                </View>
              </View>
            </Card>
          </View>

          <View style={s.twoCol}>
            <Card style={{ flex: 1 }}>
              <H3 style={{ marginBottom: 16 }}>Recent Activity</H3>
              {activity.length === 0 ? (
                <Sub>No recent activity yet. Build a group to get started.</Sub>
              ) : (
                <View>
                  {activity.map((a, i) => (
                    <View key={i} style={[s.actRow, i < activity.length - 1 && { borderBottomWidth: 1, borderBottomColor: A.lineLight }]}>
                      <Feather name={a.icon} size={16} color={A.ink3} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 13, color: A.ink2, lineHeight: 18 }}>{a.text}</Text>
                        <Text style={{ fontSize: 12, color: A.ink4, marginTop: 2 }}>{a.time}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </Card>

            <Card style={{ flex: 1 }}>
              <H3 style={{ marginBottom: 16 }}>Top Performing Groups</H3>
              {top.length === 0 ? (
                <Sub>No groups yet. Build your first one to see it here.</Sub>
              ) : (
                <View style={{ gap: 12 }}>
                  {top.map(g => (
                    <Pressable key={g.id} style={s.topRow} onPress={() => { try { nav.navigate('WebAgentGroupDetail', { groupId: g.id }); } catch { /* no-op */ } }}>
                      <View style={{ flex: 1 }}>
                        <H4>{g.name}</H4>
                        <Small style={{ marginTop: 2 }}>{g.members.length} member{g.members.length === 1 ? '' : 's'} · ${g.combinedBudgetMin?.toLocaleString() || 0}-${g.combinedBudgetMax?.toLocaleString() || 0}/mo</Small>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={{ fontSize: 18, fontWeight: '800', color: A.success }}>{Math.round(g.avgCompatibility || 0)}%</Text>
                        <Badge variant={g.groupStatus === 'active' ? 'success' : g.groupStatus === 'invited' ? 'warning' : 'info'}>{g.groupStatus}</Badge>
                      </View>
                    </Pressable>
                  ))}
                </View>
              )}
            </Card>
          </View>
        </>
      )}
    </AgentShell>
  );
}

function PipelineRow({ label, count, pct, color, variant }: { label: string; count: number; pct: number; color: string; variant: 'info' | 'success' | 'warning' | 'neutral' }) {
  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: A.ink2 }}>{label}</Text>
        <Badge variant={variant}>{String(count)}</Badge>
      </View>
      <ProgressBar pct={pct} color={color} h={8} />
    </View>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  bell: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: A.bg, borderWidth: 1, borderColor: A.line },
  statsRow: { flexDirection: 'row', gap: 16, marginBottom: 32 },
  twoCol: { flexDirection: 'row', gap: 32, marginBottom: 32 },
  actRow: { flexDirection: 'row', gap: 12, paddingVertical: 12, alignItems: 'flex-start' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: A.bg2, borderRadius: R.md, borderWidth: 1, borderColor: A.line },
});
