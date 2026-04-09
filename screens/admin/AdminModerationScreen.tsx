import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../../components/VectorIcons';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { getReports, updateReportStatus, getPhotoModeration, moderatePhoto } from '../../services/adminService';
import { useConfirm } from '../../contexts/ConfirmContext';

export default function AdminModerationScreen() {
  const { theme } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { confirm } = useConfirm();
  const [tab, setTab] = useState<'reports' | 'photos'>('reports');
  const [reports, setReports] = useState<any[]>([]);
  const [photos, setPhotos] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      if (tab === 'reports') {
        const data = await getReports('pending');
        setReports(data);
      } else {
        const data = await getPhotoModeration('pending');
        setPhotos(data);
      }
    } catch {}
    setLoading(false);
  }, [tab]);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const handleReport = async (reportId: string, action: 'reviewed' | 'dismissed' | 'actioned') => {
    const confirmed = await confirm({
      title: `${action.charAt(0).toUpperCase() + action.slice(1)} Report`,
      message: `Mark this report as ${action}?`,
      confirmText: 'Yes',
      variant: action === 'actioned' ? 'danger' : 'info',
    });
    if (!confirmed) return;
    await updateReportStatus(reportId, action, undefined, user?.id);
    load();
  };

  const handlePhoto = async (photoId: string, action: 'approved' | 'rejected') => {
    await moderatePhoto(photoId, action, action === 'rejected' ? 'Does not meet guidelines' : undefined, user?.id);
    load();
  };

  const renderReport = ({ item }: { item: any }) => (
    <View style={[styles.card, { backgroundColor: theme.card }]}>
      <View style={styles.cardHeader}>
        <View style={[styles.statusDot, { backgroundColor: '#f59e0b' }]} />
        <Text style={[styles.cardTitle, { color: theme.text }]}>
          {item.reported_user?.full_name || 'Unknown'} reported
        </Text>
      </View>
      <Text style={[styles.reason, { color: theme.textSecondary }]}>{item.reason}</Text>
      <Text style={[styles.meta, { color: theme.textSecondary }]}>
        By {item.reporter?.full_name || 'Anonymous'} | {new Date(item.created_at).toLocaleDateString()}
      </Text>
      <View style={styles.actionRow}>
        <Pressable style={[styles.actionBtn, { backgroundColor: '#22c55e20' }]} onPress={() => handleReport(item.id, 'dismissed')}>
          <Text style={[styles.actionText, { color: '#22c55e' }]}>Dismiss</Text>
        </Pressable>
        <Pressable style={[styles.actionBtn, { backgroundColor: '#3b82f620' }]} onPress={() => handleReport(item.id, 'reviewed')}>
          <Text style={[styles.actionText, { color: '#3b82f6' }]}>Review</Text>
        </Pressable>
        <Pressable style={[styles.actionBtn, { backgroundColor: '#ef444420' }]} onPress={() => handleReport(item.id, 'actioned')}>
          <Text style={[styles.actionText, { color: '#ef4444' }]}>Action</Text>
        </Pressable>
      </View>
    </View>
  );

  const renderPhoto = ({ item }: { item: any }) => (
    <View style={[styles.card, { backgroundColor: theme.card }]}>
      <Text style={[styles.cardTitle, { color: theme.text }]}>{item.user?.full_name || 'Unknown'}</Text>
      <Text style={[styles.meta, { color: theme.textSecondary }]}>
        {new Date(item.created_at).toLocaleDateString()}
      </Text>
      <View style={styles.actionRow}>
        <Pressable style={[styles.actionBtn, { backgroundColor: '#22c55e20' }]} onPress={() => handlePhoto(item.id, 'approved')}>
          <Feather name="check" size={14} color="#22c55e" />
          <Text style={[styles.actionText, { color: '#22c55e' }]}>Approve</Text>
        </Pressable>
        <Pressable style={[styles.actionBtn, { backgroundColor: '#ef444420' }]} onPress={() => handlePhoto(item.id, 'rejected')}>
          <Feather name="x" size={14} color="#ef4444" />
          <Text style={[styles.actionText, { color: '#ef4444' }]}>Reject</Text>
        </Pressable>
      </View>
    </View>
  );

  const tabs: Array<'reports' | 'photos'> = ['reports', 'photos'];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Moderation</Text>
      </View>
      <View style={styles.filterRow}>
        {tabs.map(t => (
          <Pressable key={t} style={[styles.filterTab, tab === t && { backgroundColor: theme.primary }]} onPress={() => setTab(t)}>
            <Text style={[styles.filterText, { color: tab === t ? '#fff' : theme.textSecondary }]}>
              {t === 'reports' ? 'Reports' : 'Photos'}
            </Text>
          </Pressable>
        ))}
      </View>
      {loading ? (
        <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 60 }} />
      ) : (
        <FlatList
          data={tab === 'reports' ? reports : photos}
          keyExtractor={item => item.id}
          renderItem={tab === 'reports' ? renderReport : renderPhoto}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 20, gap: 8 }}
          ListEmptyComponent={<Text style={[styles.emptyText, { color: theme.textSecondary }]}>No pending items</Text>}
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
  card: { padding: 16, borderRadius: 12 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  reason: { fontSize: 13, marginTop: 6 },
  meta: { fontSize: 11, marginTop: 4 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  actionText: { fontSize: 12, fontWeight: '700' },
  emptyText: { textAlign: 'center', marginTop: 60, fontSize: 14 },
});
