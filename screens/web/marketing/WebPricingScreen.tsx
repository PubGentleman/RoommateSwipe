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

  const basic: PlanFeat[] = [
    { txt: 'Create profile', ok: true },
    { txt: '30 likes per day', ok: true },
    { txt: 'Basic matching', ok: true },
    { txt: 'Advanced filters', ok: false },
    { txt: 'See who liked you', ok: false },
    { txt: 'Verified badge', ok: false },
  ];
  const premium: PlanFeat[] = [
    { txt: 'Unlimited likes', ok: true },
    { txt: 'Advanced filters', ok: true },
    { txt: 'See who liked you', ok: true },
    { txt: 'Verified badge', ok: true },
    { txt: 'Chat priority', ok: true },
    { txt: 'Group tools', ok: true },
  ];
  const boost: PlanFeat[] = [
    { txt: 'Show profile to 1,000+ users', ok: true },
    { txt: '24-hour visibility boost', ok: true },
    { txt: 'Top placement in matches', ok: true },
    { txt: 'Extra 100 likes', ok: true },
    { txt: 'Recurring charge', ok: false },
    { txt: 'Long-term benefits', ok: false },
  ];

  const tableRows = [
    ['Profile Creation', '✓', '✓', '✓'],
    ['Likes Per Day', '30', 'Unlimited', '+100'],
    ['See Who Liked You', '✗', '✓', '✗'],
    ['Advanced Filters', '✗', '✓', '✗'],
    ['Verified Badge', '✗', '✓', '✗'],
    ['Chat Priority Support', '✗', '✓', '✗'],
    ['Boost Visibility', '✗', '✗', '✓'],
    ['Group Chat Tools', 'Basic', 'Advanced', 'Basic'],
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
          <PlanCard title="Basic" sub="Perfect to get started" price="Free" accent={M.primary}
            features={basic} ctaLabel="Get Started" ctaVariant="outline" onCta={() => go('WebSignUp')} />
          <PlanCard title="Premium" sub="Serious about finding your match"
            price={annual ? '$79.90' : '$9.99'} period={annual ? '/year' : '/month'} accent={M.primary}
            features={premium} ctaLabel="Start Free Trial" ctaVariant="primary" popular
            footnote={annual ? 'Save $39.78 (33%)' : undefined} onCta={() => go('WebSignUp')} />
          <PlanCard title="Boost" sub="Get extra visibility" price="$4.99" period="one-time" accent={M.secondary}
            features={boost} ctaLabel="Add Boost" ctaVariant="secondary" onCta={() => go('WebSignUp')} />
        </Grid>
      </Section>

      {/* Comparison Table */}
      <Section bg={M.bg}>
        <View style={{ alignItems: 'center', marginBottom: 60 }}>
          <H2>Feature Comparison</H2>
        </View>
        <View style={{ borderWidth: 1, borderColor: M.line, borderRadius: 12, overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', backgroundColor: M.bg3 }}>
            {['Feature', 'Basic', 'Premium', 'Boost'].map((h, i) => (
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
            <HostPlan title="Free" sub="Post listings, zero cost" price="" features={['Up to 3 listings', 'Basic listing tools', 'Contact interested groups', 'Featured placement', 'Lead priority']} okFlags={[true, true, true, false, false]} variant="outline" onPress={() => go('WebSignUp')} />
            <HostPlan title="Starter" sub="For individual landlords" price="$29" period="/month" accent={M.primary} features={['Unlimited listings', 'Advanced analytics', 'Verified badge', 'Lead priority support', 'Multiple properties']} okFlags={[true, true, true, true, false]} variant="primary" onPress={() => go('WebSignUp')} />
            <HostPlan title="Pro" sub="For property managers" price="$79" period="/month" accent={M.secondary} features={['Up to 20 properties', 'Featured placement', 'API access', 'Dedicated support', 'Enterprise tools']} okFlags={[true, true, true, true, false]} variant="secondary" onPress={() => go('WebSignUp')} />
            <HostPlan title="Business" sub="For large portfolios" price="$199" period="/month" accent={M.primary} features={['Unlimited properties', 'All Pro features', 'Custom integrations', 'Account manager', 'White-label option']} okFlags={[true, true, true, true, true]} variant="primary" onPress={() => go('WebContact')} ctaLabel="Contact Sales" />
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
