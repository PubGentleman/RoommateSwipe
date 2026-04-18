import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  ScrollView,
  Pressable,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Feather } from '../../components/VectorIcons';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useConfirm } from '../../contexts/ConfirmContext';
import { Spacing, BorderRadius } from '../../constants/theme';
import {
  getAffiliatesWithUnpaidReferrals,
  recordAffiliatePayout,
  COMMISSION_TABLE,
  type AffiliateWithUnpaid,
  type AffiliatePayoutMethod,
} from '../../services/affiliateService';

type ScreenView = 'list' | 'detail';

const METHODS: Array<{ value: AffiliatePayoutMethod; label: string }> = [
  { value: 'paypal', label: 'PayPal' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'in_app_credit', label: 'In-App Credit' },
];

export default function AdminAffiliatePayoutsScreen() {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { alert, confirm } = useConfirm();

  const [view, setView] = useState<ScreenView>('list');
  const [rows, setRows] = useState<AffiliateWithUnpaid[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [selected, setSelected] = useState<AffiliateWithUnpaid | null>(null);
  const [selectedReferralIds, setSelectedReferralIds] = useState<Set<string>>(new Set());
  const [method, setMethod] = useState<AffiliatePayoutMethod>('paypal');
  const [reference, setReference] = useState('');
  const [destination, setDestination] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await getAffiliatesWithUnpaidReferrals();
      setRows(data);
    } catch (e) {
      console.error('[AdminPayouts] load error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openDetail = (row: AffiliateWithUnpaid) => {
    setSelected(row);
    setSelectedReferralIds(new Set(row.qualifiedReferrals.map((r) => r.id)));
    setMethod((row.affiliate.payout_method as AffiliatePayoutMethod) || 'paypal');
    setReference('');
    setDestination(row.affiliate.paypal_email || '');
    setNotes('');
    setView('detail');
  };

  const toggleReferral = (id: string) => {
    setSelectedReferralIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const computeAmount = (): number => {
    if (!selected) return 0;
    const total = selected.qualifiedReferrals
      .filter((r) => selectedReferralIds.has(r.id))
      .reduce((s, r) => s + (r.commission || 0), 0);
    return Math.round(total * 100) / 100;
  };

  const handleSubmit = async () => {
    if (!selected) return;
    const ids = Array.from(selectedReferralIds);
    if (ids.length === 0) {
      await alert({ title: 'Select referrals', message: 'Pick at least one referral to mark as paid.', variant: 'warning' });
      return;
    }
    if (!reference.trim()) {
      await alert({ title: 'Missing reference', message: 'Enter the transaction reference (e.g., PayPal txn id).', variant: 'warning' });
      return;
    }
    const amount = computeAmount();
    const ok = await confirm({
      title: 'Record payout?',
      message: `Mark ${ids.length} referral${ids.length === 1 ? '' : 's'} as paid for $${amount.toFixed(2)} via ${METHODS.find((m) => m.value === method)?.label}. The affiliate will be emailed a receipt.`,
      confirmText: 'Record Payout',
      cancelText: 'Cancel',
      variant: 'info',
    });
    if (!ok) return;

    setSubmitting(true);
    try {
      const result = await recordAffiliatePayout({
        affiliateId: selected.affiliate.id,
        referralIds: ids,
        method,
        reference: reference.trim(),
        amount,
        destination: destination.trim() || null,
        notes: notes.trim() || null,
      });
      const emailNote = result.emailSent
        ? 'Receipt email sent to the affiliate.'
        : result.emailQueued
          ? 'Payout recorded; receipt email is queued for delivery.'
          : `Payout recorded, but the receipt email did not send${result.emailMessage ? `: ${result.emailMessage}` : '.'}`;
      await alert({
        title: 'Payout recorded',
        message: `$${amount.toFixed(2)} marked as paid. ${emailNote}`,
        variant: 'success',
      });
      setView('list');
      setSelected(null);
      setLoading(true);
      load();
    } catch (e: any) {
      await alert({ title: 'Could not record payout', message: e?.message || 'Unknown error', variant: 'warning' });
    } finally {
      setSubmitting(false);
    }
  };

  const renderList = () => (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: Spacing.md }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.text} />}
    >
      <View style={styles.headerCard}>
        <Feather name="dollar-sign" size={20} color="#22c55e" />
        <View style={{ flex: 1 }}>
          <ThemedText style={styles.headerTitle}>Pending Payouts</ThemedText>
          <ThemedText style={styles.headerSub}>
            Affiliates with qualified referrals awaiting payment.
          </ThemedText>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator color={theme.text} style={{ marginTop: 40 }} />
      ) : rows.length === 0 ? (
        <View style={styles.emptyCard}>
          <Feather name="check-circle" size={32} color={theme.textFaint} />
          <ThemedText style={styles.emptyText}>
            All caught up. No qualified referrals are waiting on payout.
          </ThemedText>
        </View>
      ) : (
        rows.map((row) => (
          <Pressable key={row.affiliate.id} style={styles.affiliateCard} onPress={() => openDetail(row)}>
            <View style={{ flex: 1 }}>
              <ThemedText style={styles.affName}>
                {row.user.full_name || 'Affiliate'}
              </ThemedText>
              <ThemedText style={styles.affMeta}>
                {row.user.email || row.affiliate.affiliate_code}
              </ThemedText>
              <ThemedText style={styles.affMeta}>
                {row.qualifiedReferrals.length} qualified referral{row.qualifiedReferrals.length === 1 ? '' : 's'}
                {row.affiliate.payout_method ? ` · ${METHODS.find((m) => m.value === row.affiliate.payout_method)?.label}` : ' · No method set'}
              </ThemedText>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <ThemedText style={styles.affAmount}>${row.totalOwed.toFixed(2)}</ThemedText>
              <Feather name="chevron-right" size={18} color={theme.textFaint} />
            </View>
          </Pressable>
        ))
      )}
      <View style={{ height: 40 }} />
    </ScrollView>
  );

  const renderDetail = () => {
    if (!selected) return null;
    const amount = computeAmount();
    return (
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: Spacing.md }}>
        <Pressable style={styles.backRow} onPress={() => setView('list')}>
          <Feather name="chevron-left" size={20} color={theme.text} />
          <ThemedText style={{ color: theme.text, fontSize: 15, fontWeight: '600' }}>Back</ThemedText>
        </Pressable>

        <View style={styles.detailHeader}>
          <ThemedText style={styles.affName}>{selected.user.full_name || 'Affiliate'}</ThemedText>
          <ThemedText style={styles.affMeta}>{selected.user.email}</ThemedText>
          <ThemedText style={styles.affMeta}>Code: {selected.affiliate.affiliate_code}</ThemedText>
        </View>

        <ThemedText style={styles.sectionTitle}>Referrals to include</ThemedText>
        {selected.qualifiedReferrals.map((r) => {
          const checked = selectedReferralIds.has(r.id);
          const planLabel = COMMISSION_TABLE[r.plan]?.label || r.plan;
          return (
            <Pressable key={r.id} style={styles.referralRow} onPress={() => toggleReferral(r.id)}>
              <View style={[styles.checkbox, checked && styles.checkboxOn]}>
                {checked ? <Feather name="check" size={14} color="#fff" /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <ThemedText style={styles.refPlan}>{planLabel}</ThemedText>
                <ThemedText style={styles.refMeta}>
                  Qualified {r.qualification_date ? new Date(r.qualification_date).toLocaleDateString() : ''}
                </ThemedText>
              </View>
              <ThemedText style={styles.refAmount}>${(r.commission || 0).toFixed(2)}</ThemedText>
            </Pressable>
          );
        })}

        <View style={styles.totalCard}>
          <ThemedText style={styles.totalLabel}>Payout Amount</ThemedText>
          <ThemedText style={styles.totalAmount}>${amount.toFixed(2)}</ThemedText>
        </View>

        <ThemedText style={styles.sectionTitle}>Method</ThemedText>
        <View style={styles.methodRow}>
          {METHODS.map((m) => (
            <Pressable
              key={m.value}
              style={[styles.methodBtn, method === m.value && styles.methodBtnActive]}
              onPress={() => setMethod(m.value)}
            >
              <ThemedText style={[styles.methodBtnText, method === m.value && { color: '#fff' }]}>
                {m.label}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        <ThemedText style={styles.fieldLabel}>Destination (optional)</ThemedText>
        <TextInput
          style={styles.input}
          value={destination}
          onChangeText={setDestination}
          placeholder={method === 'paypal' ? 'PayPal email used' : 'Bank account / credit reference'}
          placeholderTextColor={theme.textFaint}
          autoCapitalize="none"
          autoCorrect={false}
        />

        <ThemedText style={styles.fieldLabel}>Transaction Reference</ThemedText>
        <TextInput
          style={styles.input}
          value={reference}
          onChangeText={setReference}
          placeholder="e.g., PayPal txn ID, ACH trace #, credit memo"
          placeholderTextColor={theme.textFaint}
          autoCapitalize="characters"
          autoCorrect={false}
        />

        <ThemedText style={styles.fieldLabel}>Notes (optional)</ThemedText>
        <TextInput
          style={[styles.input, { height: 70, textAlignVertical: 'top' }]}
          value={notes}
          onChangeText={setNotes}
          placeholder="Internal notes"
          placeholderTextColor={theme.textFaint}
          multiline
        />

        <Pressable
          style={[styles.submitBtn, (submitting || amount <= 0) && { opacity: 0.5 }]}
          onPress={handleSubmit}
          disabled={submitting || amount <= 0}
        >
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Feather name="check-circle" size={16} color="#fff" />
              <ThemedText style={styles.submitBtnText}>Mark as Paid</ThemedText>
            </>
          )}
        </Pressable>
        <View style={{ height: 60 }} />
      </ScrollView>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      {view === 'list' ? renderList() : renderDetail()}
    </View>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  headerCard: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: theme.card,
    borderRadius: BorderRadius.large,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    alignItems: 'center',
  },
  headerTitle: { fontSize: 16, fontWeight: '700', color: theme.text },
  headerSub: { fontSize: 13, color: theme.textFaint, marginTop: 2 },
  emptyCard: {
    backgroundColor: theme.card,
    borderRadius: BorderRadius.large,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: 10,
  },
  emptyText: { fontSize: 14, color: theme.textFaint, textAlign: 'center', maxWidth: 260 },
  affiliateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.card,
    borderRadius: BorderRadius.large,
    padding: Spacing.md,
    marginBottom: 8,
  },
  affName: { fontSize: 15, fontWeight: '700', color: theme.text },
  affMeta: { fontSize: 12, color: theme.textFaint, marginTop: 2 },
  affAmount: { fontSize: 18, fontWeight: '800', color: '#22c55e', marginBottom: 4 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: Spacing.md },
  detailHeader: {
    backgroundColor: theme.card,
    borderRadius: BorderRadius.large,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: Spacing.md,
    marginBottom: 8,
  },
  referralRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.card,
    borderRadius: BorderRadius.medium,
    padding: Spacing.md,
    marginBottom: 6,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: theme.surface3,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.surface2,
  },
  checkboxOn: { backgroundColor: '#22c55e', borderColor: '#22c55e' },
  refPlan: { fontSize: 14, fontWeight: '600', color: theme.text },
  refMeta: { fontSize: 12, color: theme.textFaint, marginTop: 2 },
  refAmount: { fontSize: 15, fontWeight: '700', color: '#22c55e' },
  totalCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: theme.card,
    borderRadius: BorderRadius.large,
    padding: Spacing.md,
    marginTop: Spacing.md,
    borderWidth: 1,
    borderColor: 'rgba(34,197,94,0.25)',
  },
  totalLabel: { fontSize: 13, fontWeight: '600', color: theme.textMuted, textTransform: 'uppercase', letterSpacing: 0.5 },
  totalAmount: { fontSize: 24, fontWeight: '800', color: '#22c55e' },
  methodRow: { flexDirection: 'row', gap: 8 },
  methodBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: BorderRadius.medium,
    backgroundColor: theme.surface2,
    alignItems: 'center',
  },
  methodBtnActive: { backgroundColor: '#ff6b5b' },
  methodBtnText: { fontSize: 13, fontWeight: '600', color: theme.textMuted },
  fieldLabel: { fontSize: 13, fontWeight: '600', color: theme.text, marginTop: Spacing.md, marginBottom: 6 },
  input: {
    backgroundColor: theme.surface2,
    borderColor: theme.surface3,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: theme.text,
  },
  submitBtn: {
    marginTop: Spacing.lg,
    backgroundColor: '#22c55e',
    paddingVertical: 14,
    borderRadius: BorderRadius.medium,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  submitBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
