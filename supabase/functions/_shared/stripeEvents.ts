/**
 * Stripe webhook event processing (signature is verified by the caller, stripe-webhook/index.ts).
 * Dec 1 2026 payments fix: subscription state goes ONLY through the service-role RPC
 * public.apply_provider_subscription (syncs users.premium_until / agent_plan / host_plan);
 * customers are found via subscriptions.stripe_customer_id; every event is claimed once in
 * stripe_processed_events and the claim is released if processing fails so Stripe's retry works.
 */
import { livePlanFor, mapStripeStatus, cycleFromStripeSubscription, periodEndFromStripeSubscription, linkStripeCustomer, isRenterOneOffPurchaseType } from './billing.ts';
import { BOOST_TIERS, BOOST_PACK_CATALOG, isBoostType } from './boosts.ts';
import { PROFILE_BOOST_TIERS, SUPER_INTEREST_PACKS, RENTER_DAY_PASS, MESSAGE_CREDIT_PACKS } from './renterMonetization.ts';
import { handleIdentityEvent, type IdentityStripeApi } from './identityChecks.ts';
import { getSuperMessagePack } from './superMessageCatalog.ts';

export type EventResult = { status: number; body: Record<string, unknown> };
const ok = (extra: Record<string, unknown> = {}): EventResult => ({ status: 200, body: { received: true, ...extra } });
const fail = (error: string): EventResult => ({ status: 500, body: { error } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StripeEventDeps = { env?: (n: string) => string | undefined; identity?: IdentityStripeApi };

export async function handleStripeEvent(event: any, admin: any, deps: StripeEventDeps = {}): Promise<EventResult> {
  const claim = await admin.from('stripe_processed_events').insert({ event_id: event.id, event_type: event.type });
  if (claim.error) {
    if ((claim.error as any).code === '23505') return ok({ deduped: true });
    console.error('stripe_processed_events insert failed', claim.error);
    return fail('event ledger failed');
  }
  const release = async () => { await admin.from('stripe_processed_events').delete().eq('event_id', event.id); };
  try {
    const r = await dispatch(event, admin, deps);
    if (r.status >= 500) await release();
    return r;
  } catch (err) {
    console.error('stripe event failed', event.type, event.id, (err as any)?.message ?? err);
    await release();
    return fail('processing failed');
  }
}

async function dispatch(event: any, admin: any, deps: StripeEventDeps): Promise<EventResult> {
  switch (event.type) {
    case 'checkout.session.completed': return onCheckoutCompleted(event, admin);
    case 'identity.verification_session.processing':
    case 'identity.verification_session.verified':
    case 'identity.verification_session.requires_input':
    case 'identity.verification_session.canceled':
    case 'identity.verification_session.redacted':
      return handleIdentityEvent(event, { env: deps.env ?? (() => undefined), db: admin, stripe: deps.identity });
    case 'payment_intent.succeeded': return onPaymentIntentSucceeded(event, admin);
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': return onSubscriptionEvent(event, admin);
    // invoice.paid / invoice.payment_succeeded / invoice.payment_failed: the matching
    // customer.subscription.updated event (status active / past_due, new period end) carries the state.
    default: return ok();
  }
}

async function onSubscriptionEvent(event: any, admin: any): Promise<EventResult> {
  const sub = event.data.object;
  const customerId: string = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
  const meta = sub.metadata || {};
  let userId: string | null = typeof meta.supabase_user_id === 'string' && UUID.test(meta.supabase_user_id) ? meta.supabase_user_id : null;

  let row: any = null;
  if (userId) {
    row = (await admin.from('subscriptions').select('user_id, plan, status, stripe_customer_id, stripe_subscription_id').eq('user_id', userId).maybeSingle()).data;
  } else if (customerId) {
    row = (await admin.from('subscriptions').select('user_id, plan, status, stripe_customer_id, stripe_subscription_id').eq('stripe_customer_id', customerId).maybeSingle()).data;
    userId = row?.user_id ?? null;
  }
  if (!userId) { console.error('stripe subscription event: no user for customer', customerId); return ok({ skipped: 'no_user' }); }
  if (row?.stripe_customer_id && customerId && row.stripe_customer_id !== customerId) {
    console.error('stripe subscription event: customer mismatch for user', userId);
    return ok({ skipped: 'customer_mismatch' });
  }

  // Paid renter plans (draft 03): tracked in renter_plan_subscriptions, separate from the host / agent plan on subscriptions,
  // so a host on a paid host plan can hold Plus / Elite too and host-plan state (users.host_plan etc.) is never touched here.
  const metaPlan = livePlanFor(meta.plan);
  if ((metaPlan === 'plus' || metaPlan === 'elite') && meta.plan_type === 'renter') {
    return applyRenterPlanFromStripe(event, sub, userId, customerId ?? null, metaPlan, admin);
  }

  const deleted = event.type === 'customer.subscription.deleted';
  const otherActive = row && row.stripe_subscription_id && row.stripe_subscription_id !== sub.id
    && row.plan !== 'basic' && ['active', 'trialing', 'cancelling', 'past_due'].includes(row.status);
  if (otherActive) { return ok({ skipped: 'other_subscription_active' }); }   // stale/duplicate subscription events

  const status = deleted ? 'cancelled' : mapStripeStatus(String(sub.status), !!sub.cancel_at_period_end);
  if (!status) return ok({ skipped: `status_${sub.status}` });

  let plan = livePlanFor(meta.plan);
  if (status === 'cancelled') plan = null;
  // Paid renter plans: only subscriptions our renter checkout created (metadata plan_type = 'renter') are applied; the checkout
  // itself only sells them while RENTER_PAYWALL_ENABLED is ON. Money already taken is always recorded, even if the switch is later turned OFF.
  else if ((plan === 'plus' || plan === 'elite') && meta.plan_type !== 'renter') { return ok({ skipped: 'renter_plans_not_sold' }); }
  else if (!plan) { console.error('stripe subscription event: unknown plan in metadata', meta.plan); return ok({ skipped: 'unknown_plan' }); }

  const { error } = await admin.rpc('apply_provider_subscription', {
    p_user_id: userId,
    p_plan: status === 'cancelled' ? 'basic' : plan,
    p_status: status,
    p_billing_cycle: status === 'cancelled' ? null : cycleFromStripeSubscription(sub),
    p_current_period_end: periodEndFromStripeSubscription(sub),
    p_cancel_at_period_end: !!sub.cancel_at_period_end && status !== 'cancelled',
    p_stripe_customer_id: customerId ?? null,
    p_stripe_subscription_id: sub.id,
  });
  if (error) {
    if (/User not found/i.test(error.message)) { console.error('stripe subscription event: user vanished', userId); return ok({ skipped: 'user_not_found' }); }
    throw error;
  }
  return ok({ applied: { status, plan: status === 'cancelled' ? 'basic' : plan } });
}

async function applyRenterPlanFromStripe(event: any, sub: any, userId: string, customerId: string | null, plan: 'plus' | 'elite', admin: any): Promise<EventResult> {
  const deleted = event.type === 'customer.subscription.deleted';
  const status = deleted ? 'cancelled' : mapStripeStatus(String(sub.status), !!sub.cancel_at_period_end);
  if (!status) return ok({ skipped: `status_${sub.status}` });
  const { data, error } = await admin.rpc('apply_renter_plan_subscription', {
    p_user_id: userId,
    p_plan: plan,
    p_status: status,
    p_provider: 'stripe',
    p_current_period_end: periodEndFromStripeSubscription(sub),
    p_cancel_at_period_end: !!sub.cancel_at_period_end && status !== 'cancelled',
    p_stripe_customer_id: customerId,
    p_stripe_subscription_id: sub.id,
    p_store_product_id: null,
  });
  if (error) {
    if (/User not found/i.test(error.message)) { console.error('stripe renter plan event: user vanished', userId); return ok({ skipped: 'user_not_found' }); }
    throw error;   // e.g. draft 03 not applied yet: 500 so Stripe retries once it is
  }
  if (data === 'other_subscription_active' || data === 'stripe_managed') return ok({ skipped: data });
  return ok({ applied: { renter_plan: plan, status } });
}

async function onCheckoutCompleted(event: any, admin: any): Promise<EventResult> {
  const session = event.data.object;
  const meta = session.metadata || {};
  if (isRenterOneOffPurchaseType(meta.type)) return ok({ skipped: 'renter_one_off_not_sold' });

  if (meta.purchase_type === 'super_message_pack') {
    const pack = getSuperMessagePack(String(meta.pack_id || ''));
    const userId = String(meta.user_id || meta.supabase_user_id || session.client_reference_id || '');
    if (!pack || !UUID.test(userId)) return ok({ skipped: 'invalid_super_message_pack_metadata' });
    const { data, error } = await admin.rpc('grant_super_message_pack_credits', {
      p_user_id: userId,
      p_pack_id: pack.id,
      p_quantity: pack.credits,
      p_amount_cents: pack.priceCents,
      p_provider: 'stripe',
      p_idempotency_key: `stripe:${session.id}`,
    });
    if (error) throw error;
    return ok({ applied: { super_message_pack: pack.id, result: data } });
  }

  if (session.mode === 'subscription') {
    // Plan state arrives with customer.subscription.created/updated; here we only make sure the
    // customer id is stored so later events without metadata can still be matched to the user.
    const userId = String(meta.supabase_user_id || session.client_reference_id || '');
    const customerId = typeof session.customer === 'string' ? session.customer : session.customer?.id;
    if (UUID.test(userId) && customerId) {
      const r = await linkStripeCustomer(admin, userId, customerId);
      return ok({ customer: r });
    }
    return ok({ skipped: 'no_user_or_customer' });
  }

  // Boosts (Dec 7 2026 fix): all writes go through service-role RPCs from draft 72, which are atomic and
  // idempotent per Checkout Session (a retried / duplicated event can't double-credit or double-boost).
  // Errors that a retry can't fix (bad metadata, wrong owner) return 200 + skipped and are logged for a manual refund.
  // Renter profile boosts (draft 74) and Super Interest packs (draft 75). The RPCs are service-role only, atomic and
  // idempotent per Checkout Session, and refuse non-renter accounts. The feature flags gate CHECKOUT only: a session
  // that was already paid is always fulfilled here.
  if (meta.type === 'profile_boost_purchase') {
    if (session.payment_status !== 'paid') return ok({ skipped: 'unpaid' });
    const userId = String(meta.supabase_user_id || '');
    const boostType = String(meta.boost_type || '');
    if (!UUID.test(userId)) return ok({ skipped: 'bad_user' });
    if (!isBoostType(boostType)) return ok({ skipped: 'bad_boost_type' });
    const hours = Number(meta.duration_hours);
    if (hours !== PROFILE_BOOST_TIERS[boostType].hours) {
      console.error('profile_boost_purchase with mismatched duration_hours', { boostType, duration_hours: meta.duration_hours });
      return ok({ skipped: 'invalid_duration' });
    }
    const { data, error } = await admin.rpc('apply_paid_profile_boost', {
      p_user_id: userId, p_boost_type: boostType, p_hours: hours,
      p_started_at: new Date(event.created * 1000).toISOString(),
      p_price_cents: session.amount_total ?? 0, p_checkout_session_id: String(session.id),
    });
    if (error) {
      if ((error as any).code === '42501') { console.error('profile boost: not a renter account (refund manually)', { userId }); return ok({ skipped: 'not_renter' }); }
      if ((error as any).code === 'P0002') { console.error('profile boost: user gone (refund manually)', { userId }); return ok({ skipped: 'user_not_found' }); }
      console.error('apply_paid_profile_boost failed', error);
      return fail('profile boost failed');
    }
    return ok({ profile_boost: data ?? 'applied' });
  }

  if (meta.type === 'super_interest_pack_purchase') {
    if (session.payment_status !== 'paid') return ok({ skipped: 'unpaid' });
    const userId = String(meta.supabase_user_id || '');
    const packId = String(meta.pack_id || '');
    if (!UUID.test(userId)) return ok({ skipped: 'bad_user' });
    const pack = Object.prototype.hasOwnProperty.call(SUPER_INTEREST_PACKS, packId) ? SUPER_INTEREST_PACKS[packId] : undefined;
    if (!pack) return ok({ skipped: 'unknown_pack' });
    if (Number(meta.quantity) !== pack.quantity) {
      console.error('super interest pack metadata does not match the catalog', { packId, quantity: meta.quantity });
      return ok({ skipped: 'pack_mismatch' });
    }
    const { data, error } = await admin.rpc('add_super_interest_credits', {
      p_user_id: userId, p_pack_id: pack.id, p_quantity: pack.quantity,
      p_amount_cents: session.amount_total ?? 0, p_checkout_session_id: String(session.id),
    });
    if (error) {
      if ((error as any).code === '42501') { console.error('super interest pack: not a renter account (refund manually)', { userId }); return ok({ skipped: 'not_renter' }); }
      console.error('add_super_interest_credits failed', error);
      return fail('super interest credit failed');
    }
    return ok({ super_interest_pack: data ?? 'applied' });
  }

  // 24-Hour Pass + message credits (draft 98). Granted ONLY here, idempotent per Checkout Session; what the pass contains
  // comes from private.renter_addon_config in the database.
  if (meta.type === 'day_pass_purchase') {
    if (session.payment_status !== 'paid') return ok({ skipped: 'unpaid' });
    const userId = String(meta.supabase_user_id || '');
    if (!UUID.test(userId)) return ok({ skipped: 'bad_user' });
    if (String(meta.pass_id || '') !== RENTER_DAY_PASS.id) return ok({ skipped: 'unknown_pass' });
    const { data, error } = await admin.rpc('grant_renter_day_pass', {
      p_user_id: userId, p_pass_id: RENTER_DAY_PASS.id, p_amount_cents: session.amount_total ?? 0,
      p_checkout_session_id: String(session.id), p_started_at: new Date(event.created * 1000).toISOString(),
    });
    if (error) {
      if ((error as any).code === '42501') { console.error('day pass: not a renter account (refund manually)', { userId }); return ok({ skipped: 'not_renter' }); }
      if ((error as any).code === 'P0002') { console.error('day pass: user gone (refund manually)', { userId }); return ok({ skipped: 'user_not_found' }); }
      console.error('grant_renter_day_pass failed', error);
      return fail('day pass failed');
    }
    return ok({ day_pass: data ?? 'applied' });
  }

  if (meta.type === 'message_credit_purchase') {
    if (session.payment_status !== 'paid') return ok({ skipped: 'unpaid' });
    const userId = String(meta.supabase_user_id || '');
    const packId = String(meta.pack_id || '');
    if (!UUID.test(userId)) return ok({ skipped: 'bad_user' });
    const pack = Object.prototype.hasOwnProperty.call(MESSAGE_CREDIT_PACKS, packId) ? MESSAGE_CREDIT_PACKS[packId] : undefined;
    if (!pack) return ok({ skipped: 'unknown_pack' });
    if (Number(meta.quantity) !== pack.quantity) {
      console.error('message credit pack metadata does not match the catalog', { packId, quantity: meta.quantity });
      return ok({ skipped: 'pack_mismatch' });
    }
    const { data, error } = await admin.rpc('add_message_credits', {
      p_user_id: userId, p_pack_id: pack.id, p_quantity: pack.quantity,
      p_amount_cents: session.amount_total ?? 0, p_checkout_session_id: String(session.id),
    });
    if (error) {
      if ((error as any).code === '42501') { console.error('message credits: not a renter account (refund manually)', { userId }); return ok({ skipped: 'not_renter' }); }
      if ((error as any).code === 'P0002') { console.error('message credits: user gone (refund manually)', { userId }); return ok({ skipped: 'user_not_found' }); }
      console.error('add_message_credits failed', error);
      return fail('message credit failed');
    }
    return ok({ message_credits: data ?? 'applied' });
  }

  if (meta.type === 'boost_pack_purchase' && meta.boost_type && meta.quantity && meta.supabase_user_id) {
    if (session.payment_status !== 'paid') return ok({ skipped: 'unpaid' });
    const userId = String(meta.supabase_user_id);
    if (!UUID.test(userId)) return ok({ skipped: 'bad_user' });
    const boostType = String(meta.boost_type);
    if (!isBoostType(boostType)) return ok({ skipped: 'bad_boost_type' });
    const packId = String(meta.pack_id || '');
    const pack = Object.prototype.hasOwnProperty.call(BOOST_PACK_CATALOG, packId) ? BOOST_PACK_CATALOG[packId] : undefined;
    const quantity = Math.max(1, Math.min(50, Number(meta.quantity) || 0));
    if (pack && (pack.boostType !== boostType || pack.quantity !== quantity)) {
      console.error('boost pack metadata does not match the catalog', { packId, boostType, quantity });
      return ok({ skipped: 'pack_mismatch' });
    }
    const { data, error } = await admin.rpc('add_boost_credits', {
      p_user_id: userId, p_boost_type: boostType, p_quantity: quantity,
      p_amount_cents: session.amount_total ?? 0, p_pack_id: packId, p_checkout_session_id: String(session.id),
    });
    if (error) { console.error('add_boost_credits failed', error); return fail('credit update failed'); }
    return ok({ boost_pack: data ?? 'applied' });
  }

  if (meta.type === 'boost_purchase' && meta.listing_id && meta.boost_type) {
    if (session.payment_status !== 'paid') return ok({ skipped: 'unpaid' });
    const listingId = String(meta.listing_id);
    const boostType = String(meta.boost_type);
    if (!UUID.test(listingId)) return ok({ skipped: 'bad_listing' });
    if (!isBoostType(boostType)) return ok({ skipped: 'bad_boost_type' });
    // Fail closed: the paid duration must be exactly the catalog duration for that tier (24h / 72h / 168h).
    const hours = Number(meta.duration_hours);
    if (hours !== BOOST_TIERS[boostType].hours) {
      console.error('boost_purchase with mismatched duration_hours', { boostType, duration_hours: meta.duration_hours });
      return ok({ skipped: 'invalid_duration' });
    }
    const userId = String(meta.supabase_user_id || '');
    const startedAt = new Date(event.created * 1000);   // Stripe's event time: deterministic across retries
    const { data, error } = await admin.rpc('apply_paid_listing_boost', {
      p_listing_id: listingId, p_host_id: UUID.test(userId) ? userId : null, p_boost_type: boostType, p_hours: hours,
      p_started_at: startedAt.toISOString(), p_price_cents: session.amount_total ?? 0, p_checkout_session_id: String(session.id),
    });
    if (error) {
      if ((error as any).code === '42501') { console.error('boost activation: ownership mismatch (refund manually)', { listingId, userId }); return ok({ skipped: 'ownership_mismatch' }); }
      if ((error as any).code === 'P0002') { console.error('boost activation: listing gone (refund manually)', { listingId }); return ok({ skipped: 'listing_not_found' }); }
      console.error('apply_paid_listing_boost failed', error);
      return fail('listing boost failed');
    }
    return ok({ boost: data ?? 'applied' });
  }
  return ok();
}

async function onPaymentIntentSucceeded(event: any, admin: any): Promise<EventResult> {
  const pi = event.data.object;
  const m = pi.metadata || {};
  if (isRenterOneOffPurchaseType(m.type)) return ok({ skipped: 'renter_one_off_not_sold' });
  if (m.type === 'group_unlock') {
    await admin.from('group_listing_matches').update({ unlock_status: 'unlocked', unlock_paid_at: new Date().toISOString() }).eq('id', m.match_id);
    const { data: match } = await admin.from('group_listing_matches').select('group_id, listing:listings(title, neighborhood)').eq('id', m.match_id).single();
    if (match) {
      const { data: members } = await admin.from('group_members').select('user_id').eq('group_id', match.group_id);
      for (const member of (members ?? [])) {
        await admin.from('notifications').insert({
          user_id: member.user_id, type: 'host_interest', title: 'A host is interested in your group!',
          body: `A host with a listing in ${(match as any).listing?.neighborhood ?? 'your area'} wants to connect with your group.`,
          data: JSON.stringify({ group_id: match.group_id, listing_id: m.listing_id }),
        });
      }
    }
  }
  // 'platform_access_fee' (placement/completion fee) handling removed: no such charge exists any more
  // (Errol, Nov 30 2026 6:54 PM ET). A stray legacy event is logged for manual review, not fulfilled.
  if (m.type === 'platform_access_fee') {
    console.warn('[stripe-webhook] legacy platform_access_fee payment_intent; outcome fees are removed — review/refund manually', pi.id);
  }
  return ok();
}
