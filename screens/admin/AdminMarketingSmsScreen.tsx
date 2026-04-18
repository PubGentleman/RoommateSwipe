import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../../components/VectorIcons';
import { useTheme } from '../../hooks/useTheme';
import { useConfirm } from '../../contexts/ConfirmContext';
import {
  getMarketingSmsRequests,
  getMarketingSmsStats,
  resendMarketingSmsRequest,
  MarketingSmsRequest,
  MarketingSmsStats,
} from '../../services/marketingSmsService';

export default function AdminMarketingSmsScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { alert } = useConfirm();
  const [rows, setRows] = useState<MarketingSmsRequest[]>([]);
  const [stats, setStats] = useState<MarketingSmsStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<'all' | 'failed'>('all');
  const [resendingId, setResendingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, statsData] = await Promise.all([
        getMarketingSmsRequests(filter),
        getMarketingSmsStats(),
      ]);
      setRows(list);
      setStats(statsData);
    } catch (err: any) {
      console.warn('[AdminMarketingSms] load failed', err?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter]);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const handleResend = async (row: MarketingSmsRequest) => {
    if (resendingId) return;
    setResendingId(row.id);
    try {
      const res = await resendMarketingSmsRequest(row.phone);
      await alert({
        title: res.success ? 'SMS re-sent' : 'Could not re-send',
        message: res.message || (res.success ? 'Download link delivered.' : 'Try again shortly.'),
        variant: res.success ? 'info' : 'warning',
      });
      await load();
    } catch (err: any) {
      await alert({ title: 'Could not re-send', message: err?.message || 'Unknown error', variant: 'warning' });
    } finally {
      setResendingId(null);
    }
  };

  const formatTime = (s: string) => {
    const d = new Date(s);
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  };

  const renderStat = (label: string, data: { total: number; sent: number; failed: number; rate: number }) => (
    <View style={[styles.statCard, { backgroundColor: theme.card }]}>
      <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[styles.statRate, { color: data.rate >= 90 ? '#22c55e' : data.rate >= 60 ? '#f59e0b' : '#ef4444' }]}>
        {data.total === 0 ? '—' : `${data.rate}%`}
      </Text>
      <Text style={[styles.statMeta, { color: theme.textSecondary }]}>
        {data.sent} sent · {data.failed} failed · {data.total} total
      </Text>
    </View>
  );

  const renderRow = (row: MarketingSmsRequest) => {
    const sending = resendingId === row.id;
    const ok = row.sms_sent;
    return (
      <View key={row.id} style={[styles.card, { backgroundColor: theme.card }]}>
        <View style={styles.cardTop}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.phone, { color: theme.text }]}>{row.phone}</Text>
            <Text style={[styles.subtext, { color: theme.textSecondary }]}>{formatTime(row.created_at)}</Text>
          </View>
          <View style={[styles.badge, { backgroundColor: ok ? 'rgba(34,197,94,0.12)' : 'rgba(239,68,68,0.12)' }]}>
            <Feather name={ok ? 'check-circle' : 'alert-circle'} size={11} color={ok ? '#22c55e' : '#ef4444'} />
            <Text style={[styles.badgeText, { color: ok ? '#22c55e' : '#ef4444' }]}>{ok ? 'Delivered' : 'Failed'}</Text>
          </View>
        </View>

        {row.twilio_message_sid ? (
          <View style={styles.metaRow}>
            <Text style={[styles.metaLabel, { color: theme.textSecondary }]}>Twilio SID</Text>
            <Text style={[styles.metaValue, { color: theme.text }]} numberOfLines={1} ellipsizeMode="middle">
              {row.twilio_message_sid}
            </Text>
          </View>
        ) : null}

        {row.sms_error ? (
          <View style={[styles.errorBox, { backgroundColor: 'rgba(239,68,68,0.08)', borderColor: 'rgba(239,68,68,0.25)' }]}>
            <Text style={[styles.errorLabel, { color: '#ef4444' }]}>Error</Text>
            <Text style={[styles.errorText, { color: theme.text }]} numberOfLines={4}>
              {row.sms_error}
            </Text>
          </View>
        ) : null}

        <Pressable
          onPress={() => handleResend(row)}
          disabled={sending}
          style={({ pressed }) => [
            styles.resendBtn,
            { backgroundColor: theme.primary },
            (sending || pressed) && { opacity: 0.55 },
          ]}
        >
          {sending ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <>
              <Feather name="refresh-cw" size={14} color="#fff" />
              <Text style={styles.resendText}>Re-send link</Text>
            </>
          )}
        </Pressable>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.primary} />}
      >
        {stats ? (
          <View style={styles.statsRow}>
            {renderStat('Last 24h', stats.last24h)}
            {renderStat('Last 7d', stats.last7d)}
          </View>
        ) : null}

        <View style={styles.filterRow}>
          {(['all', 'failed'] as const).map((key) => {
            const active = filter === key;
            return (
              <Pressable
                key={key}
                onPress={() => setFilter(key)}
                style={[
                  styles.filterChip,
                  { borderColor: theme.border || theme.card, backgroundColor: theme.card },
                  active && { borderColor: theme.primary, backgroundColor: theme.primary + '20' },
                ]}
              >
                <Text style={{ fontSize: 13, fontWeight: '700', color: active ? theme.primary : theme.textSecondary }}>
                  {key === 'all' ? 'All recent' : 'Failed only'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {loading ? (
          <ActivityIndicator size="large" color={theme.primary} style={{ marginTop: 60 }} />
        ) : rows.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="inbox" size={32} color={theme.textSecondary} />
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              {filter === 'failed'
                ? 'No failed SMS deliveries. Twilio is healthy.'
                : 'No SMS download requests yet.'}
            </Text>
          </View>
        ) : (
          rows.map(renderRow)
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  statsRow: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  statCard: { flex: 1, borderRadius: 14, padding: 16 },
  statLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  statRate: { fontSize: 32, fontWeight: '800', marginTop: 6 },
  statMeta: { fontSize: 11, marginTop: 4 },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  card: { borderRadius: 14, padding: 16, marginBottom: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12, gap: 12 },
  phone: { fontSize: 17, fontWeight: '800' },
  subtext: { fontSize: 12, marginTop: 2 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4, gap: 8 },
  metaLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  metaValue: { fontSize: 12, fontWeight: '500', maxWidth: '65%' },
  errorBox: { marginTop: 8, padding: 10, borderRadius: 10, borderWidth: 1 },
  errorLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 4 },
  errorText: { fontSize: 12, lineHeight: 16 },
  resendBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11, borderRadius: 10, marginTop: 12 },
  resendText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  empty: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyText: { fontSize: 14, textAlign: 'center', maxWidth: 280, lineHeight: 20 },
});
