import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../../components/VectorIcons';
import { useTheme } from '../../hooks/useTheme';
import { getAllSupportThreads, closeSupportThread, reopenSupportThread, SUPPORT_USER_ID } from '../../services/supportChatService';
import { useAuth } from '../../contexts/AuthContext';

export default function AdminSupportScreen({ navigation }: any) {
  const { theme } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [threads, setThreads] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'open' | 'closed' | 'all'>('open');

  const load = useCallback(async () => {
    try {
      const data = await getAllSupportThreads(filter);
      setThreads(data);
    } catch {}
    setLoading(false);
  }, [filter]);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const handleResolve = async (threadId: string) => {
    if (!user?.id) return;
    await closeSupportThread(threadId, user.id, true);
    load();
  };

  const handleReopen = async (threadId: string) => {
    await reopenSupportThread(threadId);
    load();
  };

  const openChat = (threadId: string) => {
    navigation.navigate('AdminChatView', { matchId: threadId, isSupportThread: true });
  };

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 60000) return 'Just now';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return d.toLocaleDateString();
  };

  const renderThread = ({ item }: { item: any }) => (
    <Pressable style={[styles.threadRow, { backgroundColor: theme.card }]} onPress={() => openChat(item.id)}>
      <View style={[styles.avatar, { backgroundColor: theme.primary + '20' }]}>
        <Feather name="user" size={20} color={theme.primary} />
      </View>
      <View style={styles.threadInfo}>
        <View style={styles.threadHeader}>
          <Text style={[styles.threadName, { color: theme.text }]} numberOfLines={1}>
            {item.user?.full_name || item.user?.email || 'Unknown User'}
          </Text>
          <Text style={[styles.threadTime, { color: theme.textSecondary }]}>{formatTime(item.lastMessageAt)}</Text>
        </View>
        <Text style={[styles.threadPreview, { color: theme.textSecondary }]} numberOfLines={1}>{item.lastMessage}</Text>
        <View style={styles.threadActions}>
          {item.unreadCount > 0 ? (
            <View style={[styles.badge, { backgroundColor: theme.primary }]}>
              <Text style={styles.badgeText}>{item.unreadCount}</Text>
            </View>
          ) : null}
          {item.status === 'open' ? (
            <Pressable style={[styles.actionBtn, { backgroundColor: '#22c55e20' }]} onPress={(e) => { e.stopPropagation(); handleResolve(item.id); }}>
              <Text style={[styles.actionText, { color: '#22c55e' }]}>Resolve</Text>
            </Pressable>
          ) : (
            <Pressable style={[styles.actionBtn, { backgroundColor: '#3b82f620' }]} onPress={(e) => { e.stopPropagation(); handleReopen(item.id); }}>
              <Text style={[styles.actionText, { color: '#3b82f6' }]}>Reopen</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Pressable>
  );

  const filters: Array<'open' | 'closed' | 'all'> = ['open', 'closed', 'all'];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Support Inbox</Text>
      </View>
      <View style={styles.filterRow}>
        {filters.map(f => (
          <Pressable key={f} style={[styles.filterTab, filter === f && { backgroundColor: theme.primary }]} onPress={() => setFilter(f)}>
            <Text style={[styles.filterText, { color: filter === f ? '#fff' : theme.textSecondary }]}>
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </Text>
          </Pressable>
        ))}
      </View>
      {loading ? (
        <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 60 }} />
      ) : (
        <FlatList
          data={threads}
          keyExtractor={item => item.id}
          renderItem={renderThread}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 20, gap: 8 }}
          ListEmptyComponent={
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              No {filter === 'all' ? '' : filter} support conversations
            </Text>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: '800' },
  filterRow: { flexDirection: 'row', paddingHorizontal: 16, gap: 6, marginBottom: 12 },
  filterTab: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  filterText: { fontSize: 13, fontWeight: '600' },
  threadRow: { flexDirection: 'row', padding: 14, borderRadius: 12, gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  threadInfo: { flex: 1 },
  threadHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  threadName: { fontSize: 15, fontWeight: '700', flex: 1 },
  threadTime: { fontSize: 11 },
  threadPreview: { fontSize: 13, marginTop: 2 },
  threadActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  badge: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  actionBtn: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 6 },
  actionText: { fontSize: 12, fontWeight: '700' },
  emptyText: { textAlign: 'center', marginTop: 60, fontSize: 14 },
});
