import React, { useState } from 'react';
import { View, Text, Pressable, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, H3, Lead, Btn, Card, Grid } from './_shell';

type PlanFeat = { txt: string; ok: boolean };

function PlanCard({ title, sub, price, period, accent, features, ctaLabel, ctaVariant, popular, onCta, footnote }: {
  title: string; sub: string; price: string; period?: string;
  accent: string; features: PlanFeat[]; ctaLabel: string;
  ctaVariant: 'primary' | 'secondary' | 'outline'; popular?: boolean; onCta?: () => void; footnote?: string;
}) {
  return (
    <View style={{ position: 'relative' as any, paddingTop: popular ? 12 : 0 }}>
      {popular ? (
        <View style={{ position: 'absolute' as any, top: 0, left: 20, backgroundColor: M.primary, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, zIndex: 2 }}>
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700', textTransform: 'uppercase' }}>Most Popular</Text>
        </View>
      ) : null}
      <Card style={popular ? { borderColor: M.primary, borderWidth: 2 } : null}>
        <H3>{title}</H3>
        <Text style={{ color: M.ink2, marginTop: 8, marginBottom: 16 }}>{sub}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: footnote ? 4 : 20 }}>
          <Text style={{ fontSize: 28, fontWeight: '700', color: accent }}>{price}</Text>
          {period ? <Text style={{ color: M.ink3, fontSize: 14 }}>{period}</Text> : null}
        </View>
        {footnote ? <Text style={{ fontSize: 12, color: M.success, fontWeight: '600', marginBottom: 16 }}>{footnote}</Text> : null}
        <Btn label={ctaLabel} variant={ctaVariant} style={{ width: '100%', marginBottom: 24 }} onPress={onCta} />
        <View style={{ borderTopWidth: 1, borderTopColor: M.line, paddingTop: 24 }}>
          {features.map((f, i) => (
            <Text key={i} style={{ fontSize: 14, lineHeight: 28, color: f.ok ? M.ink2 : M.ink3 }}>
              {f.ok ? '✓' : '✗'} {f.txt}
            </Text>
          ))}
        </View>
      </Card>
    </View>
  );
}

export default function WebPricingScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };
  const [annual, setAnnual] = useState(false);

  const free: PlanFeat[] = [
    { txt: '10 swipes per day', ok: true },
    { txt: 'Basic matching', ok: true },
    { txt: '1 active group', ok: true },
    { txt: '5 Pi AI messages/day', ok: true },
    { txt: 'Advanced filters', ok: false },
    { txt: 'See who liked you', ok: false },
    { txt: 'Verified badge', ok: false },
  ];
  const plus: PlanFeat[] = [
    { txt: 'Unlimited swipes', ok: true },
    { txt: 'Advanced filters', ok: true },
    { txt: 'See who liked you', ok: true },
    { txt: 'Verified badge', ok: true },
    { txt: 'Match compatibility breakdown', ok: true },
    { txt: 'Up to 3 active groups', ok: true },
    { txt: '50 Pi AI messages/day', ok: true },
    { txt: 'AI group & apartment suggestions', ok: true },
  ];
  const elite: PlanFeat[] = [
    { txt: 'Everything in Plus', ok: true },
    { txt: 'Profile boost', ok: true },
    { txt: 'Priority in search', ok: true },
    { txt: 'Read receipts', ok: true },
    { txt: 'Unlimited groups', ok: true },
    { txt: '200 Pi AI messages/day', ok: true },
    { txt: 'Dedicated support', ok: true },
  ];

  const tableRows = [
    ['Daily Swipes', '10', 'Unlimited', 'Unlimited'],
    ['Active Groups', '1', '3', 'Unlimited'],
    ['Pi AI Messages/day', '5', '50', '200'],
    ['Advanced Filters', '✗', '✓', '✓'],
    ['See Who Liked You', '✗', '✓', '✓'],
    ['Verified Badge', '✗', '✓', '✓'],
    ['Match Breakdown', '✗', '✓', '✓'],
    ['Profile Boost', '✗', '✗', '✓'],
    ['Priority in Search', '✗', '✗', '✓'],
    ['Read Receipts', '✗', '✗', '✓'],
    ['Dedicated Support', '✗', '✗', '✓'],
  ];

  return (
    <MarketingShell active="WebPricing">
      <Section bg={M.bg2} pad={60}>
        <View style={{ alignItems: 'center' }}>
          <Eyebrow>Plans for Everyone</Eyebrow>
          <H1 style={{ marginTop: 12, marginBottom: 16, textAlign: 'center' }}>Simple, Transparent Pricing</H1>
          <Lead style={{ maxWidth: 600, textAlign: 'center' }}>Find your perfect roommate and home without breaking the bank.</Lead>
        </View>
      </Section>

      {/* Toggle */}
      <Section bg={M.bg} pad={40}>
        <View style={{ alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', backgroundColor: M.bg2, borderRadius: 999, padding: 4 }}>
            <Pressable onPress={() => setAnnual(false)} style={{ paddingHorizontal: 28, paddingVertical: 10, borderRadius: 999, backgroundColor: !annual ? M.bg : 'transparent' }}>
              <Text style={{ fontWeight: '600', color: !annual ? M.ink : M.ink2 }}>Monthly</Text>
            </Pressable>
            <Pressable onPress={() => setAnnual(true)} style={{ paddingHorizontal: 28, paddingVertical: 10, borderRadius: 999, backgroundColor: annual ? M.bg : 'transparent' }}>
              <Text style={{ fontWeight: '600', color: annual ? M.ink : M.ink2 }}>Annual</Text>
            </Pressable>
          </View>
          <Text style={{ color: M.ink3, fontSize: 14, marginTop: 12 }}>Save 20% with annual plans</Text>
        </View>
      </Section>

      {/* User Plans */}
      <Section bg={M.bg2}>
        <View style={{ alignItems: 'center', marginBottom: 60 }}>
          <H2>User Plans</H2>
          <Lead style={{ marginTop: 12 }}>Pricing for finding your roommates</Lead>
        </View>
        <Grid cols={3}>
          <PlanCard title="Free" sub="Get started" price="Free" accent={M.primary}
            features={free} ctaLabel="Sign Up Free" ctaVariant="outline" onCta={() => go('WebSignUp')} />
          <PlanCard title="Plus" sub="Most popular"
            price={annual ? '$143.90' : '$14.99'} period={annual ? '/year' : '/month'} accent={M.primary}
            features={plus} ctaLabel="Get Plus" ctaVariant="primary" popular
            footnote={annual ? 'Save $35.98 (20%)' : undefined} onCta={() => go('WebSignUp')} />
          <PlanCard title="Elite" sub="Power users"
            price={annual ? '$287.90' : '$29.99'} period={annual ? '/year' : '/month'} accent={M.secondary}
            features={elite} ctaLabel="Get Elite" ctaVariant="secondary"
            footnote={annual ? 'Save $71.98 (20%)' : undefined} onCta={() => go('WebSignUp')} />
        </Grid>
        <Text style={{ marginTop: 16, fontSize: 13, color: M.ink3, textAlign: 'center' }}>
          All plans can purchase listing boosts starting at $2.99.
        </Text>
      </Section>

      {/* Comparison Table */}
      <Section bg={M.bg}>
        <View style={{ alignItems: 'center', marginBottom: 60 }}>
          <H2>Feature Comparison</H2>
        </View>
        <View style={{ borderWidth: 1, borderColor: M.line, borderRadius: 12, overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', backgroundColor: M.bg3 }}>
            {['Feature', 'Free', 'Plus', 'Elite'].map((h, i) => (
              <Text key={h} style={{ flex: i === 0 ? 2 : 1, padding: 14, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', color: M.ink3, textAlign: i === 0 ? 'left' : 'center' }}>
                {h}
              </Text>
            ))}
          </View>
          {tableRows.map((row, ri) => (
            <View key={ri} style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: M.line }}>
              {row.map((cell, ci) => (
                <Text key={ci} style={{ flex: ci === 0 ? 2 : 1, padding: 14, fontSize: 14, color: M.ink, fontWeight: ci === 0 ? '700' : '400', textAlign: ci === 0 ? 'left' : 'center' }}>
                  {cell}
                </Text>
              ))}
            </View>
          ))}
        </View>
      </Section>

      {/* Host Pricing */}
      <Section bg={M.bg2}>
        <View style={{ alignItems: 'center', marginBottom: 60 }}>
          <H2>Landlord & Host Pricing</H2>
          <Lead style={{ marginTop: 12 }}>List your apartments and connect with vetted tenant groups</Lead>
        </View>
        <View style={{ maxWidth: 900, width: '100%', marginHorizontal: 'auto' as any }}>
          <Grid cols={2} gap={24}>
            <HostPlan title="Free" sub="Post your first listing" price="" features={['1 active listing', 'Basic inquiry management', 'Standard search placement']} okFlags={[true, true, true]} variant="outline" onPress={() => go('WebSignUp')} />
            <HostPlan title="Starter" sub="For individual landlords" price="$19.99" period="/month" accent={M.primary} features={['Up to 5 listings', 'Proactive outreach (3 groups/day)', 'Priority placement', 'Verified badge', '1 free 12h boost/month']} okFlags={[true, true, true, true, true]} variant="primary" onPress={() => go('WebSignUp')} />
            <HostPlan title="Pro" sub="For active hosts" price="$49.99" period="/month" accent={M.secondary} features={['Unlimited listings', 'Outreach (5 groups/day)', 'Top placement', 'Basic analytics', '3 simultaneous boosts']} okFlags={[true, true, true, true, true]} variant="secondary" onPress={() => go('WebSignUp')} />
            <HostPlan title="Business" sub="For property managers" price="$99.99" period="/month" accent={M.primary} features={['Unlimited listings', 'Outreach (10 groups/day)', 'Advanced analytics', 'Company branding', 'Dedicated support']} okFlags={[true, true, true, true, true]} variant="primary" onPress={() => go('WebContact')} ctaLabel="Contact Sales" />
          </Grid>
        </View>
      </Section>

      <Section bg={M.bg} pad={60}>
        <View style={{ alignItems: 'center' }}>
          <H2 style={{ marginBottom: 16 }}>Questions About Pricing?</H2>
          <Lead style={{ marginBottom: 32, textAlign: 'center' }}>Check out our FAQ or contact our team</Lead>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Btn label="View FAQ" variant="outline" onPress={() => go('WebFAQ')} />
            <Btn label="Contact Us" onPress={() => go('WebContact')} />
          </View>
        </View>
      </Section>
    </MarketingShell>
  );
}

function HostPlan({ title, sub, price, period, accent, features, okFlags, variant, onPress, ctaLabel }: {
  title: string; sub: string; price: string; period?: string; accent?: string;
  features: string[]; okFlags: boolean[]; variant: 'primary' | 'secondary' | 'outline'; onPress?: () => void;
  ctaLabel?: string;
}) {
  return (
    <Card>
      <H3 style={{ marginBottom: 16 }}>{title}</H3>
      {price ? (
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: 8 }}>
          <Text style={{ fontSize: 24, fontWeight: '700', color: accent }}>{price}</Text>
          {period ? <Text style={{ color: M.ink3 }}>{period}</Text> : null}
        </View>
      ) : null}
      <Text style={{ fontSize: 12, color: M.ink3, marginBottom: 24 }}>{sub}</Text>
      <Btn label={ctaLabel || (variant === 'outline' ? 'Get Started' : 'Try Free')} variant={variant} style={{ width: '100%', marginBottom: 24 }} onPress={onPress} />
      {features.map((f, i) => (
        <Text key={i} style={{ fontSize: 14, lineHeight: 28, color: okFlags[i] ? M.ink2 : M.ink3 }}>
          {okFlags[i] ? '✓' : '✗'} {f}
        </Text>
      ))}
    </Card>
  );
}
