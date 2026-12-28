import { WAVE2_D3 } from '../../theme/wave2D3';
import { firstNameOf } from '../../utils/displayName';
import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { mapMatchConversations, type MatchListItem } from '../../utils/matchesList';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Avatar, Badge, H2, Sub, WebPage } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { getConversations } from '../../services/messageService';
import { withTimeout } from './_actions';

import { palette } from '../../constants/tokens';
const PALETTE: [string, string][] = [['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6']];
function gradFor(seed: string | undefined | null) {
  let h = 0;
  const v = seed || '';
  for (let i = 0; i < v.length; i++) h = (h * 31 + v.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
type Row = MatchListItem & { when: string; grad: [string, string] };

function MatchAvatar({ photo, initials, size, grad }: { photo: string | null; initials: string; size: number; grad: [string, string] }) {
  const [failed, setFailed] = useState(false);
  if (photo && !failed) {
    return <Image source={{ uri: photo }} onError={() => setFailed(true)} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.lineLight }} accessibilityLabel={initials} />;
  }
  return <Avatar initials={initials} size={size} gradient={grad} />;
}

function timeAgo(iso?: string) {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.round(ms / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? 'Yest' : `${d}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function WebMatchesListScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [convos, setConvos] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const data = await withTimeout(getConversations(user.id), 10000, 'matches');
      // getConversations rows are { matchId, participant, lastMessage (string), lastMessageAt, unreadCount }.
      setConvos(mapMatchConversations(data as any[], user.id).map((c) => ({ ...c, when: timeAgo(c.lastAt || undefined), grad: gradFor(c.otherId || c.id) })));
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const newMatches = convos.filter((c) => !c.hasMessages).slice(0, 8);
  const conversations = convos.filter((c) => c.hasMessages);

  const goChat = (matchId: string) => { try { nav.navigate('WebChat' as any, { matchId }); } catch { /* no-op */ } };

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
        <H2>Matches</H2>
        <Sub>{loading ? 'Loading…' : `${convos.length} ${convos.length === 1 ? 'match' : 'matches'} · ${newMatches.length} awaiting first message · ${conversations.length} active ${conversations.length === 1 ? 'conversation' : 'conversations'}`}</Sub>

        {loading ? (
          <View style={{ paddingVertical: 48, alignItems: 'center' }}>
            <ActivityIndicator color={C.primary} />
          </View>
        ) : convos.length === 0 ? (
          <View style={{ paddingVertical: 48, alignItems: 'center' }}>
            <Feather name="users" size={28} color={C.ink4} />
            <Text style={{ marginTop: 12, fontSize: 15, fontWeight: '700', color: C.ink2 }}>No matches yet</Text>
            <Sub style={{ marginTop: 4, textAlign: 'center', maxWidth: 360 }}>
              Start swiping to meet potential roommates — your matches and chats appear here.
            </Sub>
            <Pressable onPress={() => { try { nav.navigate('WebRoommates' as any); } catch {} }} style={[s.cta, { marginTop: 16 }]}>
              <Feather name="search" size={14} color="#111111" />
              <Text style={s.ctaText}>Discover roommates</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {newMatches.length > 0 ? (
              <>
                <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink3, letterSpacing: 1, marginTop: 24, marginBottom: 12 }}>NEW MATCHES</Text>
                <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
                  {newMatches.map((m) => (
                    <Pressable key={m.id} style={{ alignItems: 'center', width: 70 }} onPress={() => goChat(m.id)} accessibilityRole="link" accessibilityLabel={`Open chat with ${m.name}`} testID="matches-new-item">
                      <MatchAvatar photo={m.photo} initials={m.initials} size={64} grad={m.grad} />
                      <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink, marginTop: 6 }} numberOfLines={1}>{firstNameOf(m.name, m.name)}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}

            {conversations.length > 0 ? (
              <>
                <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink3, letterSpacing: 1, marginTop: 24, marginBottom: 12 }}>CONVERSATIONS</Text>
                <View style={{ gap: 4 }}>
                  {conversations.map((c) => (
                    <Pressable key={c.id} style={s.row} onPress={() => goChat(c.id)} accessibilityRole="link" accessibilityLabel={`Open chat with ${c.name}`} testID="matches-conversation-item">
                      <MatchAvatar photo={c.photo} initials={c.initials} size={48} grad={c.grad} />
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }} numberOfLines={1}>{c.name}</Text>
                          <Text style={{ fontSize: 14, color: C.ink3 }}>{c.when}</Text>
                        </View>
                        <Text style={{ fontSize: 14, color: c.unread ? C.ink : C.ink3, marginTop: 2 }} numberOfLines={1}>{c.last || 'Start the conversation…'}</Text>
                      </View>
                      {c.unread ? <Badge variant="primary">{c.unread}</Badge> : null}
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, backgroundColor: C.bg, borderWidth: 1, borderColor: C.lineLight },
  cta: { minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: C.primary },
  ctaText: { color: '#111111', fontSize: 14, fontWeight: '700' },
});
