import { BETA_MODE } from '../constants/betaConfig';
import { SUPER_MESSAGE_COPY } from '../constants/superMessageCopy';
import { supabase } from '../lib/supabase';
import { isDev } from '../utils/envUtils';
import { withTimeout } from '../utils/asyncHelpers';

export const createPaymentIntent = async (
  amount: number,
  currency: string = 'usd',
  metadata: Record<string, string> = {}
) => {
  const { data, error } = await withTimeout(
    supabase.functions.invoke('create-payment-intent', {
    body: { amount, currency, metadata }
  }),
    30000,
    'create-payment-intent'
  );
  if (error) throw error;
  return data;
};

// The server chooses the Stripe price from the plan catalog; a client-supplied price id is ignored.
export const processSubscription = async (
  plan: string,
  billingCycle: 'monthly' | '3month' | 'annual' = 'monthly',
  ownerAttested?: boolean
) => {
  if (BETA_MODE) throw new Error(SUPER_MESSAGE_COPY.comingSoonLabel);
  const { data, error } = await withTimeout(
    supabase.functions.invoke('create-subscription', {
    body: { plan, billingCycle, ownerAttested }
  }),
    30000,
    'create-subscription'
  );
  if (error) throw error;
  return data;
};

export type CheckoutPlanType = 'renter' | 'host' | 'agent' | 'company';
export type CheckoutBillingCycle = 'monthly' | '3month' | 'annual';

export const createCheckoutSession = async (params: {
  plan: string;
  billingCycle: CheckoutBillingCycle;
  planType: CheckoutPlanType;
  ownerAttested?: boolean;   // host plans: server records the owner/manager confirmation
  successUrl: string;
  cancelUrl: string;
}): Promise<{ url: string; sessionId: string }> => {
  if (BETA_MODE) throw new Error(SUPER_MESSAGE_COPY.comingSoonLabel);
  const { data, error } = await withTimeout(
    supabase.functions.invoke('create-checkout-session', { body: params }),
    30000,
    'create-checkout-session',
  );
  if (error) {
    const msg = (error as any)?.context?.error || (error as any)?.message || 'Checkout failed';
    throw new Error(msg);
  }
  if (!data?.url) throw new Error('Checkout session did not return a URL');
  return data as { url: string; sessionId: string };
};

export type BoostCheckoutType = 'quick' | 'standard' | 'extended';

export const createBoostCheckoutSession = async (params: {
  boostType: BoostCheckoutType;
  listingId: string;
  listingTitle?: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ url: string; sessionId: string }> => {
  const { data, error } = await withTimeout(
    supabase.functions.invoke('create-checkout-session', {
      body: { purchaseType: 'boost', ...params },
    }),
    30000,
    'create-checkout-session',
  );
  if (error) {
    const msg = (error as any)?.context?.error || (error as any)?.message || 'Checkout failed';
    throw new Error(msg);
  }
  if (!data?.url) throw new Error('Checkout session did not return a URL');
  return data as { url: string; sessionId: string };
};

export const createBoostPackCheckoutSession = async (params: {
  packId: string;
  boostType: BoostCheckoutType;
  quantity: number;
  totalCents: number;
  label?: string;
  successUrl: string;
  cancelUrl: string;
}): Promise<{ url: string; sessionId: string }> => {
  const { data, error } = await withTimeout(
    supabase.functions.invoke('create-checkout-session', {
      body: { purchaseType: 'boost_pack', ...params },
    }),
    30000,
    'create-checkout-session',
  );
  if (error) {
    const msg = (error as any)?.context?.error || (error as any)?.message || 'Checkout failed';
    throw new Error(msg);
  }
  if (!data?.url) throw new Error('Checkout session did not return a URL');
  return data as { url: string; sessionId: string };
};

export const createVerificationSession = async (userId: string) => {
  const { data, error } = await withTimeout(
    supabase.functions.invoke('create-verification-session', {
    body: { userId }
  }),
    30000,
    'create-verification-session'
  );
  if (error) throw error;
  return data;
};


export const isDevMode = isDev;
