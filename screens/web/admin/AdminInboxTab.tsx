import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, Platform } from 'react-native';
import { A, Badge, Btn, Card, H3, Small, Sub } from './_shell';
import { useAdminCtx, describeError } from './AdminGate';
import {
  AdminUserRow, ContactRow, InboxFilter, InboxKind, SupportTicketDetail, SupportTicketRow,
  TicketCategory, TicketPriority, TicketStatus, WaitlistRow,
  addTicketNote, bulkHandleWaitlist, exportInboxCsv, getSupportTicket, listInbox,
  listSupportTickets, replySupportTicket, searchUsers, sendTicketEmailReply, setInboxHandled, updateSupportTicket,
} from '../../../services/adminConsoleService';
import { ADMIN_CANNED_REPLIES } from '../../../utils/adminCannedReplies';
import { ticketAgeMeta, ticketDeliveryLabel } from '../../../utils/adminPermissions';
import { csvFileName } from '../../../lib/adminErrors';
import { defaultReplySubject, ticketRecipient } from '../../../supabase/functions/_shared/adminTicketReply';
import { downloadTextFile } from '../../../lib/downloadFile';

type InboxSection = 'tickets' | 'contact' | 'waitlist';
const PAGE = 25;
const fmt = (s?: string | null) => (s ? new Date(s).toLocaleString() : '');
const SUBJECTS = ['All', 'General Inquiry', 'Support Request', 'Report a Bug', 'Partnerships', 'Press Inquiry', 'Feedback'];

function TicketsSection({ onJumpToUser }: { onJumpToUser?: (q: string) => void }) {
  const { canMutate, write } = useAdminCtx();
  const canEdit = canMutate('ticket.reply');
  const [status, setStatus] = useState<TicketStatus | 'all'>('open');
  const [category, setCategory] = useState<TicketCategory | 'all'>('all');
  const [priority, setPriority] = useState<TicketPriority | 'all'>('all');
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: SupportTicketRow[] } | null>(null);
  const [selected, setSelected] = useState<SupportTicketDetail | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replySubject, setReplySubject] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [resolveReason, setResolveReason] = useState('');
  const [linkQuery, setLinkQuery] = useState('');
  const [linkResults, setLinkResults] = useState<AdminUserRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try {
      const r = await listSupportTickets({ status, category, priority, search, limit: PAGE, offset });
      setData({ total: r.total, rows: r.rows });
    } catch (e) { setErr(describeError(e)); setData(null); }
    finally { setBusy(false); }
  }, [status, category, priority, search, offset]);
  useEffect(() => { load(); }, [load]);

  const openTicket = async (id: string) => {
    setErr(null); setNotice(null); setLinkResults([]); setLinkQuery('');
    try {
      const d = await getSupportTicket(id);
      setSelected(d);
      setReplySubject(defaultReplySubject(d.ticket));
    }
    catch (e) { setErr(describeError(e)); }
  };

  const doReply = async () => {
    if (!selected || !replyText.trim()) return;
    setErr(null); setNotice(null);
    try {
      const res = await write(() => replySupportTicket(selected.ticket.id, replyText));
      setReplyText('');
      setNotice(res.delivery_status === 'sent_in_app' ? 'Reply sent in-app.' : 'Reply queued for email delivery from support@rhomeapp.io (pending relay).');
      await openTicket(selected.ticket.id);
      await load();
    } catch (e) { setErr(describeError(e)); }
  };

  const emailRecipient = selected
    ? ticketRecipient({ ...selected.ticket, user_email: selected.user?.email ?? selected.ticket.user_email ?? null })
    : null;

  const doEmailReply = async (replyId?: string, bodyOverride?: string) => {
    const body = (bodyOverride ?? replyText).trim();
    if (!selected || !body || sendingEmail) return;
    setErr(null); setNotice(null); setSendingEmail(true);
    try {
      const res = await write(() => sendTicketEmailReply({
        ticketId: selected.ticket.id, body, subject: replySubject, replyId: replyId ?? null,
      }));
      if (!replyId) setReplyText('');
      setNotice('Email reply sent to ' + (res.recipient || emailRecipient || 'the requester') + ' from support@rhomeapp.io.');
      await openTicket(selected.ticket.id);
      await load();
    } catch (e) {
      const m = e instanceof Error && e.message && !/^unknown$/.test(e.message) ? e.message : describeError(e);
      setErr('Email not sent: ' + m);
      try { const d = await getSupportTicket(selected.ticket.id); setSelected(d); } catch { /* keep current */ }
    } finally { setSendingEmail(false); }
  };

  const doAddNote = async () => {
    if (!selected || !noteText.trim()) return;
    setErr(null);
    try {
      await write(() => addTicketNote(selected.ticket.id, noteText));
      setNoteText('');
      await openTicket(selected.ticket.id);
    } catch (e) { setErr(describeError(e)); }
  };

  const doStatus = async (next: TicketStatus) => {
    if (!selected) return;
    if (next === 'resolved' && resolveReason.trim().length < 3) {
      setErr('Please enter a short resolution note (at least 3 characters).'); return;
    }
    setErr(null);
    try {
      await write(() => updateSupportTicket(selected.ticket.id, { status: next, reason: next === 'resolved' ? resolveReason : undefined }));
      setResolveReason('');
      await openTicket(selected.ticket.id);
      await load();
    } catch (e) { setErr(describeError(e)); }
  };

  const doPriority = async (next: TicketPriority) => {
    if (!selected) return;
    try {
      await write(() => updateSupportTicket(selected.ticket.id, { priority: next }));
      await openTicket(selected.ticket.id);
      await load();
    } catch (e) { setErr(describeError(e)); }
  };

  const doSearchLinkUser = async () => {
    if (!linkQuery.trim()) return;
    try {
      const r = await searchUsers(linkQuery, { limit: 5 });
      setLinkResults(r.rows);
    } catch (e) { setErr(describeError(e)); }
  };

  const doLinkUser = async (userId: string) => {
    if (!selected) return;
    try {
      await write(() => updateSupportTicket(selected.ticket.id, { userId }));
      setLinkResults([]); setLinkQuery('');
      await openTicket(selected.ticket.id);
      await load();
    } catch (e) { setErr(describeError(e)); }
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {(['open', 'waiting', 'resolved', 'all'] as const).map((s) => (
          <Btn key={s} label={s.toUpperCase()} size="sm" variant={status === s ? 'primary' : 'outline'} onPress={() => { setOffset(0); setStatus(s); }} />
        ))}
        <View style={{ width: 8 }} />
        {(['all', 'bug', 'account', 'safety', 'billing', 'general'] as const).map((c) => (
          <Btn key={c} label={c === 'all' ? 'All topics' : c} size="sm" variant={category === c ? 'primary' : 'outline'} onPress={() => { setOffset(0); setCategory(c); }} />
        ))}
        <View style={{ width: 8 }} />
        <Btn label={priority === 'urgent' ? 'Urgent only' : 'All priority'} size="sm" variant={priority === 'urgent' ? 'danger' : 'outline'} onPress={() => { setOffset(0); setPriority(priority === 'urgent' ? 'all' : 'urgent'); }} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Search ticket #, email, name, or subject"
          placeholderTextColor={A.ink4}
          onSubmitEditing={() => { setOffset(0); setSearch(draft); }}
          style={{ flex: 1, minWidth: 220, borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
        />
        <Btn label="Search" variant="outline" onPress={() => { setOffset(0); setSearch(draft); }} />
      </View>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      {notice ? <Text style={{ color: '#1B7B4F', fontSize: 13, fontWeight: '600' }}>{notice}</Text> : null}
      <Small>{busy ? 'Loading…' : data ? `${data.total} ticket(s)` : ''}</Small>
      {data && data.rows.length === 0 && !busy ? <Card><Sub>No tickets match this filter.</Sub></Card> : null}

      {selected ? (
        <Card style={{ gap: 12, borderColor: A.info }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <View style={{ gap: 2 }}>
              <H3>#{selected.ticket.ticket_number} · {selected.ticket.subject || 'Support ticket'}</H3>
              <Small>{selected.ticket.source === 'in_app_chat' ? 'In-app support chat' : 'Contact form'} · {ticketDeliveryLabel(selected.ticket.source)}</Small>
            </View>
            <Btn label="Close detail" size="sm" variant="outline" onPress={() => setSelected(null)} />
          </View>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <Badge variant={selected.ticket.status === 'resolved' ? 'success' : selected.ticket.status === 'waiting' ? 'info' : 'warning'}>{selected.ticket.status.toUpperCase()}</Badge>
            <Badge variant={selected.ticket.priority === 'urgent' ? 'danger' : 'neutral'}>{selected.ticket.priority.toUpperCase()}</Badge>
            <Badge variant="purple">{selected.ticket.category}</Badge>
            {(() => { const age = ticketAgeMeta(selected.ticket.age_hours); return <Badge variant={age.level === 'danger' ? 'danger' : age.level === 'warning' ? 'warning' : 'neutral'}>age {age.label}</Badge>; })()}
          </View>
          {selected.ticket.page_url || selected.ticket.platform || selected.ticket.app_version || selected.ticket.device_summary ? (
            <View style={{ backgroundColor: A.bg2, borderRadius: 10, padding: 10, gap: 2 }}>
              <Small>Bug metadata: platform={selected.ticket.platform || 'n/a'} · version={selected.ticket.app_version || 'n/a'} · device={selected.ticket.device_summary || 'n/a'}</Small>
              {selected.ticket.page_url ? <Small>page: {selected.ticket.page_url}</Small> : null}
            </View>
          ) : null}
          {selected.user ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, backgroundColor: A.bg2, borderRadius: 10, padding: 10 }}>
              <View style={{ gap: 2 }}>
                <Text style={{ fontWeight: '700', color: A.ink }}>{selected.user.full_name || '(no name)'} · {selected.user.role}</Text>
                <Small>{selected.user.email} · joined {fmt(selected.user.created_at)} · email confirmed: {selected.user.email_confirmed_at ? 'yes' : 'no'}</Small>
                {selected.user.account_restricted || selected.user.is_deleted ? <Badge variant="danger">{selected.user.is_deleted ? 'SOFT-DELETED' : 'RESTRICTED'}</Badge> : null}
              </View>
              {onJumpToUser && selected.user.email ? <Btn label="Open in Users" size="sm" variant="outline" onPress={() => onJumpToUser(selected.user!.email!)} /> : null}
            </View>
          ) : canEdit ? (
            <View style={{ gap: 6, backgroundColor: A.bg2, borderRadius: 10, padding: 10 }}>
              <Small>No linked user account yet. Search by name, email, or phone to link:</Small>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                <TextInput
                  value={linkQuery}
                  onChangeText={setLinkQuery}
                  placeholder="Name, email, or phone..."
                  placeholderTextColor={A.ink4}
                  onSubmitEditing={doSearchLinkUser}
                  style={{ flex: 1, minWidth: 180, borderWidth: 1, borderColor: A.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, fontSize: 13, color: A.ink, backgroundColor: A.bg }}
                />
                <Btn label="Find user" size="sm" variant="outline" onPress={doSearchLinkUser} />
              </View>
              {linkResults.map((u) => (
                <View key={u.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <Small>{u.full_name || '(no name)'} · {u.email || u.phone_masked || u.id}</Small>
                  <Btn label="Link" size="sm" variant="outline" onPress={() => doLinkUser(u.id)} />
                </View>
              ))}
            </View>
          ) : null}

          {selected.source_message ? (
            <View style={{ gap: 4 }}>
              <Small style={{ fontWeight: '700' }}>Original message</Small>
              <Text style={{ color: A.ink2, fontSize: 14 }} selectable>{selected.source_message}</Text>
            </View>
          ) : null}
          {selected.thread_messages.length > 0 ? (
            <View style={{ gap: 6 }}>
              <Small style={{ fontWeight: '700' }}>In-app thread</Small>
              {selected.thread_messages.map((m) => (
                <View key={m.id} style={{ padding: 8, borderRadius: 8, backgroundColor: m.is_support ? A.infoLight : A.bg2 }}>
                  <Small>{m.is_support ? 'Rhome Support' : 'User'} · {fmt(m.created_at)}</Small>
                  <Text style={{ color: A.ink, fontSize: 13 }}>{m.content}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {selected.replies.length > 0 ? (
            <View style={{ gap: 6 }}>
              <Small style={{ fontWeight: '700' }}>Staff replies</Small>
              {selected.replies.map((rep) => (
                <View key={rep.id} style={{ padding: 8, borderRadius: 8, backgroundColor: A.bg2, gap: 2 }}>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Small>{rep.author_email || 'Staff'} · {fmt(rep.created_at)}</Small>
                    <Badge variant={rep.delivery_status === 'sent_in_app' || rep.delivery_status === 'sent_email' ? 'success' : rep.delivery_status === 'failed_email' ? 'danger' : 'warning'}>
                      {rep.delivery_status === 'sent_in_app' ? 'SENT IN-APP'
                        : rep.delivery_status === 'sent_email' ? 'SENT BY EMAIL'
                        : rep.delivery_status === 'failed_email' ? 'EMAIL FAILED' : 'PENDING EMAIL'}
                    </Badge>
                  </View>
                  {rep.delivery_status === 'sent_email' || rep.delivery_status === 'failed_email' ? (
                    <Small>
                      {rep.recipient_email ? 'To ' + rep.recipient_email : ''}
                      {rep.subject ? ' · ' + rep.subject : ''}
                      {rep.resend_message_id ? ' · Resend id ' + rep.resend_message_id : ''}
                    </Small>
                  ) : null}
                  {rep.delivery_status === 'failed_email' && rep.delivery_error ? (
                    <Small style={{ color: A.danger }}>{rep.delivery_error}</Small>
                  ) : null}
                  <Text style={{ color: A.ink, fontSize: 13 }}>{rep.body}</Text>
                  {canEdit && (rep.delivery_status === 'pending_email' || rep.delivery_status === 'failed_email') && emailRecipient ? (
                    <Btn
                      label={rep.delivery_status === 'failed_email' ? 'Retry email' : 'Send queued email now'}
                      size="sm"
                      variant="outline"
                      disabled={sendingEmail}
                      onPress={() => doEmailReply(rep.id, rep.body)}
                    />
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
          {selected.notes.length > 0 ? (
            <View style={{ gap: 6 }}>
              <Small style={{ fontWeight: '700' }}>Private internal notes (staff only)</Small>
              {selected.notes.map((n) => (
                <View key={n.id} style={{ padding: 8, borderRadius: 8, backgroundColor: A.warningLight }}>
                  <Small>{n.author_email || 'Staff'} · {fmt(n.created_at)}</Small>
                  <Text style={{ color: '#6B3D00', fontSize: 13 }}>{n.body}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {canEdit ? (
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {ADMIN_CANNED_REPLIES.map((tpl) => (
                  <Btn key={tpl.id} label={tpl.label} size="sm" variant="ghost" onPress={() => setReplyText(tpl.body)} />
                ))}
              </View>
              {selected.ticket.source === 'contact_form' ? (
                <View style={{ gap: 4 }}>
                  <Small style={{ fontWeight: '700' }}>
                    Email reply {emailRecipient ? 'to ' + emailRecipient : '(no valid email on this ticket)'}
                  </Small>
                  <TextInput
                    value={replySubject}
                    onChangeText={setReplySubject}
                    placeholder="Subject"
                    placeholderTextColor={A.ink4}
                    style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
                  />
                </View>
              ) : null}
              <TextInput
                value={replyText}
                onChangeText={setReplyText}
                multiline
                placeholder={selected.ticket.source === 'contact_form' ? 'Write an email reply from support@rhomeapp.io' : ticketDeliveryLabel(selected.ticket.source)}
                placeholderTextColor={A.ink4}
                style={{ minHeight: 72, borderWidth: 1, borderColor: A.line, borderRadius: 10, padding: 10, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
              />
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {selected.ticket.source === 'in_app_chat' ? (
                  <Btn label="Send in-app reply" size="sm" onPress={doReply} disabled={!replyText.trim()} />
                ) : (
                  <Btn
                    label={sendingEmail ? 'Sending…' : 'Send email reply'}
                    size="sm"
                    onPress={() => doEmailReply()}
                    disabled={!replyText.trim() || sendingEmail || !emailRecipient}
                  />
                )}
                <Btn label={selected.ticket.priority === 'urgent' ? 'Set normal' : 'Mark urgent'} size="sm" variant="outline" onPress={() => doPriority(selected.ticket.priority === 'urgent' ? 'normal' : 'urgent')} />
                {selected.ticket.status === 'resolved' ? (
                  <Btn label="Reopen" size="sm" variant="outline" onPress={() => doStatus('open')} />
                ) : null}
              </View>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <TextInput
                  value={noteText}
                  onChangeText={setNoteText}
                  placeholder="Private internal note..."
                  placeholderTextColor={A.ink4}
                  style={{ flex: 1, minWidth: 200, borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: A.ink, backgroundColor: A.bg }}
                />
                <Btn label="Add note" size="sm" variant="outline" onPress={doAddNote} disabled={!noteText.trim()} />
              </View>
              {selected.ticket.status !== 'resolved' ? (
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <TextInput
                    value={resolveReason}
                    onChangeText={setResolveReason}
                    placeholder="Resolution summary (required to resolve)"
                    placeholderTextColor={A.ink4}
                    style={{ flex: 1, minWidth: 200, borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: A.ink, backgroundColor: A.bg }}
                  />
                  <Btn label="Resolve ticket" size="sm" variant="success" onPress={() => doStatus('resolved')} />
                </View>
              ) : null}
            </View>
          ) : null}
        </Card>
      ) : null}

      {data?.rows.map((t) => {
        const age = ticketAgeMeta(t.age_hours);
        return (
          <Card key={t.id} style={{ padding: 14, gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <View style={{ gap: 2, flex: 1, minWidth: 200 }}>
                <Text style={{ fontWeight: '700', color: A.ink }}>#{t.ticket_number} · {t.subject || 'Support request'}</Text>
                <Small>{t.user_name || t.contact_name || 'Unknown'} · {t.user_email || t.contact_email || 'no email'} · {t.source === 'in_app_chat' ? 'in-app' : 'contact form'}</Small>
              </View>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <Badge variant={age.level === 'danger' ? 'danger' : age.level === 'warning' ? 'warning' : 'neutral'}>{age.label}</Badge>
                {t.priority === 'urgent' ? <Badge variant="danger">URGENT</Badge> : null}
                <Badge variant="purple">{t.category}</Badge>
                <Badge variant={t.status === 'resolved' ? 'success' : t.status === 'waiting' ? 'info' : 'warning'}>{t.status.toUpperCase()}</Badge>
                <Btn label="Open" size="sm" variant="outline" onPress={() => openTicket(t.id)} />
              </View>
            </View>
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

export default function AdminInboxTab({ onJumpToUser }: { onJumpToUser?: (q: string) => void }) {
  const { canWrite, write } = useAdminCtx();
  const [section, setSection] = useState<InboxSection>('tickets');
  const [filter, setFilter] = useState<InboxFilter>('open');
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<{ total: number; rows: (ContactRow | WaitlistRow)[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const kind: InboxKind = section === 'waitlist' ? 'waitlist' : 'contact';
  const load = useCallback(async () => {
    if (section === 'tickets') return;
    setBusy(true); setErr(null);
    try {
      const r = await listInbox(kind, { search, handled: filter, limit: PAGE, offset });
      setData({ total: r.total, rows: r.rows });
    } catch (e) { setErr(describeError(e)); setData(null); }
    finally { setBusy(false); }
  }, [section, kind, search, filter, offset]);
  useEffect(() => { load(); }, [load]);

  const toggle = async (id: string, handled: boolean) => {
    setErr(null); setNote(null);
    try { await write(() => setInboxHandled(kind, id, handled)); await load(); }
    catch (e) { setErr(describeError(e)); }
  };

  const bulkHandlePage = async () => {
    if (!data || section !== 'waitlist') return;
    const ids = (data.rows as WaitlistRow[]).filter((w) => !w.handled_at).map((w) => w.id);
    if (ids.length === 0) { setNote('No unhandled waitlist entries on this page.'); return; }
    setErr(null); setNote(null);
    try {
      const res = await write(() => bulkHandleWaitlist(ids, true));
      setNote(`Marked ${res.updated} waitlist entries handled.`);
      await load();
    } catch (e) { setErr(describeError(e)); }
  };

  const exportCsv = async () => {
    setErr(null); setNote(null);
    try {
      const csv = await exportInboxCsv(kind, { search, handled: filter });
      if (Platform.OS === 'web') {
        const ok = downloadTextFile(csvFileName(kind), csv, 'text/csv;charset=utf-8');
        setNote(ok ? 'CSV downloaded (also logged in the audit log).' : 'Could not start the download.');
      }
    } catch (e) { setErr(describeError(e)); }
  };

  const visibleRows = section === 'contact' && subjectFilter !== 'All'
    ? (data?.rows as ContactRow[] | undefined)?.filter((c) => c.subject === subjectFilter) ?? []
    : data?.rows ?? [];

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Btn label="Tickets" variant={section === 'tickets' ? 'primary' : 'outline'} onPress={() => setSection('tickets')} />
        <Btn label="Contact messages" variant={section === 'contact' ? 'primary' : 'outline'} onPress={() => { setOffset(0); setSection('contact'); }} />
        <Btn label="Beta waitlist" variant={section === 'waitlist' ? 'primary' : 'outline'} onPress={() => { setOffset(0); setSection('waitlist'); }} />
      </View>

      {section === 'tickets' ? <TicketsSection onJumpToUser={onJumpToUser} /> : (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {(['open', 'handled', 'all'] as InboxFilter[]).map((f) => (
              <Btn key={f} label={f === 'open' ? 'Not handled' : f === 'handled' ? 'Handled' : 'All'} size="sm" variant={filter === f ? 'primary' : 'outline'} onPress={() => { setOffset(0); setFilter(f); }} />
            ))}
            <View style={{ flex: 1 }} />
            {section === 'waitlist' && canWrite ? <Btn label="Mark page handled" size="sm" variant="outline" onPress={bulkHandlePage} /> : null}
            <Btn label="Export CSV" size="sm" variant="outline" onPress={exportCsv} />
          </View>
          {section === 'contact' ? (
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {SUBJECTS.map((s) => (
                <Btn key={s} label={s} size="sm" variant={subjectFilter === s ? 'primary' : 'ghost'} onPress={() => setSubjectFilter(s)} />
              ))}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={kind === 'contact' ? 'Search name, email, subject or message' : 'Search email or source'}
              placeholderTextColor={A.ink4}
              onSubmitEditing={() => { setOffset(0); setSearch(draft); }}
              style={{ flex: 1, minWidth: 220, borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14, color: A.ink, backgroundColor: A.bg }}
            />
            <Btn label="Search" variant="outline" onPress={() => { setOffset(0); setSearch(draft); }} />
          </View>
          {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
          {note ? <Small>{note}</Small> : null}
          <Small>{busy ? 'Loading…' : data ? `${data.total} total` : ''}</Small>
          {data && visibleRows.length === 0 && !busy ? <Card><Sub>Nothing here.</Sub></Card> : null}
          {visibleRows.map((row) => {
            const handled = !!row.handled_at;
            return (
              <Card key={row.id} style={{ padding: 16, gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <View style={{ gap: 2, flex: 1, minWidth: 200 }}>
                    {kind === 'contact' ? (
                      <>
                        <Text style={{ fontWeight: '700', color: A.ink }}>{(row as ContactRow).subject} — {(row as ContactRow).name}</Text>
                        <Small>{(row as ContactRow).email}</Small>
                      </>
                    ) : (
                      <>
                        <Text style={{ fontWeight: '700', color: A.ink }}>{(row as WaitlistRow).email}</Text>
                        <Small>source: {(row as WaitlistRow).source || 'direct'}</Small>
                      </>
                    )}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Small>{fmt(row.created_at)}</Small>
                    <Badge variant={handled ? 'success' : 'warning'}>{handled ? 'HANDLED' : 'OPEN'}</Badge>
                  </View>
                </View>
                {kind === 'contact' ? <Text style={{ color: A.ink2, fontSize: 14 }} selectable>{(row as ContactRow).message}</Text> : null}
                {canWrite ? (
                  <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                    <Btn label={handled ? 'Mark unhandled' : 'Mark handled'} size="sm" variant="outline" onPress={() => toggle(row.id, !handled)} />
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
      )}
    </View>
  );
}
