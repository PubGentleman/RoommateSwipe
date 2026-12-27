// group-invites-1215 (web): "Add {name} to my group" / "Create a new group with {name}" / "Suggest {name} to {group}" actions,
// the invite card shown in a 1:1 chat, and the per-member match list for a group page viewed by a non-member.
import React, { useCallback, useEffect, useState } from 'react';
import { Platform, View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R } from './_shell';
import { notify, confirmAction } from './_actions';
import {
  getGroupActions, inviteToGroup, suggestMember, respondToGroupInvite, cancelGroupInvite, getGroupCard, getGroupFit,
  listGroupInvites, listGroupSuggestions, respondToSuggestion,
  type GroupCard, type GroupInviteListRow, type SuggestionRow,
} from '../../services/groupInviteService';
import type { GroupFit } from '../../utils/groupFit';
import {
  canResendInvite, supersededInviteLabel, dealbreakerNote, formatBudgetRange, formatMoveInDisplay, friendlyInviteError, inviteStatusLabel,
  type InviteStatus, type MyGroupRow,
} from '../../utils/groupInvite';

function firstName(n: string) { return (n || '').trim(); }

function Btn({ label, onPress, testID, variant = 'outline', disabled, d3 }: { label: string; onPress: () => void; testID?: string; variant?: 'primary' | 'outline' | 'ghost'; disabled?: boolean; d3?: boolean }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[s.btn, variant === 'primary' ? s.btnPrimary : variant === 'ghost' ? s.btnGhost : s.btnOutline, d3 ? s.btnD3 : null, d3 && variant === 'primary' ? s.btnD3Primary : null, disabled && { opacity: 0.5 }]}
    >
      <Text style={[s.btnText, variant === 'primary' ? { color: '#fff' } : { color: C.ink }, d3 ? s.btnTextD3 : null]}>{label}</Text>
    </Pressable>
  );
}

/** Actions for another renter (1:1 chat header or their profile). Renders nothing for hosts / until loaded. */
export function WebGroupAddActions({ viewerId, otherUserId, otherName, testIDPrefix = 'group', appearance }: { viewerId: string; otherUserId: string; otherName: string; testIDPrefix?: string; appearance?: 'd3' }) {
  const d3 = appearance === 'd3';
  const nav = useNavigation<any>();
  const [state, setState] = useState<{ addable: MyGroupRow[]; suggestable: MyGroupRow[]; connected: boolean } | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const name = firstName(otherName);

  const load = useCallback(() => {
    if (!viewerId || !otherUserId) return;
    getGroupActions(viewerId, otherUserId).then(setState).catch(() => setState({ addable: [], suggestable: [], connected: false }));
  }, [viewerId, otherUserId]);
  useEffect(() => { load(); }, [load]);

  const add = async (g: MyGroupRow) => {
    setBusy(g.id);
    try {
      await inviteToGroup(g.id, otherUserId);
      notify(`Invite sent. ${name} can join "${g.name}" from your chat.`);
      setPicking(false);
      load();
    } catch (e) { notify(friendlyInviteError(e)); } finally { setBusy(null); }
  };
  const suggest = async (g: MyGroupRow) => {
    setBusy(g.id);
    try {
      await suggestMember(g.id, otherUserId);
      notify(`Suggested ${name} to the admin of "${g.name}".`);
    } catch (e) { notify(friendlyInviteError(e)); } finally { setBusy(null); }
  };
  const createWith = () => {
    try { nav.navigate('WebNewGroup' as any, { matchedUserId: otherUserId, matchedUserName: otherName }); } catch { /* no-op */ }
  };

  if (!state) return null;
  // Errol (Dec 15): only renters you've matched or chatted with can be added (the server enforces it too).
  if (!state.connected) return null;
  const { addable, suggestable } = state;
  return (
    <View style={{ gap: 6 }} testID={`${testIDPrefix}-actions`}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {addable.length === 1 ? (
          <Btn d3={d3} testID={`${testIDPrefix}-add-btn`} variant="primary" disabled={!!busy} label={busy ? 'Sending…' : `Add ${name} to ${addable[0].name || 'my group'}`} onPress={() => add(addable[0])} />
        ) : addable.length > 1 ? (
          <Btn d3={d3} testID={`${testIDPrefix}-add-btn`} variant="primary" label={`Add ${name} to my group`} onPress={() => setPicking((p) => !p)} />
        ) : null}
        <Btn d3={d3} testID={`${testIDPrefix}-create-with`} label={`Create a new group with ${name}`} onPress={createWith} />
        {suggestable.slice(0, 3).map((g) => (
          <Btn d3={d3} key={g.id} testID={`${testIDPrefix}-suggest-${g.id}`} disabled={!!busy} label={busy === g.id ? 'Sending…' : `Suggest ${name} to ${g.name || 'the group'}`} onPress={() => suggest(g)} />
        ))}
      </View>
      {picking && addable.length > 1 ? (
        <View style={s.picker} testID={`${testIDPrefix}-picker`}>
          <Text style={s.pickerTitle}>Pick a group (groups you run that have room)</Text>
          {addable.map((g) => (
            <Pressable key={g.id} testID={`${testIDPrefix}-pick-${g.id}`} style={s.pickRow} onPress={() => add(g)} disabled={!!busy}>
              <Text style={{ color: C.ink, fontWeight: '600' }}>{g.name}</Text>
              <Text style={{ color: C.ink3 }}>{`${(g.members || []).filter((m) => (m.status || 'active') === 'active').length}/${g.max_members || 4}`}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Group facts for invite cards: budget, move-in month, member count, names. */
export function GroupFacts({ card, fit }: { card: GroupCard | null; fit?: GroupFit | null }) {
  if (!card) return <ActivityIndicator color={C.primary} />;
  const budget = formatBudgetRange(card.budget_min, card.budget_max);
  const move = formatMoveInDisplay(card.move_in_date);
  const note = fit ? dealbreakerNote(fit.dealbreakers) : null;
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.facts} testID="invite-card-facts">
        {[`${card.member_count}/${card.max_members} members`, budget ? `Budget ${budget}${card.budget_source === 'members' ? ' (members)' : ''}` : null,
          move ? `Move-in ${move}` : null].filter(Boolean).join(' · ')}
      </Text>
      <Text style={s.facts} numberOfLines={2} testID="invite-card-members">{card.members.map((m) => m.name).join(', ')}</Text>
      {fit && fit.overall != null ? <Text style={s.score} testID="invite-card-score">{`${fit.overall}% overall match`}</Text> : null}
      {note ? <Text style={s.warn} testID="group-dealbreaker-note">{note}</Text> : null}
    </View>
  );
}

/** The invite card inside a 1:1 chat. */
export function WebGroupInviteCard({ message, viewerId, otherUserId, status: liveStatus, onChanged, superseded }: {
  message: { id: string; sender_id: string; content: string; metadata?: any };
  viewerId: string;
  /** the other person in the 1:1 chat (the invitee when the viewer is the inviter) */
  otherUserId?: string | null;
  status: InviteStatus | null | undefined;
  onChanged: () => void;
  /** bugfix-batch-1222: an older card for an invite that was sent again. */
  superseded?: boolean;
}) {
  const nav = useNavigation<any>();
  const md = message.metadata || {};
  const inviteId: string = md.inviteId;
  // A superseded card never offers actions; it shows its old outcome.
  const status: InviteStatus | null | undefined = superseded ? null : liveStatus;
  const groupId: string = md.groupId;
  const inviterId: string = md.inviterId || message.sender_id;
  const isInvitee = message.sender_id !== viewerId && inviterId !== viewerId;
  const isInviter = inviterId === viewerId;
  const [card, setCard] = useState<GroupCard | null>(null);
  const [fit, setFit] = useState<GroupFit | null>(null);
  const [busy, setBusy] = useState(false);
  const [cardRefreshTick, setCardRefreshTick] = useState(0);

  // Pass13 Bug #4: refresh live group card counts (e.g. declined cards showing "1/4" after someone else joins to "2/4")
  // when the user returns to the tab or message view.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    let last = Date.now();
    const bump = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - last < 2000) return;
      last = now;
      setCardRefreshTick((t) => t + 1);
    };
    window.addEventListener('focus', bump);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', bump);
    return () => {
      window.removeEventListener('focus', bump);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', bump);
    };
  }, []);

  useEffect(() => {
    let live = true;
    if (!groupId) return;
    getGroupCard(groupId).then((c) => {
      if (!live) return;
      setCard(c);
      if (c && isInvitee) getGroupFit(viewerId, c.members.map((m) => m.id)).then((f) => { if (live) setFit(f); }).catch(() => {});
    });
    return () => { live = false; };
  }, [groupId, viewerId, isInvitee, status, cardRefreshTick]);

  const act = async (fn: () => Promise<any>, ok?: string) => {
    setBusy(true);
    try { await fn(); if (ok) notify(ok); onChanged(); } catch (e) { notify(friendlyInviteError(e)); onChanged(); } finally { setBusy(false); }
  };
  const join = () => act(async () => {
    const r = await respondToGroupInvite(inviteId, true);
    try { nav.navigate('WebMessages' as any, { groupId: r.groupId || groupId }); } catch { /* no-op */ }
  }, `You joined "${md.groupName || 'the group'}"`);
  const decline = () => act(() => respondToGroupInvite(inviteId, false), 'Invite declined');
  const cancel = async () => { if (await confirmAction('Cancel this invite?')) act(() => cancelGroupInvite(inviteId), 'Invite cancelled'); };
  const resend = () => act(() => inviteToGroup(groupId, otherUserId || ''), 'Invite sent again');

  return (
    <View style={s.card} testID="invite-card">
      <Text style={s.cardKicker}>GROUP INVITE</Text>
      <Text style={s.cardTitle}>{md.groupName || card?.name || 'Roommate group'}</Text>
      <Text style={s.cardBody}>{!isInvitee && isInviter && /^Invited you to join\b/i.test(String(message.content || '')) ? String(message.content).replace(/^Invited you to join\b/i, 'You sent an invite to join') : message.content}</Text>
      <GroupFacts card={card} fit={isInvitee ? fit : null} />
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {status === 'pending' && isInvitee ? (
          <>
            <Btn testID="invite-card-join" variant="primary" label={busy ? 'Joining…' : 'Join'} disabled={busy} onPress={join} />
            <Btn testID="invite-card-decline" label="Decline" disabled={busy} onPress={decline} />
          </>
        ) : null}
        {superseded ? <Text testID="invite-card-status" style={[s.status, { color: C.ink3 }]}>{supersededInviteLabel(liveStatus)}</Text> : null}
        {status ? <Text testID="invite-card-status" style={[s.status, status === 'accepted' ? { color: '#16A34A' } : status === 'pending' ? { color: C.ink2 } : { color: C.ink3 }]}>{inviteStatusLabel(status)}</Text> : null}
        {status === 'pending' && isInviter ? <Btn testID="invite-card-cancel" variant="ghost" label="Cancel invite" disabled={busy} onPress={cancel} /> : null}
        {canResendInvite(status) && isInviter && otherUserId ? <Btn testID="invite-card-resend" variant="ghost" label="Send again" disabled={busy} onPress={resend} /> : null}
        {status === 'accepted' && groupId ? <Btn testID="invite-card-open" variant="ghost" label="Open group chat" onPress={() => { try { nav.navigate('WebMessages' as any, { groupId }); } catch { /* no-op */ } }} /> : null}
      </View>
    </View>
  );
}

/** Members of a group as seen by a non-member: each one's match % with the viewer, plus the overall and a dealbreaker note. */
export function WebGroupMemberFit({ viewerId, memberIds, names }: { viewerId: string; memberIds: string[]; names: Record<string, string> }) {
  const [fit, setFit] = useState<GroupFit | null>(null);
  useEffect(() => { if (viewerId && memberIds.length) getGroupFit(viewerId, memberIds).then(setFit).catch(() => setFit(null)); }, [viewerId, memberIds.join(',')]);
  if (!fit) return null;
  const note = dealbreakerNote(fit.dealbreakers);
  return (
    <View style={s.fitBox} testID="group-member-fit">
      {fit.overall != null ? <Text style={s.score} testID="group-fit-overall">{`${fit.overall}% overall match with you`}</Text> : null}
      {note ? <Text style={s.warn} testID="group-dealbreaker-note">{note}</Text> : null}
      {fit.members.map((m) => (
        <View key={m.id} style={s.fitRow} testID={`group-member-score-${m.id}`}>
          <Text style={{ color: C.ink, flex: 1 }}>{names[m.id] || 'Member'}</Text>
          <Text style={{ color: m.dealbreaker ? '#B45309' : C.ink2, fontWeight: '700' }}>{`${m.score}%${m.dealbreaker ? ' · possible dealbreaker' : ''}`}</Text>
        </View>
      ))}
    </View>
  );
}

/** Group page (admin): invites with status (Cancel / Send again) and pending member suggestions (Approve / Decline). */
export function WebGroupInvitesAdmin({ groupId, activeMemberIds = [] }: { groupId: string; activeMemberIds?: string[] }) {
  const [invites, setInvites] = useState<GroupInviteListRow[]>([]);
  const [sugs, setSugs] = useState<SuggestionRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(() => {
    listGroupInvites(groupId).then(setInvites).catch(() => setInvites([]));
    listGroupSuggestions(groupId).then((r) => setSugs(r.filter((x) => x.status === 'pending'))).catch(() => setSugs([]));
  }, [groupId]);
  useEffect(() => { load(); }, [load]);
  const memberSet = new Set(activeMemberIds.filter(Boolean));
  const visibleInvites = invites.filter((iv) => !memberSet.has(iv.invitee_id));
  const run = async (id: string, fn: () => Promise<any>, ok: string) => {
    setBusy(id);
    try { await fn(); notify(ok); } catch (e) { notify(friendlyInviteError(e)); } finally { setBusy(null); load(); }
  };
  if (!visibleInvites.length && !sugs.length) return null;
  return (
    <View style={{ marginTop: 12, gap: 6 }} testID="group-invites-admin">
      {sugs.length ? <Text style={s.adminLabel}>{`SUGGESTED BY MEMBERS (${sugs.length})`}</Text> : null}
      {sugs.map((sg) => (
        <View key={sg.id} style={s.adminRow} testID={`group-suggestion-${sg.id}`}>
          <Text style={{ flex: 1, color: C.ink }}>{`${sg.invitee_name} · suggested by ${sg.suggester_name}`}</Text>
          <Btn testID="group-suggestion-approve" variant="primary" label="Approve" disabled={busy === sg.id} onPress={() => run(sg.id, () => respondToSuggestion(sg.id, true), `Invite sent to ${sg.invitee_name}`)} />
          <Btn testID="group-suggestion-decline" label="Decline" disabled={busy === sg.id} onPress={() => run(sg.id, () => respondToSuggestion(sg.id, false), 'Suggestion declined')} />
        </View>
      ))}
      {visibleInvites.length ? <Text style={s.adminLabel}>{`INVITES (${visibleInvites.length})`}</Text> : null}
      {visibleInvites.map((iv) => (
        <View key={iv.id} style={s.adminRow} testID={`group-invite-row-${iv.invitee_id}`}>
          <Text style={{ flex: 1, color: C.ink }}>{iv.invitee_name}</Text>
          <Text testID="group-invite-status" style={{ color: iv.status === 'accepted' ? '#16A34A' : C.ink3, fontWeight: '700' }}>{inviteStatusLabel(iv.status)}</Text>
          {iv.status === 'pending' ? (
            <Btn testID="group-invite-cancel" variant="ghost" label="Cancel" disabled={busy === iv.id}
              onPress={async () => { if (await confirmAction(`Cancel the invite to ${iv.invitee_name}?`)) run(iv.id, () => cancelGroupInvite(iv.id), 'Invite cancelled'); }} />
          ) : canResendInvite(iv.status) ? (
            <Btn testID="group-invite-resend" variant="ghost" label="Send again" disabled={busy === iv.id}
              onPress={() => run(iv.id, () => inviteToGroup(groupId, iv.invitee_id), `Invite sent to ${iv.invitee_name}`)} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  adminLabel: { fontSize: 11, fontWeight: '800', color: C.ink3, letterSpacing: 0.6, marginTop: 6 },
  adminRow: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderWidth: 1, borderColor: C.line, borderRadius: R.md, backgroundColor: C.bg },
  btn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: R.full, borderWidth: 1 },
  btnPrimary: { backgroundColor: C.primary, borderColor: C.primary },
  btnOutline: { backgroundColor: C.bg, borderColor: C.line },
  // Roommate Detail D3 (Dec 27 2026): full-width 44px outline rows, #111111 ink (opt-in via appearance="d3").
  btnD3: { alignSelf: 'stretch', minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingVertical: 10, backgroundColor: '#FFFFFF', borderColor: '#E4E6EB' },
  btnD3Primary: { backgroundColor: '#FFFFFF', borderColor: '#E4E6EB' },
  btnTextD3: { fontSize: 14, color: '#111111' },
  btnGhost: { backgroundColor: 'transparent', borderColor: 'transparent' },
  btnText: { fontSize: 13, fontWeight: '700' },
  picker: { borderWidth: 1, borderColor: C.line, borderRadius: R.md, backgroundColor: C.bg, padding: 8, gap: 4, maxWidth: 360 },
  pickerTitle: { fontSize: 12, color: C.ink3, marginBottom: 4 },
  pickRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, paddingHorizontal: 8, borderRadius: R.sm, backgroundColor: C.bg2 },
  card: { borderWidth: 1, borderColor: C.line, borderRadius: R.lg, backgroundColor: C.bg, padding: 14, maxWidth: 380, marginVertical: 6, gap: 4 },
  cardKicker: { fontSize: 11, fontWeight: '800', color: C.primary, letterSpacing: 0.6 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: C.ink },
  cardBody: { fontSize: 13, color: C.ink2, marginBottom: 4 },
  facts: { fontSize: 12, color: C.ink3 },
  score: { fontSize: 13, fontWeight: '800', color: '#16A34A' },
  warn: { fontSize: 12, fontWeight: '700', color: '#B45309' },
  status: { fontSize: 13, fontWeight: '700' },
  fitBox: { borderWidth: 1, borderColor: C.line, borderRadius: R.md, padding: 12, gap: 6, backgroundColor: C.bg },
  fitRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
