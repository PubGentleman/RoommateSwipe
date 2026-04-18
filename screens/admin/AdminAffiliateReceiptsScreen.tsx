import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Pressable, ActivityIndicator, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather } from '../../components/VectorIcons';
import { useTheme } from '../../hooks/useTheme';
import { useConfirm } from '../../contexts/ConfirmContext';
import {
  getAdminPayoutEmails,
  resendPayoutReceiptEmail,
  AdminPayoutEmailRow,
  AffiliatePayoutEmailStatus,
} from '../../services/affiliateService';

const STATUS_CFG: Record<AffiliatePayoutEmailStatus, { color: string; bg: string; label: string; icon: any }> = {
  sent: { color: '#22c55e', bg: 'rgba(34,197,94,0.12)', label: 'Sent', icon: 'check-circle' },
  queued: { color: '#f59e0b', bg: 'rgba(245,158,11,0.12)', label: 'Queued', icon: 'clock' },
  failed: { color: '#ef4444', bg: 'rgba(239,68,68,0.12)', label: 'Failed', icon: 'alert-circle' },
  abandoned: { color: '#b91c1c', bg: 'rgba(185,28,28,0.12)', label: 'Abandoned', icon: 'alert-octagon' },
};

export default function AdminAffiliateReceiptsScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { alert } = useConfirm();
  const [rows, setRows] = useState<AdminPayoutEmailRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<'attention' | 'all'>('attention');
  const [resendingId, setResendingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await getAdminPayoutEmails(filter);
      setRows(data);
    } catch (err: any) {
      console.warn('[AdminAffiliatePayouts] load failed', err?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [filter]);

  useFocusEffect(useCallback(() => { setLoading(true); load(); }, [load]));

  const handleResend = async (row: AdminPayoutEmailRow) => {
    if (resendingId) return;
    if (row.status === 'queued') {
      await alert({
        title: 'Retry already queued',
        message: 'A retry is already in flight for this receipt. Wait for it to complete before manually resending.',
        variant: 'info',
      });
      return;
    }
    setResendingId(row.payout_id);
    try {
      const res = await resendPayoutReceiptEmail(row.payout_id);
      await alert({
        title: 'Resend triggered',
        message: res.message || (res.sent ? 'Receipt re-sent.' : res.queued ? 'Receipt queued for delivery.' : 'Receipt request submitted.'),
        variant: 'info',
      });
      await load();
    } catch (err: any) {
      await alert({ title: 'Could not resend', message: err?.message || 'Unknown error', variant: 'warning' });
    } finally {
      setResendingId(null);
    }
  };

  const renderRow = (row: AdminPayoutEmailRow) => {
    const cfg = STATUS_CFG[row.status] || STATUS_CFG.queued;
    const when = row.sent_at || row.last_attempt_at || row.created_at;
    const whenStr = when ? new Date(when).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
    const isQueued = row.status === 'queued';
    const sending = resendingId === row.payout_id;
    return (
      <View key={row.id} style={[styles.card, { backgroundColor: theme.card }]}>
        <View style={styles.cardTop}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.amount, { color: theme.text }]}>${row.payout_amount.toFixed(2)}</Text>
            <Text style={[styles.subtext, { color: theme.textMuted }]}>
              {row.recipient_name || 'Affiliate'}
              {row.affiliate_code ? ` · ${row.affiliate_code}` : ''}
            </Text>
            <Text style={[styles.subtext, { color: theme.textFaint, fontSize: 12 }]} numberOfLines={1}>
              {row.recipient_email}
            </Text>
          </View>
          <View style={[styles.badge, { backgroundColor: cfg.bg }]}>
            <Feather name={cfg.icon} size={11} color={cfg.color} />
            <Text style={[styles.badgeText, { color: cfg.color }]}>{cfg.label}</Text>
          </View>
        </View>

        <View style={styles.metaRow}>
          <Text style={[styles.metaLabel, { color: theme.textFaint }]}>
            Attempt{row.attempts === 1 ? '' : 's'}
          </Text>
          <Text style={[styles.metaValue, { color: theme.text }]}>
            {row.attempts} · {whenStr || '—'}
          </Text>
        </View>
        <View style={styles.metaRow}>
          <Text style={[styles.metaLabel, { color: theme.textFaint }]}>Reference</Text>
          <Text style={[styles.metaValue, { color: theme.text, fontSize: 12, maxWidth: '70%' }]} numberOfLines={1} ellipsizeMode="middle">
            {row.payout_reference}
          </Text>
        </View>
        {row.error ? (
          <View style={[styles.errorBox, { backgroundColor: 'rgba(239,68,68,0.08)', borderColor: 'rgba(239,68,68,0.25)' }]}>
            <Text style={[styles.errorLabel, { color: '#ef4444' }]}>Last error</Text>
            <Text style={[styles.errorText, { color: theme.text }]} numberOfLines={4}>
              {row.error}
            </Text>
          </View>
        ) : null}

        <Pressable
          onPress={() => handleResend(row)}
          disabled={sending || isQueued}
          style={({ pressed }) => [
            styles.resendBtn,
            { backgroundColor: theme.primary },
            (sending || isQueued || pressed) && { opacity: 0.55 },
          ]}
        >
          {sending ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <>
              <Feather name={isQueued ? 'clock' : 'refresh-cw'} size={14} color="#fff" />
              <Text style={styles.resendText}>
                {isQueued ? 'Retry queued' : 'Resend now'}
              </Text>
            </>
          )}
        </Pressable>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.filterRow}>
        {(['attention', 'all'] as const).map((key) => {
          const active = filter === key;
          return (
            <Pressable
              key={key}
              onPress={() => setFilter(key)}
              style={[
                styles.filterChip,
                { borderColor: theme.surface2, backgroundColor: theme.card },
                active && { borderColor: theme.primary, backgroundColor: theme.primary + '20' },
              ]}
            >
              <Text style={{ fontSize: 13, fontWeight: '700', color: active ? theme.primary : theme.textMuted }}>
                {key === 'attention' ? 'Needs attention' : 'All recent'}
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
        ) : rows.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="inbox" size={32} color={theme.textFaint} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              {filter === 'attention'
                ? 'All payout receipts have been delivered. Nothing to look at.'
                : 'No payout receipts have been sent yet.'}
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
  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 12 },
  filterChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  card: { borderRadius: 14, padding: 16, marginBottom: 12 },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12, gap: 12 },
  amount: { fontSize: 18, fontWeight: '800' },
  subtext: { fontSize: 13, marginTop: 2 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '700' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  metaLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  metaValue: { fontSize: 13, fontWeight: '500' },
  errorBox: { marginTop: 10, padding: 10, borderRadius: 10, borderWidth: 1 },
  errorLabel: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 4 },
  errorText: { fontSize: 12, lineHeight: 16, fontFamily: undefined },
  resendBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11, borderRadius: 10, marginTop: 12 },
  resendText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  empty: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyText: { fontSize: 14, textAlign: 'center', maxWidth: 280, lineHeight: 20 },
});
