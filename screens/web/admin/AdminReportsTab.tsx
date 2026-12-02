import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { A, Badge, Btn, Card, Small, Sub } from './_shell';
import { useAdminCtx, describeError } from './AdminGate';
import { ReportRow, ReportStatus, listReports, resolveReport } from '../../../services/adminConsoleService';

const PAGE = 25;
const fmt = (s?: string | null) => (s ? new Date(s).toLocaleString() : '');
const FILTERS: [ReportStatus | 'all', string][] = [['pending', 'Pending'], ['reviewed', 'In review'], ['resolved', 'Resolved'], ['dismissed', 'Dismissed'], ['all', 'All']];
const SEV: Record<string, 'danger' | 'warning' | 'neutral'> = { critical: 'danger', high: 'danger', medium: 'warning', low: 'neutral' };

/** Report moderation queue. Needs draft migration 08 (admin_list_reports / admin_resolve_report); until then it shows the server error. */
export default function AdminReportsTab() {
  const { canWrite, write } = useAdminCtx();
  const [status, setStatus] = useState<ReportStatus | 'all'>('pending');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: ReportRow[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try { const r = await listReports({ status, limit: PAGE, offset }); setData({ total: r.total, rows: r.rows }); }
    catch (e) { setErr(describeError(e)); setData(null); }
    finally { setBusy(false); }
  }, [status, offset]);
  useEffect(() => { load(); }, [load]);

  const act = async (id: string, next: Exclude<ReportStatus, 'pending'>) => {
    setErr(null);
    try { await write(() => resolveReport(id, next, notes[id])); setNotes((n) => ({ ...n, [id]: '' })); await load(); }
    catch (e) { setErr(describeError(e)); }
  };

  return (
    <View style={{ gap: 14 }}>
      <Sub>Reports from users about people, listings and groups. Most severe first. Resolving or dismissing needs a short note, and every action is recorded in the audit log.</Sub>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {FILTERS.map(([v, label]) => <Btn key={v} label={label} size="sm" variant={status === v ? 'primary' : 'outline'} onPress={() => { setOffset(0); setStatus(v); }} />)}
      </View>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      <Small>{busy ? 'Loading…' : data ? `${data.total} ${data.total === 1 ? 'report' : 'reports'}` : ''}</Small>
      {data && data.rows.length === 0 && !busy ? <Card><Sub>No reports here.</Sub></Card> : null}
      {data?.rows.map((r) => (
        <Card key={r.id} style={{ padding: 16, gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <View style={{ flex: 1, minWidth: 220, gap: 2 }}>
              <Text style={{ fontWeight: '700', color: A.ink }}>{r.reason || 'No reason given'}</Text>
              <Small>
                {r.reported_type}{r.reported_name ? `: ${r.reported_name}` : r.reported_id ? ` ${r.reported_id}` : ''} · reported by {r.reporter_name || r.reporter_id || 'unknown'}
              </Small>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 6 }}>
              <Small>{fmt(r.created_at)}</Small>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Badge variant={SEV[r.severity] || 'neutral'}>{r.severity.toUpperCase()}</Badge>
                <Badge variant={r.status === 'pending' ? 'warning' : r.status === 'resolved' ? 'success' : 'neutral'}>{r.status.toUpperCase()}</Badge>
              </View>
            </View>
          </View>
          {r.details ? <Text style={{ color: A.ink2, fontSize: 14 }} selectable>{r.details}</Text> : null}
          {r.evidence_count > 0 ? <Small>{r.evidence_count} evidence file(s) attached (stored privately)</Small> : null}
          {r.resolution_note ? <Small>note: {r.resolution_note}</Small> : null}
          {canWrite && (r.status === 'pending' || r.status === 'reviewed') ? (
            <View style={{ gap: 8, marginTop: 4 }}>
              <TextInput
                value={notes[r.id] || ''}
                onChangeText={(t) => setNotes((n) => ({ ...n, [r.id]: t }))}
                placeholder="Note (required to resolve or dismiss)"
                placeholderTextColor={A.ink3}
                accessibilityLabel="Moderation note"
                style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
              />
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {r.status === 'pending' ? <Btn label="Start review" size="sm" variant="outline" onPress={() => act(r.id, 'reviewed')} /> : null}
                <Btn label="Resolve" size="sm" variant="success" onPress={() => act(r.id, 'resolved')} />
                <Btn label="Dismiss" size="sm" variant="outline" onPress={() => act(r.id, 'dismissed')} />
              </View>
            </View>
          ) : null}
        </Card>
      ))}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn label="Previous" size="sm" variant="outline" disabled={offset === 0 || busy} onPress={() => setOffset(Math.max(0, offset - PAGE))} />
        <Btn label="Next" size="sm" variant="outline" disabled={busy || !data || offset + PAGE >= data.total} onPress={() => setOffset(offset + PAGE)} />
      </View>
    </View>
  );
}
