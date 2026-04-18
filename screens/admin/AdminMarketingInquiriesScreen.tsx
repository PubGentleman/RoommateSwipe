import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  ActivityIndicator,
  TextInput,
  Modal,
  ScrollView,
  Linking,
  Alert,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../../components/VectorIcons';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import {
  listMarketingInquiries,
  updateMarketingInquiry,
  InquiryStatus,
  MarketingContactInquiry,
} from '../../services/marketingInquiriesService';

const FILTERS: Array<InquiryStatus | 'all'> = ['new', 'in_progress', 'resolved', 'spam', 'all'];

const STATUS_COLORS: Record<InquiryStatus, string> = {
  new: '#3b82f6',
  in_progress: '#f59e0b',
  resolved: '#22c55e',
  spam: '#ef4444',
};

const STATUS_LABELS: Record<InquiryStatus | 'all', string> = {
  new: 'New',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  spam: 'Spam',
  all: 'All',
};

export default function AdminMarketingInquiriesScreen() {
  const { theme } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState<MarketingContactInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<InquiryStatus | 'all'>('new');
  const [selected, setSelected] = useState<MarketingContactInquiry | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await listMarketingInquiries(filter);
      setItems(data);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to load inquiries');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load])
  );

  const openDetail = (item: MarketingContactInquiry) => {
    setSelected(item);
    setNotesDraft(item.admin_notes || '');
  };

  const closeDetail = () => {
    setSelected(null);
    setNotesDraft('');
  };

  const handleStatusChange = async (status: InquiryStatus) => {
    if (!selected) return;
    setSaving(true);
    try {
      await updateMarketingInquiry(selected.id, { status }, user?.id);
      setSelected({ ...selected, status });
      load();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to update status');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNotes = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await updateMarketingInquiry(
        selected.id,
        { admin_notes: notesDraft.trim() ? notesDraft.trim() : null },
        user?.id
      );
      setSelected({ ...selected, admin_notes: notesDraft.trim() || null });
      load();
      Alert.alert('Saved', 'Internal notes updated');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to save notes');
    } finally {
      setSaving(false);
    }
  };

  const handleReply = (item: MarketingContactInquiry) => {
    const email = (item.email || '').trim();
    const isValidEmail = /^[^\s<>]+@[^\s<>]+\.[^\s<>]+$/.test(email);
    if (!isValidEmail) {
      Alert.alert('Invalid email', 'This inquiry does not have a valid reply address.');
      return;
    }
    const subject = encodeURIComponent(`Re: ${item.subject}`);
    const body = encodeURIComponent(
      `\n\n---\nOn ${new Date(item.created_at).toLocaleString()}, ${item.name} <${email}> wrote:\n\n${item.message}`
    );
    Linking.openURL(`mailto:${encodeURIComponent(email)}?subject=${subject}&body=${body}`).catch(() => {
      Alert.alert('Error', 'Could not open mail app');
    });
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

  const renderRow = ({ item }: { item: MarketingContactInquiry }) => {
    const color = STATUS_COLORS[item.status] || theme.textSecondary;
    return (
      <Pressable
        style={[styles.row, { backgroundColor: theme.card }]}
        onPress={() => openDetail(item)}
      >
        <View style={styles.rowHeader}>
          <View style={[styles.statusDot, { backgroundColor: color }]} />
          <Text style={[styles.subject, { color: theme.text }]} numberOfLines={1}>
            {item.subject || '(no subject)'}
          </Text>
          <Text style={[styles.time, { color: theme.textSecondary }]}>
            {formatTime(item.created_at)}
          </Text>
        </View>
        <Text style={[styles.email, { color: theme.textSecondary }]} numberOfLines={1}>
          {item.name} · {item.email}
        </Text>
        <Text style={[styles.preview, { color: theme.textSecondary }]} numberOfLines={2}>
          {item.message}
        </Text>
        <View style={styles.rowFooter}>
          <View style={[styles.statusBadge, { backgroundColor: color + '22' }]}>
            <Text style={[styles.statusBadgeText, { color }]}>
              {STATUS_LABELS[item.status]}
            </Text>
          </View>
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              handleReply(item);
            }}
            style={[styles.replyBtn, { backgroundColor: theme.primary + '22' }]}
          >
            <Feather name="mail" size={12} color={theme.primary} />
            <Text style={[styles.replyText, { color: theme.primary }]}>Reply</Text>
          </Pressable>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Contact Inquiries</Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {FILTERS.map((f) => (
          <Pressable
            key={f}
            style={[
              styles.filterTab,
              { backgroundColor: filter === f ? theme.primary : theme.card },
            ]}
            onPress={() => setFilter(f)}
          >
            <Text
              style={[
                styles.filterText,
                { color: filter === f ? '#fff' : theme.textSecondary },
              ]}
            >
              {STATUS_LABELS[f]}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {loading ? (
        <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 60 }} />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderRow}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: insets.bottom + 20,
            gap: 8,
          }}
          ListEmptyComponent={
            <Text style={[styles.empty, { color: theme.textSecondary }]}>
              No {filter === 'all' ? '' : STATUS_LABELS[filter].toLowerCase() + ' '}inquiries
            </Text>
          }
        />
      )}

      <Modal
        visible={!!selected}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={closeDetail}
      >
        {selected ? (
          <View style={[styles.modal, { backgroundColor: theme.background }]}>
            <View style={styles.modalHeader}>
              <Pressable onPress={closeDetail} hitSlop={10}>
                <Feather name="x" size={24} color={theme.text} />
              </Pressable>
              <Text style={[styles.modalTitle, { color: theme.text }]} numberOfLines={1}>
                Inquiry Details
              </Text>
              <View style={{ width: 24 }} />
            </View>
            <ScrollView contentContainerStyle={styles.modalBody}>
              <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Subject</Text>
              <Text style={[styles.detailValue, { color: theme.text }]}>
                {selected.subject}
              </Text>

              <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>From</Text>
              <Text style={[styles.detailValue, { color: theme.text }]}>
                {selected.name} <Text style={{ color: theme.textSecondary }}>{'<'}{selected.email}{'>'}</Text>
              </Text>

              <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Received</Text>
              <Text style={[styles.detailValue, { color: theme.text }]}>
                {new Date(selected.created_at).toLocaleString()}
              </Text>

              <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Message</Text>
              <View style={[styles.messageBox, { backgroundColor: theme.card }]}>
                <Text style={[styles.messageText, { color: theme.text }]}>
                  {selected.message}
                </Text>
              </View>

              <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>Status</Text>
              <View style={styles.statusGrid}>
                {(Object.keys(STATUS_COLORS) as InquiryStatus[]).map((s) => {
                  const active = selected.status === s;
                  const color = STATUS_COLORS[s];
                  return (
                    <Pressable
                      key={s}
                      disabled={saving}
                      onPress={() => handleStatusChange(s)}
                      style={[
                        styles.statusOption,
                        {
                          backgroundColor: active ? color : color + '22',
                          opacity: saving ? 0.6 : 1,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusOptionText,
                          { color: active ? '#fff' : color },
                        ]}
                      >
                        {STATUS_LABELS[s]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.detailLabel, { color: theme.textSecondary }]}>
                Internal Notes
              </Text>
              <TextInput
                style={[
                  styles.notesInput,
                  { backgroundColor: theme.card, color: theme.text, borderColor: theme.border },
                ]}
                value={notesDraft}
                onChangeText={setNotesDraft}
                placeholder="Add notes for the team..."
                placeholderTextColor={theme.textSecondary}
                multiline
                editable={!saving}
              />
              <Pressable
                style={[
                  styles.saveBtn,
                  { backgroundColor: theme.primary, opacity: saving ? 0.6 : 1 },
                ]}
                disabled={saving}
                onPress={handleSaveNotes}
              >
                <Text style={styles.saveBtnText}>
                  {saving ? 'Saving...' : 'Save Notes'}
                </Text>
              </Pressable>

              <Pressable
                style={[styles.replyLargeBtn, { backgroundColor: theme.card }]}
                onPress={() => handleReply(selected)}
              >
                <Feather name="mail" size={16} color={theme.primary} />
                <Text style={[styles.replyLargeText, { color: theme.primary }]}>
                  Reply via email
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: '800' },
  filterRow: { paddingHorizontal: 16, gap: 6, marginBottom: 12 },
  filterTab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, marginRight: 6 },
  filterText: { fontSize: 13, fontWeight: '600' },
  row: { padding: 14, borderRadius: 12, gap: 6 },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  subject: { flex: 1, fontSize: 15, fontWeight: '700' },
  time: { fontSize: 11 },
  email: { fontSize: 12 },
  preview: { fontSize: 13, marginTop: 2 },
  rowFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },
  replyBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  replyText: { fontSize: 12, fontWeight: '700' },
  empty: { textAlign: 'center', marginTop: 60, fontSize: 14 },
  modal: { flex: 1 },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#8884' },
  modalTitle: { fontSize: 16, fontWeight: '700', flex: 1, textAlign: 'center' },
  modalBody: { padding: 20, paddingBottom: 60, gap: 6 },
  detailLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', marginTop: 12 },
  detailValue: { fontSize: 15 },
  messageBox: { padding: 14, borderRadius: 12, marginTop: 4 },
  messageText: { fontSize: 14, lineHeight: 20 },
  statusGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  statusOption: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18 },
  statusOptionText: { fontSize: 13, fontWeight: '700' },
  notesInput: { minHeight: 100, borderRadius: 12, borderWidth: 1, padding: 12, fontSize: 14, textAlignVertical: 'top', marginTop: 4 },
  saveBtn: { paddingVertical: 12, borderRadius: 12, alignItems: 'center', marginTop: 12 },
  saveBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },
  replyLargeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: 12, marginTop: 12 },
  replyLargeText: { fontSize: 14, fontWeight: '700' },
});
