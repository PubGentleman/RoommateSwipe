import { BOOST_PACKS } from '../utils/hostPricing';
import { activateListingBoost } from './listingBoostService';

export type BoostType = 'quick' | 'standard' | 'extended';

export interface BoostPack {
  id: string;
  quantity: number;
  pricePerBoost: number;
  totalPrice: number;
  discount: number;
  label: string;
  badge: string | null;
}

const allPacks: BoostPack[] = [
  ...BOOST_PACKS.quick,
  ...BOOST_PACKS.standard,
  ...BOOST_PACKS.extended,
];

/**
 * Boost packs are sold ONLY through Stripe Checkout (create-checkout-session, purchaseType 'boost_pack');
 * stripe-webhook adds the credits on the server. This used to grant credits on the client without payment.
 */
export async function purchaseBoostPack(
  _userId: string,
  packId: string,
): Promise<{ success: boolean; newBalance: { quick: number; standard: number; extended: number }; message: string }> {
  const pack = allPacks.find(p => p.id === packId);
  return {
    success: false,
    newBalance: { quick: 0, standard: 0, extended: 0 },
    message: pack ? 'Boost packs are bought through secure checkout on the web.' : 'Invalid pack',
  };
}

/** Spend one credit on a listing — server-side and atomic (activate_listing_boost RPC). */
export async function useBoostCredit(
  _userId: string,
  boostType: BoostType,
  listingId?: string,
): Promise<{ success: boolean; remaining: number; message: string }> {
  if (!listingId) return { success: false, remaining: 0, message: 'Choose a listing to boost.' };
  const r = await activateListingBoost(listingId, boostType, 'credit');
  if (!r.ok) return { success: false, remaining: 0, message: r.message };
  return { success: true, remaining: r.creditsRemaining, message: `Used 1 ${boostType} boost credit. ${r.creditsRemaining} remaining.` };
}

export function getPacksForType(boostType: BoostType): BoostPack[] {
  return BOOST_PACKS[boostType].filter((p: BoostPack) => p.quantity > 1);
}

export function getFullPricePerBoost(boostType: BoostType): number {
  const singlePack = BOOST_PACKS[boostType].find((p: BoostPack) => p.quantity === 1);
  return singlePack?.pricePerBoost ?? 0;
}

export function calculateSavings(pack: BoostPack, boostType: BoostType): number {
  const fullPrice = getFullPricePerBoost(boostType);
  return Number(((fullPrice * pack.quantity) - pack.totalPrice).toFixed(2));
}

export function getPurchaseConfirmationDetails(
  pack: BoostPack,
  boostType: BoostType,
): { title: string; message: string; confirmText: string } {
  const savings = calculateSavings(pack, boostType);
  const savingsPercent = pack.discount;
  const typeLabel = boostType.charAt(0).toUpperCase() + boostType.slice(1);

  return {
    title: `Purchase ${pack.quantity} ${typeLabel} Boosts`,
    message: `$${pack.totalPrice.toFixed(2)} ($${pack.pricePerBoost.toFixed(2)}/ea)\nYou save $${savings.toFixed(2)} (${savingsPercent}%)\n\nCredits never expire.`,
    confirmText: `Purchase $${pack.totalPrice.toFixed(2)}`,
  };
}
