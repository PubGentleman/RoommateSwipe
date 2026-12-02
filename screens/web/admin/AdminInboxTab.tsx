import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, Platform } from 'react-native';
import { A, Badge, Btn, Card, Small, Sub } from './_shell';
import { useAdminCtx, describeError } from './AdminGate';
import { ContactRow, InboxFilter, InboxKind, WaitlistRow, exportInboxCsv, listInbox, setInboxHandled } from '../../../services/adminConsoleService';
import { csvFileName } from '../../../lib/adminErrors';
import { downloadTextFile } from '../../../lib/downloadFile';

const PAGE = 25;
const fmt = (s?: string | null) => (s ? new Date(s).toLocaleString() : '');

export default function AdminInboxTab() {
  const { canWrite, write } = useAdminCtx();
  const [kind, setKind] = useState<InboxKind>('contact');
  const [filter, setFilter] = useState<InboxFilter>('open');
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: (ContactRow | WaitlistRow)[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try {
      const r = await listInbox(kind, { search, handled: filter, limit: PAGE, offset });
      setData({ total: r.total, rows: r.rows });
    } catch (e) { setErr(describeError(e)); setData(null); }
    finally { setBusy(false); }
  }, [kind, filter, search, offset]);
  useEffect(() => { load(); }, [load]);

  const toggle = async (id: string, handled: boolean) => {
    setErr(null); setNote(null);
    try { await write(() => setInboxHandled(kind, id, handled)); await load(); }
    catch (e) { setErr(describeError(e)); }
  };
  const exportCsv = async () => {
    setErr(null); setNote(null);
    try {
      const csv = await exportInboxCsv(kind, { search, handled: filter });
      const ok = downloadTextFile(csvFileName(kind), csv, 'text/csv');
      setNote(ok ? 'CSV downloaded (this export was recorded in the audit log).' : 'CSV export is only available in the web browser.');
    } catch (e) { setErr(describeError(e)); }
  };
  const reset = (fn: () => void) => { fn(); setOffset(0); };

  const pills = (items: [string, string][], value: string, onPick: (v: string) => void) => (
    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
      {items.map(([v, label]) => (
        <Btn key={v} label={label} size="sm" variant={value === v ? 'primary' : 'outline'} onPress={() => onPick(v)} />
      ))}
    </View>
  );

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        {pills([['contact', 'Contact messages'], ['waitlist', 'Beta waitlist']], kind, (v) => reset(() => setKind(v as InboxKind)))}
        {pills([['open', 'Open'], ['handled', 'Handled'], ['all', 'All']], filter, (v) => reset(() => setFilter(v as InboxFilter)))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextInput
          testID="admin-inbox-search"
          value={draft}
          onChangeText={setDraft}
          placeholder="Search name, email, subject or message"
          placeholderTextColor={A.ink4}
          onSubmitEditing={() => reset(() => setSearch(draft))}
          style={{ flex: 1, minWidth: 240, borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
        />
        <Btn label="Search" variant="outline" onPress={() => reset(() => setSearch(draft))} />
        <Btn label="Export CSV" feather="download" variant="outline" onPress={exportCsv} disabled={Platform.OS !== 'web'} />
      </View>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      {note ? <Text style={{ color: A.ink3, fontSize: 13 }}>{note}</Text> : null}
      <Small>{busy ? 'Loading…' : data ? `${data.total} ${data.total === 1 ? 'item' : 'items'}` : ''}</Small>

      {data && data.rows.length === 0 && !busy ? <Card><Sub>Nothing here.</Sub></Card> : null}
      {data?.rows.map((r) => {
        const handled = !!r.handled_at;
        const c = r as ContactRow;
        return (
          <Card key={r.id} style={{ padding: 16, gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <View style={{ flex: 1, minWidth: 220, gap: 2 }}>
                {kind === 'contact' ? (
                  <>
                    <Text style={{ fontWeight: '700', color: A.ink }}>{c.subject}</Text>
                    <Small>{c.name} · {c.email}</Small>
                  </>
                ) : (
                  <>
                    <Text style={{ fontWeight: '700', color: A.ink }}>{r.email}</Text>
                    <Small>source: {(r as WaitlistRow).source || 'n/a'}</Small>
                  </>
                )}
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Small>{fmt(r.created_at)}</Small>
                <Badge variant={handled ? 'success' : 'warning'}>{handled ? 'HANDLED' : 'OPEN'}</Badge>
              </View>
            </View>
            {kind === 'contact' ? <Text style={{ color: A.ink2, fontSize: 14 }} selectable>{c.message}</Text> : null}
            {canWrite ? (
              <View style={{ flexDirection: 'row', marginTop: 4 }}>
                <Btn label={handled ? 'Mark unhandled' : 'Mark handled'} size="sm" variant={handled ? 'outline' : 'success'} onPress={() => toggle(r.id, !handled)} />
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
