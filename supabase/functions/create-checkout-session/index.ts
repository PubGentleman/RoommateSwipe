import Stripe from 'npm:stripe@17.5.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { PLANS } from '../_shared/pricing.ts';
import { resolvePurchase, ensureStripeCustomer, PurchaseError, intervalFor, cycleCentsFor, staticPriceId, refuseRenterOneOffPurchase } from '../_shared/billing.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, { apiVersion: '2023-10-16' });

// CORS: echo only allowed origins (was '*').
const ALLOWED_ORIGIN_SUFFIXES = ['.rhomeapp.io', '.pages.dev', '.replit.dev', '.replit.app'];
function corsOrigin(req: Request): string {
  const o = req.headers.get('Origin') || '';
  try {
    const h = new URL(o).hostname;
    if (ALLOWED_HOSTS.has(h) || ALLOWED_ORIGIN_SUFFIXES.some((s) => h.endsWith(s))) return o;
  } catch { /* no origin */ }
  return 'https://rhomeapp.io';
}
let corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': 'https://rhomeapp.io',
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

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

const BOOST_PACK_CATALOG: Record<string, { boostType: BoostType; quantity: number; totalCents: number; label: string }> = {
  quick_1:  { boostType: 'quick',    quantity: 1,  totalCents: 299,  label: '1 Quick Boost' },
  quick_3:  { boostType: 'quick',    quantity: 3,  totalCents: 747,  label: '3 Quick Boosts' },
  quick_5:  { boostType: 'quick',    quantity: 5,  totalCents: 995,  label: '5 Quick Boosts' },
  quick_10: { boostType: 'quick',    quantity: 10, totalCents: 1490, label: '10 Quick Boosts' },
  std_1:    { boostType: 'standard', quantity: 1,  totalCents: 499,  label: '1 Standard Boost' },
  std_3:    { boostType: 'standard', quantity: 3,  totalCents: 1197, label: '3 Standard Boosts' },
  std_5:    { boostType: 'standard', quantity: 5,  totalCents: 1745, label: '5 Standard Boosts' },
  std_10:   { boostType: 'standard', quantity: 10, totalCents: 2990, label: '10 Standard Boosts' },
  ext_1:    { boostType: 'extended', quantity: 1,  totalCents: 799,  label: '1 Extended Boost' },
  ext_3:    { boostType: 'extended', quantity: 3,  totalCents: 1947, label: '3 Extended Boosts' },
  ext_5:    { boostType: 'extended', quantity: 5,  totalCents: 2995, label: '5 Extended Boosts' },
  ext_10:   { boostType: 'extended', quantity: 10, totalCents: 4990, label: '10 Extended Boosts' },
};

// Must match BOOST_DURATION_HOURS (what the webhook activates). Was 6/12/24-hour (QA High).
// PRICING DECISION FOR ERROL: $2.99 / $4.99 / $7.99 now buys 24h / 3 days / 7 days.
const BOOST_LABEL: Record<BoostType, string> = {
  quick: '24-hour Listing Boost',
  standard: '3-day Listing Boost',
  extended: '7-day Listing Boost',
};

const PLAN_NAMES: Record<string, string> = Object.fromEntries(Object.values(PLANS).map((p) => [p.id, `Rhome ${p.label}`]));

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
    // Cloudflare Pages preview/production (QA: *.pages.dev missing). Tighten to the
    // exact project subdomain once the Pages project name is known.
    if (u.hostname.endsWith('.pages.dev')) return true;
    return false;
  } catch {
    return false;
  }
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
  // Note: module-level headers are re-set per request; responses are built synchronously
  // after this point in each branch, so the allowed origin is the caller's (or the default).
  corsHeaders = { ...corsHeaders, 'Access-Control-Allow-Origin': corsOrigin(req) };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonError('Method not allowed', 405);

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonError('Missing authorization', 401);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user || !user.email) return jsonError('Unauthorized', 401);

    const body = await req.json();
    const purchaseType = String(body.purchaseType || 'subscription');
    const renterOneOff = refuseRenterOneOffPurchase(purchaseType);
    if (renterOneOff) return jsonError(renterOneOff.message, renterOneOff.status);
    if (!['subscription', 'boost', 'boost_pack'].includes(purchaseType)) {
      return jsonError('Unsupported purchase type', 400);
    }
    const successUrl = String(body.successUrl || '');
    const cancelUrl = String(body.cancelUrl || '');

    if (!isAllowedReturnUrl(successUrl) || !isAllowedReturnUrl(cancelUrl)) {
      return jsonError('successUrl and cancelUrl must point to an approved Rhome domain');
    }

    if (purchaseType === 'boost_pack') {
      const packId = String(body.packId || '');
      if (!packId) return jsonError('packId is required');
      const pack = BOOST_PACK_CATALOG[packId];
      if (!pack) return jsonError(`Unknown packId: ${packId}`);
      const boostType = pack.boostType;
      const quantity = pack.quantity;
      const totalCents = pack.totalCents;
      const label = pack.label;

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

    // Subscription: the client only names a plan + billing cycle. Everything else (price, account
    // eligibility, plan type) is decided here from the server-side catalog; client planType/amounts are ignored.
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { def, cycle: billingCycle, attestNow } = await resolvePurchase(admin, user.id, body);
    const plan = def.id;
    const planType = def.accountType;
    const stripeCustomerId = await ensureStripeCustomer(admin, stripe, { id: user.id, email: user.email }, attestNow);

    const subPriceId = staticPriceId(plan, billingCycle);
    const subLineItem = subPriceId
      ? { quantity: 1, price: subPriceId }
      : {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: cycleCentsFor(def, billingCycle),
            recurring: intervalFor(billingCycle),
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
        metadata: { plan, billing_cycle: billingCycle, plan_type: planType, supabase_user_id: user.id },
      },
      metadata: { plan, billing_cycle: billingCycle, plan_type: planType, supabase_user_id: user.id },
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
    if (err instanceof PurchaseError) return jsonError(err.message, err.status);
    console.error('create-checkout-session error:', err);
    return jsonError(err?.message || 'Failed to create checkout session', 500);
  }
});


