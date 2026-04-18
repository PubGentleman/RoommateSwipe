import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, Platform, ActivityIndicator, TextInput } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Badge, Button, Avatar, H2, H3, Sub, WebPage } from './_shell';
import { copyToClipboard, notify, openUrl } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import {
  getAffiliateForUser,
  getAffiliateReferrals,
  getAffiliatePayoutHistory,
  getReferralsByPayoutId,
  getLatestPayoutReceipt,
  resendPayoutReceiptEmail,
  getNextPayoutDate,
  getPayoutYears,
  filterPayoutsByYear,
  updateAffiliatePayoutMethod,
  emailPayoutSummary,
  getAffiliateSummaryEmails,
  buildLastSummaryEmailMap,
  Affiliate,
  AffiliateReferral,
  AffiliatePayout,
  AffiliatePayoutEmail,
} from '../../services/affiliateService';

import { getReferralLink } from '../../services/referralService';

type PayoutMethod = 'paypal' | 'bank_transfer' | 'in_app_credit';


interface PayoutOption {
  key: PayoutMethod;
  label: string;
  disabled?: boolean;
}

const PAYOUT_OPTIONS: ReadonlyArray<PayoutOption> = [
  { key: 'paypal', label: 'PayPal' },
  { key: 'in_app_credit', label: 'In-app credit' },
  { key: 'bank_transfer', label: 'Bank transfer (coming soon)', disabled: true },
];

function initialsOf(name: string | null | undefined): string {
  return (name || '?')
    .split(/\s+/)
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function fmtMoney(n: number) {
  return `$${(n || 0).toFixed(2)}`;
}

export default function WebAffiliateDashboardScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [aff, setAff] = React.useState<Affiliate | null>(null);
  const [referrals, setReferrals] = React.useState<AffiliateReferral[]>([]);
  const [payouts, setPayouts] = React.useState<AffiliatePayout[]>([]);
  const [expandedPayoutId, setExpandedPayoutId] = React.useState<string | null>(null);
  const [payoutReferrals, setPayoutReferrals] = React.useState<Record<string, AffiliateReferral[]>>({});
  const [loadingPayoutId, setLoadingPayoutId] = React.useState<string | null>(null);
  const [payoutReceipts, setPayoutReceipts] = React.useState<Record<string, AffiliatePayoutEmail | null>>({});
  const [resendingPayoutId, setResendingPayoutId] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [editingPayout, setEditingPayout] = React.useState(false);
  const [payoutMethod, setPayoutMethod] = React.useState<PayoutMethod>('paypal');
  const [paypalEmail, setPaypalEmail] = React.useState('');
  const [payoutError, setPayoutError] = React.useState<string | null>(null);
  const [savingPayout, setSavingPayout] = React.useState(false);
  const [payoutYear, setPayoutYear] = React.useState<number | 'all'>('all');
  const [emailingSummary, setEmailingSummary] = React.useState(false);
  const [lastSummaryByYear, setLastSummaryByYear] = React.useState<Record<number, string>>({});

  const load = React.useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const a = await getAffiliateForUser(user.id);
      setAff(a);
      if (a) {
        const [r, p, summaryEmails] = await Promise.all([
          getAffiliateReferrals(a.id),
          getAffiliatePayoutHistory(a.id),
          getAffiliateSummaryEmails(a.id),
        ]);
        setReferrals(r);
        setPayouts(p);
        setLastSummaryByYear(buildLastSummaryEmailMap(summaryEmails));
      } else {
        setReferrals([]);
        setPayouts([]);
        setLastSummaryByYear({});
      }
    } catch (err) {
      console.warn('[WebAffiliateDashboard] load failed', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useFocusEffect(React.useCallback(() => { load(); }, [load]));

  if (loading) {
    return (
      <WebPage>
        <View style={{ padding: 60, alignItems: 'center' }}>
          <ActivityIndicator color={C.primary} />
        </View>
      </WebPage>
    );
  }

  if (!aff) {
    return (
      <WebPage>
        <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 720, alignSelf: 'center', width: '100%' }}>
          <Card>
            <H2>Not enrolled yet</H2>
            <Sub style={{ marginTop: 6 }}>Apply to the affiliate program to get your referral link and earnings dashboard.</Sub>
            <View style={{ marginTop: 16 }}>
              <Button label="Apply now" onPress={() => { try { navigation.navigate('WebAffiliateApply' as any); } catch { /* no-op */ } }} />
            </View>
          </Card>
        </ScrollView>
      </WebPage>
    );
  }

  const link = getReferralLink(aff.affiliate_code);
  const code = aff.affiliate_code;

  const thisMonthRefs = referrals.filter((r) => {
    const d = new Date(r.created_at);
    const now = new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  });
  const thisMonthEarned = thisMonthRefs.reduce((sum, r) => sum + (r.commission || 0), 0);
  const pendingPayout = referrals
    .filter((r) => r.status === 'qualified' || r.status === 'pending')
    .reduce((sum, r) => sum + (r.commission || 0), 0);

  const onCopy = async () => {
    const ok = await copyToClipboard(link);
    notify(ok ? 'Link copied to clipboard' : link);
  };

  const methodLabel = (m: AffiliatePayout['method']) => {
    if (m === 'paypal') return 'PayPal';
    if (m === 'bank_transfer') return 'Bank transfer';
    if (m === 'in_app_credit') return 'In-app credit';
    return '—';
  };

  const payoutYears = React.useMemo(() => getPayoutYears(payouts), [payouts]);

  const filteredPayouts = React.useMemo(
    () => (payoutYear === 'all' ? payouts : filterPayoutsByYear(payouts, payoutYear)),
    [payouts, payoutYear],
  );

  const summaryYear = payoutYear === 'all' ? (payoutYears[0] ?? new Date().getFullYear()) : payoutYear;
  const summaryPayouts = React.useMemo(
    () => filterPayoutsByYear(payouts, summaryYear),
    [payouts, summaryYear],
  );
  const summaryTotal = summaryPayouts.reduce((sum, p) => sum + (p.amount || 0), 0);
  const filteredTotal = filteredPayouts.reduce((sum, p) => sum + (p.amount || 0), 0);
  const filteredLabel = payoutYear === 'all' ? 'All-time' : String(payoutYear);

  const yearlyTotals = React.useMemo(() => {
    const map = new Map<number, number>();
    payouts.forEach((p) => {
      const d = new Date(p.paid_at);
      if (isNaN(d.getTime())) return;
      const y = d.getFullYear();
      map.set(y, (map.get(y) || 0) + (p.amount || 0));
    });
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [payouts]);

  const maxYearlyTotal = React.useMemo(
    () => yearlyTotals.reduce((m, [, v]) => Math.max(m, v), 0),
    [yearlyTotals]
  );

  const downloadPayoutsCsv = () => {
    if (!filteredPayouts.length) {
      notify(payoutYear === 'all' ? 'No payouts to download yet' : `No payouts in ${payoutYear}`);
      return;
    }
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
      String(p.referral_count),
    ]);
    const csv = [header, ...rows].map((r) => r.map(escape).join(',')).join('\n');
    const rangeSuffix = payoutYear === 'all'
      ? `all-${new Date().toISOString().slice(0, 10)}`
      : String(payoutYear);
    const filename = `rhome-payout-history-${rangeSuffix}.csv`;
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 0);
      notify(`${filteredLabel} payout history downloaded`);
    } else {
      copyToClipboard(csv);
      notify('CSV copied to clipboard');
    }
  };

  const handleEmailSummary = async () => {
    if (emailingSummary || !aff) return;
    if (payoutYear === 'all') {
      notify('Pick a tax year first to email a summary');
      return;
    }
    if (!filteredPayouts.length) {
      notify(`No payouts in ${payoutYear} to summarize yet`);
      return;
    }
    setEmailingSummary(true);
    try {
      const res = await emailPayoutSummary(aff.id, payoutYear);
      const sentAt = res.sent_at || new Date().toISOString();
      setLastSummaryByYear((prev) => ({ ...prev, [payoutYear as number]: sentAt }));
      notify(
        res.recipient
          ? `Summary emailed to ${res.recipient}`
          : res.message || 'Summary sent.'
      );
    } catch (err: any) {
      notify(err?.message || 'Could not email summary');
    } finally {
      setEmailingSummary(false);
    }
  };

  const togglePayoutExpanded = async (p: AffiliatePayout) => {
    if (expandedPayoutId === p.id) {
      setExpandedPayoutId(null);
      return;
    }
    setExpandedPayoutId(p.id);
    if (!payoutReferrals[p.id]) {
      setLoadingPayoutId(p.id);
      try {
        const [refs, receipt] = await Promise.all([
          getReferralsByPayoutId(p.id),
          getLatestPayoutReceipt(p.id),
        ]);
        setPayoutReferrals((prev) => ({ ...prev, [p.id]: refs }));
        setPayoutReceipts((prev) => ({ ...prev, [p.id]: receipt }));
      } finally {
        setLoadingPayoutId(null);
      }
    } else if (payoutReceipts[p.id] === undefined) {
      const receipt = await getLatestPayoutReceipt(p.id);
      setPayoutReceipts((prev) => ({ ...prev, [p.id]: receipt }));
    }
  };

  const handleResendReceipt = async (payoutId: string) => {
    if (resendingPayoutId) return;
    setResendingPayoutId(payoutId);
    try {
      const res = await resendPayoutReceiptEmail(payoutId);
      const refreshed = await getLatestPayoutReceipt(payoutId);
      setPayoutReceipts((prev) => ({ ...prev, [payoutId]: refreshed }));
      notify(res.message || (res.sent ? 'Receipt re-sent.' : res.queued ? 'Receipt queued for delivery.' : 'Receipt request submitted.'));
    } catch (err: any) {
      notify(err?.message || 'Could not resend receipt.');
    } finally {
      setResendingPayoutId(null);
    }
  };

  const formatReceiptStatus = (receipt: AffiliatePayoutEmail | null | undefined) => {
    if (receipt === undefined) return 'Loading receipt status...';
    if (!receipt) return 'No receipt sent yet.';
    const when = receipt.sent_at || receipt.last_attempt_at || receipt.created_at;
    const whenStr = when
      ? new Date(when).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
      : '';
    if (receipt.status === 'sent') return `Last sent to ${receipt.recipient_email} • ${whenStr}`;
    if (receipt.status === 'failed') return `Last attempt failed (${whenStr}).`;
    if (receipt.status === 'abandoned') return `Delivery abandoned after ${receipt.attempts} attempt${receipt.attempts === 1 ? '' : 's'} (${whenStr}).`;
    return `Queued for ${receipt.recipient_email} • ${whenStr}`;
  };

  const renderDeliveryBadge = (status: AffiliatePayout['latest_email_status']) => {
    if (!status) return <Badge variant="neutral">Not sent</Badge>;
    if (status === 'sent') return <Badge variant="success">Receipt sent</Badge>;
    if (status === 'queued') return <Badge variant="warning">Pending</Badge>;
    if (status === 'abandoned') return <Badge variant="error">Delivery abandoned</Badge>;
    return <Badge variant="error">Delivery failed</Badge>;
  };

  const shareUrl = (target: 'x' | 'instagram' | 'email') => {
    const text = encodeURIComponent(`Join Rhome — find a roommate and a place to live: ${link}`);
    if (target === 'x') openUrl(`https://twitter.com/intent/tweet?text=${text}`);
    else if (target === 'email') openUrl(`mailto:?subject=Join%20me%20on%20Rhome&body=${text}`);
    else { copyToClipboard(link); notify('Link copied — paste into Instagram'); }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 1100, alignSelf: 'center', width: '100%' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 18 }}>
          <View>
            <H2>Affiliate dashboard</H2>
            <Sub style={{ marginTop: 6 }}>Track referrals, earnings, and payouts</Sub>
          </View>
          <Badge variant={aff.status === 'active' ? 'success' : 'warning'}>
            {aff.status === 'active' ? 'Active · 70% commission' : aff.status}
          </Badge>
        </View>

        <View style={s.kpiRow}>
          <Kpi label="Total earned" value={fmtMoney(aff.total_earned)} sub="Lifetime" tone={C.success} />
          <Kpi label="This month" value={fmtMoney(thisMonthEarned)} sub={`${thisMonthRefs.length} referrals`} />
          <Kpi label="Pending payout" value={fmtMoney(pendingPayout)} sub={`Pays ${getNextPayoutDate()}`} tone={C.warning} />
          <Kpi label="Total referrals" value={String(aff.total_referrals)} sub="Lifetime" />
        </View>

        <Card style={{ marginTop: 18 }}>
          <H3>Your referral link</H3>
          <Sub style={{ marginTop: 4, marginBottom: 12 }}>Share anywhere — every paid signup pays you 70% of month one.</Sub>
          <View style={s.linkBox}>
            <Text style={{ flex: 1, color: C.ink, fontFamily: Platform.OS === 'web' ? 'monospace' : undefined, fontSize: 13 }}>{link}</Text>
            <Button label="Copy" size="sm" onPress={onCopy} />
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <Sub style={{ fontSize: 12 }}>Code: <Text style={{ fontWeight: '700', color: C.ink }}>{code}</Text></Sub>
            <View style={{ flex: 1 }} />
            <Button label="Share on X" variant="outline" size="sm" onPress={() => shareUrl('x')} />
            <Button label="Share on Instagram" variant="outline" size="sm" onPress={() => shareUrl('instagram')} />
            <Button label="Email link" variant="outline" size="sm" onPress={() => shareUrl('email')} />
          </View>
        </Card>

        <Card style={{ marginTop: 18 }}>
          <H3>Recent referrals</H3>
          {referrals.length === 0 ? (
            <Sub style={{ marginTop: 8 }}>No referrals yet. Share your link to get started.</Sub>
          ) : (
            <>
              <View style={[s.tableHead, { marginTop: 12 }]}>
                <Text style={[s.th, { flex: 2 }]}>User</Text>
                <Text style={s.th}>Plan</Text>
                <Text style={s.th}>Joined</Text>
                <Text style={s.th}>You earned</Text>
                <Text style={s.th}>Status</Text>
              </View>
              {referrals.map((r, i) => (
                <View key={r.id} style={[s.tr, i === referrals.length - 1 && { borderBottomWidth: 0 }]}>
                  <View style={[s.td, { flex: 2, flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
                    <Avatar initials={initialsOf(r.referred_name)} size={32} />
                    <Text style={{ fontWeight: '700', color: C.ink }}>{r.referred_name || 'Member'}</Text>
                  </View>
                  <Text style={s.td}>{r.plan || '—'}</Text>
                  <Text style={s.td}>{formatDate(r.signup_at || r.created_at)}</Text>
                  <Text style={[s.td, { fontWeight: '700', color: r.status === 'forfeited' ? C.ink3 : C.success }]}>
                    {r.commission > 0 ? fmtMoney(r.commission) : '—'}
                  </Text>
                  <View style={s.td}>
                    {r.status === 'paid' ? <Badge variant="success">Paid</Badge>
                      : r.status === 'qualified' ? <Badge variant="warning">Pending payout</Badge>
                      : r.status === 'forfeited' ? <Badge variant="neutral">Forfeited</Badge>
                      : <Badge variant="info">Pending</Badge>}
                  </View>
                </View>
              ))}
            </>
          )}
        </Card>

        <Card style={{ marginTop: 18 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
            <View style={{ flex: 1, minWidth: 220, paddingRight: 12 }}>
              <H3>Payout history</H3>
              <Sub style={{ marginTop: 4 }}>Lump-sum payouts sent to your payout method.</Sub>
            </View>
            {payouts.length > 0 ? (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <Pressable
                  onPress={() => setPayoutYear('all')}
                  style={[s.yearChip, payoutYear === 'all' && s.yearChipActive]}
                >
                  <Text style={[s.yearChipText, payoutYear === 'all' && s.yearChipTextActive]}>All time</Text>
                </Pressable>
                {payoutYears.map((y) => (
                  <Pressable
                    key={y}
                    onPress={() => setPayoutYear(y)}
                    style={[s.yearChip, payoutYear === y && s.yearChipActive]}
                  >
                    <Text style={[s.yearChipText, payoutYear === y && s.yearChipTextActive]}>{y}</Text>
                  </Pressable>
                ))}
                <Button label="Download CSV" size="sm" variant="outline" onPress={downloadPayoutsCsv} />
                {payoutYear !== 'all' && filteredPayouts.length > 0 ? (
                  <Button
                    label={emailingSummary ? 'Sending…' : `Email ${payoutYear} summary`}
                    size="sm"
                    onPress={handleEmailSummary}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
          {payoutYear !== 'all' && filteredPayouts.length > 0 ? (
            <Text style={{ fontSize: 12, color: C.ink3, marginTop: 8, fontStyle: 'italic' }}>
              {lastSummaryByYear[payoutYear]
                ? `Last emailed: ${new Date(lastSummaryByYear[payoutYear]).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
                : `${payoutYear} summary hasn't been emailed yet.`}
            </Text>
          ) : null}
          {payouts.length > 0 && yearlyTotals.length > 0 ? (
            <View style={s.chartWrap}>
              <Text style={s.chartTitle}>Total paid by year</Text>
              <View style={s.chartBarsRow}>
                {yearlyTotals.map(([year, total]) => {
                  const ratio = maxYearlyTotal > 0 ? total / maxYearlyTotal : 0;
                  const barHeight = Math.max(Math.round(ratio * 100), 4);
                  const isActive = payoutYear === year;
                  return (
                    <Pressable
                      key={year}
                      onPress={() => setPayoutYear(year)}
                      style={({ pressed }) => [
                        s.chartBarCol,
                        pressed ? { opacity: 0.7 } : null,
                      ]}
                    >
                      <Text style={[s.chartBarValue, isActive && { color: C.ink, fontWeight: '800' }]}>
                        {fmtMoney(total)}
                      </Text>
                      <View style={s.chartBarTrack}>
                        <View
                          style={[
                            s.chartBarFill,
                            {
                              height: barHeight,
                              backgroundColor: isActive ? C.ink : C.ink4,
                            },
                          ]}
                        />
                      </View>
                      <Text style={[s.chartBarYear, isActive && { color: C.ink, fontWeight: '800' }]}>
                        {year}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}
          {payouts.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14, alignItems: 'center' }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink3, textTransform: 'uppercase', letterSpacing: 0.4, marginRight: 4 }}>Tax year</Text>
              <Pressable
                onPress={() => setPayoutYear('all')}
                style={({ hovered }: any) => [
                  s.yearChip,
                  payoutYear === 'all' && s.yearChipActive,
                  hovered && Platform.OS === 'web' && payoutYear !== 'all' ? { borderColor: C.primary } : null,
                ]}
              >
                <Text style={[s.yearChipText, payoutYear === 'all' && s.yearChipTextActive]}>All time</Text>
              </Pressable>
              {payoutYears.map((y) => {
                const active = y === payoutYear;
                return (
                  <Pressable
                    key={y}
                    onPress={() => setPayoutYear(y)}
                    style={({ hovered }: any) => [
                      s.yearChip,
                      active && s.yearChipActive,
                      hovered && Platform.OS === 'web' && !active ? { borderColor: C.primary } : null,
                    ]}
                  >
                    <Text style={[s.yearChipText, active && s.yearChipTextActive]}>{y}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          {payouts.length === 0 ? (
            <View style={{ alignItems: 'center', paddingVertical: 28 }}>
              <Feather name="inbox" size={28} color={C.ink3} />
              <Text style={{ marginTop: 8, color: C.ink2, fontWeight: '600' }}>No payouts yet</Text>
              <Sub style={{ marginTop: 4, fontSize: 13, textAlign: 'center' }}>
                You'll see each lump-sum payout here once your qualified commissions are paid out.
              </Sub>
            </View>
          ) : filteredPayouts.length === 0 ? (
            <View style={{ alignItems: 'center', paddingVertical: 28 }}>
              <Feather name="calendar" size={28} color={C.ink3} />
              <Text style={{ marginTop: 8, color: C.ink2, fontWeight: '600' }}>No payouts in {payoutYear}</Text>
              <Sub style={{ marginTop: 4, fontSize: 13, textAlign: 'center' }}>
                Pick a different tax year above to see those payouts.
              </Sub>
            </View>
          ) : (
            <>
              <View style={{ marginTop: 14, marginBottom: 4, flexDirection: 'row', justifyContent: 'space-between' }}>
                <Sub style={{ fontSize: 13 }}>
                  {filteredLabel} total: <Text style={{ fontWeight: '800', color: C.success }}>{fmtMoney(filteredTotal)}</Text>
                </Sub>
                <Sub style={{ fontSize: 13 }}>{filteredPayouts.length} payout{filteredPayouts.length === 1 ? '' : 's'}</Sub>
              </View>
              <View style={[s.tableHead, { marginTop: 6 }]}>
                <Text style={[s.th, { flex: 1.2 }]}>Date</Text>
                <Text style={s.th}>Amount</Text>
                <Text style={s.th}>Method</Text>
                <Text style={s.th}>Receipt</Text>
                <Text style={[s.th, { flex: 1.4 }]}>Reference</Text>
              </View>
              {filteredPayouts.map((p, i) => {
                const expanded = expandedPayoutId === p.id;
                const refsForPayout = payoutReferrals[p.id] || [];
                const loadingRefs = loadingPayoutId === p.id;
                return (
                  <View key={p.id}>
                    <Pressable
                      onPress={() => togglePayoutExpanded(p)}
                      style={({ hovered }: any) => [
                        s.tr,
                        i === filteredPayouts.length - 1 && !expanded && { borderBottomWidth: 0 },
                        hovered && Platform.OS === 'web' ? { backgroundColor: C.bg2 } : null,
                      ]}
                    >
                      <View style={[s.td, { flex: 1.2, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                        <Feather
                          name={expanded ? 'chevron-down' : 'chevron-right'}
                          size={16}
                          color={C.ink3}
                        />
                        <View>
                          <Text style={{ color: C.ink, fontWeight: '700' }}>{formatDate(p.paid_at)}</Text>
                          <Sub style={{ fontSize: 12, marginTop: 2 }}>
                            {p.referral_count} referral{p.referral_count === 1 ? '' : 's'}
                          </Sub>
                        </View>
                      </View>
                      <Text style={[s.td, { fontWeight: '700', color: C.success }]}>{fmtMoney(p.amount)}</Text>
                      <View style={s.td}>
                        {p.method === 'paypal' ? <Badge variant="info">PayPal</Badge>
                          : p.method === 'in_app_credit' ? <Badge variant="info">In-app credit</Badge>
                          : p.method === 'bank_transfer' ? <Badge variant="info">Bank transfer</Badge>
                          : <Badge variant="neutral">—</Badge>}
                      </View>
                      <View style={s.td}>{renderDeliveryBadge(p.latest_email_status)}</View>
                      <Text style={[s.td, { flex: 1.4, fontFamily: Platform.OS === 'web' ? 'monospace' : undefined, fontSize: 12 }]}>
                        {p.reference}
                      </Text>
                    </Pressable>
                    {expanded ? (
                      <View style={s.payoutDetail}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 12, flexWrap: 'wrap' }}>
                          <View style={{ flex: 1, minWidth: 200 }}>
                            <Text style={{ color: C.ink, fontWeight: '700', fontSize: 13 }}>Email receipt</Text>
                            <Sub style={{ fontSize: 12, marginTop: 2 }}>{formatReceiptStatus(payoutReceipts[p.id])}</Sub>
                          </View>
                          {(() => {
                            const r = payoutReceipts[p.id];
                            const queuedRetry = r?.status === 'queued';
                            const sending = resendingPayoutId === p.id;
                            const disabled = sending || queuedRetry;
                            return (
                              <Button
                                label={
                                  sending ? 'Sending...'
                                    : queuedRetry ? 'Retry queued'
                                    : r ? 'Resend receipt'
                                    : 'Send receipt'
                                }
                                size="sm"
                                variant="outline"
                                disabled={disabled}
                                onPress={() => { if (!disabled) handleResendReceipt(p.id); }}
                              />
                            );
                          })()}
                        </View>
                        {loadingRefs ? (
                          <View style={{ paddingVertical: 16, alignItems: 'center' }}>
                            <ActivityIndicator color={C.primary} />
                          </View>
                        ) : refsForPayout.length === 0 ? (
                          <Sub style={{ fontSize: 13, paddingVertical: 8 }}>
                            No referrals were linked to this payout.
                          </Sub>
                        ) : (
                          <>
                            <Text style={s.payoutDetailTitle}>
                              Referrals included ({refsForPayout.length})
                            </Text>
                            {refsForPayout.map((r) => (
                              <View key={r.id} style={s.payoutDetailRow}>
                                <Avatar initials={initialsOf(r.referred_name)} size={28} />
                                <View style={{ flex: 1 }}>
                                  <Text style={{ color: C.ink, fontWeight: '600', fontSize: 14 }}>
                                    {r.referred_name || 'Member'}
                                  </Text>
                                  <Sub style={{ fontSize: 12, marginTop: 2 }}>{r.plan || '—'}</Sub>
                                </View>
                                <Text style={{ color: C.success, fontWeight: '700', fontSize: 14 }}>
                                  {fmtMoney(r.commission || 0)}
                                </Text>
                              </View>
                            ))}
                          </>
                        )}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </>
          )}
        </Card>

        <Card style={{ marginTop: 18 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <H3>Payout method</H3>
            {!editingPayout ? (
              <Button
                label={aff.payout_method ? 'Edit' : 'Set up'}
                size="sm"
                variant="outline"
                onPress={() => {
                  setPayoutMethod((aff.payout_method as PayoutMethod) || 'paypal');
                  setPaypalEmail(aff.paypal_email || '');
                  setPayoutError(null);
                  setEditingPayout(true);
                }}
              />
            ) : null}
          </View>

          {!editingPayout ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Feather name="credit-card" size={18} color={C.ink2} />
              <Text style={{ color: C.ink, fontWeight: '600' }}>
                {aff.payout_method === 'paypal' && aff.paypal_email
                  ? `PayPal · ${aff.paypal_email}`
                  : aff.payout_method
                    ? `${aff.payout_method.replace('_', ' ')}`
                    : 'No payout method set'}
              </Text>
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              <View>
                <Text style={s.fieldLabel}>Method</Text>
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {(PAYOUT_OPTIONS).map((opt) => {
                    const selected = payoutMethod === opt.key;
                    const disabled = opt.disabled === true;
                    return (
                      <Pressable
                        key={opt.key}
                        onPress={() => { if (!disabled) { setPayoutMethod(opt.key as PayoutMethod); setPayoutError(null); } }}
                        style={[
                          s.methodChip,
                          selected && { borderColor: C.primary, backgroundColor: C.primaryLight },
                          disabled && { opacity: 0.5 },
                        ]}
                      >
                        <Text style={{ color: selected ? C.primary : C.ink2, fontWeight: '600', fontSize: 13 }}>{opt.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {payoutMethod === 'paypal' ? (
                <View>
                  <Text style={s.fieldLabel}>PayPal email</Text>
                  <TextInput
                    value={paypalEmail}
                    onChangeText={(t) => { setPaypalEmail(t); setPayoutError(null); }}
                    placeholder="you@example.com"
                    placeholderTextColor={C.ink4}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    style={s.input}
                  />
                </View>
              ) : null}

              {payoutMethod === 'in_app_credit' ? (
                <Sub style={{ fontSize: 12 }}>Earnings will be applied as credit toward your Rhome subscription.</Sub>
              ) : null}

              {payoutError ? (
                <Text style={{ color: C.error, fontSize: 13 }}>{payoutError}</Text>
              ) : null}

              <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
                <Button
                  label="Cancel"
                  variant="outline"
                  size="sm"
                  onPress={() => { setEditingPayout(false); setPayoutError(null); }}
                />
                <Button
                  label={savingPayout ? 'Saving…' : 'Save payout method'}
                  size="sm"
                  onPress={async () => {
                    if (savingPayout) return;
                    setPayoutError(null);
                    const trimmedEmail = paypalEmail.trim();
                    if (payoutMethod === 'paypal') {
                      if (!trimmedEmail) { setPayoutError('Enter your PayPal email'); return; }
                      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) { setPayoutError('Enter a valid email address'); return; }
                    }
                    setSavingPayout(true);
                    try {
                      await updateAffiliatePayoutMethod(aff.id, payoutMethod, payoutMethod === 'paypal' ? trimmedEmail : null);
                      setAff({
                        ...aff,
                        payout_method: payoutMethod,
                        paypal_email: payoutMethod === 'paypal' ? trimmedEmail : null,
                      });
                      setEditingPayout(false);
                      notify('Payout method updated');
                    } catch (err: unknown) {
                      const message = err instanceof Error ? err.message : 'Failed to update payout method';
                      setPayoutError(message);
                    } finally {
                      setSavingPayout(false);
                    }
                  }}
                />
              </View>
            </View>
          )}
        </Card>
      </ScrollView>
    </WebPage>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: string }) {
  return (
    <View style={s.kpi}>
      <Sub style={{ fontSize: 12, fontWeight: '700', color: C.ink3, textTransform: 'uppercase', letterSpacing: 0.4 }}>{label}</Sub>
      <Text style={{ fontSize: 26, fontWeight: '800', color: tone ?? C.ink, marginTop: 6 }}>{value}</Text>
      <Sub style={{ fontSize: 12, marginTop: 2 }}>{sub}</Sub>
    </View>
  );
}

const s = StyleSheet.create({
  kpiRow: { flexDirection: 'row', gap: 14, flexWrap: 'wrap' },
  kpi: { flex: 1, minWidth: 200, backgroundColor: C.bg, padding: 18, borderRadius: R.md, borderWidth: 1, borderColor: C.line },
  linkBox: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2 },
  tableHead: { flexDirection: 'row', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  th: { flex: 1, fontSize: 12, fontWeight: '700', color: C.ink3, textTransform: 'uppercase', letterSpacing: 0.4 },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: C.lineLight },
  td: { flex: 1, fontSize: 14, color: C.ink2 },
  yearChip: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  yearChipActive: { borderColor: C.primary, backgroundColor: C.primaryLight },
  yearChipText: { fontSize: 13, fontWeight: '600', color: C.ink2 },
  yearChipTextActive: { color: C.primary },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6, letterSpacing: 0.4, textTransform: 'uppercase' },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', fontSize: 14, color: C.ink },
  methodChip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  payoutDetail: { backgroundColor: C.bg2, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.lineLight, gap: 8 },
  payoutDetailTitle: { fontSize: 12, fontWeight: '700', color: C.ink3, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 4 },
  payoutDetailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  chartWrap: { marginTop: 16, paddingTop: 16, paddingBottom: 8, borderTopWidth: 1, borderTopColor: C.lineLight },
  chartTitle: { fontSize: 12, fontWeight: '700', color: C.ink3, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 12 },
  chartBarsRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 16, height: 150, paddingHorizontal: 4 },
  chartBarCol: { flex: 1, minWidth: 40, maxWidth: 100, alignItems: 'center', justifyContent: 'flex-end', height: '100%' },
  chartBarValue: { fontSize: 11, fontWeight: '700', color: C.ink2, marginBottom: 6 },
  chartBarTrack: { width: '70%', maxWidth: 48, height: 100, justifyContent: 'flex-end', overflow: 'hidden', borderRadius: 6 },
  chartBarFill: { width: '100%', borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  chartBarYear: { fontSize: 12, color: C.ink3, marginTop: 8, fontWeight: '600' },
});
