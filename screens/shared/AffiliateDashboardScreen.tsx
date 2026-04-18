import React, { useState, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, FlatList, Share, TextInput, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '../../components/VectorIcons';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as Linking from 'expo-linking';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import {
  getAffiliateForUser,
  getAffiliateReferrals,
  getAffiliatePayoutHistory,
  updatePaypalEmail,
  getNextPayoutDate,
  getDaysRemaining,
  getPayoutYears,
  filterPayoutsByYear,
  buildPayoutSummaryHtml,
  buildPayoutSummaryFilename,
  buildPayoutSummarySubject,
  COMMISSION_TABLE,
  Affiliate,
  AffiliateReferral,
  AffiliatePayout,
} from '../../services/affiliateService';
import { useTheme } from '@/hooks/useTheme';

const ACCENT = '#f59e0b';
const GREEN = '#22c55e';
const RED = '#ef4444';

export const AffiliateDashboardScreen = () => {
  const { theme } = useTheme();
  const st = createSt(theme);
  const { user } = useAuth();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { alert } = useConfirm();
  const [affiliate, setAffiliate] = useState<Affiliate | null>(null);
  const [referrals, setReferrals] = useState<AffiliateReferral[]>([]);
  const [payouts, setPayouts] = useState<AffiliatePayout[]>([]);
  const [loading, setLoading] = useState(true);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [emailingSummary, setEmailingSummary] = useState(false);
  const [editingEmail, setEditingEmail] = useState(false);
  const [emailDraft, setEmailDraft] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);
  const [payoutYear, setPayoutYear] = useState<number | 'all'>('all');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const aff = await getAffiliateForUser(user.id);
      setAffiliate(aff);
      if (aff) {
        const [refs, pays] = await Promise.all([
          getAffiliateReferrals(aff.id),
          getAffiliatePayoutHistory(aff.id),
        ]);
        setReferrals(refs);
        setPayouts(pays);
        setEmailDraft(aff.paypal_email || '');
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(useCallback(() => { loadData(); }, [loadData]));

  const handleCopyCode = async () => {
    if (!affiliate) return;
    await Clipboard.setStringAsync(affiliate.affiliate_code);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    await alert({ title: 'Copied!', message: 'Referral code copied to clipboard.', variant: 'info' });
  };

  const handleShareLink = async () => {
    if (!affiliate) return;
    try {
      await Share.share({
        message: `Join Rhome and find your perfect place! Use my referral code ${affiliate.affiliate_code} to get started: https://rhomeapp.io/ref/${affiliate.affiliate_code}`,
      });
    } catch (_) {}
  };

  const handleSharePlatform = async (platform: string) => {
    if (!affiliate) return;
    const msg = `Check out Rhome for finding roommates & housing! Use my code ${affiliate.affiliate_code}: https://rhomeapp.io/ref/${affiliate.affiliate_code}`;
    switch (platform) {
      case 'sms':
        Linking.openURL(`sms:?body=${encodeURIComponent(msg)}`);
        break;
      case 'email':
        Linking.openURL(`mailto:?subject=${encodeURIComponent('Join Rhome!')}&body=${encodeURIComponent(msg)}`);
        break;
      case 'copy':
        await Clipboard.setStringAsync(msg);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        break;
      default:
        await Share.share({ message: msg });
    }
  };

  const methodLabel = (m: AffiliatePayout['method']) => {
    if (m === 'paypal') return 'PayPal';
    if (m === 'bank_transfer') return 'Bank transfer';
    if (m === 'in_app_credit') return 'In-app credit';
    return '—';
  };

  const payoutYears = useMemo(() => getPayoutYears(payouts), [payouts]);

  const filteredPayouts = useMemo(
    () => (payoutYear === 'all' ? payouts : filterPayoutsByYear(payouts, payoutYear)),
    [payouts, payoutYear],
  );

  const summaryYear = payoutYear === 'all' ? (payoutYears[0] ?? new Date().getFullYear()) : payoutYear;
  const summaryPayouts = useMemo(() => filterPayoutsByYear(payouts, summaryYear), [payouts, summaryYear]);
  const summaryTotal = summaryPayouts.reduce((sum, p) => sum + (p.amount || 0), 0);

  const yearlyTotals = useMemo(() => {
    const map = new Map<number, number>();
    payouts.forEach((p) => {
      const d = new Date(p.paid_at);
      if (isNaN(d.getTime())) return;
      const y = d.getFullYear();
      map.set(y, (map.get(y) || 0) + (p.amount || 0));
    });
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [payouts]);

  const maxYearlyTotal = useMemo(
    () => yearlyTotals.reduce((m, [, v]) => Math.max(m, v), 0),
    [yearlyTotals]
  );

  const buildPayoutsCsv = () => {
    const escape = (v: string | number) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['Date', 'Amount (USD)', 'Method', 'Reference', 'Referral count'];
    const rows = filteredPayouts.map((p) => [
      new Date(p.paid_at).toISOString().slice(0, 10),
      p.amount.toFixed(2),
      methodLabel(p.method),
      p.reference,
      String(p.referral_count ?? 0),
    ]);
    return [header, ...rows].map((r) => r.map(escape).join(',')).join('\n');
  };

  const handleExportPayoutsCsv = async () => {
    if (exportingCsv) return;
    if (!filteredPayouts.length) {
      await alert({
        title: 'No payouts',
        message: payoutYear === 'all' ? "You don't have any payouts to export yet." : `No payouts found for ${payoutYear}.`,
        variant: 'info',
      });
      return;
    }
    setExportingCsv(true);
    try {
      const csv = buildPayoutsCsv();
      const rangeSuffix = payoutYear === 'all'
        ? `all-${new Date().toISOString().slice(0, 10)}`
        : String(payoutYear);
      const filename = `rhome-payout-history-${rangeSuffix}.csv`;

      if (Platform.OS === 'web') {
        if (typeof document !== 'undefined') {
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 0);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        } else {
          await Clipboard.setStringAsync(csv);
          await alert({ title: 'CSV copied', message: 'Your payout history was copied to the clipboard.', variant: 'info' });
        }
        return;
      }

      const file = new File(Paths.cache, filename);
      try { file.delete(); } catch (_) { /* file may not exist */ }
      file.create();
      file.write(csv);

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'text/csv',
          dialogTitle: 'Export payout history',
          UTI: 'public.comma-separated-values-text',
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else {
        await Clipboard.setStringAsync(csv);
        await alert({ title: 'CSV copied', message: 'Sharing isn\u2019t available on this device, so your payout history was copied to the clipboard instead.', variant: 'info' });
      }
    } catch (err: any) {
      await alert({ title: 'Export failed', message: err?.message || 'Could not export your payout history.', variant: 'warning' });
    } finally {
      setExportingCsv(false);
    }
  };

  const handleEmailPayoutSummary = async () => {
    if (emailingSummary || !affiliate) return;
    if (!summaryPayouts.length) {
      await alert({ title: `No payouts in ${summaryYear}`, message: `You don\u2019t have any payouts to summarize for ${summaryYear} yet.`, variant: 'info' });
      return;
    }
    setEmailingSummary(true);
    try {
      const html = buildPayoutSummaryHtml(affiliate, summaryYear, payouts);
      const subject = buildPayoutSummarySubject(summaryYear);
      const filename = buildPayoutSummaryFilename(summaryYear, 'html');
      const body = `Attached is your Rhome ${summaryYear} payout summary.\n\nTotal paid: $${summaryTotal.toFixed(2)}\nPayouts: ${summaryPayouts.length}\n\nSave as PDF from your browser if you need a PDF copy.`;

      if (Platform.OS === 'web') {
        if (typeof document !== 'undefined' && typeof window !== 'undefined') {
          const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(url), 0);
          const mailto = `mailto:${encodeURIComponent(affiliate.paypal_email || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
          try { window.open(mailto, '_self'); } catch (_) {}
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        } else {
          await Clipboard.setStringAsync(html);
          await alert({ title: 'Summary copied', message: 'Your payout summary HTML was copied to the clipboard.', variant: 'info' });
        }
        return;
      }

      const file = new File(Paths.cache, filename);
      try { file.delete(); } catch (_) { /* file may not exist */ }
      file.create();
      file.write(html);

      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(file.uri, {
          mimeType: 'text/html',
          dialogTitle: subject,
          UTI: 'public.html',
        });
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } else {
        const mailto = `mailto:${encodeURIComponent(affiliate.paypal_email || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        await Linking.openURL(mailto);
      }
    } catch (err: any) {
      await alert({ title: 'Email failed', message: err?.message || 'Could not prepare your payout summary.', variant: 'warning' });
    } finally {
      setEmailingSummary(false);
    }
  };

  const handleSaveEmail = async () => {
    if (!affiliate) return;
    if (!emailDraft.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailDraft.trim())) {
      await alert({ title: 'Invalid Email', message: 'Please enter a valid PayPal email.', variant: 'warning' });
      return;
    }
    setSavingEmail(true);
    try {
      await updatePaypalEmail(affiliate.id, emailDraft.trim());
      setAffiliate({ ...affiliate, paypal_email: emailDraft.trim(), payout_method: 'paypal' });
      setEditingEmail(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (err: any) {
      await alert({ title: 'Error', message: err?.message || 'Failed to update.', variant: 'warning' });
    } finally {
      setSavingEmail(false);
    }
  };

  const totalEarned = referrals
    .filter(r => r.status === 'qualified' || r.status === 'paid')
    .reduce((sum, r) => sum + (r.commission || 0), 0);
  const activeCount = referrals.filter(r => r.status === 'pending' || r.status === 'qualified').length;
  const totalCount = referrals.length;
  const pendingPayout = referrals
    .filter(r => r.status === 'qualified')
    .reduce((sum, r) => sum + (r.commission || 0), 0);

  const getStatusConfig = (status: string) => {
    switch (status) {
      case 'qualified':
        return { icon: 'check-circle' as const, color: GREEN, bg: 'rgba(34,197,94,0.12)', label: 'Qualified' };
      case 'paid':
        return { icon: 'check-circle' as const, color: GREEN, bg: 'rgba(34,197,94,0.12)', label: 'Paid' };
      case 'forfeited':
        return { icon: 'x-circle' as const, color: RED, bg: 'rgba(239,68,68,0.12)', label: 'Forfeited' };
      default:
        return { icon: 'clock' as const, color: ACCENT, bg: 'rgba(245,158,11,0.12)', label: 'Pending' };
    }
  };

  const renderReferralItem = ({ item }: { item: AffiliateReferral }) => {
    const sc = getStatusConfig(item.status);
    const planLabel = COMMISSION_TABLE[item.plan]?.label || item.plan;
    const signupDate = new Date(item.signup_at || item.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const daysLeft = item.status === 'pending' ? getDaysRemaining(item.qualification_date) : 0;
    const name = item.referred_name || 'User';
    const firstNameInitial = name.split(' ').length > 1
      ? `${name.split(' ')[0]} ${name.split(' ')[1]?.[0] || ''}.`
      : name;

    let statusLine = '';
    if (item.status === 'qualified') statusLine = `Qualified`;
    else if (item.status === 'paid') statusLine = `Paid ${item.paid_at ? new Date(item.paid_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}`;
    else if (item.status === 'forfeited') statusLine = item.forfeited_reason || 'User cancelled';
    else statusLine = `${daysLeft} days remaining`;

    return (
      <View style={st.referralCard}>
        <View style={st.referralTop}>
          <View style={[st.referralAvatar, { backgroundColor: sc.bg }]}>
            <Feather name="user" size={14} color={sc.color} />
          </View>
          <View style={st.referralInfo}>
            <Text style={st.referralName}>{firstNameInitial}</Text>
            <Text style={st.referralPlan}>{planLabel}</Text>
          </View>
          <Text style={st.referralCommission}>${(item.commission || 0).toFixed(2)}</Text>
        </View>
        <View style={st.referralBottom}>
          <Text style={st.referralDate}>Signed up {signupDate}</Text>
          <View style={[st.statusBadge, { backgroundColor: sc.bg }]}>
            <Feather name={sc.icon} size={12} color={sc.color} />
            <Text style={[st.statusText, { color: sc.color }]}>{statusLine}</Text>
          </View>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={[st.container, { paddingTop: insets.top }]}>
        <View style={st.header}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={8}><Feather name="chevron-left" size={28} color={theme.text} /></Pressable>
          <Text style={st.headerTitle}>Affiliate Program</Text>
          <View style={{ width: 28 }} />
        </View>
        <View style={st.loadingWrap}><ActivityIndicator color={ACCENT} size="large" /></View>
      </View>
    );
  }

  if (!affiliate) {
    return (
      <View style={[st.container, { paddingTop: insets.top }]}>
        <View style={st.header}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={8}><Feather name="chevron-left" size={28} color={theme.text} /></Pressable>
          <Text style={st.headerTitle}>Affiliate Program</Text>
          <View style={{ width: 28 }} />
        </View>
        <View style={st.loadingWrap}>
          <Text style={{ color: theme.textMuted, fontSize: 15 }}>No affiliate record found.</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[st.container, { paddingTop: insets.top }]}>
      <View style={st.header}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={8}><Feather name="chevron-left" size={28} color={theme.text} /></Pressable>
        <Text style={st.headerTitle}>Affiliate Program</Text>
        <View style={{ width: 28 }} />
      </View>

      <FlatList
        data={referrals}
        keyExtractor={(item) => item.id}
        renderItem={renderReferralItem}
        contentContainerStyle={st.listContent}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <>
            <View style={st.codeCard}>
              <Text style={st.codeLabel}>YOUR REFERRAL CODE</Text>
              <Text style={st.codeText}>{affiliate.affiliate_code}</Text>
              <View style={st.codeBtnRow}>
                <Pressable onPress={handleCopyCode} style={st.codeBtn}>
                  <Feather name="copy" size={15} color={ACCENT} />
                  <Text style={st.codeBtnText}>Copy Code</Text>
                </Pressable>
                <Pressable onPress={handleShareLink} style={st.codeBtn}>
                  <Feather name="share-2" size={15} color={ACCENT} />
                  <Text style={st.codeBtnText}>Share Link</Text>
                </Pressable>
              </View>
            </View>

            <View style={st.statsRow}>
              <View style={st.statCard}>
                <Text style={st.statValue}>${totalEarned.toFixed(0)}</Text>
                <Text style={st.statLabel}>Earned</Text>
              </View>
              <View style={st.statCard}>
                <Text style={st.statValue}>{activeCount}</Text>
                <Text style={st.statLabel}>Active</Text>
              </View>
              <View style={st.statCard}>
                <Text style={st.statValue}>{totalCount}</Text>
                <Text style={st.statLabel}>Total</Text>
              </View>
            </View>

            {referrals.length > 0 ? (
              <Text style={st.sectionTitle}>Recent Referrals</Text>
            ) : null}
          </>
        }
        ListEmptyComponent={
          <View style={st.emptyWrap}>
            <Feather name="users" size={32} color={theme.textSecondary} />
            <Text style={st.emptyText}>No referrals yet. Share your code to start earning!</Text>
          </View>
        }
        ListFooterComponent={
          <>
            {payouts.length > 0 && yearlyTotals.length > 0 ? (
              <View style={st.chartCard}>
                <Text style={st.chartTitle}>Total paid by year</Text>
                <View style={st.chartBarsRow}>
                  {yearlyTotals.map(([year, total]) => {
                    const ratio = maxYearlyTotal > 0 ? total / maxYearlyTotal : 0;
                    const barHeight = Math.max(Math.round(ratio * 80), 4);
                    const isActive = payoutYear === year;
                    return (
                      <Pressable
                        key={year}
                        onPress={() => setPayoutYear(year)}
                        style={st.chartBarCol}
                        hitSlop={4}
                      >
                        <Text style={[st.chartBarValue, isActive && { color: ACCENT }]}>
                          ${total >= 1000 ? `${(total / 1000).toFixed(1)}k` : Math.round(total)}
                        </Text>
                        <View style={st.chartBarTrack}>
                          <View
                            style={[
                              st.chartBarFill,
                              {
                                height: barHeight,
                                backgroundColor: isActive ? ACCENT : 'rgba(245,158,11,0.35)',
                              },
                            ]}
                          />
                        </View>
                        <Text style={[st.chartBarYear, isActive && { color: ACCENT, fontWeight: '700' }]}>
                          {year}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
            <View style={st.payoutHistoryHeader}>
              <Text style={[st.sectionTitle, { marginBottom: 0 }]}>Payout History</Text>
            </View>
            {payouts.length > 0 ? (
              <View style={st.taxYearRow}>
                <Pressable
                  onPress={() => setPayoutYear('all')}
                  style={({ pressed }) => [
                    st.yearChip,
                    payoutYear === 'all' && st.yearChipActive,
                    pressed && { opacity: 0.7 },
                  ]}
                  hitSlop={4}
                >
                  <Text style={[st.yearChipText, payoutYear === 'all' && st.yearChipTextActive]}>All time</Text>
                </Pressable>
                {payoutYears.map((y) => {
                  const active = y === payoutYear;
                  return (
                    <Pressable
                      key={y}
                      onPress={() => setPayoutYear(y)}
                      style={({ pressed }) => [
                        st.yearChip,
                        active && st.yearChipActive,
                        pressed && { opacity: 0.7 },
                      ]}
                      hitSlop={4}
                    >
                      <Text style={[st.yearChipText, active && st.yearChipTextActive]}>{y}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            {payouts.length > 0 ? (
              <View style={st.exportRow}>
                <Pressable
                  onPress={handleExportPayoutsCsv}
                  disabled={exportingCsv}
                  style={({ pressed }) => [st.exportBtn, (pressed || exportingCsv) && { opacity: 0.6 }]}
                  hitSlop={6}
                >
                  {exportingCsv ? (
                    <ActivityIndicator color={ACCENT} size="small" />
                  ) : (
                    <Feather name="download" size={14} color={ACCENT} />
                  )}
                  <Text style={st.exportBtnText}>Export CSV</Text>
                </Pressable>
                <Pressable
                  onPress={handleEmailPayoutSummary}
                  disabled={emailingSummary}
                  style={({ pressed }) => [st.exportBtn, (pressed || emailingSummary) && { opacity: 0.6 }]}
                  hitSlop={6}
                >
                  {emailingSummary ? (
                    <ActivityIndicator color={ACCENT} size="small" />
                  ) : (
                    <Feather name="mail" size={14} color={ACCENT} />
                  )}
                  <Text style={st.exportBtnText}>Email summary</Text>
                </Pressable>
              </View>
            ) : null}
            {payouts.length === 0 ? (
              <View style={st.payoutEmpty}>
                <Feather name="inbox" size={22} color={theme.textFaint} />
                <Text style={st.payoutEmptyText}>No payouts yet. You'll see each lump-sum payout here once your qualified commissions are paid out.</Text>
              </View>
            ) : filteredPayouts.length === 0 ? (
              <View style={st.payoutEmpty}>
                <Feather name="calendar" size={22} color={theme.textFaint} />
                <Text style={st.payoutEmptyText}>No payouts in {payoutYear}. Pick a different year above to see those payouts.</Text>
              </View>
            ) : (
              <View style={st.payoutHistoryList}>
                {filteredPayouts.map((p) => {
                  const methodLbl = methodLabel(p.method);
                  const methodIcon = p.method === 'paypal' ? 'dollar-sign'
                    : p.method === 'bank_transfer' ? 'credit-card'
                    : p.method === 'in_app_credit' ? 'gift'
                    : 'circle';
                  const dateLabel = new Date(p.paid_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => (navigation as any).navigate('AffiliatePayoutDetail', { payout: p })}
                      style={({ pressed }) => [st.payoutHistoryCard, pressed && { opacity: 0.7 }]}
                    >
                      <View style={st.payoutHistoryTop}>
                        <View style={[st.referralAvatar, { backgroundColor: 'rgba(34,197,94,0.12)' }]}>
                          <Feather name={methodIcon as any} size={14} color={GREEN} />
                        </View>
                        <View style={st.referralInfo}>
                          <Text style={st.referralName}>{methodLbl}</Text>
                          <Text style={st.referralPlan}>{dateLabel} · {p.referral_count} referral{p.referral_count === 1 ? '' : 's'}</Text>
                        </View>
                        <Text style={st.referralCommission}>${(p.amount || 0).toFixed(2)}</Text>
                        <View style={{ marginLeft: 6 }}>
                          <Feather name="chevron-right" size={18} color={theme.textFaint} />
                        </View>
                      </View>
                      <View style={st.payoutHistoryBottom}>
                        <Text style={st.payoutRefLabel}>Reference</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '70%' }}>
                          {(() => {
                            const s = p.latest_email_status;
                            if (!s) return null;
                            const cfg = s === 'sent'
                              ? { color: GREEN, bg: 'rgba(34,197,94,0.12)', icon: 'check-circle' as const, label: 'Receipt sent' }
                              : s === 'queued'
                                ? { color: ACCENT, bg: 'rgba(245,158,11,0.12)', icon: 'clock' as const, label: 'Pending' }
                                : s === 'abandoned'
                                  ? { color: RED, bg: 'rgba(239,68,68,0.12)', icon: 'alert-octagon' as const, label: 'Delivery abandoned' }
                                  : { color: RED, bg: 'rgba(239,68,68,0.12)', icon: 'alert-circle' as const, label: 'Delivery failed' };
                            return (
                              <View style={[st.statusBadge, { backgroundColor: cfg.bg }]}>
                                <Feather name={cfg.icon} size={11} color={cfg.color} />
                                <Text style={[st.statusText, { color: cfg.color }]}>{cfg.label}</Text>
                              </View>
                            );
                          })()}
                          <Text style={st.payoutRefValue} numberOfLines={1} ellipsizeMode="middle">{p.reference}</Text>
                        </View>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <Text style={st.sectionTitle}>Payout Settings</Text>
            <View style={st.payoutCard}>
              <View style={st.payoutRow}>
                <Text style={st.payoutLabel}>Payout method</Text>
                <Text style={st.payoutValue}>{affiliate.payout_method === 'paypal' ? 'PayPal' : affiliate.payout_method === 'bank_transfer' ? 'Bank Transfer' : affiliate.payout_method === 'in_app_credit' ? 'In-App Credit' : 'Not set'}</Text>
              </View>
              <View style={st.payoutDivider} />
              <View style={st.payoutRow}>
                <Text style={st.payoutLabel}>Next payout</Text>
                <Text style={st.payoutValue}>{getNextPayoutDate()} {pendingPayout > 0 ? `\u00B7 $${pendingPayout.toFixed(2)}` : ''}</Text>
              </View>
              <View style={st.payoutDivider} />
              {editingEmail ? (
                <View style={st.emailEditRow}>
                  <TextInput
                    style={st.emailInput}
                    value={emailDraft}
                    onChangeText={setEmailDraft}
                    placeholder="your@paypal.com"
                    placeholderTextColor={theme.textFaint}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                  <Pressable onPress={handleSaveEmail} disabled={savingEmail} style={st.emailSaveBtn}>
                    {savingEmail ? <ActivityIndicator color={theme.text} size="small" /> : <Feather name="check" size={16} color={theme.text} />}
                  </Pressable>
                  <Pressable onPress={() => setEditingEmail(false)} style={st.emailCancelBtn}>
                    <Feather name="x" size={16} color={theme.textMuted} />
                  </Pressable>
                </View>
              ) : (
                <Pressable onPress={() => { setEditingEmail(true); setEmailDraft(affiliate.paypal_email || ''); }} style={st.payoutRow}>
                  <Text style={st.payoutLabel}>PayPal email</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={st.payoutValue}>{affiliate.paypal_email || 'Not set'}</Text>
                    <Feather name="edit-2" size={13} color={ACCENT} />
                  </View>
                </Pressable>
              )}
            </View>

            <Text style={st.sectionTitle}>Quick Share</Text>
            <View style={st.shareRow}>
              {[
                { key: 'share', icon: 'share' as const, label: 'Share' },
                { key: 'sms', icon: 'message-circle' as const, label: 'SMS' },
                { key: 'email', icon: 'mail' as const, label: 'Email' },
                { key: 'copy', icon: 'clipboard' as const, label: 'Copy' },
              ].map((item) => (
                <Pressable key={item.key} style={st.shareItem} onPress={() => handleSharePlatform(item.key)}>
                  <View style={st.shareIconWrap}>
                    <Feather name={item.icon} size={18} color={theme.text} />
                  </View>
                  <Text style={st.shareLabel}>{item.label}</Text>
                </Pressable>
              ))}
            </View>

            <View style={{ height: insets.bottom + 40 }} />
          </>
        }
      />
    </View>
  );
};

const createSt = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 17, fontWeight: '600', color: theme.text },
  loadingWrap: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { paddingHorizontal: 20, paddingTop: 8 },
  codeCard: { backgroundColor: theme.card, borderRadius: 16, padding: 24, alignItems: 'center', marginBottom: 16, borderWidth: 1, borderColor: 'rgba(245,158,11,0.15)' },
  codeLabel: { fontSize: 11, fontWeight: '700', color: theme.textFaint, letterSpacing: 1.2, marginBottom: 12 },
  codeText: { fontSize: 24, fontWeight: '800', color: ACCENT, letterSpacing: 2, marginBottom: 16 },
  codeBtnRow: { flexDirection: 'row', gap: 12 },
  codeBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: 'rgba(245,158,11,0.3)', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  codeBtnText: { fontSize: 13, fontWeight: '600', color: ACCENT },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  statCard: { flex: 1, backgroundColor: theme.card, borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  statValue: { fontSize: 22, fontWeight: '800', color: theme.text, marginBottom: 4 },
  statLabel: { fontSize: 12, color: theme.textFaint, fontWeight: '600' },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: theme.textMuted, marginBottom: 12, marginTop: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  referralCard: { backgroundColor: theme.card, borderRadius: 14, padding: 14, marginBottom: 8 },
  referralTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  referralAvatar: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center', marginRight: 10 },
  referralInfo: { flex: 1 },
  referralName: { fontSize: 15, fontWeight: '600', color: theme.text },
  referralPlan: { fontSize: 12, color: theme.textFaint, marginTop: 2 },
  referralCommission: { fontSize: 17, fontWeight: '700', color: GREEN },
  referralBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  referralDate: { fontSize: 12, color: theme.textFaint },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  statusText: { fontSize: 11, fontWeight: '700' },
  emptyWrap: { alignItems: 'center', paddingVertical: 40, gap: 12 },
  emptyText: { fontSize: 14, color: theme.textFaint, textAlign: 'center', maxWidth: 250 },
  payoutHistoryHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, marginBottom: 12 },
  taxYearRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  yearChip: { borderWidth: 1, borderColor: theme.border || 'rgba(255,255,255,0.08)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: theme.card },
  yearChipActive: { borderColor: ACCENT, backgroundColor: 'rgba(245,158,11,0.12)' },
  yearChipText: { fontSize: 13, fontWeight: '600', color: theme.textMuted },
  yearChipTextActive: { color: ACCENT },
  exportRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  exportBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: 'rgba(245,158,11,0.3)', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
  exportBtnText: { fontSize: 12, fontWeight: '700', color: ACCENT, letterSpacing: 0.3 },
  payoutCard: { backgroundColor: theme.card, borderRadius: 14, padding: 16, marginBottom: 16 },
  payoutHistoryList: { marginBottom: 16 },
  payoutHistoryCard: { backgroundColor: theme.card, borderRadius: 14, padding: 14, marginBottom: 8 },
  payoutHistoryTop: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  payoutHistoryBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: theme.surface2, paddingTop: 8 },
  payoutRefLabel: { fontSize: 11, color: theme.textFaint, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
  payoutRefValue: { fontSize: 12, color: theme.textMuted, fontWeight: '500', maxWidth: '70%' },
  payoutEmpty: { alignItems: 'center', backgroundColor: theme.card, borderRadius: 14, padding: 20, marginBottom: 16, gap: 10 },
  payoutEmptyText: { fontSize: 13, color: theme.textFaint, textAlign: 'center', maxWidth: 280, lineHeight: 18 },
  payoutRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  payoutLabel: { fontSize: 13, color: theme.textMuted },
  payoutValue: { fontSize: 14, color: theme.text, fontWeight: '500' },
  payoutDivider: { height: 1, backgroundColor: theme.surface2, marginVertical: 8 },
  emailEditRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 },
  emailInput: { flex: 1, backgroundColor: theme.background, borderRadius: 10, height: 40, paddingHorizontal: 12, color: theme.text, fontSize: 14 },
  emailSaveBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: GREEN, justifyContent: 'center', alignItems: 'center' },
  emailCancelBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: theme.surface2, justifyContent: 'center', alignItems: 'center' },
  shareRow: { flexDirection: 'row', gap: 16, marginBottom: 16 },
  shareItem: { alignItems: 'center', gap: 6 },
  shareIconWrap: { width: 48, height: 48, borderRadius: 14, backgroundColor: theme.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.surface2 },
  shareLabel: { fontSize: 11, color: theme.textFaint, fontWeight: '500' },
  yearChipsRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12, flexWrap: 'wrap' },
  chartCard: { backgroundColor: theme.card, borderRadius: 14, padding: 16, marginBottom: 16, marginTop: 4 },
  chartTitle: { fontSize: 12, fontWeight: '700', color: theme.textFaint, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 12 },
  chartBarsRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', gap: 8, height: 120 },
  chartBarCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  chartBarValue: { fontSize: 10, fontWeight: '700', color: theme.textMuted, marginBottom: 4 },
  chartBarTrack: { width: '70%', maxWidth: 36, height: 80, backgroundColor: 'transparent', borderRadius: 6, justifyContent: 'flex-end', alignItems: 'stretch', overflow: 'hidden' },
  chartBarFill: { width: '100%', borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  chartBarYear: { fontSize: 11, color: theme.textFaint, marginTop: 6, fontWeight: '600' },
});
