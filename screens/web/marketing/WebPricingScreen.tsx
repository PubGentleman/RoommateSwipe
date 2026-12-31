import { BoostSuperExplainers, BoostSuperPlanLines, isBoostOrSuperFeature, type PlanAudience } from '../../../components/boost/BoostSuperPlanInfo';
import { B3, B3Pill } from './_batch3';
import { useAuth } from '../../../contexts/AuthContext';
import { isHostSide, resolveAppRole } from '../../../utils/roleAccess';
import { SUPER_MESSAGE_COPY } from '../../../constants/superMessageCopy';
import React, { useState } from 'react';
import { View, Text, Pressable, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, H2, H3, Lead, Body, Btn, Card, Grid, FONT_BODY, FONT_DISPLAY } from './_shell';
import { CheckIcon, XIcon } from '../../../components/ui/LucideIcons';
import { PhotoBanner } from './_photos';
import { BADGE_DISCLAIMER } from '../../../constants/verification';
import { PLANS, RENTER_PAID_PLANS, plansFor, priceLabel, type AccountType, type PlanDef, type RenterPaidPlanDef } from '../../../supabase/functions/_shared/pricing.ts';
import { SUPER_MESSAGE_PACKS } from '../../../supabase/functions/_shared/superMessageCatalog.ts';

type PlanFeat = { txt: string; ok: boolean };

function PlanCard({ title, sub, price, period, accent, features, ctaLabel, ctaVariant, popular, onCta, footnote, boostSuper }: {
  boostSuper?: { audience: PlanAudience; planId: string };
  title: string; sub: string; price: string; period?: string;
  accent: string; features: PlanFeat[]; ctaLabel: string;
  ctaVariant: 'primary' | 'secondary' | 'outline'; popular?: boolean; onCta?: () => void; footnote?: string;
}) {
  return (
    <View style={{ position: 'relative' as any, flexGrow: 1 }}>
      {popular ? (
        <View style={{ position: 'absolute' as any, top: -14, left: 20, backgroundColor: M.primaryLight, borderWidth: 1, borderColor: M.primary, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, zIndex: 2 }}>
          <Text numberOfLines={1} style={[{ color: M.primaryText, fontSize: 14, fontWeight: '700' }, FONT_BODY]}>Most popular</Text>
        </View>
      ) : null}
      <Card style={[{ flexGrow: 1 }, popular ? { borderColor: M.primary, borderWidth: 2 } : null]}>
        <H3>{title}</H3>
        {sub === 'Free during beta · Coming soon' ? (
          <B3Pill label={sub} tone="tint" wrap style={{ marginTop: 6, marginBottom: 14 }} />
        ) : (
          <Text numberOfLines={1} style={[{ color: M.ink2, fontSize: 14, lineHeight: 20, marginTop: 6, marginBottom: 14 }, FONT_BODY]}>{sub}</Text>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4, marginBottom: footnote ? 4 : 18, flexWrap: 'wrap' }}>
          <Text style={[{ fontSize: 32, fontWeight: '800', color: accent }, FONT_DISPLAY]}>{price}</Text>
          {period ? <Text style={[{ color: M.ink3, fontSize: 14 }, FONT_BODY]}>{period}</Text> : null}
        </View>
        {footnote ? <Text style={[{ fontSize: 14, color: M.success, fontWeight: '600', marginBottom: 16 }, FONT_BODY]}>{footnote}</Text> : null}
        <Btn label={ctaLabel} variant={ctaVariant} style={{ width: '100%', marginBottom: 20 }} onPress={onCta} />
        <View style={{ borderTopWidth: 1, borderTopColor: M.line, paddingTop: 16, gap: 10 }}>
          {features.filter((f) => !boostSuper || !isBoostOrSuperFeature(f.txt)).map((f, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <View style={{ marginTop: 2 }}>{f.ok ? <CheckIcon size={16} color={M.success} /> : <XIcon size={16} color={M.ink3} />}</View>
              <Text style={[{ flex: 1, fontSize: 14, lineHeight: 20, color: f.ok ? M.ink2 : M.ink3 }, FONT_BODY]}>{f.txt}</Text>
            </View>
          ))}
          {boostSuper ? <BoostSuperPlanLines audience={boostSuper.audience} planId={boostSuper.planId} style={{ marginTop: 6 }} /> : null}
        </View>
      </Card>
    </View>
  );
}

// Prices and allowances come from the single source of truth (supabase/functions/_shared/pricing.ts).
// Legal / pricing (Dec 2 2026): free to start for renters and hosts; renter upgrades coming, not for sale yet; flat plans; no per-match/per-lease/placement fees; no "verified badge" perk.
const usd = (cents: number) => (cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`);
const plural = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;

// Renter cards (Errol, Dec 27 2026 5:27 AM ET). Paid-plan values come from RENTER_PAID_PLANS and the
// Super message allowances/packs from renterMonetization.ts so the cards can't drift from the source of truth.
const RENTER_FREE_FEATURES: PlanFeat[] = [
  { txt: 'Browse listings', ok: true },
  { txt: '"I\'m Interested" and host messaging included', ok: true },
  { txt: 'Blurred Roommates preview', ok: true },
  { txt: 'Join unlimited roommate groups', ok: true },
  { txt: `${PLANS.renter_free.aiChatPerDay} Pi AI messages/day`, ok: true },
  { txt: 'Up to 5 free Super messages/day during beta', ok: true },
];

function paidRenterFeatures(d: RenterPaidPlanDef, superInterests: number): PlanFeat[] {
  const out: PlanFeat[] = [];
  if (d.dailyRoommateSwipes === -1) out.push({ txt: d.undoLastSwipe ? 'Unlimited roommate swipes & Undo' : 'Unlimited roommate swipes', ok: true });
  else {
    out.push({ txt: `${d.dailyRoommateSwipes} roommate swipes/day`, ok: true });
    if (d.undoLastSwipe) out.push({ txt: 'Undo last swipe', ok: true });
  }
  if (d.seeWhoLiked) out.push({ txt: 'See who liked you', ok: true });
  out.push({ txt: 'Unlimited matches & 1:1 roommate chats', ok: true });
  out.push({
    txt: d.activeRoommateGroups === -1 ? 'Unlimited created roommate groups'
      : `Create ${plural(d.activeRoommateGroups, 'roommate group', 'roommate groups')}`,
    ok: true,
  });
  out.push({ txt: `${d.piPerDay} Pi AI messages/day with ${d.piInsight === 'full' ? 'full insights' : 'highlights'}`, ok: true });
  if (d.priority) out.push({ txt: 'Priority deck placement', ok: true });
  if (d.freeBoostsPerMonth > 0) out.push({ txt: `${d.freeBoostsPerMonth} free ${d.freeBoostHours}h profile boost/mo`, ok: true });
  out.push({ txt: d.filters === 'advanced' ? (d.readReceipts ? 'Advanced filters & read receipts' : 'Advanced filters') : (d.readReceipts ? 'Basic filters & read receipts' : 'Basic filters'), ok: true });
  out.push({ txt: `${plural(superInterests, 'Super message', 'Super messages')}/week (planned)`, ok: true });
  return out;
}

const n = (v: number, one: string, many: string) => (v === -1 ? `Unlimited ${many}` : `${v} ${v === 1 ? one : many}`);
function planFeatures(d: PlanDef): PlanFeat[] {
  const out: PlanFeat[] = [];
  if (d.accountType !== 'renter') {
    out.push({ txt: n(d.listings, 'active listing', 'active listings'), ok: true });
    if (d.claimsPerMonth !== 0 && !(d.id === 'host_business' && d.features.some((f) => f.includes('claims a month')))) out.push({ txt: `${d.claimsPerMonth === -1 ? 'Unlimited' : d.claimsPerMonth} group request${d.claimsPerMonth === 1 ? '' : 's'} a month`, ok: true });
    if (d.seats > 1 || d.seats === -1) out.push({ txt: n(d.seats, 'seat', 'seats'), ok: true });
  }
  for (const f of d.features) {
    // The listing count is already stated above; skip the duplicate "N listings" line.
    if (d.accountType !== 'renter' && /^(\d+|unlimited) listings?$/i.test(f.trim())) continue;
    out.push({ txt: f, ok: true });
  }
  return out;
}

function PlanGroup({ title, lead, type, annual, onCta }: { title: string; lead: string; type: AccountType; annual: boolean; onCta: () => void }) {
  const defs = plansFor(type);
  return (
    <Section bg={M.bg}>
      <View style={{ alignItems: 'center', marginBottom: 32 }}>
        <H2 style={{ textAlign: 'center' }}>{title}</H2>
        <Lead style={{ marginTop: 10, textAlign: 'center' }}>{lead}</Lead>
      </View>
      <BoostSuperExplainers listing={type !== 'renter'} />
      <Grid cols={Math.min(defs.length, 4) as any}>
        {defs.map((d) => {
          const cycle = annual && d.monthlyCents ? 'annual' : 'monthly';
          const label = d.monthlyCents === 0 ? '$0' : priceLabel(d, cycle);
          const [amount, suffix] = label.split('/');
          return (
            <PlanCard
              key={d.id}
              title={d.label}
              sub={d.contractOnly ? 'Custom contract' : d.monthlyCents === 0 ? 'Free core access' : 'Free during beta · Coming soon'}
              price={d.contractOnly ? 'Contact us' : amount}
              period={!d.contractOnly && suffix ? '/' + suffix : undefined}
              accent={M.ink}
              features={planFeatures(d)}
              boostSuper={{ audience: d.accountType, planId: d.id }}
              ctaLabel={d.contractOnly ? 'Contact us' : d.monthlyCents === 0 ? 'Sign up free' : 'Join free beta'}
              ctaVariant={d.monthlyCents === 0 ? 'outline' : 'primary'}
              onCta={onCta}
            />
          );
        })}
      </Grid>
    </Section>
  );
}

// Agents and companies are on legal hold: parked "Coming soon" cards, no prices and no signup CTA.
const PARKED = [
  { title: 'Licensed agents', body: 'Plans for licensed real estate agents are not open yet.' },
  { title: 'Management companies', body: 'Plans for brokerages and property management companies are not open yet.' },
];

function CycleOption({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 28, borderRadius: 999, backgroundColor: selected ? M.primary : 'transparent' }}
    >
      <Text style={[{ fontSize: 15, fontWeight: '700', color: M.ink }, FONT_BODY]}>{label}</Text>
    </Pressable>
  );
}

export default function WebPricingScreen() {
  if (Platform.OS !== 'web') return null;
  const navigation = useNavigation<any>();
  const go = (k: string) => { try { navigation.navigate(k); } catch {} };
  const [annual, setAnnual] = useState(false);
  const { user } = useAuth();
  const defaultTab = !!user && isHostSide(resolveAppRole(user as any)) ? 'hosts' : 'renters';
  const [selectedTab, setSelectedTab] = useState<'renters' | 'hosts' | null>(null);
  const tab = selectedTab ?? defaultTab;

  return (
    <MarketingShell active="WebPricing">
      <Section bg={M.bg2} pad={60}>
        <View style={{ alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Eyebrow>Pricing</Eyebrow>
            <View testID="pricing-beta-pill" style={{ backgroundColor: M.amber, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
              <Text numberOfLines={1} style={[{ fontSize: 14, fontWeight: '700', color: M.ink }, FONT_BODY]}>Free during beta · Coming soon</Text>
            </View>
          </View>
          <Text testID="pricing-beta-notice" style={[{ fontSize: 15, lineHeight: 22, fontWeight: '600', color: B3.ink, marginTop: 14, textAlign: 'center' }, FONT_BODY]}>{SUPER_MESSAGE_COPY.betaLabel}</Text>
          <H1 style={{ marginTop: 14, marginBottom: 16, textAlign: 'center' }}>Free to start for hosts and renters.</H1>
          <Lead style={{ maxWidth: 680, textAlign: 'center' }}>
            Paid subscriptions, boosts, and Super message packs are turned off during beta. When enabled, plans are flat monthly fees. Nothing is priced per match, per renter, per lease, or per placement.
          </Lead>
          <View style={{ flexDirection: 'row', backgroundColor: M.bg, borderWidth: 1, borderColor: M.line, borderRadius: 999, padding: 4, gap: 4, marginTop: 28 }}>
            <CycleOption label="Monthly" selected={!annual} onPress={() => setAnnual(false)} />
            <CycleOption label="Annual" selected={annual} onPress={() => setAnnual(true)} />
          </View>
          <Text style={[{ color: M.ink3, fontSize: 14, marginTop: 12, textAlign: 'center' }, FONT_BODY]}>Annual plans: 2 months free (10 × monthly)</Text>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', alignSelf: 'stretch', justifyContent: 'center', gap: 4, marginTop: 20 }}>
            {(['renters', 'hosts'] as const).map((t) => (
              <Pressable key={t} testID={'pricing-tab-' + t} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}
                onPress={() => setSelectedTab(t)}
                style={{ height: 40, paddingHorizontal: 20, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: tab === t ? B3.surface : B3.segBg }}>
                <Text numberOfLines={1} style={[{ fontSize: 15, fontWeight: '700', color: tab === t ? B3.ink : B3.ink2 }, FONT_BODY]}>{t === 'renters' ? 'Renters' : 'Hosts'}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Section>

      {tab === 'renters' ? (<>
      <Section bg={M.bg2} style={{ paddingTop: 0 }}>
        <View style={{ alignItems: 'center', marginBottom: 36 }}>
          <H2>Renters</H2>
        </View>
        <BoostSuperExplainers style={{ marginTop: 0 }} />
        <Grid cols={3}>
          <PlanCard title="Renter Free" sub="Free core access" price="$0" accent={M.ink}
            features={RENTER_FREE_FEATURES} boostSuper={{ audience: "renter", planId: "free" }} ctaLabel="Sign up free" ctaVariant="outline" onCta={() => go('WebSignUp')} />
          <PlanCard title={RENTER_PAID_PLANS.renter_plus.label} sub="Free during beta · Coming soon"
            price={usd(RENTER_PAID_PLANS.renter_plus.monthlyCents)} period="/mo" accent={M.ink}
            features={paidRenterFeatures(RENTER_PAID_PLANS.renter_plus, 3)} boostSuper={{ audience: "renter", planId: "plus" }}
            ctaLabel="Join free beta" ctaVariant="primary" popular onCta={() => go('WebSignUp')} />
          <PlanCard title={RENTER_PAID_PLANS.renter_elite.label} sub="Free during beta · Coming soon"
            price={usd(RENTER_PAID_PLANS.renter_elite.monthlyCents)} period="/mo" accent={M.ink}
            features={paidRenterFeatures(RENTER_PAID_PLANS.renter_elite, 7)} boostSuper={{ audience: "renter", planId: "elite" }}
            ctaLabel="Join free beta" ctaVariant="outline" onCta={() => go('WebSignUp')} />
        </Grid>
        <Text style={[{ fontSize: 14, lineHeight: 20, color: M.ink3, textAlign: 'center', marginTop: 20 }, FONT_BODY]}>
          Paid upgrades are turned off during beta. Super message packs: {SUPER_MESSAGE_PACKS.map((p) => p.credits + ' for ' + p.priceLabel).join(' or ')} · Free during beta · Coming soon
        </Text>
      </Section>

      </>) : null}
      {tab === 'hosts' ? (<>
      <PlanGroup title="Hosts & landlords" lead="For people who own or manage the property they list." type="host" annual={annual} onCta={() => go('WebSignUp')} />
      <Section bg={M.bg2}>
        <View style={{ alignItems: 'center', marginBottom: 28 }}>
          <H2 style={{ textAlign: 'center' }}>Agents & companies</H2>
          <Lead style={{ marginTop: 10, textAlign: 'center' }}>Not active during beta.</Lead>
        </View>
        <View testID="pricing-parked-plans" style={{ maxWidth: 760, width: '100%', marginHorizontal: 'auto' as any }}>
          <Grid cols={2}>
            {PARKED.map((x) => (
              <Card key={x.title}>
                <View style={{ alignSelf: 'flex-start', backgroundColor: M.amberTint, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 12 }}>
                  <Text style={[{ fontSize: 14, fontWeight: '700', color: M.amberText }, FONT_BODY]}>Coming soon</Text>
                </View>
                <H3 style={{ marginBottom: 8 }}>{x.title}</H3>
                <Body>{x.body}</Body>
              </Card>
            ))}
          </Grid>
        </View>
      </Section>

      </>) : null}
      <Section bg={M.bg} pad={40}>
        <Text style={[{ fontSize: 14, lineHeight: 21, color: M.ink3, textAlign: 'center', maxWidth: 720, marginHorizontal: 'auto' as any }, FONT_BODY]}>
          Optional extras (listing boosts, fixed-price top-ups) are priced separately and are never tied to a match, lease or rental. Prices shown are for the preview and may change. No plan includes a "verified" badge: ID checks are optional and identity only. {BADGE_DISCLAIMER}
        </Text>
      </Section>

      <Section bg={M.bg} pad={60} style={{ paddingTop: 8 }}>
        <View style={{ marginBottom: 40 }}>
          <PhotoBanner photo="cabs" height={260} mobileHeight={190} />
        </View>
        <View style={{ alignItems: 'center' }}>
          <H2 style={{ marginBottom: 12, textAlign: 'center' }}>Questions About Pricing?</H2>
          <Lead style={{ marginBottom: 32, textAlign: 'center' }}>Check out our FAQ or contact our team</Lead>
          <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Btn label="View FAQ" variant="outline" onPress={() => go('WebFAQ')} />
            <Btn label="Contact Us" onPress={() => go('WebContact')} />
          </View>
        </View>
      </Section>
    </MarketingShell>
  );
}
