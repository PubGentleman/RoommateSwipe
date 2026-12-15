/**
 * Paid renter plans: client constants. Rules live in supabase/functions/_shared/renterPaywall.ts (shared with the server).
 *
 * MASTER SWITCH (default OFF): EXPO_PUBLIC_RENTER_PAYWALL_ENABLED=true at build / OTA time is the client mirror of the server
 * switch public.app_config.renter_paywall_enabled. The app gates ONLY when BOTH are ON (the client asks the server via the
 * my_renter_access RPC; if that RPC is missing because the draft migration is not applied, the app does not gate).
 * OFF = exactly today's behavior: no extra queries, no paywall, BETA_MODE unchanged.
 *
 * BETA_MODE: constants/betaConfig.ts BETA_MODE (true) still makes the old client helpers (effectiveRenterPlan, isAtLeastPlan,
 * messageService limits, RevenueCatContext.getActiveRenterPlan) treat renters as Elite. The paywall IGNORES BETA_MODE: it reads
 * the real stored plan (subscriptions table) through the server, so with the switch ON a free renter is gated even while
 * BETA_MODE is true. With the switch OFF, BETA_MODE behaves exactly as before.
 */
import { Platform } from 'react-native';
import {
  RENTER_PLAN_PRICES, RENTER_PLAN_FEATURES, RENTER_FEATURE_LABEL,
  type PaidRenterTier, type RenterFeature, type EliteExtra,
} from '../supabase/functions/_shared/renterPaywall.ts';

export const RENTER_PAYWALL_ENABLED: boolean = process.env.EXPO_PUBLIC_RENTER_PAYWALL_ENABLED === 'true';

/** Store ids. Must match App Store Connect / RevenueCat / Stripe (see supabase/drafts/renter-plans-1214/EXTERNAL_SETUP.md). */
export const RENTER_STORE_IDS = {
  appleProduct: { plus: 'rhome_plus_monthly', elite: 'rhome_elite_monthly' } as Record<PaidRenterTier, string>,
  revenueCatEntitlement: { plus: 'plus', elite: 'elite' } as Record<PaidRenterTier, string>,
  revenueCatOffering: 'renter_plans',
  stripeCheckoutPlan: { plus: 'renter_plus', elite: 'renter_elite' } as Record<PaidRenterTier, string>,
} as const;

export const APPLE_MANAGE_SUBSCRIPTIONS_URL = 'https://apps.apple.com/account/subscriptions';
export const TERMS_URL = 'https://rhomeapp.io/terms';
export const PRIVACY_URL = 'https://rhomeapp.io/privacy';

export const RENTER_FREE_LINE = 'Browsing apartments and messaging hosts are free for every renter, including "I\'m Interested" on any listing.';
export const NO_MATCH_GUARANTEE = 'Rhome does not guarantee that you will find a roommate, a match, a group or an apartment. A plan gives you access to the roommate tools listed above; results depend on other members.';

export function priceLine(tier: PaidRenterTier): string {
  return `${RENTER_PLAN_PRICES[tier].display} per month`;
}

export type PaywallPlatform = 'ios' | 'android' | 'web';
export function paywallPlatform(): PaywallPlatform {
  return Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
}

/**
 * Auto-renewal disclosure (Apple 3.1.2, ROSCA, NY GBL 527-a): price, billing period, that it renews automatically until
 * cancelled, when the charge happens and exactly how to cancel. iOS copy never mentions buying on the web (App Store 3.1.1).
 */
export function autoRenewDisclosure(tier: PaidRenterTier, platform: PaywallPlatform = paywallPlatform()): string[] {
  const p = RENTER_PLAN_PRICES[tier];
  const base = `${p.label} costs ${p.display} per month and renews automatically every month at ${p.display} until you cancel.`;
  if (platform === 'ios') {
    return [
      base,
      'Payment is charged to your Apple ID account when you confirm the purchase.',
      'Your subscription renews automatically unless you turn off auto-renew at least 24 hours before the end of the current month. Your account is charged for the renewal within 24 hours before the end of the current month.',
      'To cancel, open Settings on your iPhone, tap your name, then Subscriptions, then Rhome, and tap Cancel Subscription. You can also use Manage subscription in Rhome. Cancelling stops future charges; you keep access until the end of the month you paid for.',
    ];
  }
  if (platform === 'android') {
    return [
      base,
      'Payment is charged to your Google Play account when you confirm the purchase.',
      'To cancel, open the Play Store, tap your profile, then Payments and subscriptions, then Subscriptions, then Rhome, and tap Cancel. Cancelling stops future charges; you keep access until the end of the month you paid for.',
    ];
  }
  return [
    base,
    'Your card is charged today and on the same day each month.',
    'Cancel any time in Settings, then Manage subscription, then Cancel plan (or in the billing portal linked there). Cancelling stops future charges; you keep access until the end of the month you paid for. We email a receipt after each charge.',
  ];
}

export const ELITE_EXTRA_LABEL: Record<EliteExtra, string> = {
  see_who_liked: 'See who liked you is part of Rhome Elite.',
  undo_last_swipe: 'Undo on your last swipe is part of Rhome Elite.',
  advanced_filters: 'Advanced filters (verified only, lifestyle, pets, schedule) are part of Rhome Elite.',
  compatibility_breakdown: 'The full compatibility breakdown is part of Rhome Elite.',
  read_receipts: 'Read receipts are part of Rhome Elite.',
  monthly_boost: 'A free profile boost every month is part of Rhome Elite.',
  priority: 'Priority placement in the roommate deck is part of Rhome Elite.',
};
const FEATURE_REASON: Record<RenterFeature, string> = {
  roommate_swipe: 'Roommate swiping and matching need Rhome Plus or Elite.',
  roommate_chat: 'Roommate chats need Rhome Plus or Elite.',
  groups: 'Roommate groups need Rhome Plus or Elite.',
  pi: 'Pi AI matching and chat need Rhome Plus or Elite.',
  contact_share: 'Sharing phone numbers and emails with roommates needs Rhome Plus or Elite.',
};
export function paywallReasonLabel(reason: RenterFeature | EliteExtra | 'swipe_limit' | 'group_limit'): string {
  if (reason === 'swipe_limit') return "You've used today's 50 roommate swipes. Elite has unlimited swipes.";
  if (reason === 'group_limit') return 'Rhome Plus includes 1 active roommate group. Elite has unlimited groups.';
  if (reason in FEATURE_REASON) return FEATURE_REASON[reason as RenterFeature];
  return ELITE_EXTRA_LABEL[reason as EliteExtra] ?? '';
}

export function lockedTitle(feature: RenterFeature): string {
  return `${RENTER_FEATURE_LABEL[feature]} need Rhome Plus`;
}

export { RENTER_PLAN_PRICES, RENTER_PLAN_FEATURES, RENTER_FEATURE_LABEL };
