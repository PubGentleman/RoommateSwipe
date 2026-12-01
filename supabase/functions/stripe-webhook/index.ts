import Stripe from 'npm:stripe@17.5.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, { apiVersion: '2023-10-16' });
const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);

async function findProfileByCustomer(customerId: string) {
  const { data: profile } = await supabase
    .from('profiles')
    .select('id, role')
    .eq('stripe_customer_id', customerId)
    .single();
  return profile;
}

async function updateSubscription(userId: string, customerId: string, updates: Record<string, any>) {
  await supabase
    .from('subscriptions')
    .upsert({
      user_id: userId,
      stripe_customer_id: customerId,
      ...updates,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'user_id' });
}

Deno.serve(async (req) => {
  const signature = req.headers.get('stripe-signature')!;
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature, Deno.env.get('STRIPE_WEBHOOK_SECRET')!);
  } catch {
    return new Response('Webhook signature invalid', { status: 400 });
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    const meta = session.metadata || {};
    if (meta.type === 'boost_pack_purchase' && meta.boost_type && meta.quantity && meta.supabase_user_id) {
      const claim = await supabase
        .from('stripe_processed_events')
        .insert({ event_id: event.id, event_type: event.type })
        .select('event_id')
        .maybeSingle();
      if (claim.error) {
        const code = (claim.error as any).code;
        if (code === '23505') {
          return new Response(JSON.stringify({ received: true, deduped: true }), { status: 200 });
        }
        console.error('stripe_processed_events insert failed', claim.error);
        return new Response(JSON.stringify({ error: 'event ledger failed' }), { status: 500 });
      }
      if (session.payment_status !== 'paid') {
        return new Response(JSON.stringify({ received: true, skipped: 'unpaid' }), { status: 200 });
      }

      const userId = String(meta.supabase_user_id);
      const boostType = String(meta.boost_type);
      const quantity = Math.max(1, Math.min(50, Number(meta.quantity) || 0));
      const packId = String(meta.pack_id || '');

      const { data: subRow } = await supabase
        .from('host_subscriptions')
        .select('boost_credits')
        .eq('user_id', userId)
        .maybeSingle();
      const current = (subRow?.boost_credits as any) || { quick: 0, standard: 0, extended: 0 };
      const next = { ...current, [boostType]: Number(current[boostType] || 0) + quantity };

      const { error: upsertErr } = await supabase
        .from('host_subscriptions')
        .upsert({ user_id: userId, boost_credits: next }, { onConflict: 'user_id' });
      if (upsertErr) {
        console.error('boost_credits upsert failed', upsertErr);
        return new Response(JSON.stringify({ error: 'credit update failed' }), { status: 500 });
      }

      await supabase.from('host_transactions').insert({
        host_id: userId,
        type: 'boost_purchase',
        amount_cents: session.amount_total ?? 0,
        description: `Boost pack: ${packId} (${quantity} × ${boostType})`,
        metadata: { pack_id: packId, boost_type: boostType, quantity },
      });

      return new Response(JSON.stringify({ received: true }), { status: 200 });
    }

    if (meta.type === 'boost_purchase' && meta.listing_id && meta.boost_type) {
      // Idempotency: short-circuit if this Stripe event was already processed.
      const claim = await supabase
        .from('stripe_processed_events')
        .insert({ event_id: event.id, event_type: event.type })
        .select('event_id')
        .maybeSingle();
      if (claim.error) {
        // Unique violation = already processed → no-op success.
        const code = (claim.error as any).code;
        if (code === '23505') {
          return new Response(JSON.stringify({ received: true, deduped: true }), { status: 200 });
        }
        console.error('stripe_processed_events insert failed', claim.error);
        return new Response(JSON.stringify({ error: 'event ledger failed' }), { status: 500 });
      }

      // Require Stripe to have actually collected payment before activating.
      if (session.payment_status !== 'paid') {
        return new Response(JSON.stringify({ received: true, skipped: 'unpaid' }), { status: 200 });
      }

      const listingId = String(meta.listing_id);
      const boostType = String(meta.boost_type);
      // Fail closed on missing/invalid duration instead of silently granting 24h.
      const hours = Number(meta.duration_hours);
      if (!Number.isFinite(hours) || ![24, 72, 168].includes(hours)) {
        console.error('boost_purchase with invalid duration_hours', meta.duration_hours);
        return new Response(JSON.stringify({ received: true, skipped: 'invalid_duration' }), { status: 200 });
      }
      const userId = String(meta.supabase_user_id || '');

      // Use Stripe's event timestamp (deterministic across retries).
      const startedAt = new Date(event.created * 1000);
      const expiresAt = new Date(startedAt.getTime() + hours * 3600_000);

      const { data: listing, error: listingErr } = await supabase
        .from('listings')
        .select('id, host_id, title')
        .eq('id', listingId)
        .maybeSingle();
      if (listingErr || !listing) {
        console.error('boost activation: listing lookup failed', listingErr);
        return new Response(JSON.stringify({ error: 'listing not found' }), { status: 500 });
      }
      if (userId && listing.host_id && listing.host_id !== userId) {
        console.error('boost activation: ownership mismatch', { listingId, userId, host_id: listing.host_id });
        return new Response(JSON.stringify({ error: 'ownership mismatch' }), { status: 500 });
      }

      const upd = await supabase
        .from('listings')
        .update({ is_boosted: true, boosted_until: expiresAt.toISOString() })
        .eq('id', listingId);
      if (upd.error) {
        console.error('listing boost update failed', upd.error);
        return new Response(JSON.stringify({ error: 'listing update failed' }), { status: 500 });
      }

      const ins = await supabase.from('boost_history').insert({
        host_id: userId || listing.host_id || null,
        listing_id: listingId,
        listing_title: listing.title ?? null,
        boost_type: boostType,
        duration: `${hours}h`,
        started_at: startedAt.toISOString(),
        expires_at: expiresAt.toISOString(),
        used_free_boost: false,
        used_credit: false,
        price_paid_cents: session.amount_total ?? 0,
      });
      if (ins.error) {
        console.error('boost_history insert failed', ins.error);
        return new Response(JSON.stringify({ error: 'history insert failed' }), { status: 500 });
      }
    }
    return new Response(JSON.stringify({ received: true }), { status: 200 });
  }

  if (event.type === 'identity.verification_session.verified') {
    const session = event.data.object as any;
    await supabase.from('users')
      .update({
        identity_verified: true,
        identity_verified_at: new Date().toISOString(),
      })
      .eq('id', session.metadata.user_id);
    return new Response(JSON.stringify({ received: true }), { status: 200 });
  }

  if (event.type === 'payment_intent.succeeded') {
    const paymentIntent = event.data.object as Stripe.PaymentIntent;
    const piMetadata = paymentIntent.metadata;

    if (piMetadata.type === 'group_unlock') {
      await supabase
        .from('group_listing_matches')
        .update({
          unlock_status: 'unlocked',
          unlock_paid_at: new Date().toISOString(),
        })
        .eq('id', piMetadata.match_id);

      const { data: match } = await supabase
        .from('group_listing_matches')
        .select('group_id, listing:listings(title, neighborhood)')
        .eq('id', piMetadata.match_id)
        .single();

      if (match) {
        const { data: groupMembers } = await supabase
          .from('group_members')
          .select('user_id')
          .eq('group_id', match.group_id);

        for (const member of (groupMembers ?? [])) {
          await supabase.from('notifications').insert({
            user_id: member.user_id,
            type: 'host_interest',
            title: 'A host is interested in your group!',
            body: `A host with a listing in ${(match as any).listing?.neighborhood ?? 'your area'} wants to connect with your group.`,
            data: JSON.stringify({
              group_id: match.group_id,
              listing_id: piMetadata.listing_id,
            }),
          });
        }
      }
    }

    // 'platform_access_fee' (placement/completion fee) handling removed: no such charge exists any more
    // (Errol, Nov 30 2026 6:54 PM ET). A stray legacy event is logged for manual review, not fulfilled.
    if (piMetadata.type === 'platform_access_fee') {
      console.warn('[stripe-webhook] legacy platform_access_fee payment_intent; outcome fees are removed — review/refund manually', paymentIntent.id);
    }

    return new Response(JSON.stringify({ received: true }), { status: 200 });
  }

  if (event.type === 'invoice.payment_succeeded') {
    const invoice = event.data.object as Stripe.Invoice;
    const customerId = invoice.customer as string;

    const profile = await findProfileByCustomer(customerId);
    if (profile) {
      await supabase
        .from('subscriptions')
        .update({ free_group_unlocks_used: 0 })
        .eq('user_id', profile.id);
    }

    return new Response(JSON.stringify({ received: true }), { status: 200 });
  }

  if (event.type === 'invoice.paid') {
    const invoice = event.data.object as Stripe.Invoice;
    const paidCustomerId = invoice.customer as string;

    const profile = await findProfileByCustomer(paidCustomerId);
    if (profile) {
      await supabase
        .from('subscriptions')
        .update({ free_group_unlocks_used: 0 })
        .eq('user_id', profile.id);
    }

    return new Response(JSON.stringify({ received: true }), { status: 200 });
  }

  if (event.type === 'invoice.payment_failed') {
    const invoice = event.data.object as Stripe.Invoice;
    const customerId = invoice.customer as string;
    const subscriptionId = invoice.subscription as string | null;

    const profile = await findProfileByCustomer(customerId);
    if (!profile) {
      console.error('No profile found for customer:', customerId);
      return new Response(JSON.stringify({ received: true }), { status: 200 });
    }

    if (subscriptionId) {
      await updateSubscription(profile.id, customerId, {
        stripe_subscription_id: subscriptionId,
        status: 'past_due',
      });

      await supabase
        .from('profiles')
        .update({ is_premium: false })
        .eq('id', profile.id);
    }

    return new Response(JSON.stringify({ received: true }), { status: 200 });
  }

  if (
    event.type !== 'customer.subscription.created' &&
    event.type !== 'customer.subscription.updated' &&
    event.type !== 'customer.subscription.deleted'
  ) {
    return new Response(JSON.stringify({ received: true }), { status: 200 });
  }

  const subscription = event.data.object as Stripe.Subscription;
  const customerId = subscription.customer as string;

  const planType = subscription.metadata?.plan_type ?? 'renter';
  const planTier = subscription.metadata?.plan ?? 'free';
  const billingCycle = subscription.metadata?.billing_cycle ?? 'monthly';

  const profile = await findProfileByCustomer(customerId);
  if (!profile) {
    console.error('No profile found for customer:', customerId);
    return new Response('User not found', { status: 404 });
  }

  if (planType === 'renter') {
    const updates: Record<string, any> = {
      stripe_subscription_id: subscription.id,
      current_period_end: new Date(subscription.current_period_end * 1000).toISOString(),
      cancel_at_period_end: subscription.cancel_at_period_end,
    };

    if (
      event.type === 'customer.subscription.created' ||
      event.type === 'customer.subscription.updated'
    ) {
      updates.status = 'active';
      updates.plan = planTier;
      updates.billing_cycle = billingCycle;
    } else if (event.type === 'customer.subscription.deleted') {
      updates.status = 'cancelled';
      updates.plan = 'free';
    }

    await updateSubscription(profile.id, customerId, updates);

    await supabase
      .from('profiles')
      .update({
        is_premium: event.type !== 'customer.subscription.deleted',
        plan: event.type === 'customer.subscription.deleted' ? 'free' : planTier,
      })
      .eq('id', profile.id);
  }

  if (planType === 'host') {
    if (
      event.type === 'customer.subscription.created' ||
      event.type === 'customer.subscription.updated'
    ) {
      await supabase.from('profiles').update({
        host_plan: planTier,
        host_stripe_subscription_id: subscription.id,
        host_plan_billing_cycle: billingCycle,
        host_plan_expires_at: new Date(subscription.current_period_end * 1000).toISOString(),
        is_premium: true,
        updated_at: new Date().toISOString(),
      }).eq('id', profile.id);
    } else if (event.type === 'customer.subscription.deleted') {
      await supabase.from('profiles').update({
        host_plan: 'free',
        host_stripe_subscription_id: null,
        host_plan_expires_at: null,
        is_premium: false,
        updated_at: new Date().toISOString(),
      }).eq('id', profile.id);
    }
  }

  return new Response(JSON.stringify({ received: true }), { status: 200 });
});


