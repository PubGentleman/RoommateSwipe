import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { acceptInterestCard, rejectInterestCard } from '../../services/discoverService';
import { C, Avatar, Badge, Button, H2, Sub, Card, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';

type Inquiry = {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  listingTitle: string;
  listingId?: string;
  message: string;
  createdAt: string;
  status: 'pending' | 'accepted' | 'passed' | string;
  action?: string;
  matchPct?: number | null;
};

const GRADIENTS: [string, string][] = [
  ['#FF6B6B', '#FFA500'],
  ['#4ECDC4', '#5B7FFF'],
  ['#A855F7', '#FF6B6B'],
  ['#3ECF8E', '#4ECDC4'],
  ['#FFA500', '#FF6B6B'],
];

function timeAgo(iso: string) {
  const d = new Date(iso).getTime();
  const diff = Date.now() - d;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'R';
}

export default function WebHostInquiriesScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [tab, setTab] = useState<'unread' | 'all'>('unread');
  const [items, setItems] = useState<Inquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const reqIdRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const myReq = ++reqIdRef.current;
    setError(null);
    try {
      const { data, error: e } = await supabase
        .from('interest_cards')
        .select('id, sender_id, listing_id, listing_title, action, status, personal_note, created_at, sender:users!sender_id(id, full_name, avatar_url)')
        .eq('recipient_id', user.id)
        .not('listing_id', 'is', null)
        .in('action', ['like', 'super_interest'])
        .order('created_at', { ascending: false })
        .limit(100);
      if (e) throw e;
      if (myReq !== reqIdRef.current) return;
      const mapped: Inquiry[] = (data || []).map((row: any) => ({
        id: row.id,
        senderId: row.sender_id,
        senderName: row.sender?.full_name || 'Renter',
        senderAvatar: row.sender?.avatar_url,
        listingTitle: row.listing_title || 'Your listing',
        listingId: row.listing_id,
        message: row.personal_note || (row.action === 'super_interest' ? 'Sent super interest on your listing.' : 'Showed interest in your listing.'),
        createdAt: row.created_at,
        status: row.status || 'pending',
        action: row.action,
      }));
      setItems(mapped);
    } catch (err: any) {
      console.warn('[WebHostInquiries] load failed', err?.message || err);
      if (myReq === reqIdRef.current) setError(err?.message || 'Could not load inquiries');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`web-host-inquiries-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'interest_cards', filter: `recipient_id=eq.${user.id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id, load]);

  const onAccept = async (i: Inquiry) => {
    if (!user?.id || busyId) return;
    setBusyId(i.id);
    try {
      await acceptInterestCard(user.id, i.id, i.senderId);
      notify(`Accepted inquiry from ${i.senderName}`);
      setItems(prev => prev.map(p => p.id === i.id ? { ...p, status: 'accepted' } : p));
    } catch (err: any) {
      notify(`Could not accept: ${err?.message || 'unknown error'}`);
    } finally { setBusyId(null); }
  };

  const onDecline = async (i: Inquiry) => {
    if (!user?.id || busyId) return;
    if (!(await confirmAction(`Decline inquiry from ${i.senderName}?`))) return;
    setBusyId(i.id);
    try {
      await rejectInterestCard(user.id, i.id);
      notify('Inquiry declined');
      setItems(prev => prev.map(p => p.id === i.id ? { ...p, status: 'passed' } : p));
    } catch (err: any) {
      notify(`Could not decline: ${err?.message || 'unknown error'}`);
    } finally { setBusyId(null); }
  };

  const visible = tab === 'unread' ? items.filter(i => i.status === 'pending') : items;
  const unreadCount = items.filter(i => i.status === 'pending').length;

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 880, width: '100%', alignSelf: 'center' }}>
        <H2>Inquiries</H2>
        <Sub>Renters reaching out about your listings</Sub>

        <View style={{ flexDirection: 'row', gap: 6, marginTop: 16, alignItems: 'center' }}>
          {(['unread', 'all'] as const).map(t => (
            <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
              <Text style={[s.tabText, tab === t && s.tabTextActive]}>
                {t === 'unread' ? `Unread${unreadCount ? ` (${unreadCount})` : ''}` : `All (${items.length})`}
              </Text>
            </Pressable>
          ))}
          <View style={{ flex: 1 }} />
          <Button label="Refresh" variant="outline" size="sm" onPress={() => load()} />
        </View>

        {error ? (
          <Card style={{ marginTop: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
            <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Couldn’t load inquiries</Text>
            <Text style={{ color: '#B91C1C', marginTop: 4, fontSize: 13 }}>{error}</Text>
            <View style={{ flexDirection: 'row', marginTop: 12 }}>
              <Button label="Retry" variant="outline" size="sm" onPress={() => load()} />
            </View>
          </Card>
        ) : null}

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : visible.length === 0 ? (
          <Card style={{ marginTop: 16 }}>
            <View style={{ alignItems: 'center', paddingVertical: 24 }}>
              <Feather name="inbox" size={28} color={C.ink3} />
              <Text style={{ marginTop: 10, fontWeight: '700', color: C.ink }}>
                {tab === 'unread' ? 'No unread inquiries' : 'No inquiries yet'}
              </Text>
              <Sub>
                {tab === 'unread'
                  ? 'New listing inquiries will show up here.'
                  : 'Once renters express interest in your listings, they’ll appear here.'}
              </Sub>
            </View>
          </Card>
        ) : (
          <View style={{ marginTop: 16, gap: 10 }}>
            {visible.map((i, idx) => {
              const grad = GRADIENTS[idx % GRADIENTS.length];
              const accepted = i.status === 'accepted';
              const passed = i.status === 'passed';
              return (
                <View key={i.id} style={s.row}>
                  <Avatar initials={initialsOf(i.senderName)} size={48} gradient={grad} />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{i.senderName}</Text>
                      {i.action === 'super_interest' ? <Badge variant="warning">Super interest</Badge> : null}
                      {accepted ? <Badge variant="success">Accepted</Badge> : null}
                      {passed ? <Badge variant="neutral">Declined</Badge> : null}
                    </View>
                    <Text style={{ fontSize: 12, color: C.ink3 }}>{i.listingTitle} · {timeAgo(i.createdAt)}</Text>
                    <Text style={{ fontSize: 13, color: C.ink2, marginTop: 6 }} numberOfLines={3}>“{i.message}”</Text>
                  </View>
                  <View style={{ gap: 6, minWidth: 110 }}>
                    {!accepted && !passed ? (
                      <>
                        <Button label={busyId === i.id ? '…' : 'Accept'} size="sm" onPress={() => onAccept(i)} />
                        <Button label="Decline" variant="outline" size="sm" onPress={() => onDecline(i)} />
                      </>
                    ) : (
                      <Button label="Message" variant="outline" size="sm" onPress={() => { try { navigation.navigate('WebMessages' as any, { participantId: i.senderId }); } catch { /* no-op */ } }} />
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  tabActive: { backgroundColor: C.primaryLight },
  tabText: { fontSize: 13, fontWeight: '600', color: C.ink3 },
  tabTextActive: { color: C.primaryDark },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderRadius: 12, backgroundColor: C.bg, borderWidth: 1, borderColor: C.lineLight },
});
