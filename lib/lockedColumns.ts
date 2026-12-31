/**
 * Columns the database no longer lets a signed-in client write (column-level INSERT/UPDATE revoked in
 * migration 20261202020000_lock_trust_billing_columns). They are written only by the service role
 * (webhooks, edge functions) or by SECURITY DEFINER RPCs scoped to auth.uid(). Keep in sync with that migration.
 */
export const LOCKED_USER_COLUMNS = [
  'role', 'status', 'account_restricted', 'restricted_reason', 'is_deleted', 'deleted_at', 'parent_company_id',
  'host_type', 'host_type_locked_at', 'host_type_change_requested',
  'identity_verified', 'identity_verified_at', 'selfie_verified', 'selfie_verified_at', 'adult_verified',
  'license_verified', 'license_verified_at', 'license_verification_status', 'background_check_status',
  'verification', 'host_badge', 'host_is_verified_agent', 'host_agent_verification_paid',
  'host_plan', 'agent_plan', 'host_listings_included', 'host_free_boosts_remaining', 'premium_until',
  'referral_credits', 'referral_code',
  'free_message_unlock_used', 'free_message_unlock_conversation_id', 'free_message_unlock_used_at',
  'host_avg_rating', 'host_review_count', 'renter_avg_rating', 'renter_review_count', 'response_rate',
] as const;

export const LOCKED_PROFILE_COLUMNS = ['host_tier'] as const;

// Referenced by older client code, but absent from public.users in production.
export const UNSUPPORTED_USER_COLUMNS = ['brokerage_license', 'licensing_state', 'units_managed'] as const;

const LOCKED = new Set<string>([...LOCKED_USER_COLUMNS, ...UNSUPPORTED_USER_COLUMNS]);

/** Drops locked columns from a payload bound for public.users so one stray key cannot fail the whole update. */
export function stripLockedUserColumns<T extends Record<string, any>>(payload: T): Partial<T> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(payload || {})) {
    if (!LOCKED.has(k)) out[k] = v;
  }
  return out as Partial<T>;
}

/**
 * public.subscriptions is read-only for clients (owner SELECT, column-level). stripe_customer_id and
 * stripe_subscription_id are not readable, so never `select('*')` it. Plan changes come from the payment
 * webhooks via apply_provider_subscription (service role); the client may only call
 * cancel_my_subscription_at_period_end / reactivate_my_subscription.
 */
export const SUBSCRIPTION_READ_COLUMNS =
  'id, user_id, plan, billing_cycle, status, current_period_end, cancel_at_period_end, created_at, updated_at';
