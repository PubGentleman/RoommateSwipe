import React, { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Switch, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../../components/VectorIcons';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { getAppConfig, updateAppConfig } from '../../services/adminService';
import { useConfirm } from '../../contexts/ConfirmContext';

const FLAG_META: Record<string, { label: string; icon: string; description: string; danger?: boolean }> = {
  groups_enabled: { label: 'Groups', icon: 'grid', description: 'Enable group roommate feature' },
  super_interests_enabled: { label: 'Super Interests', icon: 'star', description: 'Enable super interest feature' },
  matching_enabled: { label: 'Matching', icon: 'heart', description: 'Enable roommate matching' },
  support_chat_enabled: { label: 'Support Chat', icon: 'headphones', description: 'Enable support chat system' },
  maintenance_mode: { label: 'Maintenance Mode', icon: 'alert-triangle', description: 'Show maintenance screen to all users', danger: true },
};

export default function AdminSettingsScreen() {
  const { theme } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { confirm } = useConfirm();
  const [flags, setFlags] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try { setFlags(await getAppConfig()); } catch {}
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const handleToggle = async (key: string, newValue: boolean) => {
    const meta = FLAG_META[key];
    if (meta?.danger && newValue) {
      const ok = await confirm({
        title: 'Enable Maintenance Mode',
        message: 'This will show a maintenance screen to ALL users. They will not be able to use the app. Are you sure?',
        confirmText: 'Enable',
        variant: 'danger',
      });
      if (!ok) return;
    }
    await updateAppConfig(key, newValue, user?.id || '');
    setFlags(prev => prev.map(f => f.key === key ? { ...f, value: newValue } : f));
  };

  return (
    <ScrollView style={[styles.container, { backgroundColor: theme.background }]} contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Feature Flags</Text>
        <Text style={[styles.subtitle, { color: theme.textSecondary }]}>Toggle features without a new build</Text>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 60 }} />
      ) : (
        <View style={styles.flagList}>
          {flags.map(flag => {
            const meta = FLAG_META[flag.key] || { label: flag.key, icon: 'settings', description: '' };
            return (
              <View key={flag.key} style={[styles.flagRow, { backgroundColor: theme.card }]}>
                <View style={[styles.flagIcon, { backgroundColor: meta.danger ? '#ef444420' : theme.primary + '20' }]}>
                  <Feather name={meta.icon as any} size={20} color={meta.danger ? '#ef4444' : theme.primary} />
                </View>
                <View style={styles.flagInfo}>
                  <Text style={[styles.flagLabel, { color: theme.text }]}>{meta.label}</Text>
                  <Text style={[styles.flagDesc, { color: theme.textSecondary }]}>{meta.description}</Text>
                  {flag.updated_at ? (
                    <Text style={[styles.flagMeta, { color: theme.textSecondary }]}>
                      Last updated {new Date(flag.updated_at).toLocaleDateString()}
                    </Text>
                  ) : null}
                </View>
                <Switch
                  value={flag.value}
                  onValueChange={(v) => handleToggle(flag.key, v)}
                  trackColor={{ false: '#333', true: meta.danger ? '#ef4444' : theme.primary }}
                  thumbColor="#fff"
                />
              </View>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: '800' },
  subtitle: { fontSize: 14, marginTop: 2 },
  flagList: { paddingHorizontal: 16, gap: 8, marginTop: 16 },
  flagRow: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 12, gap: 12 },
  flagIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  flagInfo: { flex: 1 },
  flagLabel: { fontSize: 15, fontWeight: '700' },
  flagDesc: { fontSize: 12, marginTop: 2 },
  flagMeta: { fontSize: 10, marginTop: 4 },
});
