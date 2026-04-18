import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, FlatList } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { Feather } from '../../components/VectorIcons';
import {
  getReferralsByPayoutId,
  getLatestPayoutReceipt,
  resendPayoutReceiptEmail,
  COMMISSION_TABLE,
  AffiliatePayout,
  AffiliateReferral,
  AffiliatePayoutEmail,
} from '../../services/affiliateService';
import { useTheme } from '@/hooks/useTheme';

const ACCENT = '#f59e0b';
const GREEN = '#22c55e';

type ParamList = {
  AffiliatePayoutDetail: { payout: AffiliatePayout };
};

const methodLabel = (m: AffiliatePayout['method']) => {
  if (m === 'paypal') return 'PayPal';
  if (m === 'bank_transfer') return 'Bank Transfer';
  if (m === 'in_app_credit') return 'In-App Credit';
  return '—';
};

export const AffiliatePayoutDetailScreen = () => {
  const { theme } = useTheme();
  const st = createSt(theme);
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<ParamList, 'AffiliatePayoutDetail'>>();
  const payout = route.params?.payout;

  const [referrals, setReferrals] = useState<AffiliateReferral[]>([]);
  const [loading, setLoading] = useState(true);
  const [receipt, setReceipt] = useState<AffiliatePayoutEmail | null>(null);
  const [resending, setResending] = useState(false);
  const [resendStatus, setResendStatus] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!payout?.id) { setLoading(false); return; }
      const [refs, latestReceipt] = await Promise.all([
        getReferralsByPayoutId(payout.id),
        getLatestPayoutReceipt(payout.id),
      ]);
      if (!cancelled) {
        setReferrals(refs);
        setReceipt(latestReceipt);
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [payout?.id]);

  const handleResend = async () => {
    if (!payout?.id || resending) return;
    setResending(true);
    setResendStatus(null);
    try {
      const res = await resendPayoutReceiptEmail(payout.id);
      setResendStatus(res.message || (res.sent ? 'Receipt re-sent.' : res.queued ? 'Receipt queued for delivery.' : 'Receipt request submitted.'));
      const latest = await getLatestPayoutReceipt(payout.id);
      setReceipt(latest);
    } catch (err: any) {
      setResendStatus(err?.message || 'Could not resend receipt.');
    } finally {
      setResending(false);
    }
  };

  const receiptStatusText = (() => {
    if (!receipt) return 'No receipt sent yet.';
    const when = receipt.sent_at || receipt.last_attempt_at || receipt.created_at;
    const whenStr = when ? new Date(when).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
    if (receipt.status === 'sent') return `Last sent to ${receipt.recipient_email} • ${whenStr}`;
    if (receipt.status === 'failed') return `Last attempt failed (${whenStr}). Tap to try again.`;
    if (receipt.status === 'abandoned') return `Delivery abandoned after ${receipt.attempts} attempt${receipt.attempts === 1 ? '' : 's'} (${whenStr}). Tap to try again.`;
    return `Queued for ${receipt.recipient_email} • ${whenStr}`;
  })();

  const retryQueued = receipt?.status === 'queued';
  const resendDisabled = resending || !payout?.id || retryQueued;

  const paidDate = payout?.paid_at
    ? new Date(payout.paid_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
    : '—';

  const renderReferral = ({ item }: { item: AffiliateReferral }) => {
    const planLabel = COMMISSION_TABLE[item.plan]?.label || item.plan;
    const name = item.referred_name || 'User';
    const display = name.split(' ').length > 1
      ? `${name.split(' ')[0]} ${name.split(' ')[1]?.[0] || ''}.`
      : name;
    return (
      <View style={st.refRow}>
        <View style={st.refAvatar}>
          <Feather name="user" size={14} color={ACCENT} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={st.refName}>{display}</Text>
          <Text style={st.refPlan}>{planLabel}</Text>
        </View>
        <Text style={st.refAmount}>${(item.commission || 0).toFixed(2)}</Text>
      </View>
    );
  };

  return (
    <View style={[st.container, { paddingTop: insets.top }]}>
      <View style={st.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8}>
          <Feather name="chevron-left" size={28} color={theme.text} />
        </Pressable>
        <Text style={st.headerTitle}>Payout Details</Text>
        <View style={{ width: 28 }} />
      </View>

      <FlatList
        data={referrals}
        keyExtractor={(it) => it.id}
        renderItem={renderReferral}
        contentContainerStyle={st.listContent}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
            <View style={st.summaryCard}>
              <Text style={st.summaryLabel}>TOTAL PAID</Text>
              <Text style={st.summaryAmount}>${(payout?.amount || 0).toFixed(2)}</Text>
              <View style={st.summaryRow}>
                <Text style={st.summaryRowLabel}>Date</Text>
                <Text style={st.summaryRowValue}>{paidDate}</Text>
              </View>
              <View style={st.summaryDivider} />
              <View style={st.summaryRow}>
                <Text style={st.summaryRowLabel}>Method</Text>
                <Text style={st.summaryRowValue}>{methodLabel(payout?.method)}</Text>
              </View>
              <View style={st.summaryDivider} />
              <View style={st.summaryRow}>
                <Text style={st.summaryRowLabel}>Reference</Text>
                <Text style={[st.summaryRowValue, { fontSize: 13 }]} numberOfLines={1}>
                  {payout?.reference || '—'}
                </Text>
              </View>
            </View>

            <View style={st.receiptCard}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={st.receiptTitle}>Email receipt</Text>
                <Text style={st.receiptStatus} numberOfLines={2}>{receiptStatusText}</Text>
                {resendStatus ? <Text style={st.receiptResult} numberOfLines={2}>{resendStatus}</Text> : null}
              </View>
              <Pressable
                onPress={handleResend}
                disabled={resendDisabled}
                style={({ pressed }) => [
                  st.resendBtn,
                  (resendDisabled || pressed) && { opacity: 0.5 },
                ]}
              >
                {resending ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <>
                    <Feather name={retryQueued ? 'clock' : 'mail'} size={14} color="#fff" />
                    <Text style={st.resendBtnText}>
                      {retryQueued ? 'Retry queued' : receipt ? 'Resend' : 'Send receipt'}
                    </Text>
                  </>
                )}
              </Pressable>
            </View>

            <Text style={st.sectionTitle}>
              Referrals included {referrals.length > 0 ? `(${referrals.length})` : ''}
            </Text>

            {loading ? (
              <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                <ActivityIndicator color={ACCENT} />
              </View>
            ) : null}
          </>
        }
        ListEmptyComponent={
          loading ? null : (
            <View style={st.emptyWrap}>
              <Feather name="inbox" size={28} color={theme.textSecondary} />
              <Text style={st.emptyText}>No referrals were linked to this payout.</Text>
            </View>
          )
        }
        ListFooterComponent={<View style={{ height: insets.bottom + 24 }} />}
      />
    </View>
  );
};

const createSt = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 17, fontWeight: '600', color: theme.text },
  listContent: { paddingHorizontal: 20, paddingTop: 8 },
  summaryCard: { backgroundColor: theme.card, borderRadius: 16, padding: 20, marginBottom: 16, borderWidth: 1, borderColor: 'rgba(245,158,11,0.15)' },
  summaryLabel: { fontSize: 11, fontWeight: '700', color: theme.textFaint, letterSpacing: 1.2, marginBottom: 6 },
  summaryAmount: { fontSize: 28, fontWeight: '800', color: GREEN, marginBottom: 14 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  summaryRowLabel: { fontSize: 13, color: theme.textMuted },
  summaryRowValue: { fontSize: 14, color: theme.text, fontWeight: '500', maxWidth: '65%' },
  summaryDivider: { height: 1, backgroundColor: theme.surface2, marginVertical: 4 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: theme.textMuted, marginBottom: 12, marginTop: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  refRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.card, borderRadius: 14, padding: 14, marginBottom: 8 },
  refAvatar: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center', marginRight: 10, backgroundColor: 'rgba(245,158,11,0.12)' },
  refName: { fontSize: 15, fontWeight: '600', color: theme.text },
  refPlan: { fontSize: 12, color: theme.textFaint, marginTop: 2 },
  refAmount: { fontSize: 16, fontWeight: '700', color: GREEN },
  receiptCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.card, borderRadius: 14, padding: 14, marginBottom: 16, borderWidth: 1, borderColor: 'rgba(245,158,11,0.15)' },
  receiptTitle: { fontSize: 14, fontWeight: '700', color: theme.text, marginBottom: 4 },
  receiptStatus: { fontSize: 12, color: theme.textMuted, lineHeight: 16 },
  receiptResult: { fontSize: 12, color: ACCENT, marginTop: 6 },
  resendBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: ACCENT, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, minWidth: 96, justifyContent: 'center' },
  resendBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  emptyWrap: { alignItems: 'center', paddingVertical: 32, gap: 10 },
  emptyText: { fontSize: 14, color: theme.textFaint, textAlign: 'center', maxWidth: 260 },
});
