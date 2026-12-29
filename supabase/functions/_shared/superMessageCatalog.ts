/**
 * Shared Super message catalog for Expo app (web/iOS/Android) and Supabase Edge Functions.
 * Plain TypeScript only (no Deno or RN imports).
 */

export type SuperMessagePackId = 'super_message_3' | 'super_message_10';

export interface SuperMessagePack {
  id: SuperMessagePackId;
  credits: number;
  priceCents: number;
  priceLabel: string;
  perCreditHint: string;
  title: string;
}

export const SUPER_MESSAGE_DAILY_LIMIT = 5;
export const SUPER_MESSAGE_NEW_ACCOUNT_DAILY_LIMIT = 2;
export const SUPER_MESSAGE_MAX_NOTE_LENGTH = 300;
export const SUPER_MESSAGE_BUSINESS_WEEKLY_ALLOWANCE = 15;

export const SUPER_MESSAGE_PACKS: readonly SuperMessagePack[] = [
  {
    id: 'super_message_3',
    credits: 3,
    priceCents: 299,
    priceLabel: '$2.99',
    perCreditHint: 'About $1.00 each',
    title: '3 Super messages',
  },
  {
    id: 'super_message_10',
    credits: 10,
    priceCents: 799,
    priceLabel: '$7.99',
    perCreditHint: 'About $0.80 each',
    title: '10 Super messages',
  },
] as const;

export function getSuperMessagePack(packId: string): SuperMessagePack | undefined {
  return SUPER_MESSAGE_PACKS.find((p) => p.id === packId);
}

export interface SuperMessagePlanRow {
  id: string;
  name: string;
  price: string;
  monthlyPriceNumber: string; // e.g. '$14.99'
  weekly: number;
  recommended: boolean;
  canBuyPacks: boolean;
  features: readonly string[];
}

export const RENTER_SUPER_MESSAGE_PLANS: readonly SuperMessagePlanRow[] = [
  {
    id: 'free',
    name: 'Free',
    price: '$0',
    monthlyPriceNumber: '$0',
    weekly: 0,
    recommended: false,
    canBuyPacks: true,
    features: [
      'Unlimited matches & 1:1 roommate chats',
      'Free listing inquiries',
      'Create or join roommate groups',
    ],
  },
  {
    id: 'plus',
    name: 'Plus',
    price: '$14.99/mo',
    monthlyPriceNumber: '$14.99',
    weekly: 3,
    recommended: true,
    canBuyPacks: true,
    features: [
      '50 swipes a day',
      'Unlimited matches & 1:1 roommate chats',
      '25 Pi questions a day & basic filters',
    ],
  },
  {
    id: 'elite',
    name: 'Elite',
    price: '$29.99/mo',
    monthlyPriceNumber: '$29.99',
    weekly: 7,
    recommended: false,
    canBuyPacks: true,
    features: [
      'Unlimited swipes & undo',
      'Unlimited matches & 1:1 roommate chats',
      'Advanced filters & read receipts',
    ],
  },
] as const;

export const HOST_SUPER_MESSAGE_PLANS: readonly SuperMessagePlanRow[] = [
  {
    id: 'host-free',
    name: 'Host Free',
    price: '$0',
    monthlyPriceNumber: '$0',
    weekly: 0,
    recommended: false,
    canBuyPacks: true,
    features: ['1 active listing', '1 group request a month'],
  },
  {
    id: 'starter',
    name: 'Starter',
    price: '$19.99/mo',
    monthlyPriceNumber: '$19.99',
    weekly: 3,
    recommended: false,
    canBuyPacks: true,
    features: ['5 active listings', '1 free boost a month'],
  },
  {
    id: 'pro',
    name: 'Pro',
    price: '$39.99/mo',
    monthlyPriceNumber: '$39.99',
    weekly: 7,
    recommended: false,
    canBuyPacks: true,
    features: ['Unlimited listings', '1 free boost a month'],
  },
  {
    id: 'business',
    name: 'Business',
    price: '$79.99/mo',
    monthlyPriceNumber: '$79.99',
    weekly: SUPER_MESSAGE_BUSINESS_WEEKLY_ALLOWANCE,
    recommended: false,
    canBuyPacks: true,
    features: ['Unlimited listings', '2 free boosts a month'],
  },
] as const;

export function weeklyAllowanceForPlan(role: string, planId: string): number {
  const p = (planId || '').toLowerCase();
  const isHost = ['host', 'agent', 'company', 'landlord'].includes((role || '').toLowerCase());
  if (isHost) {
    if (['business', 'host_business', 'agent_business', 'company_enterprise', 'enterprise'].includes(p)) return 15;
    if (['pro', 'host_pro', 'agent_pro', 'company_pro'].includes(p)) return 7;
    if (['starter', 'host_starter', 'agent_starter', 'company_starter'].includes(p)) return 3;
    return 0;
  }
  if (p === 'elite') return 7;
  if (p === 'plus') return 3;
  return 0;
}
