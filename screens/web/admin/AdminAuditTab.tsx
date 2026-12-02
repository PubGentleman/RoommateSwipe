import React, { useCallback, useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { A, Badge, Btn, Card, Small, Sub } from './_shell';
import { describeError } from './AdminGate';
import { AuditRow, listAudit } from '../../../services/adminConsoleService';

const PAGE = 50;
const FILTERS: [string, string][] = [['', 'All'], ['inbox.view', 'Inbox views'], ['inbox.export_csv', 'Exports'], ['user.search', 'User lookups'], ['user.restrict', 'Restrict'], ['user.restore', 'Restore'], ['report.resolved', 'Reports resolved']];

export default function AdminAuditTab() {
  const [action, setAction] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: AuditRow[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try { const r = await listAudit({ limit: PAGE, offset, action }); setData({ total: r.total, rows: r.rows }); }
    catch (e) { setErr(describeError(e)); setData(null); }
    finally { setBusy(false); }
  }, [action, offset]);
  useEffect(() => { load(); }, [load]);

  return (
    <View style={{ gap: 14 }}>
      <Sub>Read-only record of everything admins looked up or changed. It cannot be edited or deleted from the app.</Sub>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {FILTERS.map(([v, label]) => <Btn key={label} label={label} size="sm" variant={action === v ? 'primary' : 'outline'} onPress={() => { setOffset(0); setAction(v); }} />)}
      </View>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      <Small>{busy ? 'Loading…' : data ? `${data.total} entries` : ''}</Small>
      {data && data.rows.length === 0 && !busy ? <Card><Sub>No entries yet.</Sub></Card> : null}
      {data?.rows.map((r) => (
        <Card key={r.id} style={{ padding: 14, gap: 4 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Badge variant="purple">{r.action}</Badge>
            <Small>{new Date(r.created_at).toLocaleString()}</Small>
            <Small>by {r.actor_email || r.actor_id} ({r.actor_role})</Small>
          </View>
          {r.target_type ? <Small>target: {r.target_type}{r.target_id ? ` ${r.target_id}` : ''}</Small> : null}
          {r.reason ? <Small>reason: {r.reason}</Small> : null}
          {r.before_state || r.after_state ? <Small>{JSON.stringify(r.before_state)} → {JSON.stringify(r.after_state)}</Small> : null}
          {r.meta ? <Small>{JSON.stringify(r.meta)}</Small> : null}
        </Card>
      ))}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn label="Newer" size="sm" variant="outline" disabled={offset === 0 || busy} onPress={() => setOffset(Math.max(0, offset - PAGE))} />
        <Btn label="Older" size="sm" variant="outline" disabled={busy || !data || offset + PAGE >= data.total} onPress={() => setOffset(offset + PAGE)} />
      </View>
    </View>
  );
}
