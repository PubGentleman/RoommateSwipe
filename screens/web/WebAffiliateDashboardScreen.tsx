import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, Platform, ActivityIndicator } from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Badge, Button, Avatar, H2, H3, Sub, WebPage } from './_shell';
import { copyToClipboard, notify, openUrl } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import {
  getAffiliateForUser,
  getAffiliateReferrals,
  getNextPayoutDate,
  Affiliate,
  AffiliateReferral,
} from '../../services/affiliateService';
import { getReferralLink } from '../../services/referralService';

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
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const a = await getAffiliateForUser(user.id);
      setAff(a);
      if (a) {
        const r = await getAffiliateReferrals(a.id);
        setReferrals(r);
      } else {
        setReferrals([]);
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
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <H3>Payout method</H3>
          </View>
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
          <Sub style={{ marginTop: 8, fontSize: 12 }}>Update your payout method from the mobile app for now.</Sub>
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
});
