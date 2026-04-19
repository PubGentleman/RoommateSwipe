import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, ActivityIndicator, TextInput, Pressable } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Avatar, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import type { TeamMember } from '../../types/models';

const GRADS: [string, string][] = [
  ['#FF6B6B', '#4ECDC4'], ['#A855F7', '#FF6B6B'],
  ['#4ECDC4', '#5B7FFF'], ['#3ECF8E', '#4ECDC4'],
  ['#FFA500', '#FF6B6B'], ['#5B7FFF', '#A855F7'],
];

function gradFor(seed: string): [string, string] {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return GRADS[h % GRADS.length];
}

function initialsOf(name?: string | null) {
  if (!name) return '?';
  return name.trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase() || '').join('') || '?';
}

function roleVariant(role: TeamMember['role']): 'primary' | 'success' | 'neutral' {
  if (role === 'owner') return 'primary';
  if (role === 'agent' || role === 'admin') return 'success';
  return 'neutral';
}

function roleLabel(role: TeamMember['role']): string {
  return role.charAt(0).toUpperCase() + role.slice(1);
}

export default function WebTeamManagementScreen() {
  const { user, getTeamMembers, inviteTeamMember, resendTeamInvite, removeTeamMember } = useAuth();

  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const reqRef = useRef(0);

  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<'agent' | 'admin' | 'member'>('agent');
  const [inviteLicense, setInviteLicense] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setLoading(true); setErr(null);
    try {
      const m = await getTeamMembers();
      if (reqId !== reqRef.current) return;
      setMembers(m || []);
    } catch (e: any) {
      if (reqId === reqRef.current) setErr(e?.message || 'Could not load team');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id, getTeamMembers]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const active = useMemo(() => members.filter(m => m.status === 'active' && m.role !== 'owner'), [members]);
  const pending = useMemo(() => members.filter(m => m.status === 'pending'), [members]);

  const sendInvite = useCallback(async () => {
    if (!inviteEmail.includes('@')) { notify('Enter a valid email'); return; }
    if (!inviteName.trim()) { notify('Enter a name for the invitee'); return; }
    setSubmitting(true);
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
      setSubmitting(false);
    }
  }, [inviteEmail, inviteName, inviteRole, inviteLicense, inviteTeamMember, load]);

  const onResend = useCallback(async (m: TeamMember) => {
    setBusyId(m.id);
    try { await resendTeamInvite(m); notify('Invitation re-sent'); }
    catch (e: any) { notify(e?.message || 'Could not resend invitation'); }
    finally { setBusyId(null); }
  }, [resendTeamInvite]);

  const onRevoke = useCallback(async (m: TeamMember) => {
    if (!confirmAction(`Revoke invitation for ${m.email}?`)) return;
    setBusyId(m.id);
    try {
      await removeTeamMember(m.id);
      setMembers(curr => curr.filter(x => x.id !== m.id));
      notify('Invitation revoked');
    } catch (e: any) {
      notify(e?.message || 'Could not revoke invitation');
    } finally { setBusyId(null); }
  }, [removeTeamMember]);

  const onRemoveMember = useCallback(async (m: TeamMember) => {
    if (!confirmAction(`Remove ${m.fullName || m.email} from the team?`)) return;
    setBusyId(m.id);
    try {
      await removeTeamMember(m.id);
      setMembers(curr => curr.filter(x => x.id !== m.id));
      notify('Member removed');
    } catch (e: any) {
      notify(e?.message || 'Could not remove member');
    } finally { setBusyId(null); }
  }, [removeTeamMember]);

  if (!user?.id) {
    return (
      <WebPage>
        <View style={{ padding: 48, alignItems: 'center', gap: 10 }}>
          <Feather name="lock" size={26} color={C.ink3} />
          <Text style={{ fontWeight: '700', color: C.ink, fontSize: 16 }}>Sign in to manage your team</Text>
        </View>
      </WebPage>
    );
  }

  const ownerName = (user as any).company_name || (user as any).companyName || (user as any).name || 'Your team';

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View>
            <H2>Team</H2>
            <Sub>{ownerName} · {active.length + 1} member{active.length === 0 ? '' : 's'}</Sub>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Refresh" variant="outline" size="sm" onPress={load} />
            <Button label="+ Invite member" onPress={() => setShowInvite(v => !v)} />
          </View>
        </View>

        {err ? (
          <Card style={{ marginTop: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
            <Text style={{ color: '#B91C1C', fontWeight: '600' }}>{err}</Text>
            <View style={{ flexDirection: 'row', marginTop: 12 }}>
              <Button label="Try again" variant="outline" size="sm" onPress={load} />
            </View>
          </Card>
        ) : null}

        {showInvite ? (
          <Card style={{ marginTop: 16 }}>
            <H3>Invite a teammate</H3>
            <Sub style={{ marginTop: 4 }}>They'll get an email with a link to join your team.</Sub>
            <View style={{ marginTop: 14, gap: 10 }}>
              <TextInput
                style={s.input}
                placeholder="Full name"
                placeholderTextColor={C.ink3}
                value={inviteName}
                onChangeText={setInviteName}
                editable={!submitting}
              />
              <TextInput
                style={s.input}
                placeholder="Email address"
                placeholderTextColor={C.ink3}
                value={inviteEmail}
                onChangeText={setInviteEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                editable={!submitting}
              />
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {(['agent', 'admin', 'member'] as const).map(r => (
                  <Pressable
                    key={r}
                    onPress={() => !submitting && setInviteRole(r)}
                    style={[s.roleChip, inviteRole === r && s.roleChipActive]}
                  >
                    <Text style={[s.roleChipText, inviteRole === r && s.roleChipTextActive]}>{roleLabel(r)}</Text>
                  </Pressable>
                ))}
              </View>
              {inviteRole === 'agent' ? (
                <TextInput
                  style={s.input}
                  placeholder="Agent license number (optional)"
                  placeholderTextColor={C.ink3}
                  value={inviteLicense}
                  onChangeText={setInviteLicense}
                  editable={!submitting}
                />
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                <Button label={submitting ? 'Sending…' : 'Send invitation'} onPress={sendInvite} disabled={submitting} />
                <Button label="Cancel" variant="outline" onPress={() => { setShowInvite(false); }} disabled={submitting} />
              </View>
            </View>
          </Card>
        ) : null}

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : (
          <>
            <Card style={{ marginTop: 16 }}>
              <H3>Members</H3>
              <View style={{ marginTop: 12 }}>
                <View style={s.row}>
                  <Avatar initials={initialsOf(ownerName)} size={44} gradient={gradFor(user.id)} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{ownerName} (You)</Text>
                    <Text style={{ fontSize: 12, color: C.ink3 }}>{(user as any).email || 'Account owner'}</Text>
                  </View>
                  <Badge variant="primary">Owner</Badge>
                </View>
                {active.length === 0 ? (
                  <View style={{ alignItems: 'center', paddingVertical: 18 }}>
                    <Sub>No teammates yet — invite one to get started.</Sub>
                  </View>
                ) : active.map((m) => (
                  <View key={m.id} style={s.row}>
                    <Avatar initials={initialsOf(m.fullName || m.email)} size={44} gradient={gradFor(m.id)} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{m.fullName || m.email}</Text>
                      <Text style={{ fontSize: 12, color: C.ink3 }}>{m.email}</Text>
                    </View>
                    <Badge variant={roleVariant(m.role)}>{roleLabel(m.role)}</Badge>
                    <Button
                      label={busyId === m.id ? '…' : 'Remove'}
                      variant="ghost"
                      size="sm"
                      onPress={() => onRemoveMember(m)}
                      disabled={busyId === m.id}
                    />
                  </View>
                ))}
              </View>
            </Card>

            {pending.length > 0 ? (
              <Card style={{ marginTop: 16 }}>
                <H3>Pending invites</H3>
                <View style={{ marginTop: 12 }}>
                  {pending.map((p) => (
                    <View key={p.id} style={s.row}>
                      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.bg2, alignItems: 'center', justifyContent: 'center' }}>
                        <Feather name="mail" size={18} color={C.ink3} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 14, color: C.ink }}>{p.fullName || p.email}</Text>
                        <Text style={{ fontSize: 11, color: C.ink3 }}>Invite sent · {roleLabel(p.role)}</Text>
                      </View>
                      <Button
                        label={busyId === p.id ? '…' : 'Resend'}
                        variant="outline"
                        size="sm"
                        onPress={() => onResend(p)}
                        disabled={busyId === p.id}
                      />
                      <Button
                        label="Revoke"
                        variant="ghost"
                        size="sm"
                        onPress={() => onRevoke(p)}
                        disabled={busyId === p.id}
                      />
                    </View>
                  ))}
                </View>
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.lineLight },
  input: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: R.sm, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, color: C.ink, fontSize: 14 },
  roleChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.line },
  roleChipActive: { backgroundColor: C.primaryLight, borderColor: C.primary },
  roleChipText: { fontSize: 13, fontWeight: '600', color: C.ink3 },
  roleChipTextActive: { color: C.primaryDark },
});
