import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable } from 'react-native';
import { A, Badge, Btn, Card, H3, Small, Sub } from './_shell';
import { useAdminCtx, describeError } from './AdminGate';
import {
  AdminUserDetail, AdminUserRow, UserFilter,
  getUserDetail, restoreUser, restrictUser, revealUserPhone, searchUsers, setUserMeta, setUserStatus,
} from '../../../services/adminConsoleService';
import { ROLE_LABELS } from '../../../utils/adminPermissions';

const PAGE = 25;
const fmt = (s?: string | null) => (s ? new Date(s).toLocaleDateString() : '');
const yn = (v: boolean | null | undefined) => (v ? <Badge variant="success">yes</Badge> : <Badge variant="neutral">no</Badge>);
const FILTERS: [UserFilter, string][] = [
  ['all', 'All'], ['hosts', 'Hosts'], ['renters', 'Renters'],
  ['restricted', 'Restricted'], ['deleted_30d', 'Deleted 30d'], ['unverified', 'Unverified'],
];
const BETA_TAGS = ['trusted-tester', 'seed-host', 'press', 'vip'];

export default function AdminUsersTab({ initialQuery = '' }: { initialQuery?: string }) {
  const { canWrite, canMutate, write } = useAdminCtx();
  const canRestrict = canMutate('user.restrict');
  const canSuspend = canMutate('user.suspend');
  const canBan = canMutate('user.ban');
  const canEditMeta = canMutate('user.meta');
  const canRevealPhone = canMutate('user.reveal_phone');

  const [draft, setDraft] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<UserFilter>('all');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: AdminUserRow[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const [restrictFor, setRestrictFor] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [statusFor, setStatusFor] = useState<{ id: string; next: 'suspended' | 'banned' } | null>(null);
  const [statusReason, setStatusReason] = useState('');

  // Detail drawer state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [metaTag, setMetaTag] = useState('');
  const [metaNote, setMetaNote] = useState('');
  const [revealReason, setRevealReason] = useState('');
  const [revealedPhone, setRevealedPhone] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (initialQuery) { setDraft(initialQuery); setQuery(initialQuery); setOffset(0); }
  }, [initialQuery]);

  // Debounce search input (~250ms)
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      if (draft !== query) { setOffset(0); setQuery(draft); }
    }, 250);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [draft, query]);

  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try {
      const r = await searchUsers(query, { limit: PAGE, offset, filter });
      setData({ total: r.total, rows: r.rows });
    } catch (e) { setErr(describeError(e)); setData(null); }
    finally { setBusy(false); }
  }, [query, offset, filter]);
  useEffect(() => { load(); }, [load]);

  const openDetail = async (id: string) => {
    setErr(null); setMsg(null); setRevealedPhone(null); setRevealReason('');
    setSelectedId(id);
    try {
      const d = await getUserDetail(id);
      setDetail(d);
      setMetaTag(d.beta_tag || '');
      setMetaNote(d.founder_note || '');
    } catch (e) { setErr(describeError(e)); setDetail(null); }
  };

  const handleSubmitSearch = async () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setOffset(0);
    setQuery(draft);
    try {
      const r = await searchUsers(draft, { limit: PAGE, offset: 0, filter });
      setData({ total: r.total, rows: r.rows });
      if (r.rows.length === 1 && draft.trim().length >= 4) {
        await openDetail(r.rows[0].id);
      }
    } catch (e) { setErr(describeError(e)); }
  };

  const doRestrict = async (id: string) => {
    setErr(null);
    if (reason.trim().length < 3) { setErr('Please enter a reason (at least 3 characters).'); return; }
    try { await write(() => restrictUser(id, reason.trim())); setRestrictFor(null); setReason(''); await load(); if (selectedId === id) await openDetail(id); }
    catch (e) { setErr(describeError(e)); }
  };

  const doSetStatus = async () => {
    if (!statusFor) return;
    if (statusReason.trim().length < 3) { setErr('Please enter a reason (at least 3 characters).'); return; }
    setErr(null);
    try {
      await write(() => setUserStatus(statusFor.id, statusFor.next, statusReason.trim()));
      setStatusFor(null); setStatusReason('');
      await load();
      if (selectedId === statusFor.id) await openDetail(statusFor.id);
    } catch (e) { setErr(describeError(e)); }
  };

  const doRestore = async (u: Pick<AdminUserRow, 'id' | 'account_restricted' | 'status'>) => {
    setErr(null);
    try { await write(() => restoreUser(u)); await load(); if (selectedId === u.id) await openDetail(u.id); }
    catch (e) { setErr(describeError(e)); }
  };

  const doSaveMeta = async () => {
    if (!detail) return;
    setErr(null); setMsg(null);
    try {
      await write(() => setUserMeta(detail.id, metaTag, metaNote));
      setMsg('Saved beta tag & internal note (audited).');
      await openDetail(detail.id);
      await load();
    } catch (e) { setErr(describeError(e)); }
  };

  const doRevealPhone = async () => {
    if (!detail) return;
    if (revealReason.trim().length < 3) { setErr('Enter a reason (at least 3 characters) to reveal a phone number.'); return; }
    setErr(null);
    try {
      const res = await write(() => revealUserPhone(detail.id, revealReason));
      setRevealedPhone(res.phone || (res.phone_last4 ? `No raw phone on file (verified ending in ${res.phone_last4})` : 'No phone on file'));
      setRevealReason('');
    } catch (e) { setErr(describeError(e)); }
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <TextInput
          testID="admin-users-search"
          value={draft}
          onChangeText={setDraft}
          placeholder="Search by name, email, or phone..."
          placeholderTextColor={A.ink4}
          onSubmitEditing={handleSubmitSearch}
          style={{ flex: 1, minWidth: 240, borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
        />
        <Btn label="Search" variant="outline" onPress={handleSubmitSearch} />
        {draft ? <Btn label="Clear" variant="ghost" onPress={() => { setDraft(''); setQuery(''); setOffset(0); }} /> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {FILTERS.map(([v, label]) => (
          <Btn key={v} label={label} size="sm" variant={filter === v ? 'primary' : 'outline'} onPress={() => { setOffset(0); setFilter(v); }} />
        ))}
      </View>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      {msg ? <Text style={{ color: '#1B7B4F', fontSize: 13, fontWeight: '600' }}>{msg}</Text> : null}
      <Small>{busy ? 'Loading…' : data ? `${data.total} ${data.total === 1 ? 'user' : 'users'} (phone masked in list; viewing email is audit-logged)` : ''}</Small>
      {data && data.rows.length === 0 && !busy ? <Card><Sub>No users found.</Sub></Card> : null}

      {detail ? (
        <Card style={{ gap: 12, borderColor: A.info }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <View style={{ gap: 2 }}>
              <H3>{detail.full_name || '(no name)'} · {detail.role || 'n/a'}</H3>
              <Small selectable>{detail.email || 'no email'} · id {detail.id}</Small>
            </View>
            <Btn label="Close drawer" size="sm" variant="outline" onPress={() => { setSelectedId(null); setDetail(null); setRevealedPhone(null); }} />
          </View>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            <Badge variant={detail.email_confirmed_at ? 'success' : 'warning'}>{detail.email_confirmed_at ? 'Email confirmed' : 'Unverified email'}</Badge>
            <Badge variant={detail.account_restricted ? 'danger' : 'neutral'}>{detail.account_restricted ? 'Restricted' : 'Active'}</Badge>
            {detail.status && detail.status !== 'active' ? <Badge variant="danger">{detail.status.toUpperCase()}</Badge> : null}
            {detail.is_deleted ? <Badge variant="danger">Deleted {detail.recover_until ? `(purge ${fmt(detail.recover_until)})` : ''}</Badge> : null}
            {detail.admin_role ? <Badge variant="purple">Staff: {ROLE_LABELS[detail.admin_role]}</Badge> : null}
            {detail.blocked_by_count_30d > 0 ? <Badge variant="danger">Blocked by {detail.blocked_by_count_30d} (30d)</Badge> : null}
            {detail.prior_reports_count > 0 ? <Badge variant="warning">{detail.prior_reports_count} report(s)</Badge> : null}
            {detail.prior_restrictions_count > 0 ? <Badge variant="danger">{detail.prior_restrictions_count} prior restrict</Badge> : null}
          </View>
          <View style={{ backgroundColor: A.bg2, borderRadius: 10, padding: 12, gap: 6 }}>
            <Text style={{ fontWeight: '700', color: A.ink, fontSize: 13 }}>
              Phone: {revealedPhone || detail.phone_masked || 'No phone on file'}
            </Text>
            {!detail.has_raw_phone && detail.phone_verified_last4 ? (
              <Small>Verified phone hash stored (ending in {detail.phone_verified_last4}); raw number is not stored by design.</Small>
            ) : null}
            {canRevealPhone && detail.has_raw_phone && !revealedPhone ? (
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <TextInput
                  value={revealReason}
                  onChangeText={setRevealReason}
                  placeholder="Reason to reveal phone (required, audited)"
                  placeholderTextColor={A.ink4}
                  style={{ flex: 1, minWidth: 200, borderWidth: 1, borderColor: A.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, fontSize: 13, color: A.ink, backgroundColor: A.bg }}
                />
                <Btn label="Reveal phone" size="sm" variant="outline" onPress={doRevealPhone} />
              </View>
            ) : null}
          </View>
          <Small>
            Joined {fmt(detail.created_at)} · Last seen {detail.last_seen_at ? fmt(detail.last_seen_at) : 'n/a'} · Listings: {detail.listing_count} · Groups: {detail.group_count}
          </Small>
          <Small style={{ fontStyle: 'italic' }}>
            Live email-confirm / password-reset rescue triggers await an approved auth-relay Edge Function.
          </Small>

          {canEditMeta ? (
            <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: A.lineLight, paddingTop: 10 }}>
              <Small style={{ fontWeight: '700' }}>Beta tag & internal founder note</Small>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {BETA_TAGS.map((t) => (
                  <Btn key={t} label={t} size="sm" variant={metaTag === t ? 'primary' : 'ghost'} onPress={() => setMetaTag(metaTag === t ? '' : t)} />
                ))}
              </View>
              <TextInput
                value={metaTag}
                onChangeText={setMetaTag}
                placeholder="Custom beta tag (optional)"
                placeholderTextColor={A.ink4}
                style={{ borderWidth: 1, borderColor: A.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, fontSize: 13, color: A.ink, backgroundColor: A.bg }}
              />
              <TextInput
                value={metaNote}
                onChangeText={setMetaNote}
                multiline
                placeholder="Internal note (staff only)..."
                placeholderTextColor={A.ink4}
                style={{ minHeight: 56, borderWidth: 1, borderColor: A.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, fontSize: 13, color: A.ink, backgroundColor: A.bg }}
              />
              <Btn label="Save note & tag" size="sm" variant="outline" onPress={doSaveMeta} />
            </View>
          ) : null}
        </Card>
      ) : null}

      {data?.rows.map((u) => {
        const restricted = !!u.account_restricted;
        const status = u.status || 'active';
        const needsRestore = restricted || status === 'suspended' || status === 'banned';
        const isSelected = selectedId === u.id;
        return (
          <Pressable key={u.id} onPress={() => openDetail(u.id)}>
            <Card style={{ padding: 16, gap: 8, borderColor: isSelected ? A.info : A.line }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <View style={{ gap: 2, flex: 1, minWidth: 220 }}>
                  <Text style={{ fontWeight: '700', color: A.ink }}>
                    {u.full_name || '(no name)'} <Text style={{ fontWeight: '400', color: A.ink3 }}>· {u.role || 'n/a'}</Text>
                  </Text>
                  <Small>{u.email || 'no email'} · Phone: {u.phone_masked || 'none'}</Small>
                  <Small selectable>id {u.id}</Small>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  <Small>joined {fmt(u.created_at)}</Small>
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                    {u.is_admin ? <Badge variant="purple">{u.admin_role ? ROLE_LABELS[u.admin_role] : 'ADMIN'}</Badge> : null}
                    {u.beta_tag ? <Badge variant="info">{u.beta_tag}</Badge> : null}
                    {!u.email_confirmed_at ? <Badge variant="warning">UNVERIFIED</Badge> : null}
                    {u.is_deleted ? <Badge variant="danger">DELETED</Badge> : null}
                    {restricted ? <Badge variant="danger">RESTRICTED</Badge> : null}
                    {status !== 'active' ? <Badge variant="danger">{status.toUpperCase()}</Badge> : null}
                  </View>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}><Small>ID</Small>{yn(u.identity_verified)}</View>
                <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}><Small>Selfie</Small>{yn(u.selfie_verified)}</View>
                <Small>Plan: {u.plan}</Small>
                <Small>Groups: {u.group_count}</Small>
                <Small>Reports: {u.report_count}</Small>
                {(u.blocked_by_count_30d ?? 0) > 0 ? <Badge variant="danger">Blocks 30d: {u.blocked_by_count_30d}</Badge> : null}
              </View>
              {restricted && u.restricted_reason ? <Small>reason: {u.restricted_reason}</Small> : null}

              {canWrite && !u.is_admin ? (
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
                  <Btn label="Inspect" size="sm" variant="ghost" onPress={() => openDetail(u.id)} />
                  {canRestrict && needsRestore ? (
                    <Btn label="Restore" size="sm" variant="success" onPress={() => doRestore(u)} />
                  ) : null}
                  {canRestrict && !restricted ? (
                    <Btn label="Restrict" size="sm" variant="danger" onPress={() => { setRestrictFor(u.id); setReason(''); }} />
                  ) : null}
                  {canSuspend && status === 'active' ? (
                    <Btn label="Suspend" size="sm" variant="outline" onPress={() => { setStatusFor({ id: u.id, next: 'suspended' }); setStatusReason(''); }} />
                  ) : null}
                  {canBan && status !== 'banned' ? (
                    <Btn label="Ban" size="sm" variant="danger" onPress={() => { setStatusFor({ id: u.id, next: 'banned' }); setStatusReason(''); }} />
                  ) : null}
                </View>
              ) : null}

              {restrictFor === u.id ? (
                <View style={{ gap: 8, marginTop: 4 }}>
                  <TextInput
                    value={reason}
                    onChangeText={setReason}
                    placeholder="Reason for restricting this account (required)"
                    placeholderTextColor={A.ink4}
                    style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: A.ink, backgroundColor: A.bg }}
                  />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Btn label="Confirm restrict" size="sm" variant="danger" onPress={() => doRestrict(u.id)} />
                    <Btn label="Cancel" size="sm" variant="outline" onPress={() => setRestrictFor(null)} />
                  </View>
                </View>
              ) : null}

              {statusFor?.id === u.id ? (
                <View style={{ gap: 8, marginTop: 4 }}>
                  <TextInput
                    value={statusReason}
                    onChangeText={setStatusReason}
                    placeholder={`Reason to ${statusFor.next} (required)`}
                    placeholderTextColor={A.ink4}
                    style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: A.ink, backgroundColor: A.bg }}
                  />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Btn label={`Confirm ${statusFor.next}`} size="sm" variant="danger" onPress={doSetStatus} />
                    <Btn label="Cancel" size="sm" variant="outline" onPress={() => setStatusFor(null)} />
                  </View>
                </View>
              ) : null}
            </Card>
          </Pressable>
        );
      })}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn label="Previous" size="sm" variant="outline" disabled={offset === 0 || busy} onPress={() => setOffset(Math.max(0, offset - PAGE))} />
        <Btn label="Next" size="sm" variant="outline" disabled={busy || !data || offset + PAGE >= data.total} onPress={() => setOffset(offset + PAGE)} />
      </View>
    </View>
  );
}
