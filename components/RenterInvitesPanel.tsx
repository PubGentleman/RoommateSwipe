/**
 * Renter side of "Invite to apply": invites pinned at the top of Messages / My Interests with an "Invited" tag.
 * Open listing -> listing page. Accept -> match + chat. Decline -> silent (removed, host still sees "Sent"). Report host -> report sheet.
 * Renders nothing when there are no pending invites (including before draft 89 is applied).
 */
import React, { useCallback, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { ReportBlockSheet } from './ReportBlockSheet';
import { reportUser } from '../services/moderationService';
import { listMyInvites, respondToInvite, type InviteRow } from '../services/inviteToApplyService';
import { daysLeft, inviteNotificationText } from '../utils/inviteToApply';
import { useAuth } from '../contexts/AuthContext';

import { palette } from '../constants/tokens';
const C = { ink: '#0f172a', ink2: '#334155', ink3: '#64748b', line: '#e2e8f0', bg: '#ffffff', primary: palette.coral, gold: '#b8860b' };

export function RenterInvitesPanel({ compact }: { compact?: boolean }) {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [rows, setRows] = useState<InviteRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reportFor, setReportFor] = useState<InviteRow | null>(null);

  const load = useCallback(async () => {
    if (!user?.id || user?.role !== 'renter') { setRows([]); return; }
    try {
      const r = await listMyInvites();
      setRows(r.rows.filter((x) => x.direction === 'received' && x.status === 'pending'));
    } catch { setRows([]); }
  }, [user?.id, user?.role]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openListing = (inv: InviteRow) => {
    try { navigation.navigate('WebListingDetail' as any, { listingId: inv.listingId }); } catch { /* no-op */ }
  };
  const accept = async (inv: InviteRow) => {
    setBusy(inv.id); setError(null);
    try {
      const r = await respondToInvite(inv.id, true);
      setRows((cur) => cur.filter((x) => x.id !== inv.id));
      try { navigation.navigate('WebMessages' as any, r.matchId ? { matchId: r.matchId } : { participantId: inv.otherUserId }); } catch { /* no-op */ }
    } catch (e: any) { setError(e?.message || 'Could not accept the invite.'); }
    finally { setBusy(null); }
  };
  const decline = async (inv: InviteRow) => {
    setBusy(inv.id); setError(null);
    try {
      await respondToInvite(inv.id, false);
      setRows((cur) => cur.filter((x) => x.id !== inv.id));
    } catch (e: any) { setError(e?.message || 'Could not decline the invite.'); }
    finally { setBusy(null); }
  };

  if (rows.length === 0) return null;
  return (
    <View style={[s.wrap, compact && { paddingHorizontal: 12 }]} testID="renter-invites">
      {rows.map((inv) => {
        const d = daysLeft(inv.expiresAt);
        return (
          <View key={inv.id} style={s.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={s.tag}><Text style={s.tagText}>Invited</Text></View>
              <Text style={s.expiry}>{d <= 1 ? 'Expires today' : `Expires in ${d} days`}</Text>
            </View>
            <Pressable onPress={() => openListing(inv)} accessibilityRole="link">
              <Text style={s.title}>{inviteNotificationText(inv.neighborhood, inv.rent)}</Text>
              {inv.listingTitle ? <Text style={s.sub}>{inv.listingTitle} · View listing →</Text> : <Text style={s.sub}>View listing →</Text>}
            </Pressable>
            {inv.note ? <Text style={s.note}>“{inv.note}”</Text> : null}
            {error ? <Text style={s.error}>{error}</Text> : null}
            <View style={s.actions}>
              <Pressable style={[s.primary, busy === inv.id && { opacity: 0.5 }]} disabled={busy === inv.id} onPress={() => accept(inv)} accessibilityRole="button">
                <Text style={s.primaryText}>Accept</Text>
              </Pressable>
              <Pressable style={[s.outline, busy === inv.id && { opacity: 0.5 }]} disabled={busy === inv.id} onPress={() => decline(inv)} accessibilityRole="button">
                <Text style={s.outlineText}>Decline</Text>
              </Pressable>
              <Pressable style={s.link} onPress={() => setReportFor(inv)} accessibilityRole="button" accessibilityLabel="Report this host">
                <Feather name="flag" size={13} color={C.ink3} />
                <Text style={s.linkText}>Report host</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
      <ReportBlockSheet
        visible={!!reportFor}
        onClose={() => setReportFor(null)}
        userName="this host"
        type="user"
        initialStep="report"
        onReport={async (reason: string, details?: string) => {
          if (!user?.id || !reportFor) throw new Error('Sign in to report.');
          await reportUser(user.id, reportFor.otherUserId, reason, `[Reported from invite ${reportFor.id}]${details ? ' ' + details : ''}`);
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 10, marginBottom: 12 },
  card: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fde68a', borderRadius: 12, padding: 14, gap: 6 },
  tag: { backgroundColor: C.gold, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  tagText: { color: '#fff', fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  expiry: { fontSize: 12, color: C.ink3 },
  title: { fontSize: 15, fontWeight: '800', color: C.ink },
  sub: { fontSize: 13, color: C.ink2, marginTop: 2 },
  note: { fontSize: 13, color: C.ink2, fontStyle: 'italic' },
  error: { fontSize: 13, color: '#dc2626' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, flexWrap: 'wrap' },
  primary: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: C.primary },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  outline: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  outlineText: { color: C.ink2, fontWeight: '700', fontSize: 13 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingVertical: 8 },
  linkText: { color: C.ink3, fontSize: 12, fontWeight: '600' },
});
