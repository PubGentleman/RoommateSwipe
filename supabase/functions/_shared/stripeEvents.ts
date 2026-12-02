/**
 * Stripe webhook event processing (signature is verified by the caller, stripe-webhook/index.ts).
 * Dec 1 2026 payments fix: subscription state goes ONLY through the service-role RPC
 * public.apply_provider_subscription (syncs users.premium_until / agent_plan / host_plan);
 * customers are found via subscriptions.stripe_customer_id; every event is claimed once in
 * stripe_processed_events and the claim is released if processing fails so Stripe's retry works.
 */
import { livePlanFor, mapStripeStatus, cycleFromStripeSubscription, periodEndFromStripeSubscription, linkStripeCustomer, isRenterOneOffPurchaseType } from './billing.ts';

export type EventResult = { status: number; body: Record<string, unknown> };
const ok = (extra: Record<string, unknown> = {}): EventResult => ({ status: 200, body: { received: true, ...extra } });
const fail = (error: string): EventResult => ({ status: 500, body: { error } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleStripeEvent(event: any, admin: any): Promise<EventResult> {
  const claim = await admin.from('stripe_processed_events').insert({ event_id: event.id, event_type: event.type });
  if (claim.error) {
    if ((claim.error as any).code === '23505') return ok({ deduped: true });
    console.error('stripe_processed_events insert failed', claim.error);
    return fail('event ledger failed');
  }
  const release = async () => { await admin.from('stripe_processed_events').delete().eq('event_id', event.id); };
  try {
    const r = await dispatch(event, admin);
    if (r.status >= 500) await release();
    return r;
  } catch (err) {
    console.error('stripe event failed', event.type, event.id, (err as any)?.message ?? err);
    await release();
    return fail('processing failed');
  }
}

async function dispatch(event: any, admin: any): Promise<EventResult> {
  switch (event.type) {
    case 'checkout.session.completed': return onCheckoutCompleted(event, admin);
    case 'identity.verification_session.verified': return onIdentityVerified(event, admin);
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

  const deleted = event.type === 'customer.subscription.deleted';
  const otherActive = row && row.stripe_subscription_id && row.stripe_subscription_id !== sub.id
    && row.plan !== 'basic' && ['active', 'trialing', 'cancelling', 'past_due'].includes(row.status);
  if (otherActive) { return ok({ skipped: 'other_subscription_active' }); }   // stale/duplicate subscription events

  const status = deleted ? 'cancelled' : mapStripeStatus(String(sub.status), !!sub.cancel_at_period_end);
  if (!status) return ok({ skipped: `status_${sub.status}` });

  let plan = livePlanFor(meta.plan);
  if (status === 'cancelled') plan = null;
  else if (plan === 'plus' || plan === 'elite') { return ok({ skipped: 'renter_plans_not_sold' }); }   // renters are free; checkout never creates these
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

async function onCheckoutCompleted(event: any, admin: any): Promise<EventResult> {
  const session = event.data.object;
  const meta = session.metadata || {};
  if (isRenterOneOffPurchaseType(meta.type)) return ok({ skipped: 'renter_one_off_not_sold' });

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

  if (meta.type === 'boost_pack_purchase' && meta.boost_type && meta.quantity && meta.supabase_user_id) {
    if (session.payment_status !== 'paid') return ok({ skipped: 'unpaid' });
    const userId = String(meta.supabase_user_id);
    const boostType = String(meta.boost_type);
    if (!['quick', 'standard', 'extended'].includes(boostType)) return ok({ skipped: 'bad_boost_type' });
    const quantity = Math.max(1, Math.min(50, Number(meta.quantity) || 0));
    const packId = String(meta.pack_id || '');

    const { data: subRow } = await admin.from('host_subscriptions').select('boost_credits').eq('user_id', userId).maybeSingle();
    const current = (subRow?.boost_credits as any) || { quick: 0, standard: 0, extended: 0 };
    const next = { ...current, [boostType]: Number(current[boostType] || 0) + quantity };
    const { error: upsertErr } = await admin.from('host_subscriptions').upsert({ user_id: userId, boost_credits: next }, { onConflict: 'user_id' });
    if (upsertErr) { console.error('boost_credits upsert failed', upsertErr); return fail('credit update failed'); }

    await admin.from('host_transactions').insert({
      host_id: userId, type: 'boost_purchase', amount_cents: session.amount_total ?? 0,
      description: `Boost pack: ${packId} (${quantity} × ${boostType})`,
      metadata: { pack_id: packId, boost_type: boostType, quantity },
    });
    return ok();
  }

  if (meta.type === 'boost_purchase' && meta.listing_id && meta.boost_type) {
    if (session.payment_status !== 'paid') return ok({ skipped: 'unpaid' });
    const listingId = String(meta.listing_id);
    const boostType = String(meta.boost_type);
    // Fail closed on missing/invalid duration instead of silently granting 24h.
    const hours = Number(meta.duration_hours);
    if (!Number.isFinite(hours) || ![24, 72, 168].includes(hours)) {
      console.error('boost_purchase with invalid duration_hours', meta.duration_hours);
      return ok({ skipped: 'invalid_duration' });
    }
    const userId = String(meta.supabase_user_id || '');
    const startedAt = new Date(event.created * 1000);   // Stripe's event time: deterministic across retries
    const expiresAt = new Date(startedAt.getTime() + hours * 3600_000);

    const { data: listing, error: listingErr } = await admin.from('listings').select('id, host_id, title').eq('id', listingId).maybeSingle();
    if (listingErr || !listing) { console.error('boost activation: listing lookup failed', listingErr); return fail('listing not found'); }
    if (userId && listing.host_id && listing.host_id !== userId) {
      console.error('boost activation: ownership mismatch', { listingId, userId, host_id: listing.host_id });
      return fail('ownership mismatch');
    }
    const upd = await admin.from('listings').update({ is_boosted: true, boosted_until: expiresAt.toISOString() }).eq('id', listingId);
    if (upd.error) { console.error('listing boost update failed', upd.error); return fail('listing update failed'); }
    const ins = await admin.from('boost_history').insert({
      host_id: userId || listing.host_id || null, listing_id: listingId, listing_title: listing.title ?? null,
      boost_type: boostType, duration: `${hours}h`, started_at: startedAt.toISOString(), expires_at: expiresAt.toISOString(),
      used_free_boost: false, used_credit: false, price_paid_cents: session.amount_total ?? 0,
    });
    if (ins.error) { console.error('boost_history insert failed', ins.error); return fail('history insert failed'); }
    return ok();
  }
  return ok();
}

async function onIdentityVerified(event: any, admin: any): Promise<EventResult> {
  const session = event.data.object;
  const userId = session?.metadata?.user_id;
  if (!userId || !UUID.test(String(userId))) return ok({ skipped: 'no_user' });
  await admin.from('users').update({ identity_verified: true, identity_verified_at: new Date().toISOString() }).eq('id', userId);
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
