import React, { useCallback, useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { A, Badge, Btn, Card, Small, Sub } from './_shell';
import { describeError } from './AdminGate';
import { AuditRow, listAudit } from '../../../services/adminConsoleService';
import { formatAuditDiff } from '../../../utils/adminPermissions';

const PAGE = 50;
const FILTERS: [string, string][] = [
  ['', 'All'],
  ['flag.*', 'Flags'],
  ['team.*', 'Team & Roles'],
  ['ticket.*', 'Tickets'],
  ['listing.*', 'Listings'],
  ['group.*', 'Groups'],
  ['invite.*', 'Invites'],
  ['photo.*', 'Photos'],
  ['user.*', 'Users'],
  ['report.*', 'Reports'],
  ['inbox.*', 'Inbox'],
];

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
      <Sub>Read-only record of everything staff looked up or changed. It cannot be edited or deleted from the app.</Sub>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {FILTERS.map(([v, label]) => (
          <Btn key={label} label={label} size="sm" variant={action === v ? 'primary' : 'outline'} onPress={() => { setOffset(0); setAction(v); }} />
        ))}
      </View>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      <Small>{busy ? 'Loading…' : data ? `${data.total} entries` : ''}</Small>
      {data && data.rows.length === 0 && !busy ? <Card><Sub>No entries yet.</Sub></Card> : null}
      {data?.rows.map((r) => {
        const diffs = formatAuditDiff(r.before_state, r.after_state);
        return (
          <Card key={r.id} style={{ padding: 14, gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Badge variant="purple">{r.action}</Badge>
              <Small>{new Date(r.created_at).toLocaleString()}</Small>
              <Small>by {r.actor_email || r.actor_id} ({r.actor_role})</Small>
            </View>
            {r.target_type ? <Small>target: {r.target_type}{r.target_id ? ` ${r.target_id}` : ''}</Small> : null}
            {r.reason ? <Text style={{ fontSize: 13, color: A.ink2 }}>Reason: {r.reason}</Text> : null}
            {diffs.length > 0 ? (
              <View style={{ backgroundColor: A.bg2, borderRadius: 8, padding: 8, gap: 3 }}>
                {diffs.map((d) => (
                  <Text key={d.field} style={{ fontSize: 12, color: A.ink }}>
                    <Text style={{ fontWeight: '700' }}>{d.field}:</Text> {d.before} → {d.after}
                  </Text>
                ))}
              </View>
            ) : null}
            {r.meta && typeof r.meta === 'object' ? (
              <Small>
                {Object.entries(r.meta).map(([k, v]) => `${k}=${v == null ? '—' : String(v)}`).join(' · ')}
              </Small>
            ) : null}
          </Card>
        );
      })}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn label="Newer" size="sm" variant="outline" disabled={offset === 0 || busy} onPress={() => setOffset(Math.max(0, offset - PAGE))} />
        <Btn label="Older" size="sm" variant="outline" disabled={busy || !data || offset + PAGE >= data.total} onPress={() => setOffset(offset + PAGE)} />
      </View>
    </View>
  );
}
