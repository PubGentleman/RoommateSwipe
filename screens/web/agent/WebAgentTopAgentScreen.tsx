import { attachListingReviewCounts } from '../../../lib/listingVisibility';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { A, R, AgentShell, Card, H1, H3, H4, Sub, Small, Btn } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import { supabase } from '../../../lib/supabase';

import { palette } from '../../../constants/tokens';
const MIN_ACCOUNT_AGE_MONTHS = 2;
const MIN_PLACEMENTS = 3;
const MIN_REVIEWS = 5;
const MIN_RATING = 4.7;
const MIN_RESPONSE_RATE = 85;
const MAX_CANCELLATION_RATE = 0.15;
const MIN_INQUIRIES_FOR_RESPONSE_RATE = 10;
const MIN_PLACEMENTS_FOR_CANCELLATION_RATE = 5;

type Req = { name: string; details: string; met: boolean; pending?: boolean };

const BENEFITS = [
  { icon: 'award' as const, title: 'Top Agent badge', desc: 'Displayed on your profile' },
  { icon: 'arrow-up' as const, title: 'Priority placement', desc: 'Higher visibility in renter searches' },
  { icon: 'tag' as const, title: '"Top Agent" label', desc: 'On all your group invites' },
  { icon: 'trending-up' as const, title: 'Higher acceptance', desc: 'Increased renter response rate' },
  { icon: 'star' as const, title: 'Featured in directory', desc: "Get discovered in Rhome's agent directory" },
];

const TIPS = [
  { icon: 'clock' as const, text: 'Respond to all inquiries within 24 hours to boost your rating and response rate' },
  { icon: 'users' as const, text: 'Follow up with renters after tours' },
  { icon: 'star' as const, text: 'Ask renters you worked with to leave reviews' },
  { icon: 'search' as const, text: 'Keep your listings accurate and up-to-date to maintain renter trust' },
  { icon: 'message-circle' as const, text: 'Communicate clearly about expectations to reduce cancellations' },
  { icon: 'target' as const, text: 'Focus on quality matches over quantity to improve satisfaction scores' },
];

function monthsBetween(then: Date, now: Date) {
  return (now.getFullYear() - then.getFullYear()) * 12 + (now.getMonth() - then.getMonth());
}

export default function WebAgentTopAgentScreen() {
  const { user } = useAuth();
  const [requirements, setRequirements] = useState<Req[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const reqId = ++reqRef.current;
    setLoading(true);
    setErr(null);
    try {
      const [agentRes, inquiryRes, placementsRes, listingsRes] = await Promise.all([
        supabase.from('users').select('created_at, host_type, response_rate, license_verification_status, agent_plan').eq('id', user.id).maybeSingle(),
        supabase.from('interest_cards').select('id', { count: 'exact', head: true }).eq('recipient_id', user.id),
        supabase.from('agent_group_completions').select('id').eq('agent_id', user.id),
        supabase.from('listings').select('id, average_rating').eq('host_id', user.id),
      ]);
      if (reqId !== reqRef.current) return;

      const agent = agentRes.data || {} as any;
      const inquiryCount = inquiryRes.count || 0;
      const placements = placementsRes.data || [];
      const chargedCount = placements.length; // completed groups (fees removed, migration 0960)
      const listings = await attachListingReviewCounts<any>(listingsRes.data || []);
      const totalReviews = listings.reduce((s: number, l: any) => s + (l.review_count || 0), 0);
      const weightedSum = listings.reduce((s: number, l: any) => s + (l.average_rating || 0) * (l.review_count || 0), 0);
      const weightedRating = totalReviews > 0 ? weightedSum / totalReviews : 0;

      let cancellationPct: number | null = null;
      if (listings.length > 0) {
        const { data: bookings } = await supabase.from('bookings').select('status').in('listing_id', listings.map((l: any) => l.id));
        if (bookings && bookings.length > 0) {
          cancellationPct = (bookings.filter((b: any) => b.status === 'cancelled_by_host').length / bookings.length) * 100;
        }
      }
      if (reqId !== reqRef.current) return;

      const ageMonths = agent.created_at ? monthsBetween(new Date(agent.created_at), new Date()) : 0;
      const plan: string = agent.agent_plan || 'pay_per_use';
      const licStatus: string = agent.license_verification_status || 'unverified';
      const responseRate: number = Number(agent.response_rate || 0);

      const reqs: Req[] = [
        { name: 'Account age', met: ageMonths >= MIN_ACCOUNT_AGE_MONTHS, details: `${ageMonths} month${ageMonths === 1 ? '' : 's'} (≥${MIN_ACCOUNT_AGE_MONTHS} required)` },
        { name: 'License verified', met: licStatus === 'verified', details: licStatus === 'verified' ? 'Verified' : licStatus === 'pending' || licStatus === 'manual_review' ? 'Submitted — under review' : 'Not verified yet' },
        { name: 'Paid plan', met: !!plan && plan !== 'pay_per_use', details: plan === 'pay_per_use' || !plan ? 'Pay-per-use — upgrade to Starter, Pro, or Business' : `${plan.replace('agent_', '').replace(/^./, (c) => c.toUpperCase())} plan` },
        { name: 'Move-ins recorded', met: chargedCount >= MIN_PLACEMENTS, details: `${chargedCount} move-in${chargedCount === 1 ? '' : 's'} recorded (≥${MIN_PLACEMENTS} required)` },
        { name: 'Reviews', met: totalReviews >= MIN_REVIEWS, details: `${totalReviews} review${totalReviews === 1 ? '' : 's'} (≥${MIN_REVIEWS} required)` },
        { name: 'Average rating', met: totalReviews > 0 && weightedRating >= MIN_RATING, details: totalReviews === 0 ? 'No reviews yet' : `${weightedRating.toFixed(1)} (≥${MIN_RATING.toFixed(1)} required)${weightedRating < MIN_RATING ? ` — improve by ${(MIN_RATING - weightedRating).toFixed(1)} stars` : ''}` },
        {
          name: 'Response rate',
          met: inquiryCount >= MIN_INQUIRIES_FOR_RESPONSE_RATE && responseRate >= MIN_RESPONSE_RATE,
          pending: inquiryCount < MIN_INQUIRIES_FOR_RESPONSE_RATE,
          details: inquiryCount < MIN_INQUIRIES_FOR_RESPONSE_RATE
            ? `${inquiryCount}/${MIN_INQUIRIES_FOR_RESPONSE_RATE} inquiries received — need more activity to qualify`
            : `${Math.round(responseRate)}% (≥${MIN_RESPONSE_RATE}% required)`,
        },
        {
          name: 'Cancellation rate',
          met: chargedCount >= MIN_PLACEMENTS_FOR_CANCELLATION_RATE && (cancellationPct == null || cancellationPct < MAX_CANCELLATION_RATE * 100),
          pending: chargedCount < MIN_PLACEMENTS_FOR_CANCELLATION_RATE,
          details: chargedCount < MIN_PLACEMENTS_FOR_CANCELLATION_RATE
            ? `${chargedCount}/${MIN_PLACEMENTS_FOR_CANCELLATION_RATE} move-ins recorded — need more to qualify`
            : cancellationPct == null
              ? 'No bookings yet'
              : `${cancellationPct.toFixed(0)}% (<${Math.round(MAX_CANCELLATION_RATE * 100)}% required)`,
        },
      ];

      setRequirements(reqs);
    } catch (e: any) {
      if (reqId === reqRef.current) setErr(e?.message || 'Could not load Top Agent status');
    } finally {
      if (reqId === reqRef.current) setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const met = requirements.filter((r) => r.met).length;
  const total = requirements.length || 8;
  const pct = total > 0 ? (met / total) * 100 : 0;
  const allMet = met === total && total > 0;
  const remaining = requirements.filter((r) => !r.met);
  const statusMsg = allMet
    ? "You meet every requirement — your Top Agent badge is active."
    : remaining.length === 1
      ? `Almost there! One requirement to go: ${remaining[0].name.toLowerCase()}.`
      : remaining.length <= 3
        ? `${remaining.length} requirements to go. Focus on the highlighted items below.`
        : 'Build up activity and reviews to start qualifying for Top Agent status.';

  return (
    <AgentShell activeKey="WebAgentTopAgent">
      <View style={s.header}>
        <View style={s.award}>
          <Feather name="award" size={56} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <H1>Top Agent</H1>
          <Sub style={{ marginTop: 8 }}>Earn the Top Agent badge to stand out to renters and hosts</Sub>
        </View>
      </View>

      {err ? (
        <Card style={{ marginBottom: 24, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Feather name="alert-circle" size={18} color="#B91C1C" />
            <Text style={{ flex: 1, color: '#B91C1C', fontWeight: '600' }}>{err}</Text>
            <Btn label="Try again" feather="refresh-cw" size="sm" onPress={load} />
          </View>
        </Card>
      ) : null}

      {loading && requirements.length === 0 ? (
        <View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={A.primary} /></View>
      ) : (
        <Card style={{ marginBottom: 32 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <H3>Certification Progress</H3>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontSize: 20, fontWeight: '800', color: A.ink }}>{met} of {total}</Text>
              <Small style={{ marginTop: 4, letterSpacing: 0.5 }}>REQUIREMENTS MET</Small>
            </View>
          </View>

          <View style={{ height: 12, borderRadius: 6, backgroundColor: A.bg2, overflow: 'hidden', marginBottom: 24 }}>
            <View
              style={[
                { height: '100%', width: `${pct}%`, borderRadius: 6, backgroundColor: palette.amber },
                Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(90deg, palette.amber 0%, #c084fc 100%)' } as any) : null,
              ]}
            />
          </View>

          <View style={{ gap: 12, marginBottom: 24 }}>
            {requirements.map((r) => {
              const tone = r.met ? 'met' : r.pending ? 'pending' : 'fail';
              const bg = tone === 'met' ? 'rgba(62,207,142,0.05)' : tone === 'pending' ? 'rgba(100,116,139,0.05)' : 'rgba(255,165,0,0.05)';
              const border = tone === 'met' ? 'rgba(62,207,142,0.2)' : tone === 'pending' ? 'rgba(100,116,139,0.2)' : 'rgba(255,165,0,0.2)';
              const iconName = tone === 'met' ? 'check-circle' : tone === 'pending' ? 'clock' : 'alert-triangle';
              const iconColor = tone === 'met' ? A.success : tone === 'pending' ? A.ink3 : A.warning;
              return (
                <View key={r.name} style={[s.reqItem, { backgroundColor: bg, borderColor: border }]}>
                  <Feather name={iconName as any} size={20} color={iconColor} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: A.ink, marginBottom: 4 }}>{r.name}</Text>
                    <Text style={{ fontSize: 13, color: A.ink2 }}>{r.details}</Text>
                  </View>
                </View>
              );
            })}
          </View>

          <View style={s.statusMsg}>
            <Text style={{ fontSize: 14, color: '#6B21A8', fontWeight: '500' }}>{statusMsg}</Text>
          </View>
        </Card>
      )}

      <View style={{ flexDirection: 'row', gap: 32 }}>
        <View style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Benefits of Top Agent</H3>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            {BENEFITS.map((b) => (
              <View key={b.title} style={[s.benefit, b.title.includes('Featured') ? { width: '100%' as any } : { width: 'calc(50% - 8px)' as any }]}>
                <Feather name={b.icon} size={22} color={palette.amber} />
                <View style={{ flex: 1 }}>
                  <H4 style={{ marginBottom: 2 }}>{b.title}</H4>
                  <Small>{b.desc}</Small>
                </View>
              </View>
            ))}
          </View>
        </View>

        <View style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Tips to Improve</H3>
          <View style={{ gap: 12 }}>
            {TIPS.map((t) => (
              <View key={t.text} style={s.tipItem}>
                <Feather name={t.icon} size={16} color={palette.amber} />
                <Text style={{ flex: 1, fontSize: 13, color: A.ink, lineHeight: 19 }}>{t.text}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>
    </AgentShell>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 24, marginBottom: 32, padding: 32, backgroundColor: A.bg, borderRadius: R.lg, borderWidth: 1, borderColor: A.line },
  award: {
    width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.amber,
    ...(Platform.OS === 'web' ? ({
      backgroundImage: 'linear-gradient(135deg, palette.amber 0%, #c084fc 100%)',
      boxShadow: '0 8px 24px rgba(255, 176, 0, 0.3)',
    } as any) : {}),
  },
  reqItem: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, borderRadius: R.md, borderWidth: 1 },
  statusMsg: { padding: 16, backgroundColor: 'rgba(255,176,0,0.1)', borderRadius: R.md, borderLeftWidth: 4, borderLeftColor: palette.amber },
  benefit: { flexDirection: 'row', gap: 12, padding: 16, backgroundColor: A.bg, borderWidth: 1, borderColor: A.line, borderRadius: R.md },
  tipItem: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 12, backgroundColor: A.bg2, borderRadius: R.sm, borderLeftWidth: 3, borderLeftColor: palette.amber },
});
