import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { A, Badge, Btn, Card, H3, Small, Sub } from './_shell';
import { describeError, useAdminCtx } from './AdminGate';
import {
  AdminRole, TeamLookupUser, TeamMemberRow, listTeam, lookupUserForRole, revokeTeamRole, upsertTeamRole,
} from '../../../services/adminConsoleService';
import { ADMIN_ROLES, ROLE_DESCRIPTIONS, ROLE_LABELS, ROLE_PERMISSION_MATRIX } from '../../../utils/adminPermissions';

const ROLE_BADGE: Record<AdminRole, 'amber' | 'info' | 'success' | 'neutral'> = {
  super_admin: 'amber',
  moderator: 'info',
  support: 'success',
  read_only: 'neutral',
};

export default function AdminTeamTab() {
  const { canMutate, write, email: myEmail } = useAdminCtx();
  const canManage = canMutate('team.write');
  const [rows, setRows] = useState<TeamMemberRow[]>([]);
  const [superCount, setSuperCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Add staff lookup state
  const [lookupEmail, setLookupEmail] = useState('');
  const [lookupResult, setLookupResult] = useState<{ found: boolean; user: TeamLookupUser | null } | null>(null);
  // No default role: the Master Admin must pick one before granting access.
  const [newRole, setNewRole] = useState<AdminRole | null>(null);
  const [newReason, setNewReason] = useState('');

  // Row edit / revoke modal state
  const [editTarget, setEditTarget] = useState<TeamMemberRow | null>(null);
  const [editRole, setEditRole] = useState<AdminRole>('moderator');
  const [editReason, setEditReason] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<TeamMemberRow | null>(null);
  const [revokeReason, setRevokeReason] = useState('');

  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try {
      const res = await listTeam();
      setRows(res.rows);
      setSuperCount(res.super_admin_count);
    } catch (e) { setErr(describeError(e)); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!canManage) {
    return (
      <Card>
        <H3>Restricted</H3>
        <Sub>Only a Master Admin can view or change staff roles.</Sub>
      </Card>
    );
  }

  const doLookup = async () => {
    setErr(null); setMsg(null); setLookupResult(null);
    if (!lookupEmail.trim().includes('@')) { setErr('Enter a valid email address.'); return; }
    try {
      const res = await lookupUserForRole(lookupEmail);
      setLookupResult(res);
      // Keep a role already picked before the lookup; otherwise start from their current role, if any.
      setNewRole((prev) => prev ?? (res.found && res.user?.existing_role ? res.user.existing_role : null));
    } catch (e) { setErr(describeError(e)); }
  };

  const doGrant = async () => {
    if (!lookupResult?.user) return;
    if (!newRole) { setErr('Choose a role: Master Admin, Moderator, Support or Read-only.'); return; }
    if (newReason.trim().length < 3) { setErr('Please enter a reason (at least 3 characters).'); return; }
    setErr(null); setMsg(null);
    try {
      await write(() => upsertTeamRole(lookupResult.user!.user_id, newRole, newReason));
      setMsg(`Updated ${lookupResult.user.email} to ${ROLE_LABELS[newRole]}.`);
      setLookupResult(null); setLookupEmail(''); setNewReason(''); setNewRole(null);
      await load();
    } catch (e) { setErr(describeError(e)); }
  };

  const doUpdateRole = async () => {
    if (!editTarget) return;
    if (editReason.trim().length < 3) { setErr('Please enter a reason (at least 3 characters).'); return; }
    setErr(null); setMsg(null);
    try {
      await write(() => upsertTeamRole(editTarget.user_id, editRole, editReason));
      setMsg(`Changed ${editTarget.email || editTarget.user_id} to ${ROLE_LABELS[editRole]}.`);
      setEditTarget(null); setEditReason('');
      await load();
    } catch (e) { setErr(describeError(e)); }
  };

  const doRevoke = async () => {
    if (!revokeTarget) return;
    if (revokeReason.trim().length < 3) { setErr('Please enter a reason (at least 3 characters).'); return; }
    setErr(null); setMsg(null);
    try {
      await write(() => revokeTeamRole(revokeTarget.user_id, revokeReason));
      setMsg(`Revoked admin access for ${revokeTarget.email || revokeTarget.user_id}.`);
      setRevokeTarget(null); setRevokeReason('');
      await load();
    } catch (e) { setErr(describeError(e)); }
  };

  return (
    <View style={{ gap: 16 }}>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      {msg ? <Text style={{ color: '#1B7B4F', fontSize: 13, fontWeight: '600' }}>{msg}</Text> : null}

      <Card style={{ gap: 12 }}>
        <H3>Add admin or moderator</H3>
        <Sub>They sign up at rhomeapp.io first, then add them here by email. Require MFA for every staff account.</Sub>
        <Small>Role for the new team member (required)</Small>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }} testID="team-add-role-picker">
          {ADMIN_ROLES.map((r) => (
            <Btn key={r} label={ROLE_LABELS[r]} size="sm" variant={newRole === r ? 'primary' : 'outline'} onPress={() => setNewRole(r)} />
          ))}
        </View>
        {newRole ? <Small>{ROLE_DESCRIPTIONS[newRole]}</Small> : null}
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <TextInput
            value={lookupEmail}
            onChangeText={setLookupEmail}
            placeholder="Exact staff email (e.g. alex@rhomeapp.io)"
            placeholderTextColor={A.ink4}
            autoCapitalize="none"
            onSubmitEditing={doLookup}
            style={{ flex: 1, minWidth: 240, borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
          />
          <Btn label="Look up user" variant="outline" onPress={doLookup} />
        </View>
        {lookupResult && !lookupResult.found ? (
          <Small style={{ color: A.danger }}>No account found for that exact email. Ask them to sign up at rhomeapp.io first.</Small>
        ) : null}
        {lookupResult?.found && lookupResult.user ? (
          <View style={{ borderWidth: 1, borderColor: A.line, borderRadius: 12, padding: 14, backgroundColor: A.bg2, gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <View style={{ gap: 2 }}>
                <Text style={{ fontWeight: '700', color: A.ink }}>{lookupResult.user.display_name || '(no name)'}</Text>
                <Small>{lookupResult.user.email}</Small>
                <Small>
                  Email verified: {lookupResult.user.email_confirmed_at ? 'Yes' : 'No'} · MFA: {lookupResult.user.mfa_enrolled ? 'Enrolled' : 'Not enrolled'}
                </Small>
              </View>
              {lookupResult.user.existing_role ? <Badge variant={ROLE_BADGE[lookupResult.user.existing_role]}>Current: {ROLE_LABELS[lookupResult.user.existing_role]}</Badge> : <Badge variant="neutral">Not staff yet</Badge>}
            </View>
            <Small>{newRole ? `Role: ${ROLE_LABELS[newRole]}. ${ROLE_DESCRIPTIONS[newRole]}` : 'No role chosen yet. Pick one above.'}</Small>
            <TextInput
              value={newReason}
              onChangeText={setNewReason}
              placeholder="Reason (required, e.g. Hired for NYC beta customer support)"
              placeholderTextColor={A.ink4}
              style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn label={newRole ? `Grant ${ROLE_LABELS[newRole]}` : 'Choose a role'} size="sm" disabled={!newRole} onPress={doGrant} />
              <Btn label="Cancel" size="sm" variant="outline" onPress={() => { setLookupResult(null); setNewReason(''); setNewRole(null); }} />
            </View>
          </View>
        ) : null}
      </Card>

      <Card style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <H3>Active staff ({rows.length})</H3>
          <Btn label="Refresh" size="sm" variant="outline" onPress={load} disabled={busy} />
        </View>
        {rows.map((m) => {
          const isLastSuper = m.role === 'super_admin' && superCount <= 1;
          const isSelf = !!(myEmail && m.email && m.email.toLowerCase() === myEmail.toLowerCase());
          const lockChange = isLastSuper || isSelf;
          return (
            <View key={m.user_id} style={{ borderWidth: 1, borderColor: A.line, borderRadius: 12, padding: 14, gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <View style={{ gap: 2 }}>
                  <Text style={{ fontWeight: '700', color: A.ink }}>{m.display_name || '(no name)'}{isSelf ? ' (you)' : ''}</Text>
                  <Small>{m.email || m.user_id}</Small>
                  <Small>Added {new Date(m.added_at).toLocaleDateString()} · MFA: {m.mfa_enrolled ? 'Yes' : 'Not enrolled'}</Small>
                </View>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Badge variant={ROLE_BADGE[m.role]}>{ROLE_LABELS[m.role]}</Badge>
                  <Badge variant={m.mfa_enrolled ? 'success' : 'warning'}>{m.mfa_enrolled ? 'MFA ON' : 'NO MFA'}</Badge>
                </View>
              </View>
              {m.note ? <Small>note: {m.note}</Small> : null}
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
                <Btn label="Change role" size="sm" variant="outline" disabled={lockChange} onPress={() => { setEditTarget(m); setEditRole(m.role); setEditReason(''); }} />
                <Btn label="Revoke access" size="sm" variant="danger" disabled={lockChange} onPress={() => { setRevokeTarget(m); setRevokeReason(''); }} />
                {isLastSuper ? <Small>Protected: last remaining Master Admin cannot be removed or demoted.</Small> : null}
                {!isLastSuper && isSelf ? <Small>Self-demotion is disabled for safety.</Small> : null}
              </View>
            </View>
          );
        })}
      </Card>

      {editTarget ? (
        <Card style={{ gap: 10, borderColor: A.info }}>
          <H3>Change role: {editTarget.email || editTarget.user_id}</H3>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {ADMIN_ROLES.map((r) => (
              <Btn key={r} label={ROLE_LABELS[r]} size="sm" variant={editRole === r ? 'primary' : 'outline'} onPress={() => setEditRole(r)} />
            ))}
          </View>
          <TextInput
            value={editReason}
            onChangeText={setEditReason}
            placeholder="Reason for role change (required)"
            placeholderTextColor={A.ink4}
            style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label="Save role" size="sm" onPress={doUpdateRole} />
            <Btn label="Cancel" size="sm" variant="outline" onPress={() => setEditTarget(null)} />
          </View>
        </Card>
      ) : null}

      {revokeTarget ? (
        <Card style={{ gap: 10, borderColor: A.danger }}>
          <H3>Revoke access: {revokeTarget.email || revokeTarget.user_id}</H3>
          <Sub>Immediately locks them out of /admin and all admin RPCs.</Sub>
          <TextInput
            value={revokeReason}
            onChangeText={setRevokeReason}
            placeholder="Reason for revoking access (required)"
            placeholderTextColor={A.ink4}
            style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label="Confirm revoke" size="sm" variant="danger" onPress={doRevoke} />
            <Btn label="Cancel" size="sm" variant="outline" onPress={() => setRevokeTarget(null)} />
          </View>
        </Card>
      ) : null}

      <Card style={{ gap: 10 }}>
        <H3>Role permissions matrix</H3>
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: A.line, paddingBottom: 6 }}>
            <Text style={{ flex: 2, fontWeight: '700', fontSize: 12, color: A.ink3 }}>Area</Text>
            <Text style={{ flex: 1, fontWeight: '700', fontSize: 12, color: A.ink3 }}>Master</Text>
            <Text style={{ flex: 1, fontWeight: '700', fontSize: 12, color: A.ink3 }}>Moderator</Text>
            <Text style={{ flex: 1, fontWeight: '700', fontSize: 12, color: A.ink3 }}>Support</Text>
            <Text style={{ flex: 1, fontWeight: '700', fontSize: 12, color: A.ink3 }}>Read-only</Text>
          </View>
          {ROLE_PERMISSION_MATRIX.map((r) => (
            <View key={r.area} style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: A.lineLight, paddingVertical: 5 }}>
              <Text style={{ flex: 2, fontSize: 13, color: A.ink }}>{r.area}</Text>
              <Text style={{ flex: 1, fontSize: 12, color: A.ink2 }}>{r.super_admin}</Text>
              <Text style={{ flex: 1, fontSize: 12, color: A.ink2 }}>{r.moderator}</Text>
              <Text style={{ flex: 1, fontSize: 12, color: A.ink2 }}>{r.support}</Text>
              <Text style={{ flex: 1, fontSize: 12, color: A.ink2 }}>{r.read_only}</Text>
            </View>
          ))}
        </View>
      </Card>
    </View>
  );
}
