import React, { useEffect, useState, useCallback } from 'react';
import {
  View,
  ScrollView,
  Pressable,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Modal,
  Switch,
} from 'react-native';
import { Feather } from '../../components/VectorIcons';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { Spacing, BorderRadius } from '../../constants/theme';
import {
  getAffiliatesWithUnpaidReferrals,
  recordAffiliatePayout,
  getRecentAffiliatePayouts,
  voidAffiliatePayout,
  getRecentAffiliatePayoutVoids,
  notifyAffiliateMissingPayoutMethod,
  COMMISSION_TABLE,
  type AffiliateWithUnpaid,
  type AffiliatePayoutMethod,
  type AdminPayoutRow,
  type AffiliatePayoutVoidRow,
} from '../../services/affiliateService';

import { palette } from '../../constants/tokens';
type ScreenView = 'list' | 'detail';
type ListTab = 'active' | 'voided';

const METHODS: Array<{ value: AffiliatePayoutMethod; label: string }> = [
  { value: 'paypal', label: 'PayPal' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'in_app_credit', label: 'In-App Credit' },
];

const methodLabel = (m: AffiliatePayoutMethod | string | null | undefined) =>
  METHODS.find((x) => x.value === m)?.label || (m ? String(m) : '—');

const formatPayoutDate = (d: string) => {
  if (!d) return '-';
  try {
    return new Date(d).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return d;
  }
};

const WARN_BG = '#fef3c7';
const WARN_FG = '#b45309';
const WARN_BORDER = '#f59e0b';

export default function AdminAffiliatePayoutsScreen() {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { alert, confirm } = useConfirm();
  const { user } = useAuth();
  const adminUser = user;

  const [view, setView] = useState<ScreenView>('list');
  const [tab, setTab] = useState<ListTab>('active');
  const [rows, setRows] = useState<AffiliateWithUnpaid[]>([]);
  const [recentPayouts, setRecentPayouts] = useState<AdminPayoutRow[]>([]);
  const [recentVoids, setRecentVoids] = useState<AffiliatePayoutVoidRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [voidTarget, setVoidTarget] = useState<AdminPayoutRow | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const [selected, setSelected] = useState<AffiliateWithUnpaid | null>(null);
  const [selectedReferralIds, setSelectedReferralIds] = useState<Set<string>>(new Set());
  const [method, setMethod] = useState<AffiliatePayoutMethod>('paypal');
  const [reference, setReference] = useState('');
  const [destination, setDestination] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [acknowledgedNoMethod, setAcknowledgedNoMethod] = useState(false);
  const [notifyingId, setNotifyingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [data, recent, voids] = await Promise.all([
        getAffiliatesWithUnpaidReferrals(),
        getRecentAffiliatePayouts(20),
        getRecentAffiliatePayoutVoids(20),
      ]);
      setRows(data);
      setRecentPayouts(recent);
      setRecentVoids(voids);
    } catch (e) {
      console.error('[AdminPayouts] load error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const missingMethodCount = rows.filter((r) => !r.affiliate.payout_method).length;

  const openDetail = (row: AffiliateWithUnpaid) => {
    setSelected(row);
    setSelectedReferralIds(new Set(row.qualifiedReferrals.map((r) => r.id)));
    setMethod((row.affiliate.payout_method as AffiliatePayoutMethod) || 'paypal');
    setReference('');
    setDestination(row.affiliate.paypal_email || '');
    setNotes('');
    setAcknowledgedNoMethod(false);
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

  const handleNotify = async (row: AffiliateWithUnpaid) => {
    if (!adminUser?.id) return;
    setNotifyingId(row.affiliate.id);
    try {
      await notifyAffiliateMissingPayoutMethod(row.affiliate.id, adminUser.id);
      await alert({
        title: 'Reminder sent',
        message: `Asked ${row.user.full_name || 'this affiliate'} to set a payout method.`,
        variant: 'success',
      });
    } catch (e: any) {
      await alert({
        title: 'Could not send reminder',
        message: e?.message || 'Try again later.',
        variant: 'warning',
      });
    } finally {
      setNotifyingId(null);
    }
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
    const noMethod = !selected.affiliate.payout_method;
    if (noMethod && !acknowledgedNoMethod) {
      await alert({
        title: 'Confirm payout method',
        message: 'This affiliate has no payout method on file. Toggle the acknowledgement to confirm you verified their preference directly before submitting.',
        variant: 'warning',
      });
      return;
    }
    const amount = computeAmount();
    const ok = await confirm({
      title: 'Record payout?',
      message: `Mark ${ids.length} referral${ids.length === 1 ? '' : 's'} as paid for $${amount.toFixed(2)} via ${methodLabel(method)}. The affiliate will be emailed a receipt.`,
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

  const openVoidPrompt = (payout: AdminPayoutRow) => {
    setVoidTarget(payout);
    setVoidReason('');
  };

  const closeVoidPrompt = () => {
    setVoidTarget(null);
    setVoidReason('');
  };

  const submitVoid = async () => {
    if (!voidTarget) return;
    const reason = voidReason.trim();
    if (reason.length < 3) {
      await alert({
        title: 'Reason required',
        message: 'Enter a short reason (at least 3 characters) so other admins know why this payout was voided.',
        variant: 'warning',
      });
      return;
    }
    const payout = voidTarget;
    setVoidingId(payout.id);
    try {
      await voidAffiliatePayout({
        payoutId: payout.id,
        reason,
        voidedByUserId: user?.id ?? null,
        voidedByName: (user as any)?.full_name || (user as any)?.email || null,
      });
      setRecentPayouts((prev) => prev.filter((p) => p.id !== payout.id));
      closeVoidPrompt();
      await alert({
        title: 'Payout voided',
        message: 'The referrals were moved back to qualified and the void is now in the audit log.',
        variant: 'success',
      });
      setLoading(true);
      load();
    } catch (e: any) {
      await alert({
        title: 'Could not void payout',
        message: e?.message || 'Unknown error',
        variant: 'warning',
      });
    } finally {
      setVoidingId(null);
    }
  };

  const renderRecentPayouts = () => (
    <>
      <View style={styles.headerCard}>
        <Feather name="rotate-ccw" size={20} color="#ef4444" />
        <View style={{ flex: 1 }}>
          <ThemedText style={styles.headerTitle}>Recently Recorded Payouts</ThemedText>
          <ThemedText style={styles.headerSub}>
            Void a payout if it was recorded by mistake.
          </ThemedText>
        </View>
      </View>

      {recentPayouts.length === 0 ? (
        <View style={styles.emptyCard}>
          <Feather name="inbox" size={28} color={theme.textFaint} />
          <ThemedText style={styles.emptyText}>
            No payouts have been recorded yet.
          </ThemedText>
        </View>
      ) : (
        recentPayouts.map((p) => {
          const isVoiding = voidingId === p.id;
          return (
            <View key={p.id} style={styles.payoutCard}>
              <View style={styles.payoutTopRow}>
                <View style={{ flex: 1 }}>
                  <ThemedText style={styles.payoutAmount}>${(p.amount || 0).toFixed(2)}</ThemedText>
                  <ThemedText style={styles.payoutMeta} numberOfLines={1}>
                    {p.affiliate_code || 'Unknown affiliate'} · {p.referral_count || 0} referral{p.referral_count === 1 ? '' : 's'}
                  </ThemedText>
                </View>
                <View style={styles.methodPillRecent}>
                  <ThemedText style={styles.methodPillTextRecent}>{methodLabel(p.method)}</ThemedText>
                </View>
              </View>
              <View style={styles.payoutDetailRow}>
                <Feather name="hash" size={12} color={theme.textFaint} />
                <ThemedText style={styles.payoutDetailText} numberOfLines={1}>{p.reference}</ThemedText>
              </View>
              <View style={styles.payoutDetailRow}>
                <Feather name="clock" size={12} color={theme.textFaint} />
                <ThemedText style={styles.payoutDetailText}>{formatPayoutDate(p.paid_at)}</ThemedText>
              </View>
              <Pressable
                style={[styles.voidBtn, isVoiding && { opacity: 0.6 }]}
                onPress={() => openVoidPrompt(p)}
                disabled={isVoiding}
              >
                {isVoiding ? (
                  <ActivityIndicator size="small" color="#ef4444" />
                ) : (
                  <>
                    <Feather name="rotate-ccw" size={14} color="#ef4444" />
                    <ThemedText style={styles.voidBtnText}>Void payout</ThemedText>
                  </>
                )}
              </Pressable>
            </View>
          );
        })
      )}
    </>
  );

  const renderTabs = () => (
    <View style={styles.tabRow}>
      <Pressable
        style={[styles.tabBtn, tab === 'active' && styles.tabBtnActive]}
        onPress={() => setTab('active')}
      >
        <ThemedText style={[styles.tabBtnText, tab === 'active' && styles.tabBtnTextActive]}>
          Active
        </ThemedText>
      </Pressable>
      <Pressable
        style={[styles.tabBtn, tab === 'voided' && styles.tabBtnActive]}
        onPress={() => setTab('voided')}
      >
        <ThemedText style={[styles.tabBtnText, tab === 'voided' && styles.tabBtnTextActive]}>
          Voided{recentVoids.length ? ` (${recentVoids.length})` : ''}
        </ThemedText>
      </Pressable>
    </View>
  );

  const renderVoidedList = () => (
    <>
      <View style={styles.headerCard}>
        <Feather name="slash" size={20} color="#ef4444" />
        <View style={{ flex: 1 }}>
          <ThemedText style={styles.headerTitle}>Recently Voided Payouts</ThemedText>
          <ThemedText style={styles.headerSub}>
            Audit trail of payouts admins have voided, with the reason given.
          </ThemedText>
        </View>
      </View>

      {recentVoids.length === 0 ? (
        <View style={styles.emptyCard}>
          <Feather name="check-circle" size={28} color={theme.textFaint} />
          <ThemedText style={styles.emptyText}>
            No payouts have been voided.
          </ThemedText>
        </View>
      ) : (
        recentVoids.map((v) => (
          <View key={v.id} style={styles.voidedCard}>
            <View style={styles.payoutTopRow}>
              <View style={{ flex: 1 }}>
                <ThemedText style={styles.payoutAmount}>${v.amount.toFixed(2)}</ThemedText>
                <ThemedText style={styles.payoutMeta} numberOfLines={1}>
                  {v.affiliate_code || 'Unknown affiliate'} · {v.referral_count} referral{v.referral_count === 1 ? '' : 's'}
                </ThemedText>
              </View>
              <View style={[styles.methodPillRecent, { backgroundColor: 'rgba(239,68,68,0.15)' }]}>
                <ThemedText style={[styles.methodPillTextRecent, { color: '#ef4444' }]}>VOIDED</ThemedText>
              </View>
            </View>
            <View style={styles.payoutDetailRow}>
              <Feather name="hash" size={12} color={theme.textFaint} />
              <ThemedText style={styles.payoutDetailText} numberOfLines={1}>{v.reference}</ThemedText>
            </View>
            <View style={styles.payoutDetailRow}>
              <Feather name="user" size={12} color={theme.textFaint} />
              <ThemedText style={styles.payoutDetailText} numberOfLines={1}>
                Voided by {v.voided_by_name || 'Admin'}
              </ThemedText>
            </View>
            <View style={styles.payoutDetailRow}>
              <Feather name="clock" size={12} color={theme.textFaint} />
              <ThemedText style={styles.payoutDetailText}>{formatPayoutDate(v.voided_at)}</ThemedText>
            </View>
            <View style={styles.reasonBox}>
              <ThemedText style={styles.reasonLabel}>Reason</ThemedText>
              <ThemedText style={styles.reasonText}>{v.reason}</ThemedText>
            </View>
          </View>
        ))
      )}
    </>
  );

  const renderList = () => (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: Spacing.md }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={theme.text} />}
    >
      {renderTabs()}

      {tab === 'voided' ? (
        <>
          {loading ? <ActivityIndicator color={theme.text} style={{ marginTop: 40 }} /> : renderVoidedList()}
          <View style={{ height: 40 }} />
        </>
      ) : (
      <>
      <View style={styles.headerCard}>
        <Feather name="dollar-sign" size={20} color="#22c55e" />
        <View style={{ flex: 1 }}>
          <ThemedText style={styles.headerTitle}>Pending Payouts</ThemedText>
          <ThemedText style={styles.headerSub}>
            Affiliates with qualified referrals awaiting payment.
          </ThemedText>
        </View>
      </View>

      {!loading && missingMethodCount > 0 ? (
        <View style={styles.summaryWarn}>
          <Feather name="alert-triangle" size={16} color={WARN_FG} />
          <ThemedText style={styles.summaryWarnText}>
            {missingMethodCount} affiliate{missingMethodCount === 1 ? '' : 's'} {missingMethodCount === 1 ? 'has' : 'have'} no payout method on file
          </ThemedText>
        </View>
      ) : null}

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
        rows.map((row) => {
          const noMethod = !row.affiliate.payout_method;
          const isNotifying = notifyingId === row.affiliate.id;
          return (
            <Pressable
              key={row.affiliate.id}
              style={[styles.affiliateCard, noMethod && styles.affiliateCardWarn]}
              onPress={() => openDetail(row)}
            >
              <View style={styles.affiliateCardTop}>
                <View style={{ flex: 1 }}>
                  <ThemedText style={styles.affName}>
                    {row.user.full_name || 'Affiliate'}
                  </ThemedText>
                  <ThemedText style={styles.affMeta}>
                    {row.user.email || row.affiliate.affiliate_code}
                  </ThemedText>
                  <ThemedText style={styles.affMeta}>
                    {row.qualifiedReferrals.length} qualified referral{row.qualifiedReferrals.length === 1 ? '' : 's'}
                    {row.affiliate.payout_method ? ` · ${methodLabel(row.affiliate.payout_method as AffiliatePayoutMethod)}` : ' · No method set'}
                  </ThemedText>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <ThemedText style={styles.affAmount}>${row.totalOwed.toFixed(2)}</ThemedText>
                  <Feather name="chevron-right" size={18} color={theme.textFaint} />
                </View>
              </View>

              {noMethod ? (
                <View style={styles.warnBanner}>
                  <Feather name="alert-triangle" size={14} color={WARN_FG} />
                  <ThemedText style={styles.warnBannerText}>
                    No payout method on file — confirm preference before paying
                  </ThemedText>
                </View>
              ) : (
                <View style={styles.methodPill}>
                  <Feather name="credit-card" size={12} color={theme.textFaint} />
                  <ThemedText style={[styles.methodPillText, { color: theme.textFaint }]}>
                    {methodLabel(row.affiliate.payout_method)}
                    {row.affiliate.payout_method === 'paypal' && row.affiliate.paypal_email
                      ? ` • ${row.affiliate.paypal_email}`
                      : ''}
                  </ThemedText>
                </View>
              )}

              {noMethod ? (
                <Pressable
                  onPress={(e) => { e.stopPropagation?.(); handleNotify(row); }}
                  disabled={isNotifying}
                  style={({ pressed }) => [
                    styles.notifyBtn,
                    (pressed || isNotifying) && { opacity: 0.7 },
                  ]}
                >
                  {isNotifying ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <>
                      <Feather name="mail" size={12} color="#fff" />
                      <ThemedText style={styles.notifyBtnText}>Ask to set method</ThemedText>
                    </>
                  )}
                </Pressable>
              ) : null}
            </Pressable>
          );
        })
      )}

      <View style={{ height: Spacing.lg }} />
      {!loading ? renderRecentPayouts() : null}
      <View style={{ height: 40 }} />
      </>
      )}
    </ScrollView>
  );

  const renderDetail = () => {
    if (!selected) return null;
    const amount = computeAmount();
    const noMethod = !selected.affiliate.payout_method;
    const submitDisabled = submitting || amount <= 0 || (noMethod && !acknowledgedNoMethod);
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

        {noMethod ? (
          <View style={styles.warnBox}>
            <View style={styles.warnHead}>
              <Feather name="alert-triangle" size={18} color={WARN_FG} />
              <ThemedText style={styles.warnTitle}>No payout method on file</ThemedText>
            </View>
            <ThemedText style={styles.warnBody}>
              This affiliate has not chosen how they want to be paid. Confirm their preference
              (PayPal email, bank transfer details, or in-app credit) directly with them before
              submitting, otherwise money may go to the wrong place.
            </ThemedText>
            <View style={styles.ackRow}>
              <Switch
                value={acknowledgedNoMethod}
                onValueChange={setAcknowledgedNoMethod}
                trackColor={{ false: '#d1d5db', true: WARN_BORDER }}
                thumbColor="#fff"
              />
              <ThemedText style={styles.ackText}>
                I confirmed the payout method directly with this affiliate.
              </ThemedText>
            </View>
            <Pressable
              onPress={() => handleNotify(selected)}
              disabled={notifyingId === selected.affiliate.id}
              style={({ pressed }) => [
                styles.notifyBtnInline,
                (pressed || notifyingId === selected.affiliate.id) && { opacity: 0.7 },
              ]}
            >
              {notifyingId === selected.affiliate.id ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <Feather name="mail" size={13} color="#fff" />
                  <ThemedText style={styles.notifyBtnText}>Ask affiliate to set a method</ThemedText>
                </>
              )}
            </Pressable>
          </View>
        ) : null}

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
          style={[styles.submitBtn, submitDisabled && { opacity: 0.5 }]}
          onPress={handleSubmit}
          disabled={submitDisabled}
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
        {noMethod && !acknowledgedNoMethod ? (
          <ThemedText style={styles.submitHelper}>
            Toggle the acknowledgement above to enable submission.
          </ThemedText>
        ) : null}
        <View style={{ height: 60 }} />
      </ScrollView>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      {view === 'list' ? renderList() : renderDetail()}
      <Modal
        visible={!!voidTarget}
        transparent
        animationType="fade"
        onRequestClose={closeVoidPrompt}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <ThemedText style={styles.modalTitle}>Void payout?</ThemedText>
            {voidTarget ? (
              <ThemedText style={styles.modalBody}>
                {`Voiding $${(voidTarget.amount || 0).toFixed(2)} for ${voidTarget.affiliate_code || 'this affiliate'} ` +
                  `will reset ${voidTarget.referral_count || 0} referral(s) back to qualified and remove this payout. ` +
                  `Receipt emails already sent will not be recalled.`}
              </ThemedText>
            ) : null}
            <ThemedText style={styles.modalLabel}>Reason (required)</ThemedText>
            <TextInput
              style={[styles.input, { height: 90, textAlignVertical: 'top' }]}
              value={voidReason}
              onChangeText={setVoidReason}
              placeholder="e.g., wrong amount, duplicate entry, refunded by PayPal"
              placeholderTextColor={theme.textFaint}
              multiline
              autoFocus
              maxLength={500}
            />
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalBtn, styles.modalCancelBtn]}
                onPress={closeVoidPrompt}
                disabled={!!voidingId}
              >
                <ThemedText style={styles.modalCancelText}>Cancel</ThemedText>
              </Pressable>
              <Pressable
                style={[
                  styles.modalBtn,
                  styles.modalConfirmBtn,
                  (!!voidingId || voidReason.trim().length < 3) && { opacity: 0.5 },
                ]}
                onPress={submitVoid}
                disabled={!!voidingId || voidReason.trim().length < 3}
              >
                {voidingId ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <ThemedText style={styles.modalConfirmText}>Void Payout</ThemedText>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
  summaryWarn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: WARN_BG,
    borderColor: WARN_BORDER,
    borderWidth: 1,
    borderRadius: BorderRadius.medium,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: Spacing.md,
  },
  summaryWarnText: { color: WARN_FG, fontSize: 13, fontWeight: '700', flex: 1 },
  emptyCard: {
    backgroundColor: theme.card,
    borderRadius: BorderRadius.large,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: 10,
  },
  emptyText: { fontSize: 14, color: theme.textFaint, textAlign: 'center', maxWidth: 260 },
  affiliateCard: {
    backgroundColor: theme.card,
    borderRadius: BorderRadius.large,
    padding: Spacing.md,
    marginBottom: 8,
    gap: 10,
  },
  affiliateCardWarn: {
    backgroundColor: WARN_BG,
    borderWidth: 1.5,
    borderColor: WARN_BORDER,
  },
  affiliateCardTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  affName: { fontSize: 15, fontWeight: '700', color: theme.text },
  affMeta: { fontSize: 12, color: theme.textFaint, marginTop: 2 },
  affAmount: { fontSize: 18, fontWeight: '800', color: '#22c55e', marginBottom: 4 },
  methodPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  methodPillText: { fontSize: 11, fontWeight: '600' },
  warnBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fde68a',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  warnBannerText: { color: WARN_FG, fontSize: 12, fontWeight: '700', flex: 1 },
  notifyBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: WARN_FG,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  notifyBtnInline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: WARN_FG,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 6,
  },
  notifyBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: Spacing.md },
  detailHeader: {
    backgroundColor: theme.card,
    borderRadius: BorderRadius.large,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  warnBox: {
    backgroundColor: WARN_BG,
    borderColor: WARN_BORDER,
    borderWidth: 1.5,
    borderRadius: BorderRadius.large,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    gap: 10,
  },
  warnHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  warnTitle: { color: WARN_FG, fontWeight: '800', fontSize: 14 },
  warnBody: { color: WARN_FG, fontSize: 13, lineHeight: 18 },
  ackRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  ackText: { color: WARN_FG, fontWeight: '600', fontSize: 13, flex: 1 },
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
  methodBtnActive: { backgroundColor: palette.coral },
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
  submitHelper: {
    color: WARN_FG,
    fontSize: 12,
    textAlign: 'center',
    fontStyle: 'italic',
    marginTop: 8,
  },
  payoutCard: {
    backgroundColor: theme.card,
    borderRadius: BorderRadius.large,
    padding: Spacing.md,
    marginBottom: 8,
    gap: 6,
  },
  payoutTopRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  payoutAmount: { fontSize: 18, fontWeight: '800', color: theme.text },
  payoutMeta: { fontSize: 12, color: theme.textFaint, marginTop: 2 },
  methodPillRecent: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: theme.surface2 },
  methodPillTextRecent: { fontSize: 11, fontWeight: '700', color: theme.textMuted },
  payoutDetailRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  payoutDetailText: { fontSize: 12, color: theme.textFaint, flex: 1 },
  voidBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: BorderRadius.medium,
    backgroundColor: 'rgba(239,68,68,0.12)',
    marginTop: 6,
  },
  voidBtnText: { fontSize: 13, fontWeight: '700', color: '#ef4444' },
  tabRow: {
    flexDirection: 'row',
    backgroundColor: theme.surface2,
    borderRadius: BorderRadius.medium,
    padding: 4,
    marginBottom: Spacing.md,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: BorderRadius.small,
    alignItems: 'center',
  },
  tabBtnActive: { backgroundColor: theme.card },
  tabBtnText: { fontSize: 13, fontWeight: '600', color: theme.textMuted },
  tabBtnTextActive: { color: theme.text },
  voidedCard: {
    backgroundColor: theme.card,
    borderRadius: BorderRadius.large,
    padding: Spacing.md,
    marginBottom: 8,
    gap: 6,
    borderLeftWidth: 3,
    borderLeftColor: '#ef4444',
  },
  reasonBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: BorderRadius.small,
    backgroundColor: theme.surface2,
  },
  reasonLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.textFaint,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  reasonText: { fontSize: 13, color: theme.text, lineHeight: 18 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.md,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: theme.card,
    borderRadius: BorderRadius.large,
    padding: Spacing.lg,
    gap: 10,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.text },
  modalBody: { fontSize: 13, color: theme.textMuted, lineHeight: 19 },
  modalLabel: { fontSize: 12, fontWeight: '700', color: theme.text, marginTop: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  modalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: BorderRadius.medium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtn: { backgroundColor: theme.surface2 },
  modalCancelText: { fontSize: 14, fontWeight: '700', color: theme.text },
  modalConfirmBtn: { backgroundColor: '#ef4444' },
  modalConfirmText: { fontSize: 14, fontWeight: '700', color: '#fff' },
});
