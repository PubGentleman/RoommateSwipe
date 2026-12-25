import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { A, Badge, Btn, Card, Small, Sub } from './_shell';
import { useAdminCtx, describeError } from './AdminGate';
import {
  ReportRow, ReportStatus, listReports, resolveReport, restrictUser, setGroupModeration, setListingStatus,
} from '../../../services/adminConsoleService';

const PAGE = 25;
const fmt = (s?: string | null) => (s ? new Date(s).toLocaleString() : '');
const FILTERS: [ReportStatus | 'all', string][] = [['pending', 'Pending'], ['reviewed', 'In review'], ['resolved', 'Resolved'], ['dismissed', 'Dismissed'], ['all', 'All']];
const SEV: Record<ReportRow['severity'], 'danger' | 'warning' | 'info' | 'neutral'> = { critical: 'danger', high: 'warning', medium: 'info', low: 'neutral' };

export default function AdminReportsTab({
  onJumpToUser, onJumpToListing,
}: { onJumpToUser?: (q: string) => void; onJumpToListing?: (q: string) => void }) {
  const { canMutate, write } = useAdminCtx();
  const canWrite = canMutate('report.resolve');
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
    const note = (notes[id] || '').trim();
    if ((next === 'resolved' || next === 'dismissed') && note.length < 3) {
      setErr('Please enter a short note (at least 3 characters) to resolve or dismiss a report.');
      return;
    }
    try { await write(() => resolveReport(id, next, note)); setNotes((n) => ({ ...n, [id]: '' })); await load(); }
    catch (e) { setErr(describeError(e)); }
  };

  const inlineAction = async (r: ReportRow) => {
    const note = (notes[r.id] || '').trim();
    if (note.length < 3) { setErr('Enter a reason in the note box first (at least 3 characters).'); return; }
    if (!r.reported_id) return;
    setErr(null);
    try {
      if (r.reported_type === 'user') await write(() => restrictUser(r.reported_id!, note));
      else if (r.reported_type === 'listing') await write(() => setListingStatus(r.reported_id!, 'pause', note));
      else if (r.reported_type === 'group') await write(() => setGroupModeration(r.reported_id!, 'archive', note));
      await load();
    } catch (e) { setErr(describeError(e)); }
  };

  return (
    <View style={{ gap: 14 }}>
      <Sub>User-submitted reports, highest severity first. Evidence stays private (counts only). Block & repeat counts never expose blocker identities.</Sub>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {FILTERS.map(([v, label]) => (
          <Btn key={v} label={label} size="sm" variant={status === v ? 'primary' : 'outline'} onPress={() => { setOffset(0); setStatus(v); }} />
        ))}
        <View style={{ flex: 1 }} />
        <Btn label="Refresh" size="sm" variant="outline" onPress={load} />
      </View>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      <Small>{busy ? 'Loading…' : data ? `${data.total} ${data.total === 1 ? 'report' : 'reports'}` : ''}</Small>
      {data && data.rows.length === 0 && !busy ? <Card><Sub>No reports in this queue.</Sub></Card> : null}
      {data?.rows.map((r) => (
        <Card key={r.id} style={{ padding: 16, gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <View style={{ gap: 2, flex: 1, minWidth: 200 }}>
              <Text style={{ fontWeight: '700', color: A.ink }}>{r.reported_type}: {r.reported_name || r.reported_id || 'unknown'} — {r.reason || 'no reason'}</Text>
              <Small>reported by {r.reporter_name || r.reporter_id || 'unknown'} · {fmt(r.created_at)}</Small>
            </View>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <Badge variant={SEV[r.severity] || 'neutral'}>{String(r.severity).toUpperCase()}</Badge>
              <Badge variant={r.status === 'resolved' ? 'success' : r.status === 'dismissed' ? 'neutral' : 'warning'}>{r.status.toUpperCase()}</Badge>
              {(r.blocked_by_count_30d ?? 0) > 0 ? <Badge variant="danger">blocked by {r.blocked_by_count_30d} (30d)</Badge> : null}
              {(r.prior_reports_count ?? 0) > 1 ? <Badge variant="warning">{r.prior_reports_count} total reports</Badge> : null}
              {(r.prior_restrictions_count ?? 0) > 0 ? <Badge variant="danger">{r.prior_restrictions_count} prior restrict</Badge> : null}
            </View>
          </View>
          {r.details ? <Text style={{ color: A.ink2, fontSize: 14 }} selectable>{r.details}</Text> : null}
          {r.evidence_count > 0 ? <Small>{r.evidence_count} evidence file(s) attached (stored privately)</Small> : null}
          {r.resolution_note ? <Small>note: {r.resolution_note}</Small> : null}
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {r.reported_type === 'user' && r.reported_id && onJumpToUser ? (
              <Btn label="Inspect user" size="sm" variant="ghost" onPress={() => onJumpToUser(r.reported_id!)} />
            ) : null}
            {r.reported_type === 'listing' && r.reported_name && onJumpToListing ? (
              <Btn label="Inspect listing" size="sm" variant="ghost" onPress={() => onJumpToListing(r.reported_name!)} />
            ) : null}
          </View>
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
                {r.reported_id ? (
                  <Btn
                    label={r.reported_type === 'user' ? 'Restrict user' : r.reported_type === 'listing' ? 'Pause listing' : 'Archive group'}
                    size="sm"
                    variant="danger"
                    onPress={() => inlineAction(r)}
                  />
                ) : null}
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
