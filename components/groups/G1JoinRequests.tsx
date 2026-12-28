import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { Wave2D3Shadow } from '../Wave2D3Card';
import { displayNameOf } from '../../utils/displayName';
import { getMyRequests, withdrawRequest } from '../../services/groupJoinService';
import { G1, isHostView, toMember, type G1Member } from '../../utils/groupG1';
import { G1Actions, G1Avatar, G1PiPill, G1Why, G1_TAP, g1Body, g1Head } from './G1GroupCard';
import { G1MemberPreview } from './G1GroupDetail';

export function requestScore(v: unknown): number | null {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n <= 1 ? n * 100 : n);
}

export function requesterOf(r: any, viewer: any): G1Member {
  const u = r?.requester || r?.user || {};
  return toMember({ ...u, id: r?.requester_id || u.id, name: displayNameOf(u, '') || u.name || 'Renter' }, viewer);
}

export function G1RequestCard({ r, viewer, subtitle, remaining, busy, voted, progress, onDecide, onProfile }: {
  r: any; viewer: any; subtitle?: string; remaining?: string; busy?: boolean; voted?: boolean; progress?: string | null;
  onDecide: (d: 'approve' | 'decline') => void; onProfile?: (m: G1Member) => void;
}) {
  const host = isHostView('renter', viewer);
  const m = requesterOf(r, viewer);
  const [preview, setPreview] = useState<G1Member | null>(null);
  const score = requestScore(r.compatibility_score || r.match_score);
  const note = r.requester_message || r.message;
  const facts = host ? '' : [m.age != null ? String(m.age) : null, m.occupation].filter(Boolean).join(' · ');
  const open = () => { if (!host && onProfile) onProfile(m); else setPreview(m); };
  return (
    <Wave2D3Shadow style={{ marginBottom: 14 }}>
      <View style={s.card} testID={`join-request-${r.id}`}>
        <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`View ${m.name}'s profile`} style={s.head}>
          <G1Avatar m={m} size={56} radius={12} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={s.name}>{m.name}</Text>
            {facts ? <Text style={s.muted}>{facts}</Text> : null}
            {subtitle ? <Text style={s.muted}>{subtitle}</Text> : null}
            {remaining ? <Text style={s.muted}>{remaining}</Text> : null}
          </View>
          <Feather name="chevron-right" size={18} color={G1.link} />
        </Pressable>
        {score && !host ? <View style={{ alignSelf: 'flex-start' }}><G1PiPill label={`${score}% Pi Match`} /></View> : null}
        {m.bio && !host ? <Text style={s.body} numberOfLines={3}>{m.bio}</Text> : null}
        {note ? (
          <View style={s.note}>
            <Feather name="message-circle" size={16} color={G1.muted} />
            <Text style={[s.body, { flex: 1 }]}>{note}</Text>
          </View>
        ) : null}
        {!host ? <G1Why text={r.pi_take} label="Pi's take" /> : null}
        {progress ? <Text style={s.muted}>{progress}</Text> : null}
        {voted ? <Text style={[s.body, { fontWeight: '700' }]}>You've voted</Text> : (
          <G1Actions actions={[
            { key: 'decline', label: 'Decline', disabled: busy, onPress: () => onDecide('decline') },
            { key: 'approve', label: busy ? 'Saving…' : 'Approve', kind: 'primary', disabled: busy, onPress: () => onDecide('approve') },
          ]} />
        )}
      </View>
      <G1MemberPreview m={preview} host={host} onClose={() => setPreview(null)} />
    </Wave2D3Shadow>
  );
}

export function G1RequestTabs({ tab, onTab, incoming }: { tab: 'incoming' | 'outgoing'; onTab: (t: 'incoming' | 'outgoing') => void; incoming: number }) {
  return (
    <View style={s.tabs} accessibilityRole="tablist">
      {(['incoming', 'outgoing'] as const).map((t) => (
        <Pressable key={t} onPress={() => onTab(t)} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} style={[s.tab, tab === t && { backgroundColor: G1.coral }]}>
          <Text style={s.tabText}>{t === 'incoming' ? `Incoming (${incoming})` : 'Outgoing'}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function G1OutgoingRequests({ userId, onError }: { userId?: string; onError: (msg: string) => void }) {
  const [rows, setRows] = useState<any[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!userId) { setRows([]); return; }
    setRows(await getMyRequests(userId).catch(() => []));
  }, [userId]);
  useEffect(() => { load(); }, [load]);
  if (!rows) return <Text style={s.muted}>Loading your requests…</Text>;
  if (!rows.length) return <View style={s.card}><Text style={s.name}>No outgoing requests</Text><Text style={s.muted}>Groups you ask to join will show up here.</Text></View>;
  return (
    <View>
      {rows.map((r) => (
        <Wave2D3Shadow key={r.id} style={{ marginBottom: 14 }}>
          <View style={s.card} testID={`outgoing-request-${r.id}`}>
            <View style={[s.head, { flexWrap: 'wrap' }]}>
              <Text style={[s.name, { flex: 1 }]}>{r.pi_auto_group_id ? 'Pi matched group' : 'Roommate group'}</Text>
              <View style={s.status}><Text style={s.tabText}>{String(r.status || 'pending').replace(/^./, (c) => c.toUpperCase())}</Text></View>
            </View>
            {r.created_at ? <Text style={s.muted}>{`Sent ${new Date(r.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`}</Text> : null}
            {r.requester_message ? <View style={s.note}><Text style={[s.body, { flex: 1 }]}>{r.requester_message}</Text></View> : null}
            {r.status === 'pending' && userId ? (
              <G1Actions actions={[{ key: 'cancel', label: busy === r.id ? 'Cancelling…' : 'Cancel request', disabled: busy === r.id, onPress: async () => {
                setBusy(r.id);
                try { await withdrawRequest(userId, r.id); await load(); } catch (e: any) { onError(e?.message || 'Could not cancel request'); } finally { setBusy(null); }
              } }]} />
            ) : null}
          </View>
        </Wave2D3Shadow>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: G1.card, borderRadius: 16, padding: 16, gap: 12, borderWidth: 1, borderColor: G1.hairline },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}) },
  name: { ...g1Head, color: G1.ink, fontSize: 17, fontWeight: '800' },
  body: { ...g1Body, color: G1.ink, fontSize: 15, lineHeight: 21 },
  muted: { ...g1Body, color: G1.muted, fontSize: 14, lineHeight: 19 },
  note: { flexDirection: 'row', gap: 8, backgroundColor: G1.canvas, borderRadius: 12, padding: 12 },
  tabs: { flexDirection: 'row', gap: 6, backgroundColor: G1.card, borderRadius: 999, padding: 4, marginBottom: 16, borderWidth: 1, borderColor: G1.hairline },
  tab: { flex: 1, minHeight: G1_TAP, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  tabText: { ...g1Body, color: G1.ink, fontSize: 14, fontWeight: '800' },
  status: { backgroundColor: G1.amberTint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
});
