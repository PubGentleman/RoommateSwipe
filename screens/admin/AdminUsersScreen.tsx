import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, Pressable, TextInput, ActivityIndicator, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../../components/VectorIcons';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { getUsers, updateUserStatus, grantPremium, revokePremium } from '../../services/adminService';
import { useConfirm } from '../../contexts/ConfirmContext';

import { palette } from '../../constants/tokens';
export default function AdminUsersScreen({ navigation }: any) {
  const { theme } = useTheme();
  const { user: admin } = useAuth();
  const insets = useSafeAreaInsets();
  const { confirm } = useConfirm();
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'premium' | 'suspended' | 'banned'>('all');

  const load = useCallback(async () => {
    try {
      const { users: data } = await getUsers({ search, filter, limit: 100 });
      setUsers(data);
    } catch {}
    setLoading(false);
  }, [search, filter]);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const handleAction = async (userId: string, action: string) => {
    const confirmed = await confirm({
      title: `${action} User`,
      message: `Are you sure you want to ${action.toLowerCase()} this user?`,
      confirmText: action,
      variant: action === 'Ban' || action === 'Suspend' ? 'danger' : 'warning',
    });
    if (!confirmed) return;

    try {
      if (action === 'Suspend') await updateUserStatus(userId, 'suspended');
      else if (action === 'Ban') await updateUserStatus(userId, 'banned');
      else if (action === 'Reactivate') await updateUserStatus(userId, 'active');
      else if (action === 'Grant Premium') await grantPremium(userId, 12);
      else if (action === 'Revoke Premium') await revokePremium(userId);
      load();
    } catch {}
  };

  const formatDate = (d: string) => d ? new Date(d).toLocaleDateString() : '-';

  const renderUser = ({ item }: { item: any }) => {
    const isPremium = item.premium_until && new Date(item.premium_until) > new Date();
    return (
      <View style={[styles.userRow, { backgroundColor: theme.card }]}>
        <View style={[styles.avatar, { backgroundColor: theme.primary + '20' }]}>
          <Text style={[styles.avatarText, { color: theme.primary }]}>
            {(item.full_name || 'U').charAt(0).toUpperCase()}
          </Text>
        </View>
        <View style={styles.userInfo}>
          <Text style={[styles.userName, { color: theme.text }]} numberOfLines={1}>{item.full_name || 'No Name'}</Text>
          <Text style={[styles.userEmail, { color: theme.textSecondary }]} numberOfLines={1}>{item.email}</Text>
          <View style={styles.tags}>
            <View style={[styles.tag, { backgroundColor: item.role === 'host' ? 'palette.amber20' : '#3b82f620' }]}>
              <Text style={[styles.tagText, { color: item.role === 'host' ? palette.amber : '#3b82f6' }]}>{item.role}</Text>
            </View>
            {isPremium ? (
              <View style={[styles.tag, { backgroundColor: '#f59e0b20' }]}>
                <Text style={[styles.tagText, { color: '#f59e0b' }]}>Premium</Text>
              </View>
            ) : null}
            {item.status !== 'active' ? (
              <View style={[styles.tag, { backgroundColor: '#ef444420' }]}>
                <Text style={[styles.tagText, { color: '#ef4444' }]}>{item.status}</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.userMeta, { color: theme.textSecondary }]}>
            Joined {formatDate(item.created_at)} | Last active {formatDate(item.last_active_at)}
          </Text>
        </View>
        <View style={styles.actions}>
          {item.status === 'active' ? (
            <>
              <Pressable onPress={() => handleAction(item.id, 'Suspend')} style={[styles.iconBtn, { backgroundColor: '#f59e0b15' }]}>
                <Feather name="pause-circle" size={16} color="#f59e0b" />
              </Pressable>
              <Pressable onPress={() => handleAction(item.id, 'Ban')} style={[styles.iconBtn, { backgroundColor: '#ef444415' }]}>
                <Feather name="slash" size={16} color="#ef4444" />
              </Pressable>
            </>
          ) : (
            <Pressable onPress={() => handleAction(item.id, 'Reactivate')} style={[styles.iconBtn, { backgroundColor: '#22c55e15' }]}>
              <Feather name="check-circle" size={16} color="#22c55e" />
            </Pressable>
          )}
          {isPremium ? (
            <Pressable onPress={() => handleAction(item.id, 'Revoke Premium')} style={[styles.iconBtn, { backgroundColor: '#ef444415' }]}>
              <Feather name="x-circle" size={16} color="#ef4444" />
            </Pressable>
          ) : (
            <Pressable onPress={() => handleAction(item.id, 'Grant Premium')} style={[styles.iconBtn, { backgroundColor: '#22c55e15' }]}>
              <Feather name="award" size={16} color="#22c55e" />
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  const filters: Array<'all' | 'premium' | 'suspended' | 'banned'> = ['all', 'premium', 'suspended', 'banned'];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Users</Text>
      </View>
      <View style={styles.searchRow}>
        <View style={[styles.searchBox, { backgroundColor: theme.card }]}>
          <Feather name="search" size={16} color={theme.textSecondary} />
          <TextInput
            style={[styles.searchInput, { color: theme.text }]}
            placeholder="Search by name or email..."
            placeholderTextColor={theme.textSecondary}
            value={search}
            onChangeText={setSearch}
            autoCorrect={false}
            spellCheck={false}
            textContentType="none"
          />
        </View>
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
          data={users}
          keyExtractor={item => item.id}
          renderItem={renderUser}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 20, gap: 8 }}
          ListEmptyComponent={<Text style={[styles.emptyText, { color: theme.textSecondary }]}>No users found</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: '800' },
  searchRow: { paddingHorizontal: 16, marginBottom: 8 },
  searchBox: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, height: 42, borderRadius: 10, gap: 8 },
  searchInput: { flex: 1, fontSize: 14 },
  filterRow: { flexDirection: 'row', paddingHorizontal: 16, gap: 6, marginBottom: 12 },
  filterTab: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16 },
  filterText: { fontSize: 12, fontWeight: '600' },
  userRow: { flexDirection: 'row', padding: 14, borderRadius: 12, gap: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 18, fontWeight: '700' },
  userInfo: { flex: 1 },
  userName: { fontSize: 15, fontWeight: '700' },
  userEmail: { fontSize: 12, marginTop: 1 },
  tags: { flexDirection: 'row', gap: 4, marginTop: 4 },
  tag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  tagText: { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  userMeta: { fontSize: 11, marginTop: 4 },
  actions: { justifyContent: 'center', gap: 4 },
  iconBtn: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  emptyText: { textAlign: 'center', marginTop: 60, fontSize: 14 },
});
