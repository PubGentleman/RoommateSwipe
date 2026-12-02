import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { A, Badge, Btn, Card, Small, Sub } from './_shell';
import { useAdminCtx, describeError } from './AdminGate';
import { AdminUserRow, restoreUser, restrictUser, searchUsers } from '../../../services/adminConsoleService';

const PAGE = 25;
const fmt = (s?: string | null) => (s ? new Date(s).toLocaleDateString() : '');
const yn = (v: boolean | null | undefined) => (v ? <Badge variant="success">yes</Badge> : <Badge variant="neutral">no</Badge>);

export default function AdminUsersTab() {
  const { canWrite, write } = useAdminCtx();
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: AdminUserRow[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [restrictFor, setRestrictFor] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try { const r = await searchUsers(query, { limit: PAGE, offset }); setData({ total: r.total, rows: r.rows }); }
    catch (e) { setErr(describeError(e)); setData(null); }
    finally { setBusy(false); }
  }, [query, offset]);
  useEffect(() => { load(); }, [load]);

  const doRestrict = async (id: string) => {
    setErr(null);
    if (reason.trim().length < 3) { setErr('Please enter a reason (at least 3 characters).'); return; }
    try { await write(() => restrictUser(id, reason.trim())); setRestrictFor(null); setReason(''); await load(); }
    catch (e) { setErr(describeError(e)); }
  };
  const doRestore = async (u: AdminUserRow) => {
    setErr(null);
    try { await write(() => restoreUser(u)); await load(); }
    catch (e) { setErr(describeError(e)); }
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <TextInput
          testID="admin-users-search"
          value={draft}
          onChangeText={setDraft}
          placeholder="Search by name, email or user id (blank = newest)"
          placeholderTextColor={A.ink4}
          onSubmitEditing={() => { setOffset(0); setQuery(draft); }}
          style={{ flex: 1, minWidth: 240, borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
        />
        <Btn label="Search" variant="outline" onPress={() => { setOffset(0); setQuery(draft); }} />
      </View>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      <Small>{busy ? 'Loading…' : data ? `${data.total} ${data.total === 1 ? 'user' : 'users'} (viewing email is recorded in the audit log)` : ''}</Small>
      {data && data.rows.length === 0 && !busy ? <Card><Sub>No users found.</Sub></Card> : null}

      {data?.rows.map((u) => {
        const restricted = !!u.account_restricted;
        const status = u.status || 'active';
        const needsRestore = restricted || status === 'suspended' || status === 'banned';
        return (
          <Card key={u.id} style={{ padding: 16, gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <View style={{ gap: 2, flex: 1, minWidth: 220 }}>
                <Text style={{ fontWeight: '700', color: A.ink }}>{u.full_name || '(no name)'} <Text style={{ fontWeight: '400', color: A.ink3 }}>· {u.role || 'n/a'}</Text></Text>
                <Small>{u.email || 'no email'}</Small>
                <Small selectable>id {u.id}</Small>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Small>joined {fmt(u.created_at)}</Small>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Badge variant={status === 'active' ? 'success' : 'danger'}>{status.toUpperCase()}</Badge>
                  {restricted ? <Badge variant="danger">RESTRICTED</Badge> : null}
                  {u.is_deleted ? <Badge variant="warning">DELETED</Badge> : null}
                  {u.is_admin ? <Badge variant="purple">ADMIN</Badge> : null}
                </View>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Small>ID</Small>{yn(u.identity_verified)}</View>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Small>Selfie</Small>{yn(u.selfie_verified)}</View>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><Small>License</Small>{yn(u.license_verified)}</View>
              <Small>plan: {u.plan}{u.plan_status ? ` (${u.plan_status})` : ''}</Small>
              <Small>groups: {u.group_count}</Small>
              <Small>reports: {u.report_count}</Small>
            </View>
            {u.restricted_reason ? <Small>Restricted because: {u.restricted_reason}</Small> : null}
            {canWrite && !u.is_admin ? (
              <View style={{ gap: 8 }}>
                {restrictFor === u.id ? (
                  <View style={{ gap: 8 }}>
                    <TextInput
                      testID="admin-restrict-reason"
                      value={reason}
                      onChangeText={setReason}
                      placeholder="Reason (required, saved in the audit log)"
                      placeholderTextColor={A.ink4}
                      style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
                    />
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Btn label="Confirm restrict" variant="danger" size="sm" onPress={() => doRestrict(u.id)} />
                      <Btn label="Cancel" variant="outline" size="sm" onPress={() => { setRestrictFor(null); setReason(''); }} />
                    </View>
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {!restricted ? <Btn label="Restrict" variant="danger" size="sm" onPress={() => { setRestrictFor(u.id); setReason(''); }} /> : null}
                    {needsRestore ? <Btn label="Restore" variant="success" size="sm" onPress={() => doRestore(u)} /> : null}
                  </View>
                )}
              </View>
            ) : null}
          </Card>
        );
      })}

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn label="Previous" size="sm" variant="outline" disabled={offset === 0 || busy} onPress={() => setOffset(Math.max(0, offset - PAGE))} />
        <Btn label="Next" size="sm" variant="outline" disabled={busy || !data || offset + PAGE >= data.total} onPress={() => setOffset(offset + PAGE)} />
      </View>
    </View>
  );
}
