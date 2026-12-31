import AnnouncementNotificationRows from '../../components/announcements/AnnouncementNotificationRows';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { supabase } from '../../lib/supabase';
import { displayNameOf } from '../../utils/displayName';
import { webNotificationText, notificationNameIds, dedupeNotifications } from '../../utils/webNotificationCopy';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, ActivityIndicator, useWindowDimensions } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Sub, H2, WebPage } from './_shell';
import { notify, withTimeout } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  subscribeToNotifications,
} from '../../services/notificationService';

const ICON_BY_TYPE: Record<string, keyof typeof Feather.glyphMap> = {
  match: 'heart',
  like: 'thumbs-up',
  message: 'message-circle',
  group_invite: 'users',
  host_invite: 'mail',
  host_invite_accepted: 'check-circle',
  group_request: 'user-plus',
  listing_price_drop: 'trending-down',
  listing: 'home',
  tour: 'calendar',
  review: 'star',
  referral: 'gift',
  system: 'bell',
  host_high_match: 'users',
  interest_received: 'heart',
  super_interest: 'star',
  group_accepted: 'user-check',
  group_removed: 'user-minus',
  group_suggestion: 'users',
  group_suggestion_approved: 'check-circle',
  profile_incomplete: 'user',
};

const ROUTE_BY_TYPE: Record<string, string> = {
  match: 'WebMatchesList',
  like: 'WebMatchesList',
  message: 'WebMessages',
  group_invite: 'WebGroups',
  group_request: 'WebGroups',
  listing_price_drop: 'WebSavedListings',
  listing: 'WebExplore',
  tour: 'WebMessages',
  host_invite: 'WebMessages',
  host_invite_accepted: 'WebMessages',
  host_high_match: 'WebHostBrowseRenters',
  interest_received: 'WebWhoLikedMe',
  super_interest: 'WebWhoLikedMe',
  group_accepted: 'WebGroups',
  group_removed: 'WebGroups',
  group_suggestion: 'WebGroups',
  group_suggestion_approved: 'WebGroups',
  profile_incomplete: 'WebProfileQuestionnaire',
};

function timeAgo(iso?: string | null): string {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  if (isNaN(ms)) return '';
  const s = Math.floor(ms / 1000);
  if (s < 60) return 'now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d`;
  return new Date(iso).toLocaleDateString();
}

/** Relative ("3h ago") for recent items; an absolute date ("12/14/2026") for older ones, never "12/14/2026 ago". */
function notificationWhen(iso?: string | null, now: number = Date.now()): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (isNaN(t)) return '';
  if (now - t >= 7 * 86_400_000) return new Date(t).toLocaleDateString('en-US');
  const rel = timeAgo(iso);
  return rel === 'now' ? 'just now' : `${rel} ago`;
}

export default function WebNotificationsScreen() {
  const { width: winW } = useWindowDimensions();
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    const ids = notificationNameIds(items).filter((id) => !(id in names));
    if (!ids.length) return;
    let live = true;
    (async () => {
      try {
        const { data } = await supabase.from('users').select('id, display_name').in('id', ids);
        if (!live) return;
        const next: Record<string, string> = {};
        for (const id of ids) next[id] = '';
        for (const r of (data || []) as any[]) next[String(r.id)] = displayNameOf(r, '');
        setNames((cur) => ({ ...cur, ...next }));
      } catch { /* generic copy stays */ }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const rows = await withTimeout(getNotifications(user.id, 100), 10000, 'notifications');
      setItems(dedupeNotifications(rows || []));
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeToNotifications(user.id, (n) => {
      setItems((cur) => dedupeNotifications([n, ...cur]));
    });
    return () => {
      if (typeof unsub === 'function') unsub();
      else try { (unsub as any)?.unsubscribe?.(); } catch { /* no-op */ }
    };
  }, [user?.id]);

  const unreadCount = items.filter((n) => !n.is_read && !n.read).length;

  const onMarkAll = async () => {
    if (!user) return;
    setItems((cur) => cur.map((n) => ({ ...n, is_read: true, read: true })));
    try { await markAllNotificationsRead(user.id); } catch { /* swallow */ }
  };

  const onTap = async (n: any) => {
    if (!user) { notify('Please log in'); return; }
    if (!n.is_read && !n.read) {
      setItems((cur) => cur.map((x) => (x.id === n.id ? { ...x, is_read: true, read: true } : x)));
      try { await markNotificationRead(n.id); } catch { /* swallow */ }
    }
    const type = String(n.type || '');
    const route = ROUTE_BY_TYPE[type];
    if (!route) return;
    const d = (n.data || n.metadata || {}) as Record<string, any>;
    let params: Record<string, any> | undefined;
    if ((type === 'match' || type === 'interest_accepted') && (d.matchId || d.match_id)) {
      navigation.navigate('WebChat' as any, { matchId: d.matchId || d.match_id });
      return;
    }
    if (route === 'WebMessages') {
      if (d.matchId || d.match_id) params = { matchId: d.matchId || d.match_id };
      else if (d.groupId) params = { groupId: d.groupId };
      else if (d.senderId || d.fromUserId || d.participantId) params = { participantId: d.senderId || d.fromUserId || d.participantId };
    } else if (route === 'WebGroups' && d.groupId) {
      navigation.navigate('WebRenterGroupDetail' as any, { groupId: d.groupId });
      return;
    } else if (route === 'WebExplore' && d.listingId) {
      navigation.navigate('WebListingDetail' as any, { listingId: d.listingId });
      return;
    } else if (route === 'WebHostBrowseRenters' && d.listingId) {
      params = { listingId: d.listingId };
    } else if (route === 'WebSavedListings' && d.listingId) {
      navigation.navigate('WebListingDetail' as any, { listingId: d.listingId });
      return;
    }
    navigation.navigate(route as any, params as any);
  };

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: winW < 768 ? 16 : 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View>
            <H2>Notifications</H2>
            <Sub>{unreadCount > 0 ? `${unreadCount} unread` : 'You’re all caught up'}</Sub>
          </View>
          {unreadCount > 0 ? (
            <Pressable onPress={onMarkAll} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}><Text style={{ fontSize: 14, fontWeight: '600', color: '#C62F28' }}>Mark all read</Text></Pressable>
          ) : null}
        </View>

        <AnnouncementNotificationRows />
        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : items.length === 0 ? (
          <View style={{ marginTop: 36, padding: 32, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', borderRadius: 16, backgroundColor: '#FFFFFF' }}>
            <Feather name="bell-off" size={28} color={C.ink3} />
            <Text style={{ marginTop: 12, fontWeight: '700', color: C.ink }}>Nothing new</Text>
            <Sub style={{ marginTop: 4, textAlign: 'center' }}>Matches, messages, and group activity will show up here.</Sub>
          </View>
        ) : (
          <View style={{ marginTop: 20, gap: 10 }}>
            {items.map((n) => {
              const unread = !n.is_read && !n.read;
              const icon = ICON_BY_TYPE[String(n.type || '')] || 'bell';
              const text = webNotificationText(n, names);
              return (
                <Pressable key={n.id} onPress={() => onTap(n)} style={[s.item, unread && { borderLeftWidth: 4, borderLeftColor: '#FF5A4A' }]}>
                  <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: unread ? '#FFE9E6' : '#F2F3F5', alignItems: 'center', justifyContent: 'center' }}>
                    <Feather name={icon} size={18} color={unread ? '#C62F28' : '#4B5563'} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, color: C.ink, fontWeight: unread ? '700' : '500' }}>{text}</Text>
                    <Text style={{ fontSize: 14, color: C.ink3, marginTop: 2 }}>{notificationWhen(n.created_at)}</Text>
                  </View>
                  {unread ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.primary }} /> : null}
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 64, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)' },
});
