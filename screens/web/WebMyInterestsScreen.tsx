import { HostRenterGender } from '../../components/HostRenterGender';
import { WAVE2_D3 } from '../../theme/wave2D3';
import React from 'react';
import { RenterInvitesPanel } from '../../components/RenterInvitesPanel';
import { View, Text, ScrollView, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { C, R, Card, Badge, Button, Avatar, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import {
  getReceivedInterestCards,
  getSentInterestCards,
  acceptInterestCard,
  rejectInterestCard,
} from '../../services/discoverService';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { fetchMyRoomLabelsByListing } from '../../services/listingRoomsService';

type Tab = 'received' | 'sent';

type Card = {
  id: string;
  name: string;
  initials: string;
  occ: string;
  match: number;
  when: string;
  note?: string;
  status?: string;
  senderId?: string;
};

function initialsOf(name: string): string {
  return safeInitials(name);
}

function timeAgo(iso?: string): string {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.round(ms / 60000);
  if (m < 60) return `${Math.max(1, m)}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'Yesterday' : `${d}d ago`;
}

export default function WebMyInterestsScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [tab, setTab] = React.useState<Tab>('received');
  const [received, setReceived] = React.useState<Card[]>([]);
  const [sent, setSent] = React.useState<Card[]>([]);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const [r, s, matchRes] = await Promise.all([
        getReceivedInterestCards(user.id),
        getSentInterestCards(user.id),
        supabase.from('matches').select('id, user_id_1, user_id_2, compatibility_score').or(`user_id_1.eq.${user.id},user_id_2.eq.${user.id}`).eq('status', 'matched'),
      ]);
      const matchedIds = new Set<string>();
      const matchScoreByUser = new Map<string, number>();
      const matchIdByUser = new Map<string, string>();
      for (const m of (matchRes?.data || [])) {
        const otherId = m.user_id_1 === user.id ? m.user_id_2 : m.user_id_2 === user.id ? m.user_id_1 : null;
        if (!otherId) continue;
        const oid = String(otherId);
        matchedIds.add(oid);
        if (typeof m.compatibility_score === 'number' && Number.isFinite(m.compatibility_score)) {
          matchScoreByUser.set(oid, Math.round(m.compatibility_score));
        }
        if (m.id) matchIdByUser.set(oid, String(m.id));
      }
      setReceived(
        (r || []).map((c: any): Card & { matchId?: string } => {
          const name = displayNameOf(c.sender, 'Someone');
          const oid = c.sender_id ? String(c.sender_id) : '';
          const isMatched = !!(oid && matchedIds.has(oid));
          // Pass13 Bug #6: prefer the canonical matches.compatibility_score when matched so scores match /WebChat.
          const score = isMatched && matchScoreByUser.has(oid)
            ? matchScoreByUser.get(oid)!
            : Math.round(c.compatibility_score || 0);
          return {
            id: c.id,
            name,
            initials: initialsOf(name),
            occ: c.sender?.occupation || c.listing_title || (c.listing_id ? 'Listing inquiry' : 'Roommate Match'),
            match: score,
            when: timeAgo(c.created_at),
            note: c.personal_note || '',
            // Pass13 Bug #7: keep matched received cards visible (e.g. host-accepted listing inquiries) with Matched status.
            status: isMatched ? 'matched' : (c.status || 'pending'),
            senderId: c.sender_id,
            matchId: isMatched ? matchIdByUser.get(oid) : undefined,
          };
        }),
      );
      const sentListingIds = (s || []).map((c: any) => c.listing_id).filter(Boolean);
      const roomLabelsByListing = sentListingIds.length
        ? await fetchMyRoomLabelsByListing(user.id, sentListingIds).catch(() => ({} as Record<string, string>))
        : ({} as Record<string, string>);
      setSent(
        (s || []).map((c: any): Card => {
          const name = displayNameOf(c.recipient, 'Someone');
          const roomLabel = c.listing_id ? roomLabelsByListing[c.listing_id] : null;
          const listingLine = c.listing_title
            ? (roomLabel ? `${c.listing_title} · ${roomLabel}` : c.listing_title)
            : roomLabel;
          const oid = c.recipient_id ? String(c.recipient_id) : '';
          const isMatched = !!(oid && matchedIds.has(oid));
          // Pass13 Bug #6: prefer the canonical matches.compatibility_score when matched so scores match /WebChat.
          const score = isMatched && matchScoreByUser.has(oid)
            ? matchScoreByUser.get(oid)!
            : Math.round(c.compatibility_score || 0);
          return {
            id: c.id,
            name,
            initials: initialsOf(name),
            occ: listingLine || c.recipient?.occupation || 'Roommate Match',
            match: score,
            when: timeAgo(c.created_at),
            // qa12: a mutual match (matches row) means the sent interest was answered, even if the card is still 'pending'.
            status: c.recipient_id && matchedIds.has(String(c.recipient_id)) && (c.status || 'pending') === 'pending'
              ? 'matched'
              : (c.status || 'pending'),
            senderId: c.recipient_id,
          };
        }),
      );
    } catch (err) {
      console.warn('[WebMyInterests] load failed', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(React.useCallback(() => { load(); }, [load]));

  const onAccept = async (card: Card) => {
    if (!user || !card.senderId) return;
    try {
      await acceptInterestCard(user.id, card.id, card.senderId);
      notify("It's a match!");
      setReceived((prev) => prev.filter((c) => c.id !== card.id));
    } catch (e: any) {
      notify(e?.message || 'Failed to accept');
    }
  };

  const onPass = async (card: Card) => {
    if (!user) return;
    try {
      await rejectInterestCard(user.id, card.id);
      notify('Passed');
      setReceived((prev) => prev.filter((c) => c.id !== card.id));
    } catch (e: any) {
      notify(e?.message || 'Failed to pass');
    }
  };

  const list = tab === 'received' ? received : sent;

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 32, maxWidth: 980, alignSelf: 'center', width: '100%' }}>
        <H2>My Interests</H2>
        <Sub style={{ marginTop: 6, marginBottom: 20 }}>People who liked you and people you liked</Sub>

        <RenterInvitesPanel />
        <View style={s.tabs}>
          {(['received', 'sent'] as Tab[]).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} style={[s.tab, tab === t && s.tabActive]}>
              <Text style={[s.tabText, tab === t && s.tabTextActive]}>
                {t === 'received' ? `Received · ${received.length}` : `Sent · ${sent.length}`}
              </Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <View style={{ padding: 40, alignItems: 'center' }}>
            <ActivityIndicator color={C.primary} />
          </View>
        ) : list.length === 0 ? (
          <Card>
            <View style={{ alignItems: 'center', paddingVertical: 32 }}>
              <Text style={{ fontWeight: '700', color: C.ink }}>
                {tab === 'received' ? 'No interest cards yet' : 'You haven\'t sent any yet'}
              </Text>
              <Sub style={{ marginTop: 4 }}>
                {tab === 'received' ? 'When someone likes you, they\'ll show up here' : 'Discover roommates and send a like to start'}
              </Sub>
            </View>
          </Card>
        ) : (
          <View style={s.grid}>
            {list.map((p) => (
              <Card key={p.id} style={{ width: 'calc(50% - 8px)' as any }}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Avatar initials={p.initials} size={56} gradient={['#FFE9E6', '#FFE9E6']} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ fontWeight: '800', color: C.ink, fontSize: 15 }}>{p.name}</Text>
                      {p.match > 0 ? <Badge variant="primary">{p.match}% match</Badge> : null}
                    </View>
                    <HostRenterGender renterId={p.senderId} />
                    <Sub style={{ marginTop: 2 }}>{p.occ}</Sub>
                    <Sub style={{ fontSize: 14, marginTop: 2 }}>{p.when}</Sub>
                  </View>
                </View>

                {p.note ? (
                  <View style={s.noteBox}>
                    <Sub style={{ fontStyle: 'italic', color: C.ink2 }}>"{p.note}"</Sub>
                  </View>
                ) : null}

                {tab === 'received' ? (
                  p.status === 'accepted' || p.status === 'matched' ? (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
                      <Badge variant="success">Matched</Badge>
                      <Button label="Open chat" size="sm" variant="outline" onPress={() => { try { navigation.navigate('WebMessages' as any, (p as any).matchId ? { matchId: (p as any).matchId } : undefined); } catch { /* no-op */ } }} />
                    </View>
                  ) : p.status === 'rejected' || p.status === 'passed' ? (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
                      <Badge variant="neutral">Passed</Badge>
                    </View>
                  ) : (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
                      <Button label="Pass" variant="outline" size="sm" onPress={() => onPass(p)} />
                      <Button label="Match back" size="sm" onPress={() => onAccept(p)} />
                    </View>
                  )
                ) : (
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
                    {p.status === 'accepted' || p.status === 'matched' ? (
                      <Badge variant="success">Matched</Badge>
                    ) : p.status === 'rejected' || p.status === 'passed' ? (
                      <Badge variant="neutral">Passed</Badge>
                    ) : (
                      <Badge variant="warning">Awaiting reply</Badge>
                    )}
                    <Button label="View profile" size="sm" variant="outline" onPress={() => { try { p.senderId ? navigation.navigate('WebRoommateDetail' as any, { userId: p.senderId }) : navigation.navigate('WebRoommates' as any); } catch { /* no-op */ } }} />
                  </View>
                )}
              </Card>
            ))}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.line, marginBottom: 18, gap: 24 },
  tab: { minHeight: 44, justifyContent: 'center', paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: C.primary },
  tabText: { color: C.ink3, fontWeight: '600' },
  tabTextActive: { color: '#C62F28' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  noteBox: { marginTop: 12, padding: 12, backgroundColor: C.bg2, borderRadius: R.md, borderLeftWidth: 3, borderLeftColor: C.primary },
});
