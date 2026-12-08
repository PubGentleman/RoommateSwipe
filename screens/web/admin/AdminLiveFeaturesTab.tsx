import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { A, Badge, Btn, Card, Small, StatBox, Sub } from './_shell';
import { describeError } from './AdminGate';
import {
  AddonItem, AddonPurchaseRow, AddonSummary, AdminGroupRow, HostInviteRow, InviteKind, InviteStatus,
  listAddonPurchases, listGroups, listHostInvites,
} from '../../../services/adminConsoleService';

const PAGE = 25;
const fmt = (s?: string | null) => (s ? new Date(s).toLocaleString() : '');
const money = (c?: number | null) => `$${((c || 0) / 100).toFixed(2)}`;

type Section = 'purchases' | 'groups' | 'invites';

function Pills<T extends string>({ items, value, onPick }: { items: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
      {items.map(([v, label]) => <Btn key={v} label={label} size="sm" variant={value === v ? 'primary' : 'outline'} onPress={() => onPick(v)} />)}
    </View>
  );
}

function Pager({ offset, total, busy, setOffset }: { offset: number; total: number; busy: boolean; setOffset: (n: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Btn label="Previous" size="sm" variant="outline" disabled={offset === 0 || busy} onPress={() => setOffset(Math.max(0, offset - PAGE))} />
      <Btn label="Next" size="sm" variant="outline" disabled={busy || offset + PAGE >= total} onPress={() => setOffset(offset + PAGE)} />
    </View>
  );
}

function Purchases() {
  const [item, setItem] = useState<AddonItem>('all');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: AddonPurchaseRow[]; summary: AddonSummary } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try { const r = await listAddonPurchases({ item, limit: PAGE, offset }); setData({ total: r.total, rows: r.rows, summary: r.summary }); }
    catch (e) { setErr(describeError(e)); setData(null); }
    finally { setBusy(false); }
  }, [item, offset]);
  useEffect(() => { load(); }, [load]);
  const s = data?.summary;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
        {([['DAY PASS PURCHASES', s?.day_pass_purchases], ['MESSAGE CREDIT PURCHASES', s?.message_credit_purchases], ['ACTIVE DAY PASSES', s?.active_day_passes]] as [string, number | undefined][]).map(([l, v]) => (
          <View key={l} style={{ flexBasis: 170, flexGrow: 1 }}><StatBox value={v === undefined ? '…' : String(v)} label={l} /></View>
        ))}
        <View style={{ flexBasis: 170, flexGrow: 1 }}><StatBox value={s ? money(s.revenue_cents) : '…'} label="ADD-ON REVENUE" /></View>
      </View>
      <Pills<AddonItem> items={[['all', 'All'], ['day_pass', 'Day passes'], ['message_credits', 'Message credits']]} value={item} onPick={(v) => { setOffset(0); setItem(v); }} />
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      <Small>{busy ? 'Loading…' : data ? `${data.total} ${data.total === 1 ? 'purchase' : 'purchases'}` : ''}</Small>
      {data && data.rows.length === 0 && !busy ? <Card><Sub>No purchases yet.</Sub></Card> : null}
      {data?.rows.map((r) => (
        <Card key={r.id} style={{ padding: 14, gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <View style={{ gap: 2 }}>
              <Text style={{ fontWeight: '700', color: A.ink }}>{r.item === 'day_pass' ? '24-hour day pass' : 'Message credits'} · {money(r.amount_cents)}</Text>
              <Small>{r.user_name || r.user_id}{r.pack_id ? ` · pack ${r.pack_id}` : ''} · quantity {r.quantity}</Small>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Small>{fmt(r.created_at)}</Small>
              {r.item === 'day_pass' ? <Badge variant={r.pass_active ? 'success' : 'neutral'}>{r.pass_active ? 'PASS ACTIVE' : 'PASS ENDED'}</Badge> : null}
            </View>
          </View>
          {r.item === 'day_pass' ? (
            <Small>
              {r.pass_hours ? `${r.pass_hours} h pass` : ''}{r.pass_expires_at ? ` · expires ${fmt(r.pass_expires_at)}` : ''}
              {r.super_interests_left !== null ? ` · super interests left ${r.super_interests_left}` : ''}
              {r.conversations_left !== null ? ` · conversations left ${r.conversations_left}` : ''}
            </Small>
          ) : null}
        </Card>
      ))}
      <Pager offset={offset} total={data?.total ?? 0} busy={busy} setOffset={setOffset} />
    </View>
  );
}

function Groups() {
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: AdminGroupRow[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try { const r = await listGroups({ search, limit: PAGE, offset }); setData({ total: r.total, rows: r.rows }); }
    catch (e) { setErr(describeError(e)); setData(null); }
    finally { setBusy(false); }
  }, [search, offset]);
  useEffect(() => { load(); }, [load]);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <TextInput
          value={draft} onChangeText={setDraft} placeholder="Search group name, city or group id"
          placeholderTextColor={A.ink4} onSubmitEditing={() => { setOffset(0); setSearch(draft); }}
          style={{ flex: 1, minWidth: 240, borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
        />
        <Btn label="Search" variant="outline" onPress={() => { setOffset(0); setSearch(draft); }} />
      </View>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      <Small>{busy ? 'Loading…' : data ? `${data.total} ${data.total === 1 ? 'group' : 'groups'}` : ''}</Small>
      {data && data.rows.length === 0 && !busy ? <Card><Sub>No groups found.</Sub></Card> : null}
      {data?.rows.map((g) => (
        <Card key={g.id} style={{ padding: 14, gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <View style={{ gap: 2 }}>
              <Text style={{ fontWeight: '700', color: A.ink }}>{g.name}</Text>
              <Small>{[g.city, g.state].filter(Boolean).join(', ') || 'no city'} · created by {g.creator_name || g.created_by || 'unknown'} · {fmt(g.created_at)}</Small>
            </View>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
              {g.group_status ? <Badge variant="info">{g.group_status.toUpperCase()}</Badge> : null}
              {g.is_archived ? <Badge variant="neutral">ARCHIVED</Badge> : null}
              {g.is_discoverable ? <Badge variant="success">OPEN</Badge> : null}
            </View>
          </View>
          <Small>active members {g.active_members}{g.max_members ? ` / ${g.max_members}` : ''} · pending {g.pending_members} · reports {g.report_count} · host invites {g.host_invites}</Small>
        </Card>
      ))}
      <Pager offset={offset} total={data?.total ?? 0} busy={busy} setOffset={setOffset} />
    </View>
  );
}

function Invites() {
  const [kind, setKind] = useState<InviteKind>('all');
  const [status, setStatus] = useState<InviteStatus>('all');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: HostInviteRow[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try { const r = await listHostInvites({ kind, status, limit: PAGE, offset }); setData({ total: r.total, rows: r.rows }); }
    catch (e) { setErr(describeError(e)); setData(null); }
    finally { setBusy(false); }
  }, [kind, status, offset]);
  useEffect(() => { load(); }, [load]);
  return (
    <View style={{ gap: 12 }}>
      <Pills<InviteKind> items={[['all', 'All invites'], ['renter', 'To a renter'], ['group', 'To a group']]} value={kind} onPick={(v) => { setOffset(0); setKind(v); }} />
      <Pills<InviteStatus> items={[['all', 'Any status'], ['pending', 'Pending'], ['accepted', 'Accepted'], ['declined', 'Declined'], ['expired', 'Expired']]} value={status} onPick={(v) => { setOffset(0); setStatus(v); }} />
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      <Small>{busy ? 'Loading…' : data ? `${data.total} ${data.total === 1 ? 'invite' : 'invites'}` : ''}</Small>
      {data && data.rows.length === 0 && !busy ? <Card><Sub>No invites here.</Sub></Card> : null}
      {data?.rows.map((i) => (
        <Card key={`${i.kind}-${i.id}`} style={{ padding: 14, gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <View style={{ gap: 2 }}>
              <Text style={{ fontWeight: '700', color: A.ink }}>
                {i.host_name || i.host_id} invited {i.kind === 'group' ? 'group ' : ''}{i.target_name || i.target_id || 'unknown'}
              </Text>
              <Small>{i.listing_title ? `listing: ${i.listing_title}` : 'no listing'} · sent {fmt(i.created_at)}{i.responded_at ? ` · answered ${fmt(i.responded_at)}` : ''}</Small>
            </View>
            <Badge variant={i.status === 'accepted' ? 'success' : i.status === 'pending' ? 'warning' : 'neutral'}>{i.status.toUpperCase()}</Badge>
          </View>
        </Card>
      ))}
      <Pager offset={offset} total={data?.total ?? 0} busy={busy} setOffset={setOffset} />
    </View>
  );
}

/** Read-only view of the features that went live on Dec 7, 2026. No write actions here. */
export default function AdminLiveFeaturesTab() {
  const [section, setSection] = useState<Section>('purchases');
  return (
    <View style={{ gap: 14 }}>
      <Sub>Read-only. Day passes and message credit purchases, groups, and host invites to apply. Commute locations and street addresses are never shown here.</Sub>
      <Pills<Section> items={[['purchases', 'Day passes & credits'], ['groups', 'Groups'], ['invites', 'Invites to apply']]} value={section} onPick={setSection} />
      {section === 'purchases' ? <Purchases /> : null}
      {section === 'groups' ? <Groups /> : null}
      {section === 'invites' ? <Invites /> : null}
    </View>
  );
}
