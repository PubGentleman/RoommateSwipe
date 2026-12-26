import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { safeInitials } from '../../utils/displayName';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Avatar, H2, Sub, WebPage } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { getFeedEvents, markFeedRead, resolveActivityAction, FeedEvent } from '../../services/activityFeedService';

import { palette } from '../../constants/tokens';
type Tab = 'all' | 'matches' | 'groups' | 'listings';

const TYPE_META: Record<string, { icon: keyof typeof Feather.glyphMap; grad: [string, string] }> = {
  new_match: { icon: 'heart', grad: [palette.coral, '#FFA500'] },
  super_interest_received: { icon: 'star', grad: [palette.amber, palette.coral] },
  match_milestone: { icon: 'award', grad: ['#FFA500', palette.coral] },
  compatibility_update: { icon: 'trending-up', grad: ['#4ECDC4', '#5B7FFF'] },
  group_invite: { icon: 'users', grad: ['#5B7FFF', palette.amber] },
  group_join: { icon: 'user-plus', grad: ['#4ECDC4', '#5B7FFF'] },
  group_joined: { icon: 'user-check', grad: ['#3ECF8E', '#4ECDC4'] },
  group_declined: { icon: 'user-x', grad: ['#94A3B8', '#64748B'] },
  group_removed: { icon: 'user-minus', grad: ['#F97316', '#EF4444'] },
  group_message: { icon: 'message-circle', grad: ['#4ECDC4', '#3ECF8E'] },
  price_drop: { icon: 'trending-down', grad: ['#3ECF8E', '#4ECDC4'] },
  listing_match: { icon: 'home', grad: ['#5B7FFF', '#3ECF8E'] },
  profile_view: { icon: 'eye', grad: [palette.amber, palette.coral] },
  testimonial_received: { icon: 'message-square', grad: ['#FFA500', palette.coral] },
};

function metaFor(t: string) {
  return TYPE_META[t] || { icon: 'bell' as const, grad: ['#5B7FFF', '#4ECDC4'] as [string, string] };
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const ms = today.setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0);
  const days = Math.round(ms / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function WebActivityFeedScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('all');
  const [events, setEvents] = useState<FeedEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    setError(null);
    try {
      const data = await getFeedEvents(user.id, 50, 0, tab);
      setEvents(data || []);
      // Best-effort mark as read
      const unreadIds = (data || []).filter((e) => !e.read).map((e) => e.id);
      if (unreadIds.length > 0) markFeedRead(user.id, unreadIds).catch(() => {});
    } catch (e: any) {
      setError(e?.message || 'Could not load activity');
    } finally {
      setLoading(false);
    }
  }, [user?.id, tab]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { load(); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const grouped = useMemo(() => {
    const map: Record<string, FeedEvent[]> = {};
    const order: string[] = [];
    events.forEach((e) => {
      const key = dayLabel(e.createdAt);
      if (!map[key]) { map[key] = []; order.push(key); }
      map[key].push(e);
    });
    return order.map((k) => ({ key: k, items: map[k] }));
  }, [events]);

  const onPress = (e: FeedEvent) => {
    const resolved = resolveActivityAction(e.actionUrl, e.metadata);
    if (!resolved) return;
    try {
      if (resolved.route === 'profile') {
        const isHostView = user?.role === 'host' || user?.role === 'agent' || user?.role === 'company';
        nav.navigate((isHostView ? 'WebRenterProfileDetail' : 'WebRoommateDetail') as any, resolved.params);
      } else {
        nav.navigate(resolved.route as any, resolved.params);
      }
    } catch { /* no-op */ }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View>
            <H2>Activity</H2>
            <Sub>Everything that's happening for you</Sub>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Refresh activity" onPress={load} style={[s.tab, { borderWidth: 1, borderColor: C.lineLight }]}>
            <Text style={s.tabText}>Refresh</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', gap: 6, marginTop: 16 }}>
          {(['all', 'matches', 'groups', 'listings'] as Tab[]).map((t) => (
            <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
              <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t.charAt(0).toUpperCase() + t.slice(1)}</Text>
            </Pressable>
          ))}
        </View>

        {loading ? (
          <View style={{ padding: 40, alignItems: 'center' }}>
            <ActivityIndicator color={C.primary} />
          </View>
        ) : error ? (
          <View style={{ padding: 40, alignItems: 'center' }}>
            <Sub style={{ marginBottom: 12 }}>{error}</Sub>
            <Pressable onPress={load} style={[s.tab, { backgroundColor: C.primary }]}>
              <Text style={{ color: '#fff', fontWeight: '700' }}>Try again</Text>
            </Pressable>
          </View>
        ) : grouped.length === 0 ? (
          <View style={{ paddingVertical: 48, alignItems: 'center' }}>
            <Feather name="inbox" size={28} color={C.ink4} />
            <Text style={{ marginTop: 12, fontSize: 15, fontWeight: '700', color: C.ink2 }}>No activity yet</Text>
            <Sub style={{ marginTop: 4, textAlign: 'center', maxWidth: 360 }}>
              When you match, get likes, or your groups update, it'll show here.
            </Sub>
          </View>
        ) : grouped.map((day) => (
          <View key={day.key} style={{ marginTop: 24 }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink3, letterSpacing: 1, marginBottom: 12 }}>{day.key.toUpperCase()}</Text>
            <View style={{ gap: 8 }}>
              {day.items.map((it) => {
                const meta = metaFor(it.eventType);
                const clickable = !!resolveActivityAction(it.actionUrl, it.metadata);
                return (
                  <Pressable
                    key={it.id}
                    style={s.item}
                    onPress={() => onPress(it)}
                    accessibilityRole={clickable ? 'button' : undefined}
                    disabled={!clickable}
                  >
                    <Avatar initials={safeInitials(it.title || '?')} size={40} gradient={meta.grad} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, color: C.ink, fontWeight: it.read ? '500' : '700' }}>{it.title}</Text>
                      {it.body ? <Text style={{ fontSize: 13, color: C.ink3, marginTop: 2 }} numberOfLines={2}>{it.body}</Text> : null}
                    </View>
                    <Feather name={meta.icon} size={16} color={C.ink3} />
                    {clickable ? <Feather name="chevron-right" size={14} color={C.ink4} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  tabActive: { backgroundColor: C.primaryLight },
  tabText: { fontSize: 13, fontWeight: '600', color: C.ink3 },
  tabTextActive: { color: C.primaryDark },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, backgroundColor: C.bg, borderWidth: 1, borderColor: C.lineLight },
});
