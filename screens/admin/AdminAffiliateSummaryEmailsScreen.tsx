import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, RefreshControl, Pressable } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../../components/VectorIcons';
import { useTheme } from '../../hooks/useTheme';
import {
  getAdminAffiliateSummaryEmails,
  AdminAffiliateSummaryEmailRow,
} from '../../services/affiliateService';

export default function AdminAffiliateSummaryEmailsScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<AdminAffiliateSummaryEmailRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [yearFilter, setYearFilter] = useState<number | 'all'>('all');

  const load = useCallback(async () => {
    try {
      const data = await getAdminAffiliateSummaryEmails();
      setRows(data);
    } catch (err: any) {
      console.warn('[AdminAffiliateSummaryEmails] load failed', err?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const years = Array.from(new Set(rows.map((r) => r.year))).sort((a, b) => b - a);
  const filtered = yearFilter === 'all' ? rows : rows.filter((r) => r.year === yearFilter);

  const renderRow = (row: AdminAffiliateSummaryEmailRow) => {
    const sentStr = new Date(row.sent_at).toLocaleString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
    });
    return (
      <View key={row.id} style={[styles.card, { backgroundColor: theme.card }]}>
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.year, { color: theme.text }]}>{row.year} summary</Text>
            <Text style={[styles.sub, { color: theme.textMuted }]}>
              {row.recipient_name || 'Affiliate'}
              {row.affiliate_code ? ` · ${row.affiliate_code}` : ''}
            </Text>
            <Text style={[styles.sub, { color: theme.textFaint, fontSize: 12 }]} numberOfLines={1}>
              {row.recipient_email}
            </Text>
          </View>
          <View style={[styles.badge, { backgroundColor: 'rgba(34,197,94,0.12)' }]}>
            <Feather name="check-circle" size={11} color="#22c55e" />
            <Text style={[styles.badgeText, { color: '#22c55e' }]}>Sent</Text>
          </View>
        </View>
        <View style={styles.metaRow}>
          <Text style={[styles.metaLabel, { color: theme.textFaint }]}>Sent at</Text>
          <Text style={[styles.metaValue, { color: theme.text }]}>{sentStr}</Text>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.filterRow}>
        <Pressable
          onPress={() => setYearFilter('all')}
          style={[
            styles.chip,
            { borderColor: theme.surface2, backgroundColor: theme.card },
            yearFilter === 'all' && { borderColor: theme.primary, backgroundColor: theme.primary + '20' },
          ]}
        >
          <Text style={{ fontSize: 13, fontWeight: '700', color: yearFilter === 'all' ? theme.primary : theme.textMuted }}>
            All years
          </Text>
        </Pressable>
        {years.map((y) => {
          const active = yearFilter === y;
          return (
            <Pressable
              key={y}
              onPress={() => setYearFilter(y)}
              style={[
                styles.chip,
                { borderColor: theme.surface2, backgroundColor: theme.card },
                active && { borderColor: theme.primary, backgroundColor: theme.primary + '20' },
              ]}
            >
              <Text style={{ fontSize: 13, fontWeight: '700', color: active ? theme.primary : theme.textMuted }}>
                {y}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.primary} />}
      >
        {loading ? (
          <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 60 }} />
        ) : filtered.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="inbox" size={32} color={theme.textFaint} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              {rows.length === 0
                ? 'No yearly payout-summary emails have been sent yet.'
                : `No summary emails sent for ${yearFilter}.`}
            </Text>
          </View>
        ) : (
          filtered.map(renderRow)
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  card: { borderRadius: 14, padding: 16, marginBottom: 12 },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 10, gap: 12 },
  year: { fontSize: 16, fontWeight: '800' },
  sub: { fontSize: 13, marginTop: 2 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  metaLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  metaValue: { fontSize: 13, fontWeight: '500' },
  empty: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyText: { fontSize: 14, textAlign: 'center', maxWidth: 280, lineHeight: 20 },
});
