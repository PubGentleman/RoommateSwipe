import { SubscriptionBoostSuperLines, SubscriptionBoostSuperSections } from '../../components/boost/BoostSuperPlanInfo';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { Wave2D3Shadow } from '../../components/Wave2D3Card';
import React, { useState } from 'react';
import { View, StyleSheet, Pressable, Text, ScrollView, Modal } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../../contexts/AuthContext';
import { useEntitlements } from '../../hooks/useEntitlements';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../../constants/tokens';
const ACCENT = palette.coral;
const ACCENT_DARK = ACCENT;

const CYCLE_LABELS: Record<string, string> = {
  monthly: 'Monthly',
  '3month': 'Every 3 Months',
  annual: 'Annual',
};

export const ManageSubscriptionScreen = () => {
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { user, cancelSubscriptionAtPeriodEnd, reactivateSubscription, getSubscriptionDetails } = useAuth();
  const [showCancelSheet, setShowCancelSheet] = useState(false);
  const [processing, setProcessing] = useState(false);

  const sub = user?.subscription;
  const plan = sub?.plan || 'basic';
  const status = sub?.status || 'active';
  const details = getSubscriptionDetails();
  const planName = plan.charAt(0).toUpperCase() + plan.slice(1);
  const isCancelling = status === 'cancelling' || status === 'cancelled';
  const { hostTier, renterTier, subscriptionSource, isAnyHost } = useEntitlements();

  const handleCancel = async () => {
    setShowCancelSheet(false);
    setProcessing(true);
    await new Promise(r => setTimeout(r, 1000));
    await cancelSubscriptionAtPeriodEnd();
    setProcessing(false);
  };

  const handleReactivate = async () => {
    setProcessing(true);
    await new Promise(r => setTimeout(r, 800));
    await reactivateSubscription();
    setProcessing(false);
  };

  // TODO(Batch 8): move the remaining Host pricing actions into Settings › Plans & billing › Manage subscription (S17).
  const previousHostPricing = (
    user?.hostType || user?.role === 'host' ? (
      <Pressable accessibilityRole="button" testID="manage-previous-host-pricing"
        style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 20, marginBottom: 12 }}
        onPress={() => navigation.navigate('HostPricing', { legacyManagement: true })}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: '#C62F28' }}>Billing cycles and plan options</Text>
      </Pressable>
    ) : null
  );

  if (plan === 'basic') {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => navigation.goBack()}>
            <Feather name="chevron-left" size={15} color={theme.textMuted} />
          </Pressable>
          <Text style={styles.headerTitle}>Manage Subscription</Text>
        </View>
        <ScrollView contentContainerStyle={[styles.emptyWrap, { flexGrow: 1, paddingHorizontal: 16, paddingBottom: insets.bottom + 30 }]}>
          <Feather name="credit-card" size={40} color={theme.textSecondary} />
          <Text style={styles.emptyText}>No active subscription</Text>
          <Text style={styles.emptySub}>You are on the free plan. Super messages are free during beta: every renter and host can send up to 5 a day (2 a day during the first 24 hours of a new account). Planned paid options — Free during beta · Coming soon: Plus $14.99/mo (3 a week), Elite $29.99/mo (7 a week), and packs of 3 for $2.99 or 10 for $7.99.</Text>
          <SubscriptionBoostSuperLines plan="free" style={{ alignSelf: 'stretch', marginTop: 12 }} />
          <SubscriptionBoostSuperSections plan="free" style={{ alignSelf: 'stretch', marginTop: 12 }} />
          {previousHostPricing}
        </ScrollView>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Feather name="chevron-left" size={15} color={theme.textMuted} />
        </Pressable>
        <Text style={styles.headerTitle}>Manage Subscription</Text>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={{ paddingBottom: insets.bottom + 30 }} showsVerticalScrollIndicator={false}>
        <View style={styles.planCard}>
          <View style={styles.planRow}>
            <View>
              <Text style={styles.planLabel}>Current Plan</Text>
              <Text style={styles.planName}>{planName}</Text>
            </View>
            <View style={styles.planBadge}>
              <Text style={styles.planBadgeText}>{isCancelling ? 'CANCELLING' : 'ACTIVE'}</Text>
            </View>
          </View>
          {isAnyHost && subscriptionSource === 'host' && renterTier !== 'free' ? (
            <View style={styles.bundleRow}>
              <Feather name="gift" size={12} color="#C62F28" />
              <Text style={styles.bundleRowText}>
                Includes Renter {renterTier === 'elite' ? 'Elite' : 'Plus'} access
              </Text>
            </View>
          ) : null}
          <View style={styles.divider} />
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Billing Cycle</Text>
            <Text style={styles.detailValue}>{CYCLE_LABELS[details.billingCycle] || 'Monthly'}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>{isCancelling ? 'Access Until' : 'Next Renewal'}</Text>
            <Text style={styles.detailValue}>{details.nextRenewalDate}</Text>
          </View>
          {!isCancelling ? (
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Renewal Amount</Text>
              <Text style={styles.detailValue}>${details.renewalAmount.toFixed(2)}</Text>
            </View>
          ) : null}
          <SubscriptionBoostSuperLines plan={plan} />
        </View>

        <SubscriptionBoostSuperSections plan={plan} style={{ marginBottom: 16 }} />

        {isCancelling ? (
          <View style={styles.cancellingCard}>
            <Feather name="info" size={16} color={ACCENT} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.cancellingTitle}>Subscription Ending</Text>
              <Text style={styles.cancellingBody}>
                Your {planName} plan ends on {details.nextRenewalDate}. You'll keep full access until then.
              </Text>
              <Pressable style={styles.reactivateBtn} onPress={handleReactivate} disabled={processing}>
                <LinearGradient colors={[ACCENT, ACCENT_DARK]} style={[StyleSheet.absoluteFill, { borderRadius: 10 }]} />
                <Text style={styles.reactivateBtnText}>{processing ? 'Processing...' : 'Resubscribe'}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.quickLinksRow}>
          <Pressable style={styles.quickLinkBtn} onPress={() => navigation.navigate('PlanComparison')}>
            <Feather name="columns" size={16} color={palette.amber} />
            <Text style={styles.quickLinkText}>Compare All Plans</Text>
            <Feather name="chevron-right" size={14} color={theme.textSecondary} />
          </Pressable>
          <Pressable style={styles.quickLinkBtn} onPress={() => navigation.navigate('BillingHistory')}>
            <Feather name="file-text" size={16} color="#4B5563" />
            <Text style={styles.quickLinkText}>Full Billing History</Text>
            <Feather name="chevron-right" size={14} color={theme.textSecondary} />
          </Pressable>
        </View>

        <Text style={styles.sectionLabel}>RECENT BILLING</Text>
        <Wave2D3Shadow style={{ marginBottom: 20 }}><View style={styles.historyCard}>
          {details.billingHistory.length > 0 ? (
            details.billingHistory.slice(0, 3).map((entry, i) => (
              <View key={i} style={[styles.historyRow, i < Math.min(details.billingHistory.length, 3) - 1 ? styles.historyRowBorder : null]}>
                <View>
                  <Text style={styles.historyDesc}>{entry.description}</Text>
                  <Text style={styles.historyDate}>
                    {new Date(entry.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  </Text>
                </View>
                <Text style={styles.historyAmount}>${entry.amount.toFixed(2)}</Text>
              </View>
            ))
          ) : (
            <View style={styles.historyEmpty}>
              <Text style={styles.historyEmptyText}>No billing history yet</Text>
            </View>
          )}
        </View></Wave2D3Shadow>

        {!isCancelling ? (
          <Pressable style={styles.cancelBtn} onPress={() => setShowCancelSheet(true)} disabled={processing}>
            <Feather name="x-circle" size={16} color="#B91C1C" />
            <Text style={styles.cancelBtnText}>{processing ? 'Processing...' : 'Cancel Plan'}</Text>
          </Pressable>
        ) : null}

        {previousHostPricing}

        <Text style={styles.finePrint}>
          Changes take effect at the end of your billing period.{'\n'}
          Contact support for billing questions.
        </Text>
      </ScrollView>

      <Modal visible={showCancelSheet} transparent animationType="slide" onRequestClose={() => setShowCancelSheet(false)}>
        <Pressable style={styles.sheetOverlay} onPress={() => setShowCancelSheet(false)}>
          <View style={[styles.sheetContent, { paddingBottom: insets.bottom + 20 }]} onStartShouldSetResponder={() => true}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Are you sure?</Text>
            <Text style={styles.sheetBody}>
              You'll keep access to {planName} until {details.nextRenewalDate}. After that, your plan will revert to Basic (free).
            </Text>
            <Pressable style={styles.keepBtn} onPress={() => setShowCancelSheet(false)}>
              <LinearGradient colors={[ACCENT, ACCENT_DARK]} style={[StyleSheet.absoluteFill, { borderRadius: 13 }]} />
              <Text style={styles.keepBtnText}>Keep My Plan</Text>
            </Pressable>
            <Pressable style={styles.cancelAnyway} onPress={handleCancel}>
              <Text style={styles.cancelAnywayText}>Cancel Anyway</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  root: { flex: 1, backgroundColor: WAVE2_D3.canvas },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingVertical: 10 },
  backBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: theme.borderSubtle, borderWidth: 1, borderColor: theme.borderSubtle, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '800', color: theme.text },
  scroll: { flex: 1, paddingHorizontal: 16 },

  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingBottom: 60 },
  emptyText: { fontSize: 16, fontWeight: '700', color: theme.textMuted },
  emptySub: { fontSize: 14, color: theme.textFaint, textAlign: 'center', paddingHorizontal: 40 },

  planCard: { backgroundColor: theme.card, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', borderRadius: 16, padding: 16, marginBottom: 12 },
  planRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  planLabel: { fontSize: 14, fontWeight: '600', color: theme.textFaint, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 3 },
  planName: { fontSize: 22, fontWeight: '900', color: theme.text, letterSpacing: -0.3 },
  planBadge: { backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FFE9E6', borderRadius: 8, paddingVertical: 4, paddingHorizontal: 10 },
  planBadgeText: { fontSize: 14, fontWeight: '800', color: '#C62F28' },
  divider: { height: 1, backgroundColor: theme.surface2, marginBottom: 12 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  detailLabel: { fontSize: 14, fontWeight: '500', color: theme.textFaint },
  detailValue: { fontSize: 14, fontWeight: '700', color: theme.text },

  cancellingCard: { flexDirection: 'row', backgroundColor: 'rgba(255,90,74,0.08)', borderWidth: 1, borderColor: 'rgba(255,90,74,0.2)', borderRadius: 16, padding: 14, marginBottom: 16 },
  cancellingTitle: { fontSize: 14, fontWeight: '700', color: '#C62F28', marginBottom: 4 },
  cancellingBody: { fontSize: 14, color: theme.textFaint, lineHeight: 20 },
  reactivateBtn: { marginTop: 10, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', alignSelf: 'flex-start', paddingHorizontal: 20 },
  reactivateBtnText: { fontSize: 14, fontWeight: '700', color: theme.text },

  sectionLabel: { fontSize: 14, fontWeight: '700', color: theme.textFaint, letterSpacing: 0.6, marginBottom: 8, marginTop: 4 },
  historyCard: { backgroundColor: theme.card, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', borderRadius: 16, overflow: 'hidden' },
  historyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14 },
  historyRowBorder: { borderBottomWidth: 1, borderBottomColor: theme.borderFaint },
  historyDesc: { fontSize: 14, fontWeight: '600', color: theme.text, marginBottom: 2 },
  historyDate: { fontSize: 14, color: theme.textFaint },
  historyAmount: { fontSize: 14, fontWeight: '800', color: theme.text },
  historyEmpty: { padding: 20, alignItems: 'center' },
  historyEmptyText: { fontSize: 14, color: '#4B5563' },

  cancelBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1.5, borderColor: 'rgba(239,68,68,0.25)', borderRadius: 14, height: 48, marginBottom: 16 },
  cancelBtnText: { fontSize: 14, fontWeight: '600', color: '#B91C1C' },

  finePrint: { textAlign: 'center', fontSize: 14, color: theme.textSecondary, lineHeight: 20, marginBottom: 10 },

  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheetContent: { backgroundColor: theme.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 12, paddingHorizontal: 24 },
  sheetHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: theme.surface3, alignSelf: 'center', marginBottom: 20 },
  sheetTitle: { fontSize: 20, fontWeight: '900', color: theme.text, marginBottom: 10 },
  sheetBody: { fontSize: 14, color: theme.textMuted, lineHeight: 20, marginBottom: 24 },
  keepBtn: { height: 48, borderRadius: 13, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginBottom: 10 },
  keepBtnText: { fontSize: 15, fontWeight: '700', color: theme.text },
  cancelAnyway: { height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: theme.surface3, marginBottom: 8 },
  cancelAnywayText: { fontSize: 14, fontWeight: '600', color: theme.textFaint },

  quickLinksRow: { gap: 8, marginBottom: 16 },
  quickLinkBtn: { minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.card,
    borderWidth: 1,
    borderColor: theme.borderSubtle,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 2,
  },
  quickLinkText: { flex: 1, fontSize: 14, fontWeight: '600', color: theme.text },

  bundleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,90,74,0.08)',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginBottom: 12,
  },
  bundleRowText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#C62F28',
  },
});
