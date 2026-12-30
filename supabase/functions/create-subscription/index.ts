import { HOST_BILLING_BETA_MODE, HOST_BILLING_BETA_MESSAGE } from '../_shared/hostBillingBeta.ts';
import Stripe from 'npm:stripe@17.5.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { resolvePurchase, ensureStripeCustomer, PurchaseError, intervalFor, cycleCentsFor, staticPriceId } from '../_shared/billing.ts';

// In-app (PaymentSheet) subscription. The client names a plan + billing cycle ONLY. A client-supplied
// priceId / amount / planType is ignored: the Stripe price is chosen here (env price id, or a price we
// create/look up by a lookup_key from the server-side catalog).
const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, { apiVersion: '2023-10-16' });

const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Missing authorization header' }, 401);

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user || !user.email) return json({ error: 'Not authenticated' }, 401);

    const body = await req.json().catch(() => ({}));
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { def, cycle, attestNow } = await resolvePurchase(admin, user.id, body);
    if (HOST_BILLING_BETA_MODE) return json({ error: HOST_BILLING_BETA_MESSAGE }, 403);
    const customerId = await ensureStripeCustomer(admin, stripe, { id: user.id, email: user.email }, attestNow);

    let priceId = staticPriceId(def.id, cycle);
    if (!priceId) {
      const lookupKey = `rhome_${def.id}_${cycle}`;
      const found = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
      const existing = found.data[0];
      const wanted = cycleCentsFor(def, cycle);
      if (existing && existing.unit_amount === wanted) {
        priceId = existing.id;
      } else {
        const created = await stripe.prices.create({
          currency: 'usd',
          unit_amount: wanted,
          recurring: intervalFor(cycle),
          lookup_key: lookupKey,
          transfer_lookup_key: true,
          product_data: { name: `Rhome ${def.label} (${cycle})` },
        });
        priceId = created.id;
      }
    }

    const metadata = { plan: def.id, billing_cycle: cycle, plan_type: def.accountType, supabase_user_id: user.id };
    const subscription = await stripe.subscriptions.create({
      customer: customerId,
      items: [{ price: priceId }],
      payment_behavior: 'default_incomplete',
      expand: ['latest_invoice.payment_intent'],
      metadata,
    });
    const paymentIntent = (subscription.latest_invoice as any)?.payment_intent as any;
    if (!paymentIntent?.client_secret) return json({ error: 'Could not start payment' }, 500);

    return json({ subscriptionId: subscription.id, clientSecret: paymentIntent.client_secret, customerId });
  } catch (err: any) {
    if (err instanceof PurchaseError) return json({ error: err.message }, err.status);
    console.error('create-subscription error:', err);
    return json({ error: err?.message || 'Failed to create subscription' }, 500);
  }
});
