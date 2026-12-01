/**
 * create-topup-checkout — FILE ONLY (not deployed). Stripe TEST MODE only in this build:
 * refuses to run with a live secret key. Creates a one-time Checkout Session for a fixed-price
 * top-up bundle. Price comes from the server catalog (never from the client).
 */
import Stripe from 'npm:stripe@17.5.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  bundleById, canPurchaseTopUp, topUpsEnabled, topUpExpiry, calendarMonthEnd, formatExpiry,
  forbiddenTopUpWording, type TopUpPurchase,
} from '../_shared/topUps.ts';

const ALLOWED_RETURN = [/^https:\/\/([a-z0-9-]+\.)*rhomeapp\.io(\/|$)/, /^https:\/\/[a-z0-9-]+\.pages\.dev(\/|$)/, /^http:\/\/localhost(:\d+)?(\/|$)/];
const cors = { 'Access-Control-Allow-Origin': 'https://rhomeapp.io', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Vary': 'Origin' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!topUpsEnabled(Deno.env.get('TOP_UPS_ENABLED'))) return json({ error: 'Top-ups are not available' }, 404);

  const key = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
  if (!key.startsWith('sk_test_')) return json({ error: 'Top-ups are test-mode only in this build' }, 503);
  const stripe = new Stripe(key, { apiVersion: '2023-10-16' });

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: { user } } = await supabase.auth.getUser(token);
  if (!user) return json({ error: 'Unauthorized' }, 401);

  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const bundle = bundleById(String(body.bundleId ?? ''));
  if (!bundle) return json({ error: 'Unknown bundle' }, 400);
  if (!body.acceptedTerms) return json({ error: 'Please accept the top-up terms' }, 400);
  const successUrl = String(body.successUrl ?? ''), cancelUrl = String(body.cancelUrl ?? '');
  if (!ALLOWED_RETURN.some((r) => r.test(successUrl)) || !ALLOWED_RETURN.some((r) => r.test(cancelUrl))) return json({ error: 'Invalid return URL' }, 400);

  const { data: me } = await supabase.from('users').select('role, host_type, email').eq('id', user.id).single();
  const { data: rows } = await supabase.from('top_up_purchases').select('*').eq('user_id', user.id).gte('purchased_at', new Date(Date.now() - 40 * 86400_000).toISOString());
  const purchases: TopUpPurchase[] = (rows ?? []).map((r: any) => ({ id: r.id, bundleId: r.bundle_id, grants: r.grants, purchasedAt: r.purchased_at, expiresAt: r.expires_at, status: r.status, used: r.used }));
  const now = new Date();
  const check = canPurchaseTopUp({ bundleId: bundle.id, buyerRole: me?.role, buyerHostType: me?.host_type, purchases, now });
  if (!check.ok) return json({ error: check.reason }, check.reason === 'not_agent_or_company' ? 403 : 429);

  const { data: sub } = await supabase.from('subscriptions').select('current_period_end').eq('user_id', user.id).eq('status', 'active').maybeSingle();
  const periodEnd = sub?.current_period_end ? new Date(sub.current_period_end) : calendarMonthEnd(now);
  const expires = topUpExpiry(bundle, now, periodEnd);
  const name = `Rhome top-up: ${bundle.label}`;
  if (forbiddenTopUpWording(name + bundle.description)) return json({ error: 'catalog wording' }, 500);

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: me?.email ?? user.email,
    line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: bundle.priceCents, product_data: { name, description: `${bundle.description} Expires ${formatExpiry(expires)}.` } } }],
    metadata: { type: 'top_up', bundle_id: bundle.id, supabase_user_id: user.id, expires_at: expires.toISOString() },
    payment_intent_data: { metadata: { type: 'top_up', bundle_id: bundle.id, supabase_user_id: user.id } },
    success_url: successUrl,
    cancel_url: cancelUrl,
    client_reference_id: user.id,
  });
  // Pending row; the webhook activates it after Stripe confirms payment.
  await supabase.from('top_up_purchases').insert({
    user_id: user.id, bundle_id: bundle.id, grants: bundle.grants, price_cents: bundle.priceCents,
    purchased_at: now.toISOString(), expires_at: expires.toISOString(), status: 'pending',
    stripe_checkout_session_id: session.id, terms_version: '2026-11-30.v1',
  });
  return json({ url: session.url, sessionId: session.id, expiresAt: expires.toISOString() });
});
