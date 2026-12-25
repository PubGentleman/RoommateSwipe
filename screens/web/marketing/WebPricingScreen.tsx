import React, { useState } from 'react';
import { AA } from '../../../constants/a11yColors';
import { View, Text, Pressable, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, H3, Lead, Btn, Card, Grid } from './_shell';
import { BADGE_DISCLAIMER } from '../../../constants/verification';
import { PLANS, plansFor, priceLabel, type AccountType, type PlanDef } from '../../../supabase/functions/_shared/pricing.ts';

type PlanFeat = { txt: string; ok: boolean };

function PlanCard({ title, sub, price, period, accent, features, ctaLabel, ctaVariant, popular, onCta, footnote }: {
  title: string; sub: string; price: string; period?: string;
  accent: string; features: PlanFeat[]; ctaLabel: string;
  ctaVariant: 'primary' | 'secondary' | 'outline'; popular?: boolean; onCta?: () => void; footnote?: string;
}) {
  return (
    <View style={{ position: 'relative' as any, paddingTop: popular ? 12 : 0 }}>
      {popular ? (
        <View style={{ position: 'absolute' as any, top: 0, left: 20, backgroundColor: M.primary, borderWidth: 1, borderColor: '#111111', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 2, zIndex: 2 }}>
          <Text style={{ color: '#111111', fontSize: 11, fontWeight: '700', textTransform: 'uppercase' }}>Most Popular</Text>
        </View>
      ) : null}
      <Card style={popular ? { borderColor: M.primary, borderWidth: 2 } : null}>
        <H3>{title}</H3>
        <Text style={{ color: M.ink2, marginTop: 8, marginBottom: 16 }}>{sub}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: footnote ? 4 : 20 }}>
          <Text style={{ fontSize: 28, fontWeight: '700', color: accent }}>{price}</Text>
          {period ? <Text style={{ color: M.ink3, fontSize: 14 }}>{period}</Text> : null}
        </View>
        {footnote ? <Text style={{ fontSize: 12, color: '#1D6B3A', fontWeight: '600', marginBottom: 16 }}>{footnote}</Text> : null}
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

// Prices and allowances come from the single source of truth (supabase/functions/_shared/pricing.ts).
// Legal / pricing (Dec 2 2026): free to use for renters and hosts; renter upgrades coming, not for sale yet; flat plans; no per-match/per-lease/placement fees; no "verified badge" perk.
const n = (v: number, one: string, many: string) => (v === -1 ? `Unlimited ${many}` : `${v} ${v === 1 ? one : many}`);
function planFeatures(d: PlanDef): PlanFeat[] {
  const out: PlanFeat[] = [];
  if (d.accountType !== 'renter') {
    out.push({ txt: n(d.listings, 'active listing', 'active listings'), ok: true });
    if (d.claimsPerMonth !== 0) out.push({ txt: `${d.claimsPerMonth === -1 ? 'Unlimited' : d.claimsPerMonth} group request${d.claimsPerMonth === 1 ? '' : 's'} a month`, ok: true });
    if (d.seats > 1 || d.seats === -1) out.push({ txt: n(d.seats, 'seat', 'seats'), ok: true });
  }
  for (const f of d.features) out.push({ txt: f, ok: true });
  return out;
}

function PlanGroup({ title, lead, type, annual, onCta }: { title: string; lead: string; type: AccountType; annual: boolean; onCta: () => void }) {
  const defs = plansFor(type);
  return (
    <Section bg={M.bg2}>
      <View style={{ alignItems: 'center', marginBottom: 40 }}>
        <H2>{title}</H2>
        <Lead style={{ marginTop: 12, textAlign: 'center' }}>{lead}</Lead>
      </View>
      <Grid cols={Math.min(defs.length, 4) as any}>
        {defs.map((d) => (
          <PlanCard
            key={d.id}
            title={d.label}
            sub={d.contractOnly ? 'Custom contract' : d.monthlyCents === 0 ? 'Get started' : annual ? 'Billed annually' : 'Billed monthly'}
            price={d.contractOnly ? 'Contact us' : priceLabel(d, annual && d.monthlyCents ? 'annual' : 'monthly')}
            accent={M.primaryText}
            features={planFeatures(d)}
            ctaLabel={d.contractOnly ? 'Contact us' : d.monthlyCents === 0 ? 'Sign up free' : 'Get started'}
            ctaVariant={d.monthlyCents === 0 ? 'outline' : 'primary'}
            onCta={onCta}
          />
        ))}
      </Grid>
    </Section>
  );
}

export default function WebPricingScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };
  const [annual, setAnnual] = useState(false);
  const renter = PLANS.renter_free;

  return (
    <MarketingShell active="WebPricing">
      <Section bg={M.bg2} pad={60}>
        <View style={{ alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Eyebrow>Pricing</Eyebrow>
            <View style={{ backgroundColor: M.amber, borderWidth: 1, borderColor: '#111111', borderRadius: 2, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.7, color: '#111111', ...(Platform.OS === 'web' ? ({ fontFamily: "'JetBrains Mono', ui-monospace, monospace" } as any) : {}) }}>BETA: PAYWALL & BOOSTS OFF</Text>
            </View>
          </View>
          <H1 style={{ marginTop: 14, marginBottom: 16, textAlign: 'center' }}>Free to start for hosts and renters.</H1>
          <Lead style={{ maxWidth: 680, textAlign: 'center' }}>
            Rhome is free to use for renters and hosts during beta — paid subscriptions, boosts, and Super Interest packs are turned off right now. When enabled, plans are flat monthly fees: Free ($0, 1 listing, 0 Super Interests/mo), Plus ($14.99/mo, 2 Super Interests/mo), and Elite ($29.99/mo, 5 Super Interests/mo). Optional Super Interest packs (1 for $0.99, 3 for $1.99, 10 for $4.99) never expire. Nothing is priced per match, per renter, per lease, or per placement.
          </Lead>
        </View>
      </Section>

      <Section bg={M.bg} pad={40}>
        <View style={{ alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', backgroundColor: M.bg, borderWidth: 1, borderColor: '#111111', borderRadius: 4, overflow: 'hidden' }}>
            <Pressable onPress={() => setAnnual(false)} style={{ paddingHorizontal: 28, paddingVertical: 10, borderRightWidth: 1, borderRightColor: '#111111', backgroundColor: !annual ? M.primary : M.bg }}>
              <Text style={{ fontWeight: '700', color: '#111111' }}>Monthly</Text>
            </Pressable>
            <Pressable onPress={() => setAnnual(true)} style={{ paddingHorizontal: 28, paddingVertical: 10, backgroundColor: annual ? M.primary : M.bg }}>
              <Text style={{ fontWeight: '700', color: '#111111' }}>Annual</Text>
            </Pressable>
          </View>
          <Text style={{ color: M.ink3, fontSize: 14, marginTop: 12 }}>Annual plans: 2 months free (10 × monthly)</Text>
        </View>
      </Section>

      <Section bg={M.bg2}>
        <View style={{ alignItems: 'center', marginBottom: 40 }}>
          <H2>Renters</H2>
        </View>
        <View style={{ maxWidth: 420, width: '100%', marginHorizontal: 'auto' as any }}>
          <PlanCard title="Renter" sub="Paid upgrades are turned off during beta." price="Free" accent={M.primaryText}
            features={planFeatures(renter)} ctaLabel="Sign up free" ctaVariant="primary" onCta={() => go('WebSignUp')} />
        </View>
      </Section>

      <PlanGroup title="Hosts & landlords" lead="For people who own or manage the property they list." type="host" annual={annual} onCta={() => go('WebSignUp')} />
      <PlanGroup title="Agents (not active during beta)" lead="For licensed real estate agents (not active during beta). A verified, active license will be required." type="agent" annual={annual} onCta={() => go('WebSignUp')} />
      <PlanGroup title="Companies (not active during beta)" lead="For brokerages and property management companies (not active during beta)." type="company" annual={annual} onCta={() => go('WebContact')} />

      <Section bg={M.bg} pad={40}>
        <Text style={{ fontSize: 13, color: M.ink3, textAlign: 'center', maxWidth: 720, marginHorizontal: 'auto' as any }}>
          Optional extras (listing boosts, fixed-price top-ups) are priced separately and are never tied to a match, lease or rental. Prices shown are for the preview and may change. No plan includes a "verified" badge: ID checks are optional and identity only. {BADGE_DISCLAIMER}
        </Text>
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
