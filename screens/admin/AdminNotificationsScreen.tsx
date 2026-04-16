import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, TextInput, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../../components/VectorIcons';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { getNotificationsLog, createNotification } from '../../services/adminService';
import { useConfirm } from '../../contexts/ConfirmContext';

export default function AdminNotificationsScreen() {
  const { theme } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { confirm } = useConfirm();
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCompose, setShowCompose] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [target, setTarget] = useState<'all' | 'free' | 'premium' | 'inactive'>('all');

  const load = useCallback(async () => {
    try { setNotifications(await getNotificationsLog()); } catch {}
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const handleSend = async () => {
    if (!title.trim() || !body.trim()) return;
    const ok = await confirm({
      title: 'Send Notification',
      message: `Send "${title}" to ${target} users?`,
      confirmText: 'Send',
      variant: 'warning',
    });
    if (!ok) return;
    await createNotification({ title, body, target, created_by: user?.id || '' });
    setTitle(''); setBody(''); setShowCompose(false);
    load();
  };

  const targets: Array<'all' | 'free' | 'premium' | 'inactive'> = ['all', 'free', 'premium', 'inactive'];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Notifications</Text>
        <Pressable style={[styles.composeBtn, { backgroundColor: theme.primary }]} onPress={() => setShowCompose(!showCompose)}>
          <Feather name={showCompose ? 'x' : 'plus'} size={18} color={theme.text} />
        </Pressable>
      </View>

      {showCompose ? (
        <View style={[styles.composeCard, { backgroundColor: theme.card }]}>
          <TextInput style={[styles.input, { color: theme.text, borderColor: theme.border }]} placeholder="Title" placeholderTextColor={theme.textSecondary} value={title} onChangeText={setTitle} autoCorrect={false} spellCheck={false} textContentType="none" />
          <TextInput style={[styles.input, styles.bodyInput, { color: theme.text, borderColor: theme.border }]} placeholder="Message body" placeholderTextColor={theme.textSecondary} value={body} onChangeText={setBody} multiline autoCorrect={false} spellCheck={false} textContentType="none" />
          <Text style={[styles.label, { color: theme.textSecondary }]}>Target Audience</Text>
          <View style={styles.targetRow}>
            {targets.map(t => (
              <Pressable key={t} style={[styles.targetBtn, target === t && { backgroundColor: theme.primary }]} onPress={() => setTarget(t)}>
                <Text style={[styles.targetText, { color: target === t ? theme.text : theme.textSecondary }]}>{t.charAt(0).toUpperCase() + t.slice(1)}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable style={[styles.sendBtn, { backgroundColor: theme.primary }]} onPress={handleSend}>
            <Text style={[styles.sendText, { color: theme.text }]}>Send Now</Text>
          </Pressable>
        </View>
      ) : null}

      {loading ? (
        <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 60 }} />
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={item => item.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 20, gap: 8 }}
          renderItem={({ item }) => (
            <View style={[styles.notifCard, { backgroundColor: theme.card }]}>
              <View style={styles.notifHeader}>
                <Text style={[styles.notifTitle, { color: theme.text }]}>{item.title}</Text>
                <View style={[styles.targetTag, { backgroundColor: theme.primary + '20' }]}>
                  <Text style={[styles.targetTagText, { color: theme.primary }]}>{item.target}</Text>
                </View>
              </View>
              <Text style={[styles.notifBody, { color: theme.textSecondary }]}>{item.body}</Text>
              <Text style={[styles.notifDate, { color: theme.textSecondary }]}>
                {item.sent_at ? `Sent ${new Date(item.sent_at).toLocaleString()}` : 'Scheduled'}
              </Text>
            </View>
          )}
          ListEmptyComponent={<Text style={[styles.emptyText, { color: theme.textSecondary }]}>No notifications sent yet</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: '800' },
  composeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  composeCard: { marginHorizontal: 16, padding: 16, borderRadius: 12, marginBottom: 12, gap: 10 },
  input: { height: 42, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, fontSize: 14 },
  bodyInput: { height: 80, paddingTop: 10, textAlignVertical: 'top' },
  label: { fontSize: 12, fontWeight: '600' },
  targetRow: { flexDirection: 'row', gap: 6 },
  targetBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16 },
  targetText: { fontSize: 12, fontWeight: '600' },
  sendBtn: { height: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  sendText: { fontSize: 15, fontWeight: '700' },
  notifCard: { padding: 14, borderRadius: 12 },
  notifHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  notifTitle: { fontSize: 15, fontWeight: '700', flex: 1 },
  targetTag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  targetTagText: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  notifBody: { fontSize: 13, marginTop: 4 },
  notifDate: { fontSize: 11, marginTop: 6 },
  emptyText: { textAlign: 'center', marginTop: 60, fontSize: 14 },
});
