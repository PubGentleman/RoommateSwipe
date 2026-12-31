/** CTO-246: persistent announcement rows in Notifications (never in Messages). */
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useAnnouncements } from './AnnouncementBanner';
import AnnouncementBody from './AnnouncementBody';
import { ANNOUNCEMENT_STRINGS as S } from '../../constants/announcementStrings';

function ago(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return m + 'm ago';
  const h = Math.round(m / 60);
  if (h < 24) return h + 'h ago';
  return Math.round(h / 24) + 'd ago';
}

export default function AnnouncementNotificationRows() {
  const a = useAnnouncements();
  const rows = a.items.filter((x) => !x.row_dismissed);
  if (!rows.length) return null;
  return (
    <View style={{ gap: 8, marginBottom: 8 }} testID="announcement-notification-rows">
      {rows.map((x) => (
        <Pressable key={x.id} onPress={() => void a.markRead(x.id)} style={st.row} testID="announcement-notification-row" accessibilityRole="button">
          <View style={st.icon}><Feather name="volume-2" size={20} color="#C62F28" /></View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={st.title}>{x.title}</Text>
            <AnnouncementBody body={x.body} style={st.body} numberOfLines={3} />
            <Text style={st.meta}>{S.rowMeta} · {ago(x.created_at)}</Text>
          </View>
          {!x.read ? <View style={st.dot} testID="announcement-row-unread-dot" /> : null}
          <Pressable onPress={() => void a.dismissRow(x.id)} accessibilityRole="button" accessibilityLabel={S.dismissRow} style={st.x} testID="announcement-row-dismiss">
            <Feather name="x" size={18} color="#55595E" />
          </Pressable>
        </Pressable>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)' },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 15, fontWeight: '700', color: '#111111' },
  body: { fontSize: 14, lineHeight: 20, color: '#3C4043' },
  meta: { fontSize: 14, color: '#55595E' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FF5A4A', marginTop: 8 },
  x: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginTop: -10, marginRight: -10 },
});
