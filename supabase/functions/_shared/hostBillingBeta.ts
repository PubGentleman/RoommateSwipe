// Mirrors constants/betaConfig.ts: purchases are visible but not charged during beta.
// create-checkout-session refuses every purchase type; create-subscription refuses every subscription.
export const HOST_BILLING_BETA_MODE = true;
export const HOST_BILLING_BETA_MESSAGE = 'Free during beta · Coming soon';
