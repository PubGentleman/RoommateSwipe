// group-invites-1215 (native): "Add {name} to my group" / "Create a new group with {name}" / "Suggest {name} to {group}" in a 1:1 chat,
// the group picker, and the invite card (Join / Decline / status). Same services and rules as web (screens/web/_groupInvite.tsx).
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Modal, ActivityIndicator, Alert } from 'react-native';
import { useTheme } from '../hooks/useTheme';
import {
  getGroupActions, inviteToGroup, suggestMember, respondToGroupInvite, cancelGroupInvite, getGroupCard, getGroupFit, type GroupCard,
} from '../services/groupInviteService';
import type { GroupFit } from '../utils/groupFit';
import {
  canResendInvite, supersededInviteLabel, dealbreakerNote, formatBudgetRange, formatMoveInDisplay, friendlyInviteError, inviteStatusLabel,
  type InviteStatus, type MyGroupRow,
} from '../utils/groupInvite';

import { palette } from '../constants/tokens';
const ACCENT = palette.coral;
const first = (n: string) => (n || '').split(' ')[0] || n;
const say = (title: string, msg?: string) => Alert.alert(title, msg);

export function NativeGroupAddActions({ viewerId, otherUserId, otherName, onCreateWith, pickerOpen, onClosePicker }: {
  viewerId: string; otherUserId: string; otherName: string; onCreateWith: () => void; pickerOpen?: boolean; onClosePicker?: () => void;
}) {
  const { theme } = useTheme();
  const [state, setState] = useState<{ addable: MyGroupRow[]; suggestable: MyGroupRow[]; connected: boolean } | null>(null);
  const [localPicker, setLocalPicker] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const name = first(otherName);
  const load = useCallback(() => {
    getGroupActions(viewerId, otherUserId).then(setState).catch(() => setState({ addable: [], suggestable: [], connected: false }));
  }, [viewerId, otherUserId]);
  useEffect(() => { load(); }, [load]);

  const add = async (g: MyGroupRow) => {
    setBusy(g.id);
    try { await inviteToGroup(g.id, otherUserId); say('Invite sent', `${name} can join "${g.name}" from this chat.`); setLocalPicker(false); onClosePicker?.(); load(); }
    catch (e) { say('Could not invite', friendlyInviteError(e)); } finally { setBusy(null); }
  };
  const suggest = async (g: MyGroupRow) => {
    setBusy(g.id);
    try { await suggestMember(g.id, otherUserId); say('Suggestion sent', `The admin of "${g.name}" will review it.`); }
    catch (e) { say('Could not suggest', friendlyInviteError(e)); } finally { setBusy(null); }
  };

  if (!state || !state.connected) return null;
  const { addable, suggestable } = state;
  const showPicker = (pickerOpen || localPicker) && addable.length > 0;
  const onAddPress = () => { if (addable.length === 1) add(addable[0]); else setLocalPicker(true); };

  return (
    <View style={[s.wrap, { borderColor: theme.border, backgroundColor: theme.card }]}>
      <View style={s.row}>
        {addable.length ? (
          <Pressable style={[s.btn, { backgroundColor: ACCENT, borderColor: ACCENT }]} onPress={onAddPress} disabled={!!busy} accessibilityRole="button">
            <Text style={[s.btnText, { color: '#fff' }]}>{busy ? 'Sending…' : addable.length === 1 ? `Add ${name} to ${addable[0].name}` : `Add ${name} to my group`}</Text>
          </Pressable>
        ) : null}
        <Pressable style={[s.btn, { borderColor: theme.border }]} onPress={onCreateWith} accessibilityRole="button">
          <Text style={[s.btnText, { color: theme.text }]}>{`Create a new group with ${name}`}</Text>
        </Pressable>
        {suggestable.slice(0, 2).map((g) => (
          <Pressable key={g.id} style={[s.btn, { borderColor: theme.border }]} onPress={() => suggest(g)} disabled={!!busy} accessibilityRole="button">
            <Text style={[s.btnText, { color: theme.text }]}>{`Suggest ${name} to ${g.name}`}</Text>
          </Pressable>
        ))}
      </View>
      <Modal visible={showPicker} transparent animationType="fade" onRequestClose={() => { setLocalPicker(false); onClosePicker?.(); }}>
        <Pressable style={s.overlay} onPress={() => { setLocalPicker(false); onClosePicker?.(); }}>
          <View style={[s.sheet, { backgroundColor: theme.card }]}>
            <Text style={[s.sheetTitle, { color: theme.text }]}>{`Add ${name} to…`}</Text>
            <Text style={{ color: theme.textSecondary, marginBottom: 8 }}>Groups you run that have room</Text>
            {addable.map((g) => (
              <Pressable key={g.id} style={[s.pick, { borderColor: theme.border }]} onPress={() => add(g)} disabled={!!busy}>
                <Text style={{ color: theme.text, fontWeight: '600', flex: 1 }}>{g.name}</Text>
                <Text style={{ color: theme.textSecondary }}>{`${(g.members || []).filter((m) => (m.status || 'active') === 'active').length}/${g.max_members || 4}`}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

export function NativeGroupInviteCard({ message, viewerId, otherUserId, status: liveStatus, onChanged, onOpenGroup, superseded }: {
  message: { id: string; senderId: string; content?: string; text?: string; metadata?: any };
  viewerId: string; otherUserId?: string | null; status: InviteStatus | null | undefined;
  onChanged: () => void; onOpenGroup: (groupId: string) => void;
  /** bugfix-batch-1222: an older card for an invite that was sent again. */
  superseded?: boolean;
}) {
  const { theme } = useTheme();
  const md = message.metadata || {};
  const inviterId: string = md.inviterId || message.senderId;
  const isInvitee = message.senderId !== viewerId && inviterId !== viewerId;
  const isInviter = inviterId === viewerId;
  // A superseded card never offers actions; it shows its old outcome.
  const status: InviteStatus | null | undefined = superseded ? null : liveStatus;
  const [card, setCard] = useState<GroupCard | null>(null);
  const [fit, setFit] = useState<GroupFit | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    if (!md.groupId) return;
    getGroupCard(md.groupId).then((c) => {
      if (!live) return;
      setCard(c);
      if (c && isInvitee) getGroupFit(viewerId, c.members.map((m) => m.id)).then((f) => { if (live) setFit(f); }).catch(() => {});
    });
    return () => { live = false; };
  }, [md.groupId, viewerId, isInvitee, status]);
  const run = async (fn: () => Promise<any>, after?: () => void) => {
    setBusy(true);
    try { await fn(); after?.(); } catch (e) { say('Group invite', friendlyInviteError(e)); } finally { setBusy(false); onChanged(); }
  };
  const budget = card ? formatBudgetRange(card.budget_min, card.budget_max) : null;
  const move = card ? formatMoveInDisplay(card.move_in_date) : null;
  const note = fit ? dealbreakerNote(fit.dealbreakers) : null;
  return (
    <View style={[s.card, { borderColor: theme.border, backgroundColor: theme.card, alignSelf: message.senderId === viewerId ? 'flex-end' : 'flex-start' }]}>
      <Text style={s.kicker}>GROUP INVITE</Text>
      <Text style={[s.title, { color: theme.text }]}>{md.groupName || card?.name || 'Roommate group'}</Text>
      <Text style={{ color: theme.textSecondary, marginBottom: 4 }}>
        {isInviter ? `You invited them to join "${md.groupName || card?.name || 'this group'}"` : (message.content || message.text)}
      </Text>
      {card ? (
        <>
          <Text style={[s.small, { color: theme.textSecondary }]}>
            {[`${card.member_count}/${card.max_members} members`, budget ? `Budget ${budget}` : null, move ? `Move-in ${move}` : null].filter(Boolean).join(' · ')}
          </Text>
          <Text style={[s.small, { color: theme.textSecondary }]} numberOfLines={2}>{card.members.map((m) => m.name).join(', ')}</Text>
        </>
      ) : <ActivityIndicator color={ACCENT} />}
      {fit && fit.overall != null ? <Text style={s.score}>{`${fit.overall}% overall match`}</Text> : null}
      {note ? <Text style={s.warn}>{note}</Text> : null}
      <View style={[s.row, { marginTop: 8 }]}>
        {status === 'pending' && isInvitee ? (
          <>
            <Pressable style={[s.btn, { backgroundColor: ACCENT, borderColor: ACCENT }]} disabled={busy}
              onPress={() => run(() => respondToGroupInvite(md.inviteId, true), () => onOpenGroup(md.groupId))}>
              <Text style={[s.btnText, { color: '#fff' }]}>{busy ? 'Joining…' : 'Join'}</Text>
            </Pressable>
            <Pressable style={[s.btn, { borderColor: theme.border }]} disabled={busy} onPress={() => run(() => respondToGroupInvite(md.inviteId, false))}>
              <Text style={[s.btnText, { color: theme.text }]}>Decline</Text>
            </Pressable>
          </>
        ) : null}
        {superseded ? <Text style={[s.status, { color: theme.textSecondary }]}>{supersededInviteLabel(liveStatus)}</Text> : null}
        {status ? <Text style={[s.status, { color: status === 'accepted' ? '#16A34A' : theme.textSecondary }]}>{inviteStatusLabel(status)}</Text> : null}
        {status === 'pending' && isInviter ? (
          <Pressable style={s.ghost} disabled={busy} onPress={() => run(() => cancelGroupInvite(md.inviteId))}><Text style={{ color: theme.textSecondary, fontWeight: '700' }}>Cancel invite</Text></Pressable>
        ) : null}
        {canResendInvite(status) && isInviter && otherUserId ? (
          <Pressable style={s.ghost} disabled={busy} onPress={() => run(() => inviteToGroup(md.groupId, otherUserId))}><Text style={{ color: ACCENT, fontWeight: '700' }}>Send again</Text></Pressable>
        ) : null}
        {status === 'accepted' ? (
          <Pressable style={s.ghost} onPress={() => onOpenGroup(md.groupId)}><Text style={{ color: ACCENT, fontWeight: '700' }}>Open group chat</Text></Pressable>
        ) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginHorizontal: 12, marginTop: 8, padding: 10, borderWidth: 1, borderRadius: 14 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  btn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  btnText: { fontSize: 13, fontWeight: '700' },
  ghost: { paddingHorizontal: 8, paddingVertical: 8 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  sheet: { borderRadius: 16, padding: 16, gap: 6 },
  sheetTitle: { fontSize: 17, fontWeight: '800' },
  pick: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 12, borderWidth: 1, borderRadius: 10 },
  card: { marginHorizontal: 12, marginVertical: 6, padding: 14, borderWidth: 1, borderRadius: 16, maxWidth: 320, gap: 2 },
  kicker: { fontSize: 11, fontWeight: '800', color: ACCENT, letterSpacing: 0.6 },
  title: { fontSize: 16, fontWeight: '800' },
  small: { fontSize: 12 },
  score: { fontSize: 13, fontWeight: '800', color: '#16A34A', marginTop: 4 },
  warn: { fontSize: 12, fontWeight: '700', color: '#B45309' },
  status: { fontSize: 13, fontWeight: '700' },
});
