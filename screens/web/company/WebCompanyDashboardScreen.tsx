import { displayNameOf } from '../../../utils/displayName';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { CompanyShell, Card, Btn, Badge, H1, H3, H4, Sub, Small, Avatar, C } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import { supabase } from '../../../lib/supabase';
import { getFillPipeline, FillPipelineItem } from '../../../services/companyMatchmakerService';
import { getConversations } from '../../../services/messageService';

type Conv = {
  matchId: string;
  matchType?: string | null;
  compatibilityScore?: number | null;
  participant?: { id?: string; full_name?: string | null; city?: string | null; avatar_url?: string | null } | null;
  lastMessage?: string | null;
  lastMessageAt?: string | null;
  unreadCount?: number;
};

const TEAM_COLORS = ['#FFB366', C.info, C.success, '#E85A5A', C.purpleDark || '#A855F7'];

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase() || '').join('') || '?';
}
function relTime(iso?: string | null) {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (isNaN(t)) return '';
  const mins = Math.floor((Date.now() - t) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hr${hrs === 1 ? '' : 's'} ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}
function fmtMoney(cents: number) {
  const d = Math.round(cents / 100);
  return d >= 1000 ? `$${(d / 1000).toFixed(d % 1000 === 0 ? 0 : 1)}k` : `$${d.toLocaleString()}`;
}

function PiPanel({ title, badge, children }: { title: string; badge?: string; children: React.ReactNode }) {
  return (
    <Card style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
        <H3>{title}</H3>
        {badge ? <Badge variant="primary">{badge}</Badge> : null}
      </View>
      {children}
    </Card>
  );
}

export default function WebCompanyDashboardScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [pipeline, setPipeline] = useState<FillPipelineItem[]>([]);
  const [convs, setConvs] = useState<Conv[]>([]);
  const [team, setTeam] = useState<any[]>([]);
  const [revenueCents, setRevenueCents] = useState(0);
  const [placementCount, setPlacementCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setLoading(true);
    setErr(null);
    try {
      const startOfMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
      const [fp, cv, teamRes, txRes, plRes] = await Promise.all([
        getFillPipeline(user.id).catch(() => [] as FillPipelineItem[]),
        getConversations(user.id).catch(() => [] as Conv[]),
        supabase
          .from('team_members')
          .select('member_id, role, user:users!team_members_member_id_fkey(id, display_name, avatar_url)')
          .eq('status', 'active')
          .eq('company_id', user.id)
          .limit(8),
        supabase
          .from('host_transactions')
          .select('amount_cents, type')
          .eq('host_id', user.id)
          .gte('created_at', startOfMonth),
        supabase
          .from('agent_group_completions') // was agent_placements (migration 0960)
          .select('id', { count: 'exact', head: true })
          .gte('completed_at', startOfMonth),
      ]);

      if (reqId !== reqRef.current) return;
      setPipeline(fp);
      setConvs(cv);
      setTeam(((teamRes.data as any[]) || []).filter(t => t?.user));
      const txs = (txRes.data as any[]) || [];
      const earned = txs.filter(t => t.type !== 'subscription_payment').reduce((s, t) => s + (t.amount_cents || 0), 0);
      setRevenueCents(earned);
      setPlacementCount(plRes.count || 0);
    } catch (e: any) {
      if (reqId === reqRef.current) setErr(e?.message || 'Could not load dashboard');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const pipelineStats = useMemo(() => {
    const total = pipeline.length;
    const filled = pipeline.filter(p => p.status === 'filled').length;
    const urgent = pipeline.filter(p => p.status === 'urgent').length;
    const occupancyPct = total > 0 ? Math.round((filled / total) * 100) : 0;
    const piMatches = pipeline.reduce((s, p) => s + (p.totalGroupsMatched || 0), 0);
    return { total, filled, urgent, occupancyPct, piMatches };
  }, [pipeline]);

  const recentInquiries = useMemo(() => convs.slice(0, 4), [convs]);
  const unreadInquiries = useMemo(() => convs.filter(c => (c.unreadCount || 0) > 0), [convs]);
  const topPiMatches = useMemo(() =>
    pipeline.slice().sort((a, b) => (b.bestMatchScore || 0) - (a.bestMatchScore || 0)).slice(0, 3)
  , [pipeline]);
  const aiPipelineItems = useMemo(() =>
    pipeline.slice().sort((a, b) => (b.daysVacant || 0) - (a.daysVacant || 0)).slice(0, 4)
  , [pipeline]);

  const companyName: string = (user as any)?.company_name || (user as any)?.name || 'Company';
  const companyInitials = initialsOf(companyName);

  return (
    <CompanyShell activeKey="WebCompanyDashboard">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <View>
          <H1>Welcome back, {companyName}</H1>
          <Sub style={{ marginTop: 8 }}>
            {loading ? 'Loading your portfolio…'
              : `${unreadInquiries.length} unread inquir${unreadInquiries.length === 1 ? 'y' : 'ies'} · ${pipelineStats.urgent} listing${pipelineStats.urgent === 1 ? '' : 's'} need attention`}
          </Sub>
        </View>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Pressable style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="bell" size={18} color={C.ink2} />
          </Pressable>
          <Avatar initials={companyInitials} color={C.primary} />
        </View>
      </View>

      {err ? (
        <Card style={{ marginBottom: 24, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Feather name="alert-circle" size={18} color="#B91C1C" />
            <Text style={{ flex: 1, color: '#B91C1C', fontWeight: '600' }}>{err}</Text>
            <Btn label="Try again" feather="refresh-cw" size="sm" onPress={load} />
          </View>
        </Card>
      ) : null}

      {loading && pipeline.length === 0 && convs.length === 0 ? (
        <View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
      ) : (
        <>
          {/* Hero */}
          <View style={{ marginBottom: 24, padding: 28, borderRadius: 16, backgroundColor: C.success, overflow: 'hidden' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View>
                <Text style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)', fontWeight: '600' }}>This Month's Performance</Text>
                <Text style={{ fontSize: 36, color: '#fff', fontWeight: '800', marginTop: 6, letterSpacing: -1 }}>{fmtMoney(revenueCents)}</Text>
                <Text style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)', marginTop: 4 }}>Rhome extras purchased (boosts, top-ups) · {placementCount} move-in{placementCount === 1 ? '' : 's'} recorded</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 32 }}>
                {[
                  { v: String(placementCount), l: 'Move-ins recorded' },
                  { v: `${pipelineStats.occupancyPct}%`, l: 'Occupancy' },
                  { v: String(pipelineStats.piMatches), l: 'Pi Matches' },
                ].map((x) => (
                  <View key={x.l} style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontSize: 26, color: '#fff', fontWeight: '800' }}>{x.v}</Text>
                    <Text style={{ fontSize: 12, color: 'rgba(255,255,255,0.85)', marginTop: 2, fontWeight: '600' }}>{x.l}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>

          {/* Quick stats */}
          <View style={{ flexDirection: 'row', gap: 16, marginBottom: 24 }}>
            {[
              { value: String(pipelineStats.total), label: 'Active Listings' },
              { value: String(convs.length), label: 'Total Inquiries' },
              { value: String(pipelineStats.piMatches), label: 'Pi Matches', color: C.purpleDark },
              { value: String(team.length), label: 'Team Members' },
            ].map((s) => (
              <View key={s.label} style={{ flex: 1, padding: 18, backgroundColor: C.bg, borderRadius: 14, borderWidth: 1, borderColor: C.line }}>
                <Text style={{ fontSize: 26, fontWeight: '800', color: s.color || C.ink }}>{s.value}</Text>
                <Text style={{ fontSize: 12, color: C.ink3, marginTop: 6, fontWeight: '600' }}>{s.label}</Text>
              </View>
            ))}
          </View>

          <View style={{ flexDirection: 'row', gap: 24 }}>
            {/* Left column */}
            <View style={{ flex: 2 }}>
              {unreadInquiries.length > 0 ? (
                <View style={{ marginBottom: 16, padding: 16, borderRadius: 12, backgroundColor: C.warningLight, borderLeftWidth: 4, borderLeftColor: C.warning, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Feather name="alert-triangle" size={20} color={C.warning} />
                    <View>
                      <H4>{unreadInquiries.length} unread inquir{unreadInquiries.length === 1 ? 'y' : 'ies'}</H4>
                      <Small>Reply quickly to keep your response score high</Small>
                    </View>
                  </View>
                  <Btn label="Open Messages" size="sm" onPress={() => nav.navigate('WebCompanyMessages' as any)} />
                </View>
              ) : null}

              <Card style={{ marginBottom: 16 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                  <H3>Recent Inquiries</H3>
                  <Pressable onPress={() => nav.navigate('WebCompanyPipeline' as any)}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: C.primary }}>View All →</Text>
                  </Pressable>
                </View>
                {recentInquiries.length === 0 ? (
                  <View style={{ padding: 24, alignItems: 'center', gap: 8 }}>
                    <Feather name="inbox" size={26} color={C.ink4} />
                    <Small style={{ textAlign: 'center' }}>No inquiries yet. They'll appear here as renters reach out.</Small>
                  </View>
                ) : recentInquiries.map((q, i) => {
                  const t = (q.matchType || '').toLowerCase();
                  const isGroup = t.includes('group');
                  const score = typeof q.compatibilityScore === 'number' ? Math.round(q.compatibilityScore) : null;
                  return (
                    <View key={q.matchId} style={{ paddingVertical: 14, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.lineLight, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                      <Avatar initials={initialsOf(q.participant?.full_name || (isGroup ? 'Group' : 'Renter'))} size={40} color={TEAM_COLORS[i % TEAM_COLORS.length]} />
                      <View style={{ flex: 1 }}>
                        <H4>{q.participant?.full_name || (isGroup ? 'Group inquiry' : 'Renter inquiry')}</H4>
                        <Small>
                          {q.participant?.city || 'Unknown city'} · {isGroup ? 'Group' : 'Renter'} · {relTime(q.lastMessageAt)}
                        </Small>
                        {q.lastMessage ? <Small style={{ marginTop: 2 }} numberOfLines={1}>"{q.lastMessage}"</Small> : null}
                      </View>
                      {score !== null ? <Badge variant="success">Pi {score}%</Badge> : null}
                      <Btn label="View" size="sm" variant="outline" onPress={() => nav.navigate('WebCompanyMessages' as any, { matchId: q.matchId })} />
                    </View>
                  );
                })}
              </Card>

              <Card style={{ marginBottom: 16 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                  <H3>Vacancy Watch</H3>
                  {pipelineStats.urgent > 0 ? <Badge variant="danger">{pipelineStats.urgent} urgent</Badge> : <Badge variant="success">All healthy</Badge>}
                </View>
                {pipeline.filter(p => p.status === 'urgent').slice(0, 4).length === 0 ? (
                  <View style={{ padding: 16, alignItems: 'center' }}>
                    <Small style={{ textAlign: 'center' }}>No listings sitting vacant for over 30 days. Nice work.</Small>
                  </View>
                ) : pipeline.filter(p => p.status === 'urgent').slice(0, 4).map((p, i) => (
                  <View key={p.listingId} style={{ paddingVertical: 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.lineLight, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.danger }} />
                    <View style={{ flex: 1 }}>
                      <H4>{p.address || 'Listing'}</H4>
                      <Small>{p.neighborhood || ''}{p.bedrooms ? ` · ${p.bedrooms} BR` : ''} · Vacant {p.daysVacant} day{p.daysVacant === 1 ? '' : 's'}</Small>
                    </View>
                    <Btn label="Open Pipeline" size="sm" variant="outline" onPress={() => nav.navigate('WebCompanyPipeline' as any)} />
                  </View>
                ))}
              </Card>

              <Card>
                <H3 style={{ marginBottom: 14 }}>Team</H3>
                {team.length === 0 ? (
                  <View style={{ padding: 16, alignItems: 'center', gap: 8 }}>
                    <Feather name="users" size={22} color={C.ink4} />
                    <Small style={{ textAlign: 'center' }}>No agents on your team yet.</Small>
                    <Btn label="Invite agents" size="sm" feather="plus" onPress={() => nav.navigate('WebCompanyTeam' as any)} />
                  </View>
                ) : team.map((t, i) => {
                  const u = t.user;
                  const name = displayNameOf(u, 'Team member');
                  return (
                    <View key={t.user_id || i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: C.lineLight }}>
                      <Avatar initials={initialsOf(name)} color={TEAM_COLORS[i % TEAM_COLORS.length]} size={32} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 13, color: C.ink, fontWeight: '700' }}>{name}</Text>
                        <Small>{(t.role || 'agent').toString()}</Small>
                      </View>
                    </View>
                  );
                })}
              </Card>
            </View>

            {/* Right column */}
            <View style={{ flex: 1 }}>
              <PiPanel title="Pi Matchmaker" badge="LIVE">
                <Sub style={{ marginBottom: 12 }}>Top recommended listing matches across your portfolio.</Sub>
                {topPiMatches.length === 0 || topPiMatches.every(m => !m.bestMatchScore) ? (
                  <Small>Pi will surface matches once your listings start attracting groups.</Small>
                ) : topPiMatches.map((m) => (
                  <View key={m.listingId} style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: C.lineLight, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <H4>{m.address || 'Listing'}</H4>
                      <Small>{m.neighborhood || ''}{m.totalGroupsMatched ? ` · ${m.totalGroupsMatched} group${m.totalGroupsMatched === 1 ? '' : 's'}` : ''}</Small>
                    </View>
                    {m.bestMatchScore > 0 ? <Badge variant="success">{Math.round(m.bestMatchScore)}%</Badge> : null}
                  </View>
                ))}
                <Btn label="See all matches" variant="ghost" size="sm" onPress={() => nav.navigate('WebCompanyAIPair' as any)} style={{ marginTop: 8 }} />
              </PiPanel>

              <PiPanel title="AI Pipeline">
                <Sub style={{ marginBottom: 12 }}>Pi auto-prioritizes which listings need attention now.</Sub>
                {aiPipelineItems.length === 0 ? (
                  <Small>No active listings yet.</Small>
                ) : aiPipelineItems.map((p) => {
                  const color = p.status === 'urgent' ? C.danger : p.status === 'active' ? C.warning : C.success;
                  const sub = p.status === 'filled'
                    ? 'Filled · keep momentum'
                    : `Vacant ${p.daysVacant} day${p.daysVacant === 1 ? '' : 's'}${p.totalInvitesSent ? ` · ${p.totalInvitesSent} invite${p.totalInvitesSent === 1 ? '' : 's'}` : ''}`;
                  return (
                    <View key={p.listingId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
                      <View style={{ flex: 1 }}>
                        <H4>{p.address || 'Listing'}</H4>
                        <Small>{sub}</Small>
                      </View>
                    </View>
                  );
                })}
              </PiPanel>

              <PiPanel title="Pi Matched Groups" badge="NEW">
                <Sub style={{ marginBottom: 10 }}>Groups looking at your listings.</Sub>
                <Btn label="Open invitations" size="sm" onPress={() => nav.navigate('WebCompanyGroups' as any)} />
              </PiPanel>
            </View>
          </View>
        </>
      )}
    </CompanyShell>
  );
}
