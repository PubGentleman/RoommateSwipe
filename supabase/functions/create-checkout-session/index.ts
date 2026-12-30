import { HOST_BILLING_BETA_MODE, HOST_BILLING_BETA_MESSAGE } from '../_shared/hostBillingBeta.ts';
import Stripe from 'npm:stripe@17.5.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { PLANS } from '../_shared/pricing.ts';
import { BOOST_TIERS, BOOST_PACK_CATALOG, isBoostType, type BoostType } from '../_shared/boosts.ts';
import {
  PROFILE_BOOST_TIERS, SUPER_INTEREST_PACKS, renterProfileBoostEnabled, superInterestEnabled,
  RENTER_DAY_PASS, RENTER_DAY_PASS_SUMMARY, MESSAGE_CREDIT_PACKS, MESSAGE_CREDIT_SUMMARY,
} from '../_shared/renterMonetization.ts';
import { resolvePurchase, resolveRenterPurchase, isRenterPlanCheckout, ensureStripeCustomer, PurchaseError, intervalFor, cycleCentsFor, staticPriceId, refuseRenterOneOffPurchase, canonicalRenterPurchaseType } from '../_shared/billing.ts';
import { renterPaywallEnabled } from '../_shared/renterPaywallServer.ts';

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

// Boost durations / prices / names come from the shared catalog (Errol, Dec 7 2026: 24h $2.99, 3 days $4.99, 7 days $7.99).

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

    // During beta every purchase type is refused, before any purchase-type branch or Stripe call.
    if (HOST_BILLING_BETA_MODE) return jsonError(HOST_BILLING_BETA_MESSAGE, 403);

    const body = await req.json();
    const rawPurchaseType = String(body.purchaseType || 'subscription');
    const renterOneOff = refuseRenterOneOffPurchase(rawPurchaseType);
    if (renterOneOff) return jsonError(renterOneOff.message, renterOneOff.status);
    const purchaseType = canonicalRenterPurchaseType(rawPurchaseType);
    if (!['subscription', 'boost', 'boost_pack', 'profile_boost', 'super_interest_pack', 'undo_pass', 'message_credit'].includes(purchaseType)) {
      return jsonError('Unsupported purchase type', 400);
    }
    const successUrl = String(body.successUrl || '');
    const cancelUrl = String(body.cancelUrl || '');

    if (!isAllowedReturnUrl(successUrl) || !isAllowedReturnUrl(cancelUrl)) {
      return jsonError('successUrl and cancelUrl must point to an approved Rhome domain');
    }

    // Renter profile boosts (Errol, Dec 7 2026 6:07 / 6:09 PM ET). Flag RENTER_PROFILE_BOOST_ENABLED (production default ON).
    // Renter accounts only. Price and Stripe line name come from the catalog only; client amounts are ignored.
    if (purchaseType === 'profile_boost') {
      if (!renterProfileBoostEnabled(Deno.env.get('RENTER_PROFILE_BOOST_ENABLED'))) {
        return jsonError('Profile boosts are coming soon.', 403);
      }
      const { data: role, error: roleErr } = await supabase.rpc('current_app_role');
      if (roleErr || role !== 'renter') return jsonError('Profile boosts are for renter accounts.', 403);
      const rawType = String(body.boostType || '');
      if (!isBoostType(rawType)) return jsonError(`Unsupported profile boost type: ${rawType}`);
      const tier = PROFILE_BOOST_TIERS[rawType];
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer_email: user.email,
        line_items: [{
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: tier.cents,
            product_data: {
              name: tier.stripeName,
              description: `Your profile goes first in hosts' decks with a "Boosted" label for ${tier.durationText}`,
              metadata: { boost_type: rawType, duration_hours: String(tier.hours) },
            },
          },
        } as any],
        payment_intent_data: {
          metadata: { type: 'profile_boost_purchase', boost_type: rawType, duration_hours: String(tier.hours), supabase_user_id: user.id },
        },
        metadata: { type: 'profile_boost_purchase', boost_type: rawType, duration_hours: String(tier.hours), supabase_user_id: user.id },
        success_url: successUrl,
        cancel_url: cancelUrl,
        client_reference_id: user.id,
      });
      return new Response(JSON.stringify({ url: session.url, sessionId: session.id }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Super Interest packs (Errol, Dec 7 2026 6:18 PM ET). Flag SUPER_INTEREST_ENABLED (production default ON). Renter accounts only.
    if (purchaseType === 'super_interest_pack') {
      if (!superInterestEnabled(Deno.env.get('SUPER_INTEREST_ENABLED'))) {
        return jsonError('Super Interests are coming soon.', 403);
      }
      const { data: role, error: roleErr } = await supabase.rpc('current_app_role');
      if (roleErr || role !== 'renter') return jsonError('Super Interests are for renter accounts.', 403);
      const packId = String(body.packId || '');
      const pack = Object.prototype.hasOwnProperty.call(SUPER_INTEREST_PACKS, packId) ? SUPER_INTEREST_PACKS[packId] : undefined;
      if (!pack) return jsonError(`Unknown packId: ${packId}`);
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer_email: user.email,
        line_items: [{
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: pack.cents,
            product_data: { name: pack.stripeName, metadata: { pack_id: pack.id, quantity: String(pack.quantity) } },
          },
        } as any],
        payment_intent_data: {
          metadata: { type: 'super_interest_pack_purchase', pack_id: pack.id, quantity: String(pack.quantity), supabase_user_id: user.id },
        },
        metadata: { type: 'super_interest_pack_purchase', pack_id: pack.id, quantity: String(pack.quantity), supabase_user_id: user.id },
        success_url: successUrl,
        cancel_url: cancelUrl,
        client_reference_id: user.id,
      });
      return new Response(JSON.stringify({ url: session.url, sessionId: session.id }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // 24-Hour Pass (Errol, Dec 7 2026 9:02 PM ET). Renter accounts only. One-time payment; price from the catalog only.
    // What the pass grants is applied by the webhook through grant_renter_day_pass (draft 98) from private.renter_addon_config.
    if (purchaseType === 'undo_pass') {
      const { data: role, error: roleErr } = await supabase.rpc('current_app_role');
      if (roleErr || role !== 'renter') return jsonError('The 24-Hour Pass is for renter accounts.', 403);
      const pass = RENTER_DAY_PASS;
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer_email: user.email,
        line_items: [{
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: pass.cents,
            product_data: { name: pass.stripeName, description: RENTER_DAY_PASS_SUMMARY.slice(0, 480), metadata: { pass_id: pass.id } },
          },
        } as any],
        payment_intent_data: { metadata: { type: 'day_pass_purchase', pass_id: pass.id, supabase_user_id: user.id } },
        metadata: { type: 'day_pass_purchase', pass_id: pass.id, supabase_user_id: user.id },
        success_url: successUrl,
        cancel_url: cancelUrl,
        client_reference_id: user.id,
      });
      return new Response(JSON.stringify({ url: session.url, sessionId: session.id }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Message credits (Errol, Dec 7 2026 9:02 PM ET). Renter accounts only. One-time packs from the catalog.
    if (purchaseType === 'message_credit') {
      const { data: role, error: roleErr } = await supabase.rpc('current_app_role');
      if (roleErr || role !== 'renter') return jsonError('Message credits are for renter accounts.', 403);
      const packId = String(body.packId || 'mc_1');
      const pack = Object.prototype.hasOwnProperty.call(MESSAGE_CREDIT_PACKS, packId) ? MESSAGE_CREDIT_PACKS[packId] : undefined;
      if (!pack) return jsonError(`Unknown packId: ${packId}`);
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer_email: user.email,
        line_items: [{
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: pack.cents,
            product_data: { name: pack.stripeName, description: MESSAGE_CREDIT_SUMMARY, metadata: { pack_id: pack.id, quantity: String(pack.quantity) } },
          },
        } as any],
        payment_intent_data: { metadata: { type: 'message_credit_purchase', pack_id: pack.id, quantity: String(pack.quantity), supabase_user_id: user.id } },
        metadata: { type: 'message_credit_purchase', pack_id: pack.id, quantity: String(pack.quantity), supabase_user_id: user.id },
        success_url: successUrl,
        cancel_url: cancelUrl,
        client_reference_id: user.id,
      });
      return new Response(JSON.stringify({ url: session.url, sessionId: session.id }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Boosts are host-only (any host plan, free included).
    if (purchaseType === 'boost' || purchaseType === 'boost_pack') {
      const { data: isHost, error: roleErr } = await supabase.rpc('is_host_account');
      if (roleErr || isHost !== true) return jsonError('Listing boosts are for host accounts.', 403);
    }

    if (purchaseType === 'boost_pack') {
      const packId = String(body.packId || '');
      if (!packId) return jsonError('packId is required');
      const pack = Object.prototype.hasOwnProperty.call(BOOST_PACK_CATALOG, packId) ? BOOST_PACK_CATALOG[packId] : undefined;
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
              description: `${quantity} × ${BOOST_TIERS[boostType].stripeName} credit${quantity === 1 ? '' : 's'} added to your account`,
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
      const rawType = String(body.boostType || '');
      const listingId = String(body.listingId || '');
      const listingTitle = String(body.listingTitle || 'Listing');
      if (!isBoostType(rawType)) return jsonError(`Unsupported boost type: ${rawType}`);
      const boostType: BoostType = rawType;
      const tier = BOOST_TIERS[boostType];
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

      // Always price_data from the shared catalog so the Stripe line name/amount can't drift from the duration
      // (the old per-tier Stripe Price env override was dropped; no boost Prices exist in Stripe).
      const boostLineItem = {
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: tier.cents,
          product_data: {
            name: tier.stripeName,
            description: `Boost "${listing.title || listingTitle}" to the top of renter search for ${tier.durationText}`,
            metadata: { boost_type: boostType, listing_id: listingId, duration_hours: String(tier.hours) },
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
            duration_hours: String(tier.hours),
            supabase_user_id: user.id,
          },
        },
        metadata: {
          type: 'boost_purchase',
          boost_type: boostType,
          listing_id: listingId,
          duration_hours: String(tier.hours),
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

    // Paid renter plans (Plus / Elite), web only. Refused exactly as before while RENTER_PAYWALL_ENABLED is OFF.
    if (isRenterPlanCheckout(body)) {
      const r = await resolveRenterPurchase(admin, user.id, body, await renterPaywallEnabled(admin));
      const renterCustomerId = await ensureStripeCustomer(admin, stripe, { id: user.id, email: user.email }, false);
      const renterPriceId = staticPriceId(r.def.id, 'monthly');   // STRIPE_PRICE_RENTER_PLUS_MONTHLY / STRIPE_PRICE_RENTER_ELITE_MONTHLY
      const meta = { plan: r.plan, renter_plan_id: r.def.id, billing_cycle: 'monthly', plan_type: 'renter', supabase_user_id: user.id };
      const renterSession = await stripe.checkout.sessions.create({
        mode: 'subscription',
        customer: renterCustomerId,
        line_items: [(renterPriceId
          ? { quantity: 1, price: renterPriceId }
          : { quantity: 1, price_data: { currency: 'usd', unit_amount: r.def.monthlyCents, recurring: intervalFor('monthly'),
              product_data: { name: r.def.label + ' (monthly)', metadata: { plan: r.plan, plan_type: 'renter' } } } }) as any],
        subscription_data: { metadata: meta },
        metadata: meta,
        allow_promotion_codes: true,
        success_url: successUrl,
        cancel_url: cancelUrl,
        client_reference_id: user.id,
      });
      return new Response(JSON.stringify({ url: renterSession.url, sessionId: renterSession.id }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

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


