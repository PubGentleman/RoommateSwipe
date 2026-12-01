/**
 * topup-webhook — FILE ONLY. Verifies the Stripe signature (STRIPE_TOPUP_WEBHOOK_SECRET, required)
 * and activates a pending top-up after checkout.session.completed with payment_status 'paid'.
 * Idempotent: only pending → active. Refunds (charge.refunded) mark the row refunded.
 */
import Stripe from 'npm:stripe@17.5.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req) => {
  const secret = Deno.env.get('STRIPE_TOPUP_WEBHOOK_SECRET');
  const key = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
  if (!secret || !key.startsWith('sk_test_')) return new Response('not configured', { status: 503 });
  const stripe = new Stripe(key, { apiVersion: '2023-10-16' });
  const sig = req.headers.get('stripe-signature') ?? '';
  const body = await req.text();
  let event: Stripe.Event;
  try { event = await stripe.webhooks.constructEventAsync(body, sig, secret); } catch { return new Response('bad signature', { status: 400 }); }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  if (event.type === 'checkout.session.completed') {
    const s = event.data.object as Stripe.Checkout.Session;
    if (s.metadata?.type !== 'top_up' || s.payment_status !== 'paid') return new Response('ignored', { status: 200 });
    await supabase.from('top_up_purchases')
      .update({ status: 'active', stripe_payment_intent_id: String(s.payment_intent ?? '') })
      .eq('stripe_checkout_session_id', s.id).eq('status', 'pending');
  } else if (event.type === 'charge.refunded') {
    const c = event.data.object as Stripe.Charge;
    if (c.metadata?.type === 'top_up' && c.payment_intent) {
      await supabase.from('top_up_purchases').update({ status: 'refunded' }).eq('stripe_payment_intent_id', String(c.payment_intent));
    }
  }
  return new Response(JSON.stringify({ received: true }), { status: 200 });
});
