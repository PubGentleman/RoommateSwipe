import { RENTER_PLAN_FEATURES } from '../supabase/functions/_shared/renterPaywall.ts';
import React from 'react';
import { StyleSheet } from 'react-native';
import { RENTER_PAID_PLANS_ENABLED } from '../utils/planPrice';
import { BETA_MODE } from '../constants/betaConfig';
import { PLANS, RENTER_PAID_PLANS, type PlanId } from '../supabase/functions/_shared/pricing.ts';
import UpgradeB8Sheet, { type UpgradeSummary } from './batch8/UpgradeB8Sheet';

interface PaywallSheetProps {
  visible: boolean;
  featureName: string;
  requiredPlan: 'plus' | 'elite' | 'pro' | 'business';
  onUpgrade: () => void;
  onDismiss: () => void;
  role: 'renter' | 'host';
}

const price = (cents: number | null) => '$' + ((cents ?? 0) / 100).toFixed(2) + (BETA_MODE ? '/mo after beta' : '/mo');
const count = (v: number, word: string) => (v === -1 ? 'Unlimited' : String(v)) + ' ' + word;

export function PaywallSheet({ visible, featureName, requiredPlan, onUpgrade, onDismiss, role }: PaywallSheetProps) {
  // Renter paid plans remain disabled (pricing.ts): do not gate renter features.
  if (role === 'renter' && !RENTER_PAID_PLANS_ENABLED) return null;
  let summary: UpgradeSummary;
  if (role === 'renter') {
    const p = requiredPlan === 'elite' ? RENTER_PAID_PLANS.renter_elite : RENTER_PAID_PLANS.renter_plus;
    summary = {
      title: p.label,
      price: price(p.monthlyCents),
      lines: [...(requiredPlan === 'elite' ? RENTER_PLAN_FEATURES.elite : RENTER_PLAN_FEATURES.plus)],
    };
  } else {
    const id: PlanId = requiredPlan === 'business' ? 'host_business' : 'host_pro';
    const p = PLANS[id];
    summary = {
      title: p.label + ' · ' + featureName,
      price: price(p.monthlyCents),
      lines: [p.listings === -1 ? 'Unlimited active listings' : count(p.listings, 'active listings'), count(p.claimsPerMonth, 'claims a month'), count(p.activeGroups, 'active groups')],
    };
  }
  return (
    <UpgradeB8Sheet
      visible={visible}
      role={role}
      summary={summary}
      onClose={onDismiss}
      onCompare={onUpgrade}
      compareLabel={BETA_MODE ? 'Review upgrade to ' + (role === 'host' ? summary.title.split(' · ')[0] : summary.title) : 'View plans'}
    />
  );
}

const styles = StyleSheet.create({
  upgradeButtonText: { color: '#111111' },
});
void styles;
