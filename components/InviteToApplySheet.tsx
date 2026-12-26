/**
 * Host "Invite to apply" (web first; plain React Native so native can reuse it).
 *  - paid host: pick one of their active listings, optional note (max 300, contact info removed), see invites left this month.
 *  - host with no plan: short upsell with a "See host plans" link (no dead button).
 *  - draft 89 not applied: "not switched on yet" message.
 *  - already invited: the button shows "Sent".
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, Modal, TextInput, StyleSheet, ActivityIndicator, ScrollView } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { getMyInviteQuota, listMyInvites, sendInvite, type InviteQuota } from '../services/inviteToApplyService';
import { fetchMyUserRow } from '../lib/publicColumns';
import {
  INVITE_NOTE_MAX, INVITE_NOT_LIVE_TEXT, INVITE_UPSELL_BODY, INVITE_UPSELL_TITLE, remainingLabel, scrubInviteNote,
} from '../utils/inviteToApply';

import { palette } from '../constants/tokens';
const C = { ink: '#0f172a', ink2: '#334155', ink3: '#64748b', line: '#e2e8f0', bg: '#ffffff', bg2: '#f8fafc', primary: palette.coral, ok: '#16a34a' };

type Sent = Set<string>; // `${renterId}:${listingId}`

export function useHostInvites() {
  const [quota, setQuota] = useState<InviteQuota | null>(null);
  const [sent, setSent] = useState<Sent>(new Set());
  const refresh = useCallback(async () => {
    try {
      const [q, list] = await Promise.all([getMyInviteQuota(), listMyInvites()]);
      if (!q.available) {
        // Draft 89 not applied yet: still tell a host with no plan about the upsell, from their own row (get_my_user).
        try {
          const { data: me } = await fetchMyUserRow();
          const plan = String((me?.host_type === 'agent' ? me?.agent_plan : me?.host_plan) ?? 'none').toLowerCase();
          const paid = ['starter', 'pro', 'business'].includes(plan);
          setQuota({ ...q, paid: me?.role === 'host' && paid });
        } catch { setQuota(q); }
        setSent(new Set());
        return;
      }
      setQuota(q);
      setSent(new Set(list.rows.filter((r) => r.direction === 'sent').map((r) => `${r.otherUserId}:${r.listingId}`)));
    } catch {
      setQuota({ available: false, paid: false, monthlyLimit: 0, used: 0, remaining: 0, listings: [] });
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  return { quota, sent, refresh, markSent: (renterId: string, listingId: string) => setSent((s) => new Set(s).add(`${renterId}:${listingId}`)) };
}

export function InviteToApplyButton({
  renterId, renterName, defaultListingId, host, compact, onSent,
}: {
  renterId: string;
  renterName?: string;
  defaultListingId?: string | null;
  host: ReturnType<typeof useHostInvites>;
  compact?: boolean;
  onSent?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const already = !!defaultListingId && host.sent.has(`${renterId}:${defaultListingId}`);
  const anySent = Array.from(host.sent).some((k) => k.startsWith(`${renterId}:`));
  const label = already || (!defaultListingId && anySent) ? 'Sent ✓' : 'Invite to apply';
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label} ${renterName || ''}`.trim()}
        testID="invite-to-apply"
        style={[st.btn, compact && st.btnSm, label.startsWith('Sent') && st.btnSent]}
      >
        <Feather name="send" size={compact ? 12 : 14} color={label.startsWith('Sent') ? C.ok : '#fff'} />
        <Text style={[st.btnText, compact && { fontSize: 12 }, label.startsWith('Sent') && { color: C.ok }]}>{label}</Text>
      </Pressable>
      <InviteToApplySheet
        visible={open}
        onClose={() => setOpen(false)}
        renterId={renterId}
        renterName={renterName}
        defaultListingId={defaultListingId}
        host={host}
        onSent={onSent}
      />
    </>
  );
}

export function InviteToApplySheet({
  visible, onClose, renterId, renterName, defaultListingId, host, onSent,
}: {
  visible: boolean;
  onClose: () => void;
  renterId: string;
  renterName?: string;
  defaultListingId?: string | null;
  host: ReturnType<typeof useHostInvites>;
  onSent?: () => void;
}) {
  const navigation = useNavigation<any>();
  const [listingId, setListingId] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const q = host.quota;
  const listings = q?.listings ?? [];

  useEffect(() => {
    if (!visible) return;
    setError(null); setDone(null); setNote('');
    const preferred = defaultListingId && listings.some((l) => l.id === defaultListingId) ? defaultListingId : listings[0]?.id ?? null;
    setListingId(preferred ?? null);
  }, [visible, defaultListingId, listings]);

  const send = async () => {
    if (!listingId) { setError('Pick one of your active listings.'); return; }
    setBusy(true); setError(null);
    try {
      const r = await sendInvite(renterId, listingId, scrubInviteNote(note));
      host.markSent(renterId, listingId);
      await host.refresh();
      setDone(remainingLabel(r.remaining, r.monthlyLimit));
      onSent?.();
    } catch (e: any) {
      setError(e?.message || 'Could not send the invite.');
    } finally {
      setBusy(false);
    }
  };

  let body: React.ReactNode;
  if (!q) {
    body = <ActivityIndicator color={C.primary} />;
  } else if (!q.paid) {
    body = (
      <View>
        <Text style={st.title}>{INVITE_UPSELL_TITLE}</Text>
        <Text style={st.body}>{INVITE_UPSELL_BODY}</Text>
        <Pressable style={[st.primary, { marginTop: 16 }]} accessibilityRole="button"
          onPress={() => { onClose(); try { navigation.navigate('WebHostPricing' as any); } catch { /* no-op */ } }}>
          <Text style={st.primaryText}>See host plans</Text>
        </Pressable>
      </View>
    );
  } else if (!q.available) {
    body = <Text style={st.body}>{INVITE_NOT_LIVE_TEXT}</Text>;
  } else if (done) {
    body = (
      <View style={{ alignItems: 'center' }}>
        <Feather name="check-circle" size={32} color={C.ok} />
        <Text style={[st.title, { marginTop: 8 }]}>Sent</Text>
        <Text style={st.body}>{renterName || 'The renter'} will get a notification. {done}.</Text>
        <Pressable style={[st.primary, { marginTop: 16 }]} onPress={onClose} accessibilityRole="button"><Text style={st.primaryText}>Done</Text></Pressable>
      </View>
    );
  } else {
    const noneLeft = q.monthlyLimit > 0 && q.remaining <= 0;
    body = (
      <View>
        <Text style={st.title}>Invite {renterName || 'this renter'} to apply</Text>
        <Text style={st.sub}>{remainingLabel(q.remaining, q.monthlyLimit)}</Text>
        <Text style={st.label}>Which listing?</Text>
        {listings.length === 0 ? (
          <Text style={st.body}>You have no active listings. Publish or unpause a listing first.</Text>
        ) : (
          <ScrollView style={{ maxHeight: 180 }}>
            {listings.map((l) => (
              <Pressable key={l.id} onPress={() => setListingId(l.id)} style={[st.listing, listingId === l.id && st.listingOn]}
                accessibilityRole="radio" accessibilityState={{ selected: listingId === l.id }}>
                <Feather name={listingId === l.id ? 'check-circle' : 'circle'} size={16} color={listingId === l.id ? C.primary : C.ink3} />
                <View style={{ flex: 1 }}>
                  <Text style={st.listingTitle} numberOfLines={1}>{l.title || 'Listing'}</Text>
                  <Text style={st.sub}>{[l.neighborhood, l.rent != null ? `$${Number(l.rent).toLocaleString('en-US')}/mo` : null].filter(Boolean).join(' · ')}</Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        )}
        <Text style={st.label}>Add a note (optional)</Text>
        <TextInput
          value={note}
          onChangeText={(t) => setNote(t.slice(0, INVITE_NOTE_MAX))}
          placeholder="Tell them why you think they'd be a good fit"
          placeholderTextColor={C.ink3}
          multiline
          maxLength={INVITE_NOTE_MAX}
          style={st.input}
          accessibilityLabel="Invite note"
        />
        <Text style={st.counter}>{INVITE_NOTE_MAX - note.length} characters left · phone numbers, emails and links are removed</Text>
        {error ? <Text style={st.error}>{error}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          <Pressable style={[st.outline, { flex: 1 }]} onPress={onClose} accessibilityRole="button"><Text style={st.outlineText}>Cancel</Text></Pressable>
          <Pressable
            style={[st.primary, { flex: 1 }, (busy || noneLeft || !listingId) && { opacity: 0.5 }]}
            disabled={busy || noneLeft || !listingId}
            onPress={send}
            accessibilityRole="button"
          >
            <Text style={st.primaryText}>{busy ? 'Sending…' : noneLeft ? 'No invites left this month' : 'Send invite'}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <Pressable style={st.backdrop} onPress={onClose}>
        <Pressable style={st.card} onPress={() => undefined}>
          {q && !q.available && q.paid ? (
            <View>
              <Text style={st.title}>Invite to apply</Text>
              {body}
              <Pressable style={[st.outline, { marginTop: 16 }]} onPress={onClose} accessibilityRole="button"><Text style={st.outlineText}>Close</Text></Pressable>
            </View>
          ) : body}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const st = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: C.ink },
  btnSm: { paddingHorizontal: 10, paddingVertical: 6 },
  btnSent: { backgroundColor: 'rgba(22,163,74,0.1)', borderWidth: 1, borderColor: 'rgba(22,163,74,0.4)' },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 460, backgroundColor: C.bg, borderRadius: 16, padding: 22 },
  title: { fontSize: 18, fontWeight: '800', color: C.ink },
  sub: { fontSize: 13, color: C.ink3, marginTop: 2 },
  body: { fontSize: 14, color: C.ink2, marginTop: 8, lineHeight: 20 },
  label: { fontSize: 13, fontWeight: '700', color: C.ink2, marginTop: 16, marginBottom: 6 },
  listing: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: C.line, marginBottom: 6 },
  listingOn: { borderColor: C.primary, backgroundColor: 'rgba(255,107,107,0.06)' },
  listingTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  input: { minHeight: 72, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10, fontSize: 14, color: C.ink, textAlignVertical: 'top' },
  counter: { fontSize: 12, color: C.ink3, marginTop: 4 },
  error: { fontSize: 13, color: '#dc2626', marginTop: 8 },
  primary: { alignItems: 'center', justifyContent: 'center', paddingVertical: 11, paddingHorizontal: 14, borderRadius: 10, backgroundColor: C.primary },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  outline: { alignItems: 'center', justifyContent: 'center', paddingVertical: 11, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: C.line },
  outlineText: { color: C.ink2, fontWeight: '700', fontSize: 14 },
});
