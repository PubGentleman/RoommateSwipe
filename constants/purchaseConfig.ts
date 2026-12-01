export type PurchaseType = 'subscription' | 'one_time' | 'credits';

export interface PurchaseConfig {
  id: string;
  type: PurchaseType;
  title: string;
  targetLabel: string;
  price: string;
  priceNote: string;
  icon: string;
  iconColor: string;
  confirmLabel: string;
  disclaimer: string;
  perks?: string[];
}

import { PLANS, priceLabel, RENTER_PAID_PLANS_ENABLED, type PlanDef, type PlanId } from '../supabase/functions/_shared/pricing.ts';

/** Perks text is generated from the plan's allowances so the confirm sheet can't drift from pricing.ts. */
export function planPerks(d: PlanDef): string[] {
  const n = (v: number, unit: string) => (v === -1 ? `Unlimited ${unit}` : `${v} ${unit}`);
  const perks = [
    d.listings === -1 ? 'Unlimited property listings' : `List up to ${d.listings} propert${d.listings === 1 ? 'y' : 'ies'}`,
    `${n(d.claimsPerMonth, 'group claims')} a month`,
    d.outreachPerDay === 0 ? 'Inbound messages only' : `Proactive outreach to ${d.outreachPerDay === -1 ? 'unlimited' : d.outreachPerDay} groups per day`,
    `${n(d.piCallsPerMonth, 'Pi calls')} a month`,
  ];
  if (d.activeGroups !== 0) perks.push(`${n(d.activeGroups, 'active groups')}`);
  if (d.seats > 1 || d.seats === -1) perks.push(`${n(d.seats, 'team seats')}`);
  if (d.freeBoostsPerMonth > 0) perks.push(`${d.freeBoostsPerMonth} free boost${d.freeBoostsPerMonth > 1 ? 's' : ''} a month`);
  return perks.concat(d.features.filter((f) => !/listings?$/i.test(f)));
}

function planConfig(id: string, planId: PlanId, icon: string, iconColor: string, confirmLabel: string): PurchaseConfig {
  const d = PLANS[planId];
  const price = priceLabel(d);
  const today = price.replace('/mo', '');
  return {
    id, type: 'subscription', title: 'Confirm Plan Change', targetLabel: d.label, price,
    priceNote: `billed monthly · or ${priceLabel(d, 'annual')} (2 months free)`,
    icon, iconColor, confirmLabel,
    disclaimer: `You will be charged ${today} today and monthly after.\nCancel anytime in Account Settings.`,
    perks: planPerks(d),
  };
}

/** Generated from pricing.ts (one source of truth). Keys unchanged for callers. */
export const HOST_PLAN_CONFIGS: Record<string, PurchaseConfig> = {
  starter: planConfig('host_starter', 'host_starter', 'zap', '#FF6B6B', 'Subscribe Now'),
  pro: planConfig('host_pro', 'host_pro', 'trending-up', '#6C63FF', 'Subscribe Now'),
  business: planConfig('host_business', 'host_business', 'briefcase', '#F59E0B', 'Subscribe Now'),
  agent_starter: planConfig('host_agent_starter', 'agent_solo', 'shield', '#34D399', 'Subscribe Now'),
  agent_pro: planConfig('host_agent_pro', 'agent_pro', 'trending-up', '#A78BFA', 'Subscribe Now'),
  agent_business: planConfig('host_agent_business', 'agent_business', 'briefcase', '#FBBF24', 'Subscribe Now'),
  company_starter: planConfig('host_company_starter', 'company_starter', 'home', '#60A5FA', 'Subscribe Now'),
  company_pro: planConfig('host_company_pro', 'company_pro', 'trending-up', '#A78BFA', 'Subscribe Now'),
};

export const HOST_DOWNGRADE_CONFIG: PurchaseConfig = {
  id: 'host_downgrade_free',
  type: 'subscription',
  title: 'Confirm Plan Change',
  targetLabel: 'Free',
  price: '$0',
  priceNote: 'changes at end of billing period',
  icon: 'user',
  iconColor: '#8E8E93',
  confirmLabel: 'Downgrade to Free',
  disclaimer: "You'll keep your current features until the end of your billing period, then revert to the Free plan.",
  perks: [
    '1 active listing',
    'Basic inquiry management',
    'Standard position in search',
  ],
};

export const OUTREACH_PACKAGE_CONFIGS: Record<string, PurchaseConfig> = {
  single: {
    id: 'outreach_single',
    type: 'one_time',
    title: 'Reach Out to Groups',
    targetLabel: '1 Group',
    price: '$2.99',
    priceNote: 'one-time \u00B7 1 group message',
    icon: 'message-circle',
    iconColor: '#FF6B6B',
    confirmLabel: 'Pay Now',
    disclaimer: 'One-time charge of $2.99.\nNo recurring fees. Message sent immediately after payment.',
    perks: [
      'Send 1 message to a renter group',
      'Introduce your next available listing',
    ],
  },
  triple: {
    id: 'outreach_triple',
    type: 'one_time',
    title: 'Reach Out to Groups',
    targetLabel: '3 Groups',
    price: '$6.99',
    priceNote: 'one-time \u00B7 3 group messages',
    icon: 'message-circle',
    iconColor: '#FF6B6B',
    confirmLabel: 'Pay Now',
    disclaimer: 'One-time charge of $6.99.\nNo recurring fees. Messages sent immediately after payment.',
    perks: [
      'Send messages to up to 3 renter groups',
      'Best value for active hosts',
      'Introduce your next available listing',
    ],
  },
  all: {
    id: 'outreach_all',
    type: 'one_time',
    title: 'Reach Out to Groups',
    targetLabel: 'All Groups',
    price: '$9.99',
    priceNote: 'one-time \u00B7 unlimited group messages',
    icon: 'send',
    iconColor: '#FF6B6B',
    confirmLabel: 'Pay Now',
    disclaimer: 'One-time charge of $9.99.\nNo recurring fees. Messages sent immediately after payment.',
    perks: [
      'Message every discoverable renter group',
      'Maximum reach for your listing',
      'Best value if 4+ groups match',
    ],
  },
};


/** Disabled — renters stay free. Kept for reference only; exported as {} below. */
const LEGACY_RENTER_PLAN_CONFIGS: Record<string, PurchaseConfig> = {
  plus: {
    id: 'renter_plus',
    type: 'subscription',
    title: 'Upgrade Your Search',
    targetLabel: 'Plus',
    price: '$14.99/mo',
    priceNote: 'billed monthly',
    icon: 'star',
    iconColor: '#6C63FF',
    confirmLabel: 'Subscribe Now',
    disclaimer: 'You will be charged $14.99 today and monthly after.\nCancel anytime in Account Settings.',
    perks: [
      'Unlimited daily swipes',
      'Join up to 3 groups',
      'Advanced search filters',
      'See who liked your profile',
      'Verified profile badge',
    ],
  },
  elite: {
    id: 'renter_elite',
    type: 'subscription',
    title: 'Upgrade Your Search',
    targetLabel: 'Elite',
    price: '$29.99/mo',
    priceNote: 'billed monthly',
    icon: 'zap',
    iconColor: '#F59E0B',
    confirmLabel: 'Subscribe Now',
    disclaimer: 'You will be charged $29.99 today and monthly after.\nCancel anytime in Account Settings.',
    perks: [
      'Unlimited swipes + unlimited groups',
      'Full match breakdown details',
      'Profile boost — appear higher in searches',
      'Read receipts on messages',
      'Dedicated support',
    ],
  },
};

export const RENTER_PLAN_CONFIGS: Record<string, PurchaseConfig> = RENTER_PAID_PLANS_ENABLED ? LEGACY_RENTER_PLAN_CONFIGS : {};

export const OUTREACH_CREDIT_CONFIGS: Record<string, PurchaseConfig> = {
  small: {
    id: 'outreach_credits_small',
    type: 'credits',
    title: 'Unlock More Outreach',
    targetLabel: '+3 Extra Sends',
    price: '$4.99',
    priceNote: 'one-time \u00B7 never expires',
    icon: 'unlock',
    iconColor: '#22C55E',
    confirmLabel: 'Unlock Now',
    disclaimer: 'One-time charge of $4.99.\nCredits never expire. Daily outreach limits still apply.',
    perks: [
      'Send 3 additional group messages, any time',
      'Credits added instantly after payment',
    ],
  },
  large: {
    id: 'outreach_credits_large',
    type: 'credits',
    title: 'Unlock More Outreach',
    targetLabel: '+10 Extra Sends',
    price: '$12.99',
    priceNote: 'one-time \u00B7 never expires',
    icon: 'unlock',
    iconColor: '#22C55E',
    confirmLabel: 'Unlock Now',
    disclaimer: 'One-time charge of $12.99.\nCredits never expire. Daily outreach limits still apply.',
    perks: [
      'Send 10 additional group messages, any time',
      'Best value for high-volume outreach days',
      'Credits added instantly after payment',
    ],
  },
};


