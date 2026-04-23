import Stripe from 'https://esm.sh/stripe@12.0.0?target=deno';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, { apiVersion: '2023-10-16' });

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type BillingCycle = 'monthly' | '3month' | 'annual';
type PlanType = 'renter' | 'host';
type BoostType = 'quick' | 'standard' | 'extended';

const BOOST_PRICE_CENTS: Record<BoostType, number> = {
  quick: 299,
  standard: 499,
  extended: 799,
};

const BOOST_DURATION_HOURS: Record<BoostType, number> = {
  quick: 24,
  standard: 72,
  extended: 168,
};

const BOOST_LABEL: Record<BoostType, string> = {
  quick: '24-hour Listing Boost',
  standard: '3-day Listing Boost',
  extended: '7-day Listing Boost',
};

const MONTHLY_CENTS: Record<string, number> = {
  plus: 1499,
  elite: 2999,
  pro: 4900,
  business: 14900,
};

const PLAN_NAMES: Record<string, string> = {
  plus: 'Rhome Plus',
  elite: 'Rhome Elite',
  pro: 'Rhome Host Pro',
  business: 'Rhome Host Business',
};

const PLANS_BY_TYPE: Record<string, string[]> = {
  renter: ['plus', 'elite'],
  host: ['pro', 'business'],
};

const ALLOWED_HOSTS = new Set<string>([
  'rhomeapp.io',
  'www.rhomeapp.io',
  'localhost',
  '127.0.0.1',
]);

function isAllowedReturnUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    if (ALLOWED_HOSTS.has(u.hostname)) return true;
    if (u.hostname.endsWith('.replit.dev')) return true;
    if (u.hostname.endsWith('.replit.app')) return true;
    if (u.hostname.endsWith('.rhomeapp.io')) return true;
    return false;
  } catch {
    return false;
  }
}

function intervalFor(cycle: BillingCycle): { interval: 'month' | 'year'; interval_count: number } {
  if (cycle === 'annual') return { interval: 'year', interval_count: 1 };
  if (cycle === '3month') return { interval: 'month', interval_count: 3 };
  return { interval: 'month', interval_count: 1 };
}

function totalCentsFor(plan: string, cycle: BillingCycle): number {
  const monthly = MONTHLY_CENTS[plan];
  if (!monthly) return 0;
  if (cycle === 'annual') return Math.round(monthly * 12 * 0.8);
  if (cycle === '3month') return Math.round(monthly * 3 * 0.9);
  return monthly;
}

function staticPriceId(plan: string, cycle: BillingCycle): string | undefined {
  const cycleKey = cycle === 'annual' ? 'ANNUAL' : cycle === '3month' ? '3MONTH' : 'MONTHLY';
  const key = `STRIPE_PRICE_${plan.toUpperCase()}_${cycleKey}`;
  const v = Deno.env.get(key);
  return v && v.startsWith('price_') ? v : undefined;
}

function staticBoostPriceId(boostType: BoostType): string | undefined {
  const key = `STRIPE_PRICE_BOOST_${boostType.toUpperCase()}`;
  const v = Deno.env.get(key);
  return v && v.startsWith('price_') ? v : undefined;
}

function jsonError(message: string, status = 400) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonError('Method not allowed', 405);

  try {
    const authHeader = req.headers.get('Authorization');
    console.log('[checkout] authHeader present:', !!authHeader, 'len:', authHeader?.length);
    if (!authHeader) return jsonError('Missing authorization', 401);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    console.log('[checkout] authError:', authError?.message, 'user:', user?.id, 'email:', user?.email);
    if (authError || !user || !user.email) return jsonError(`Unauthorized: ${authError?.message || 'no user'}`, 401);

    const body = await req.json();
    const purchaseType = String(body.purchaseType || 'subscription');
    const successUrl = String(body.successUrl || '');
    const cancelUrl = String(body.cancelUrl || '');

    if (!isAllowedReturnUrl(successUrl) || !isAllowedReturnUrl(cancelUrl)) {
      return jsonError('successUrl and cancelUrl must point to an approved Rhome domain');
    }

    if (purchaseType === 'boost_pack') {
      const packId = String(body.packId || '');
      const boostType = String(body.boostType || '') as BoostType;
      const quantity = Math.max(1, Math.min(50, Number(body.quantity || 0)));
      const totalCents = Math.max(50, Math.min(100000, Math.round(Number(body.totalCents || 0))));
      const label = String(body.label || `${quantity} ${boostType} boost credits`);
      if (!packId) return jsonError('packId is required');
      if (!BOOST_PRICE_CENTS[boostType]) return jsonError(`Unsupported boost type: ${boostType}`);
      if (!quantity) return jsonError('quantity is required');
      if (!totalCents) return jsonError('totalCents is required');

      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer_email: user.email,
        line_items: [{
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: totalCents,
            product_data: {
              name: label,
              description: `${quantity} × ${BOOST_LABEL[boostType]} credits added to your account`,
              metadata: { pack_id: packId, boost_type: boostType, quantity: String(quantity) },
            },
          },
        } as any],
        payment_intent_data: {
          metadata: {
            type: 'boost_pack_purchase',
            pack_id: packId,
            boost_type: boostType,
            quantity: String(quantity),
            supabase_user_id: user.id,
          },
        },
        metadata: {
          type: 'boost_pack_purchase',
          pack_id: packId,
          boost_type: boostType,
          quantity: String(quantity),
          supabase_user_id: user.id,
        },
        success_url: successUrl,
        cancel_url: cancelUrl,
        client_reference_id: user.id,
      });

      return new Response(
        JSON.stringify({ url: session.url, sessionId: session.id }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    if (purchaseType === 'boost') {
      const boostType = String(body.boostType || '') as BoostType;
      const listingId = String(body.listingId || '');
      const listingTitle = String(body.listingTitle || 'Listing');
      if (!BOOST_PRICE_CENTS[boostType]) return jsonError(`Unsupported boost type: ${boostType}`);
      if (!listingId) return jsonError('listingId is required for boost purchases');

      const { data: listing, error: listingErr } = await supabase
        .from('listings')
        .select('id, host_id, title')
        .eq('id', listingId)
        .maybeSingle();
      if (listingErr || !listing) return jsonError('Listing not found', 404);
      if (!listing.host_id || listing.host_id !== user.id) {
        return jsonError('You can only boost listings you own', 403);
      }

      const boostPriceId = staticBoostPriceId(boostType);
      const boostLineItem = boostPriceId
        ? { quantity: 1, price: boostPriceId }
        : {
            quantity: 1,
            price_data: {
              currency: 'usd',
              unit_amount: BOOST_PRICE_CENTS[boostType],
              product_data: {
                name: BOOST_LABEL[boostType],
                description: `Boost "${listing.title || listingTitle}" to the top of search results`,
                metadata: { boost_type: boostType, listing_id: listingId },
              },
            },
          };

      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer_email: user.email,
        line_items: [boostLineItem as any],
        payment_intent_data: {
          metadata: {
            type: 'boost_purchase',
            boost_type: boostType,
            listing_id: listingId,
            duration_hours: String(BOOST_DURATION_HOURS[boostType]),
            supabase_user_id: user.id,
          },
        },
        metadata: {
          type: 'boost_purchase',
          boost_type: boostType,
          listing_id: listingId,
          duration_hours: String(BOOST_DURATION_HOURS[boostType]),
          supabase_user_id: user.id,
        },
        success_url: successUrl,
        cancel_url: cancelUrl,
        client_reference_id: user.id,
      });

      return new Response(
        JSON.stringify({ url: session.url, sessionId: session.id }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const plan = String(body.plan || '');
    const billingCycle = (body.billingCycle as BillingCycle) || 'monthly';
    const planType = (body.planType as PlanType) || 'renter';

    if (!MONTHLY_CENTS[plan]) return jsonError(`Unsupported plan: ${plan}`);
    if (!['monthly', '3month', 'annual'].includes(billingCycle)) {
      return jsonError(`Unsupported billing cycle: ${billingCycle}`);
    }
    if (!['renter', 'host'].includes(planType)) return jsonError(`Unsupported plan type: ${planType}`);
    if (!PLANS_BY_TYPE[planType].includes(plan)) {
      return jsonError(`Plan "${plan}" is not valid for plan type "${planType}"`);
    }

    let stripeCustomerId: string | undefined;
    const { data: profile } = await supabase
      .from('users')
      .select('stripe_customer_id')
      .eq('id', user.id)
      .maybeSingle();

    if (profile?.stripe_customer_id) {
      stripeCustomerId = profile.stripe_customer_id;
    } else {
      const existing = await stripe.customers.list({ email: user.email, limit: 1 });
      if (existing.data.length > 0) {
        stripeCustomerId = existing.data[0].id;
      } else {
        const customer = await stripe.customers.create({
          email: user.email,
          metadata: { supabase_user_id: user.id },
        });
        stripeCustomerId = customer.id;
      }
      await supabase
        .from('users')
        .update({ stripe_customer_id: stripeCustomerId })
        .eq('id', user.id);
    }

    const cycleAmount = totalCentsFor(plan, billingCycle);
    const recurring = intervalFor(billingCycle);

    const subPriceId = staticPriceId(plan, billingCycle);
    const subLineItem = subPriceId
      ? { quantity: 1, price: subPriceId }
      : {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: cycleAmount,
            recurring,
            product_data: {
              name: `${PLAN_NAMES[plan] ?? plan} (${billingCycle})`,
              metadata: { plan, billing_cycle: billingCycle, plan_type: planType },
            },
          },
        };

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: stripeCustomerId,
      line_items: [subLineItem as any],
      subscription_data: {
        metadata: {
          plan,
          billing_cycle: billingCycle,
          plan_type: planType,
          supabase_user_id: user.id,
        },
      },
      metadata: {
        plan,
        billing_cycle: billingCycle,
        plan_type: planType,
        supabase_user_id: user.id,
      },
      allow_promotion_codes: true,
      success_url: successUrl,
      cancel_url: cancelUrl,
      client_reference_id: user.id,
    });

    return new Response(
      JSON.stringify({ url: session.url, sessionId: session.id }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err: any) {
    console.error('create-checkout-session error:', err);
    return jsonError(err?.message || 'Failed to create checkout session', 500);
  }
});
