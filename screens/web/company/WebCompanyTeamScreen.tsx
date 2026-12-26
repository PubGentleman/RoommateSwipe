import { safeInitials } from '../../../utils/displayName';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, TextInput, Modal, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { confirmAction, notify } from '../_actions';
import { CompanyShell, Card, Btn, Badge, ProgressBar, H1, H3, H4, Sub, Small, Avatar, C } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import { getAgentStats } from '../../../services/listingService';
import type { TeamMember } from '../../../types/models';

import { palette } from '../../../constants/tokens';
const PALETTE = [palette.coral, '#4ECDC4', '#FFA500', palette.amber, '#5B7FFF', '#3ECF8E', '#FFB366', '#6C9AD1'];
function colorFor(seed: string) { let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0; return PALETTE[h % PALETTE.length]; }
function initialsOf(name?: string | null) {
  return safeInitials(name);
}
function relTime(iso?: string) {
  if (!iso) return '';
  const t = new Date(iso).getTime(); if (isNaN(t)) return '';
  const days = Math.floor((Date.now() - t) / 86400000);
  if (days < 1) return 'today';
  if (days === 1) return '1 day ago';
  if (days < 14) return `${days} days ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 8) return `${weeks} weeks ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', year: 'numeric' });
}

const ROLE_LABEL: Record<TeamMember['role'], string> = { owner: 'Owner', admin: 'Admin', member: 'Member', agent: 'Agent' };

const PERMS = [
  { role: 'Owner', items: [['Full access', true], ['Billing', true], ['Manage team', true], ['Analytics', true]] },
  { role: 'Admin', items: [['Full access', true], ['Billing', false], ['Manage team', true], ['Analytics', true]] },
  { role: 'Agent', items: [['Build groups', true], ['Billing', false], ['Manage team', false], ['View own stats', true]] },
  { role: 'Member', items: [['Build groups', false], ['Billing', false], ['Manage team', false], ['View analytics', true]] },
] as const;

type AgentStat = { agentId: string; agentName: string; activeListings: number; pendingBookings: number; confirmedBookings: number };

export default function WebCompanyTeamScreen() {
  const { user, getTeamMembers, getTeamSeatLimit, inviteTeamMember, resendTeamInvite, removeTeamMember, updateTeamMemberRole } = useAuth();
  const navigation = useNavigation<any>();
  const goPricing = () => { try { navigation.navigate('WebHostPricing'); } catch { /* no-op */ } };

  const [members, setMembers] = useState<TeamMember[]>([]);
  const [stats, setStats] = useState<AgentStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const reqRef = useRef(0);

  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<'agent' | 'admin' | 'member'>('agent');
  const [inviteLicense, setInviteLicense] = useState('');
  const [inviteSubmitting, setInviteSubmitting] = useState(false);

  const seatLimit = useMemo(() => {
    try { return getTeamSeatLimit(); } catch { return 10; }
  }, [getTeamSeatLimit, user?.id]);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setLoading(true); setErr(null);
    try {
      const [m, s] = await Promise.all([
        getTeamMembers().catch(() => [] as TeamMember[]),
        getAgentStats(user.id).catch(() => [] as AgentStat[]),
      ]);
      if (reqId !== reqRef.current) return;
      setMembers(m);
      setStats(s);
    } catch (e: any) {
      if (reqId === reqRef.current) setErr(e?.message || 'Could not load team');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id, getTeamMembers]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const active = useMemo(() => members.filter(m => m.status === 'active'), [members]);
  const pending = useMemo(() => members.filter(m => m.status === 'pending'), [members]);
  const ownerLikeRoles = new Set(['owner', 'admin', 'member']);
  const staff = useMemo(() => active.filter(m => ownerLikeRoles.has(m.role) && m.role !== 'owner'), [active]);
  const agents = useMemo(() => active.filter(m => m.role === 'agent'), [active]);
  const seatsUsed = active.length + 1; // include the company owner
  const seatPct = seatLimit && isFinite(seatLimit) ? Math.min(100, Math.round((seatsUsed / seatLimit) * 100)) : 0;
  const statsById = useMemo(() => new Map(stats.map(s => [s.agentId, s])), [stats]);

  const sendInvite = useCallback(async () => {
    if (!inviteEmail.includes('@')) { notify('Enter a valid email'); return; }
    if (!inviteName.trim()) { notify('Enter a name for the invitee'); return; }
    setInviteSubmitting(true);
    try {
      await inviteTeamMember(
        inviteEmail.trim(),
        inviteName.trim(),
        inviteRole,
        inviteRole === 'agent' && inviteLicense.trim() ? inviteLicense.trim() : undefined,
      );
      setShowInvite(false);
      setInviteEmail(''); setInviteName(''); setInviteLicense(''); setInviteRole('agent');
      await load();
      notify('Invitation sent');
    } catch (e: any) {
      notify(e?.message || 'Could not send invitation');
    } finally {
      setInviteSubmitting(false);
    }
  }, [inviteEmail, inviteName, inviteRole, inviteLicense, inviteTeamMember, load]);

  const onResend = useCallback(async (m: TeamMember) => {
    setBusyId(m.id);
    try { await resendTeamInvite(m); notify('Invitation re-sent'); }
    catch (e: any) { notify(e?.message || 'Could not resend invitation'); }
    finally { setBusyId(null); }
  }, [resendTeamInvite]);

  const onRemove = useCallback(async (m: TeamMember, kind: 'cancel invitation' | 'remove') => {
    if (!(await confirmAction(`${kind === 'cancel invitation' ? 'Cancel invitation to' : 'Remove'} ${m.fullName || m.email}?`))) return;
    setBusyId(m.id);
    try {
      await removeTeamMember(m.id);
      setMembers(curr => curr.filter(x => x.id !== m.id));
      notify(kind === 'cancel invitation' ? 'Invitation cancelled' : 'Member removed');
    } catch (e: any) {
      notify(e?.message || 'Could not update team');
    } finally {
      setBusyId(null);
    }
  }, [removeTeamMember]);

  const onChangeRole = useCallback(async (m: TeamMember, role: 'admin' | 'member' | 'agent') => {
    setBusyId(m.id);
    try {
      await updateTeamMemberRole(m.id, role);
      setMembers(curr => curr.map(x => x.id === m.id ? { ...x, role } : x));
      notify('Role updated');
    } catch (e: any) {
      notify(e?.message || 'Could not update role');
    } finally {
      setBusyId(null);
    }
  }, [updateTeamMemberRole]);

  if (!user?.id) {
    return (
      <CompanyShell activeKey="WebCompanyTeam">
        <View style={{ padding: 40, alignItems: 'center', gap: 10 }}>
          <Feather name="lock" size={26} color={C.ink3} />
          <H4>Sign in to manage your team</H4>
        </View>
      </CompanyShell>
    );
  }

  const seatsRemaining = isFinite(seatLimit) ? Math.max(0, seatLimit - seatsUsed) : Infinity;
  const ownerName = (user as any).company_name || (user as any).companyName || user.name || 'You';
  const ownerEmail = (user as any).email || '';

  return (
    <CompanyShell activeKey="WebCompanyTeam">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View>
          <H1>Team</H1>
          <Sub style={{ marginTop: 8 }}>Manage owners, staff, and agents in your company</Sub>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Btn label="Refresh" feather="refresh-cw" variant="outline" onPress={load} />
          <Btn label="Invite Member" feather="plus" onPress={() => setShowInvite(true)} />
        </View>
      </View>

      {err ? (
        <Card style={{ marginBottom: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Feather name="alert-circle" size={18} color="#B91C1C" />
            <Text style={{ flex: 1, color: '#B91C1C', fontWeight: '600' }}>{err}</Text>
            <Btn label="Try again" feather="refresh-cw" size="sm" onPress={load} />
          </View>
        </Card>
      ) : null}

      <Card style={{ marginBottom: 24 }}>
        <View style={{ flexDirection: 'row', gap: 32 }}>
          <View style={{ flex: 1 }}>
            <Small>Seats Used</Small>
            <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink, marginVertical: 8 }}>
              {seatsUsed}{isFinite(seatLimit) ? ` of ${seatLimit}` : ''}
            </Text>
            {isFinite(seatLimit) ? <ProgressBar pct={seatPct} color={seatPct >= 90 ? C.danger : C.success} /> : null}
            <Small style={{ marginTop: 8 }}>
              {isFinite(seatLimit)
                ? (seatsRemaining === 0 ? 'No seats remaining — upgrade to invite more' : `${seatsRemaining} seat${seatsRemaining === 1 ? '' : 's'} remaining`)
                : 'Unlimited seats on your plan'}
            </Small>
          </View>
          <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View>
              <Small>Current Plan</Small>
              <H3 style={{ marginVertical: 4 }}>
                {((user as any).hostPlan || 'Starter').toString().replace('company_', '').replace(/^./, (c: string) => c.toUpperCase())} Plan
              </H3>
              <Small>{isFinite(seatLimit) ? `${seatLimit} seats included` : 'Unlimited seats'}</Small>
            </View>
            <Btn label="Upgrade" variant="outline" size="sm" feather="trending-up" onPress={goPricing} />
          </View>
        </View>
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <H3>Owner</H3>
          <Badge variant="primary">FOUNDER</Badge>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderTopWidth: 1, borderTopColor: C.lineLight }}>
          <Avatar initials={initialsOf(ownerName)} color={C.primary} />
          <View style={{ flex: 1 }}>
            <H4>{ownerName}</H4>
            <Small>{ownerEmail || 'Account owner'}</Small>
          </View>
          <Badge variant="primary">Owner</Badge>
        </View>
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 4 }}>Staff</H3>
        <Sub style={{ marginBottom: 8 }}>Admins and members supporting day-to-day operations</Sub>
        {loading && staff.length === 0 ? (
          <View style={{ padding: 24, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : staff.length === 0 ? (
          <View style={{ padding: 18, alignItems: 'center', gap: 8 }}>
            <Sub>No staff members yet — invite an admin to help manage day-to-day work.</Sub>
          </View>
        ) : staff.map((m) => (
          <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderTopWidth: 1, borderTopColor: C.lineLight }}>
            <Avatar initials={initialsOf(m.fullName || m.email)} color={colorFor(m.id)} />
            <View style={{ flex: 1 }}>
              <H4>{m.fullName || m.email}</H4>
              <Small>{m.email} · Joined {relTime(m.joinedAt || m.invitedAt)}</Small>
            </View>
            <Pressable onPress={() => onChangeRole(m, m.role === 'admin' ? 'member' : 'admin')} disabled={busyId === m.id}>
              <Badge variant={m.role === 'admin' ? 'info' : 'neutral'}>{ROLE_LABEL[m.role]}</Badge>
            </Pressable>
            <Btn label={busyId === m.id ? '…' : 'Remove'} size="sm" variant="ghost" onPress={() => onRemove(m, 'remove')} />
          </View>
        ))}
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <H3>Agents</H3>
          <Small>{agents.length} licensed agent{agents.length === 1 ? '' : 's'}</Small>
        </View>
        <View style={{ flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 8, backgroundColor: C.bg2, borderRadius: 8, marginTop: 8 }}>
          {[
            { l: 'AGENT', f: 2.4 },
            { l: 'ACTIVE LISTINGS', f: 1.2 },
            { l: 'PENDING', f: 1 },
            { l: 'CONFIRMED', f: 1 },
            { l: 'LICENSE', f: 1.2 },
            { l: '', f: 1 },
          ].map((h, i) => (
            <Text key={i} style={{ flex: h.f, fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 0.6 }}>{h.l}</Text>
          ))}
        </View>
        {loading && agents.length === 0 ? (
          <View style={{ padding: 24, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : agents.length === 0 ? (
          <View style={{ padding: 24, alignItems: 'center', gap: 10 }}>
            <Feather name="users" size={22} color={C.ink4} />
            <Sub>No active agents yet. Invite licensed agents to fill listings faster.</Sub>
            <Btn label="Invite an Agent" feather="plus" size="sm" onPress={() => { setInviteRole('agent'); setShowInvite(true); }} />
          </View>
        ) : agents.map((a) => {
          const s = a.memberUserId ? statsById.get(a.memberUserId) : undefined;
          return (
            <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: C.lineLight }}>
              <View style={{ flex: 2.4, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Avatar initials={initialsOf(a.fullName || a.email)} color={colorFor(a.id)} />
                <View>
                  <H4>{a.fullName || a.email}</H4>
                  <Small>{a.email}</Small>
                </View>
              </View>
              <Text style={{ flex: 1.2, fontSize: 14, color: C.ink2 }}>{s?.activeListings ?? 0}</Text>
              <Text style={{ flex: 1, fontSize: 14, color: C.ink2 }}>{s?.pendingBookings ?? 0}</Text>
              <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: C.successDark }}>{s?.confirmedBookings ?? 0}</Text>
              <Text style={{ flex: 1.2, fontSize: 12, color: C.ink3 }} numberOfLines={1}>{a.agentLicenseNumber || '—'}</Text>
              <View style={{ flex: 1 }}>
                <Btn label={busyId === a.id ? '…' : 'Remove'} size="sm" variant="ghost" onPress={() => onRemove(a, 'remove')} />
              </View>
            </View>
          );
        })}
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <H3>Pending Invitations</H3>
          <Badge variant="warning">{pending.length} pending</Badge>
        </View>
        {pending.length === 0 ? (
          <Sub>No pending invitations.</Sub>
        ) : pending.map((p) => (
          <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.lineLight }}>
            <View style={{ flex: 2 }}>
              <H4>{p.fullName || p.email}</H4>
              <Small>{p.email} · Invited {relTime(p.invitedAt)}</Small>
            </View>
            <View style={{ flex: 1 }}>
              <Badge variant={p.role === 'admin' ? 'info' : p.role === 'agent' ? 'primary' : 'neutral'}>{ROLE_LABEL[p.role]}</Badge>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Btn label={busyId === p.id ? '…' : 'Resend'} variant="outline" size="sm" feather="send" onPress={() => onResend(p)} />
              <Btn label="Cancel" variant="ghost" size="sm" onPress={() => onRemove(p, 'cancel invitation')} />
            </View>
          </View>
        ))}
      </Card>

      <Card>
        <H3 style={{ marginBottom: 14 }}>Role Permissions</H3>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          {PERMS.map((p) => (
            <View key={p.role} style={{ flex: 1, padding: 16, borderWidth: 1, borderColor: C.line, borderRadius: 12 }}>
              <H4 style={{ marginBottom: 12 }}>{p.role}</H4>
              <View style={{ gap: 8 }}>
                {p.items.map(([label, on]) => (
                  <View key={String(label)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Feather name={on ? 'check' : 'minus'} size={14} color={on ? C.success : C.ink4} />
                    <Text style={{ fontSize: 12, color: on ? C.ink2 : C.ink4 }}>{String(label)}</Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      </Card>

      <Modal visible={showInvite} transparent animationType="fade" onRequestClose={() => setShowInvite(false)}>
        <Pressable onPress={() => setShowInvite(false)} style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', alignItems: 'center', justifyContent: 'center' }}>
          <Pressable onPress={(e) => e.stopPropagation()} style={{ width: 460, maxWidth: '92%' as any, backgroundColor: C.bg, borderRadius: 16, padding: 24 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <H3>Invite Team Member</H3>
              <Pressable onPress={() => setShowInvite(false)}><Feather name="x" size={18} color={C.ink3} /></Pressable>
            </View>
            <Sub style={{ marginBottom: 16 }}>We'll email an invitation link with onboarding steps.</Sub>
            {seatsRemaining === 0 ? (
              <View style={{ padding: 12, borderRadius: 10, backgroundColor: C.dangerLight, marginBottom: 14 }}>
                <Text style={{ color: C.danger, fontSize: 12, fontWeight: '700' }}>You're out of seats — upgrade your plan to invite more members.</Text>
              </View>
            ) : null}
            <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Full Name</Text>
            <TextInput
              value={inviteName}
              onChangeText={setInviteName}
              placeholder="Jane Doe"
              placeholderTextColor={C.ink4}
              style={{ height: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, fontSize: 14, color: C.ink, marginBottom: 14, ...(({ outlineStyle: 'none' } as any)) }}
            />
            <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Email</Text>
            <TextInput
              value={inviteEmail}
              onChangeText={setInviteEmail}
              placeholder="teammate@example.com"
              placeholderTextColor={C.ink4}
              autoCapitalize="none"
              style={{ height: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, fontSize: 14, color: C.ink, marginBottom: 14, ...(({ outlineStyle: 'none' } as any)) }}
            />
            <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Role</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
              {(['agent', 'admin', 'member'] as const).map((r) => {
                const isActive = inviteRole === r;
                return (
                  <Pressable key={r} onPress={() => setInviteRole(r)} style={{
                    flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1,
                    borderColor: isActive ? C.primary : C.line, backgroundColor: isActive ? C.primaryLight : C.bg, alignItems: 'center',
                  }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: isActive ? C.primaryDark : C.ink2 }}>{ROLE_LABEL[r]}</Text>
                  </Pressable>
                );
              })}
            </View>
            {inviteRole === 'agent' ? (
              <>
                <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>License Number (optional)</Text>
                <TextInput
                  value={inviteLicense}
                  onChangeText={setInviteLicense}
                  placeholder="e.g. RE-12345"
                  placeholderTextColor={C.ink4}
                  style={{ height: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, fontSize: 14, color: C.ink, marginBottom: 14, ...(({ outlineStyle: 'none' } as any)) }}
                />
              </>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end', marginTop: 6 }}>
              <Btn label="Cancel" variant="ghost" onPress={() => setShowInvite(false)} />
              <Btn label={inviteSubmitting ? 'Sending…' : 'Send Invite'} feather="send" onPress={sendInvite} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </CompanyShell>
  );
}
