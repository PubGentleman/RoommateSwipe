import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput } from 'react-native';
import { A, Badge, Btn, Card, H3, Small, Sub } from './_shell';
import { describeError, useAdminCtx } from './AdminGate';
import AdminLiveFeaturesTab from './AdminLiveFeaturesTab';
import {
  AdminGroupRow, AdminListingRow, GroupModAction, HostInviteRow, ListingFilter, ListingModAction,
  cancelHostInvite, listGroups, listHostInvites, listListings, setGroupModeration, setListingStatus,
} from '../../../services/adminConsoleService';

type Section = 'listings' | 'groups' | 'invites' | 'purchases';
const PAGE = 25;
const LISTING_FILTERS: [ListingFilter, string][] = [
  ['all', 'All'], ['active', 'Active'], ['paused', 'Paused'], ['unpublished', 'Unpublished'],
  ['deposit_over_cap', 'Deposit > 1 mo'], ['reported', 'Reported'],
];

function ListingsSection({ initialSearch = '' }: { initialSearch?: string }) {
  const { canMutate, write } = useAdminCtx();
  const canMod = canMutate('listing.moderate');
  const [filter, setFilter] = useState<ListingFilter>('all');
  const [draft, setDraft] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: AdminListingRow[]; deposit_column_present?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState<{ listing: AdminListingRow; action: ListingModAction } | null>(null);
  const [reason, setReason] = useState('');

  useEffect(() => { if (initialSearch) { setDraft(initialSearch); setSearch(initialSearch); setOffset(0); } }, [initialSearch]);

  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try { setData(await listListings({ search, filter, limit: PAGE, offset })); }
    catch (e) { setErr(describeError(e)); setData(null); }
    finally { setBusy(false); }
  }, [search, filter, offset]);
  useEffect(() => { load(); }, [load]);

  const doAction = async () => {
    if (!pending) return;
    if (reason.trim().length < 3) { setErr('Please enter a reason (at least 3 characters).'); return; }
    setErr(null);
    try {
      await write(() => setListingStatus(pending.listing.id, pending.action, reason));
      setPending(null); setReason('');
      await load();
    } catch (e) { setErr(describeError(e)); }
  };

  return (
    <View style={{ gap: 12 }}>
      <Sub>Strict privacy: street addresses, lat/lng, commute data, and protected renter fields are never returned here.</Sub>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {LISTING_FILTERS.map(([v, label]) => (
          <Btn key={v} label={label} size="sm" variant={filter === v ? 'primary' : 'outline'} onPress={() => { setOffset(0); setFilter(v); }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Search title, city, neighborhood, or host..."
          placeholderTextColor={A.ink4}
          onSubmitEditing={() => { setOffset(0); setSearch(draft); }}
          style={{ flex: 1, minWidth: 220, borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
        />
        <Btn label="Search" variant="outline" onPress={() => { setOffset(0); setSearch(draft); }} />
      </View>
      {data && data.deposit_column_present === false ? (
        <Small>Note: security deposit columns (draft 186) are not yet applied in this DB.</Small>
      ) : null}
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      {pending ? (
        <Card style={{ gap: 10, borderColor: A.danger }}>
          <H3>Confirm: {pending.action.toUpperCase()} "{pending.listing.title}"</H3>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="Reason (required, logged in audit log)"
            placeholderTextColor={A.ink4}
            style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: A.ink, backgroundColor: A.bg }}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label={`Confirm ${pending.action}`} size="sm" variant="danger" onPress={doAction} />
            <Btn label="Cancel" size="sm" variant="outline" onPress={() => setPending(null)} />
          </View>
        </Card>
      ) : null}
      {data && data.rows.length === 0 && !busy ? <Card><Sub>No listings match this filter.</Sub></Card> : null}
      {data?.rows.map((l) => (
        <Card key={l.id} style={{ padding: 14, gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <View style={{ gap: 2, flex: 1, minWidth: 200 }}>
              <Text style={{ fontWeight: '700', color: A.ink }}>{l.title}</Text>
              <Small>
                host: {l.host_name || l.host_id} · {[l.neighborhood, l.city, l.state].filter(Boolean).join(', ') || 'location n/a'}
              </Small>
              <Small>
                Rent: {l.rent != null ? `$${l.rent}` : 'n/a'} · Deposit: {l.security_deposit != null ? `$${l.security_deposit}` : 'n/a'} · {l.bedrooms ?? '?'}bd/{l.bathrooms ?? '?'}ba
              </Small>
            </View>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {l.deposit_over_cap ? <Badge variant="danger">DEPOSIT &gt; 1 MO</Badge> : null}
              {l.pending_reports > 0 ? <Badge variant="warning">{l.pending_reports} REPORT(S)</Badge> : null}
              {!l.is_active ? <Badge variant="neutral">UNPUBLISHED</Badge> : l.is_paused ? <Badge variant="warning">PAUSED</Badge> : <Badge variant="success">ACTIVE</Badge>}
            </View>
          </View>
          {canMod ? (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
              {l.is_active && !l.is_paused ? <Btn label="Pause" size="sm" variant="outline" onPress={() => { setPending({ listing: l, action: 'pause' }); setReason(''); }} /> : null}
              {l.is_active ? <Btn label="Unpublish" size="sm" variant="danger" onPress={() => { setPending({ listing: l, action: 'unpublish' }); setReason(''); }} /> : null}
              {!l.is_active || l.is_paused ? <Btn label="Restore" size="sm" variant="success" onPress={() => { setPending({ listing: l, action: 'restore' }); setReason(''); }} /> : null}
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

function GroupsModSection() {
  const { canMutate, write } = useAdminCtx();
  const canMod = canMutate('group.moderate');
  const [rows, setRows] = useState<AdminGroupRow[]>([]);
  const [pending, setPending] = useState<{ g: AdminGroupRow; action: GroupModAction } | null>(null);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    setErr(null);
    try { const r = await listGroups({ limit: 25, offset: 0 }); setRows(r.rows); }
    catch (e) { setErr(describeError(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const confirm = async () => {
    if (!pending) return;
    if (reason.trim().length < 3) { setErr('Please enter a reason (at least 3 characters).'); return; }
    try { await write(() => setGroupModeration(pending.g.id, pending.action, reason)); setPending(null); setReason(''); await load(); }
    catch (e) { setErr(describeError(e)); }
  };
  return (
    <View style={{ gap: 12 }}>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      {pending ? (
        <Card style={{ gap: 8, borderColor: A.danger }}>
          <H3>Confirm: {pending.action.toUpperCase()} "{pending.g.name}"</H3>
          <TextInput value={reason} onChangeText={setReason} placeholder="Reason (required)" placeholderTextColor={A.ink4}
            style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: A.ink, backgroundColor: A.bg }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label="Confirm" size="sm" variant="danger" onPress={confirm} />
            <Btn label="Cancel" size="sm" variant="outline" onPress={() => setPending(null)} />
          </View>
        </Card>
      ) : null}
      {rows.map((g) => (
        <Card key={g.id} style={{ padding: 14, gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <View>
              <Text style={{ fontWeight: '700', color: A.ink }}>{g.name}</Text>
              <Small>{[g.city, g.state].filter(Boolean).join(', ') || 'location n/a'} · {g.active_members} active / {g.pending_members} pending</Small>
            </View>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <Badge variant={g.is_archived ? 'neutral' : 'success'}>{g.is_archived ? 'ARCHIVED' : 'ACTIVE'}</Badge>
              <Badge variant={g.is_discoverable ? 'info' : 'warning'}>{g.is_discoverable ? 'DISCOVERABLE' : 'HIDDEN'}</Badge>
            </View>
          </View>
          {canMod ? (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Btn label={g.is_archived ? 'Unarchive' : 'Archive'} size="sm" variant="outline" onPress={() => { setPending({ g, action: g.is_archived ? 'unarchive' : 'archive' }); setReason(''); }} />
              <Btn label={g.is_discoverable ? 'Hide' : 'Show'} size="sm" variant="outline" onPress={() => { setPending({ g, action: g.is_discoverable ? 'hide' : 'show' }); setReason(''); }} />
            </View>
          ) : null}
        </Card>
      ))}
    </View>
  );
}

function InvitesModSection() {
  const { canMutate, write } = useAdminCtx();
  const canMod = canMutate('invite.cancel');
  const [rows, setRows] = useState<HostInviteRow[]>([]);
  const [pending, setPending] = useState<HostInviteRow | null>(null);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    setErr(null);
    try { const r = await listHostInvites({ kind: 'all', status: 'all', limit: 25, offset: 0 }); setRows(r.rows); }
    catch (e) { setErr(describeError(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const confirm = async () => {
    if (!pending) return;
    if (reason.trim().length < 3) { setErr('Please enter a reason (at least 3 characters).'); return; }
    try { await write(() => cancelHostInvite(pending.kind, pending.id, reason)); setPending(null); setReason(''); await load(); }
    catch (e) { setErr(describeError(e)); }
  };
  return (
    <View style={{ gap: 12 }}>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      {pending ? (
        <Card style={{ gap: 8, borderColor: A.danger }}>
          <H3>Cancel {pending.kind} invite</H3>
          <Sub>Marks invite expired immediately (audited).</Sub>
          <TextInput value={reason} onChangeText={setReason} placeholder="Reason (required)" placeholderTextColor={A.ink4}
            style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: A.ink, backgroundColor: A.bg }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label="Confirm cancel" size="sm" variant="danger" onPress={confirm} />
            <Btn label="Back" size="sm" variant="outline" onPress={() => setPending(null)} />
          </View>
        </Card>
      ) : null}
      {rows.map((inv) => (
        <Card key={`${inv.kind}-${inv.id}`} style={{ padding: 14, gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <View>
              <Text style={{ fontWeight: '700', color: A.ink }}>{inv.listing_title || 'Invite'} ({inv.kind})</Text>
              <Small>host: {inv.host_name || inv.host_id} → {inv.target_name || inv.target_id || inv.group_id}</Small>
            </View>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <Badge variant={inv.status === 'pending' ? 'warning' : inv.status === 'accepted' ? 'success' : 'neutral'}>{inv.status.toUpperCase()}</Badge>
              {canMod && inv.status === 'pending' ? <Btn label="Cancel invite" size="sm" variant="danger" onPress={() => { setPending(inv); setReason(''); }} /> : null}
            </View>
          </View>
        </Card>
      ))}
    </View>
  );
}

export default function AdminListingsGroupsTab({ initialSearch = '' }: { initialSearch?: string }) {
  const [section, setSection] = useState<Section>('listings');
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Btn label="Listings" variant={section === 'listings' ? 'primary' : 'outline'} onPress={() => setSection('listings')} />
        <Btn label="Groups" variant={section === 'groups' ? 'primary' : 'outline'} onPress={() => setSection('groups')} />
        <Btn label="Invites" variant={section === 'invites' ? 'primary' : 'outline'} onPress={() => setSection('invites')} />
        <Btn label="Purchases (read-only)" variant={section === 'purchases' ? 'primary' : 'outline'} onPress={() => setSection('purchases')} />
      </View>
      {section === 'listings' ? <ListingsSection initialSearch={initialSearch} /> : null}
      {section === 'groups' ? <GroupsModSection /> : null}
      {section === 'invites' ? <InvitesModSection /> : null}
      {section === 'purchases' ? <AdminLiveFeaturesTab /> : null}
    </View>
  );
}
