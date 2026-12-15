import Stripe from 'npm:stripe@17.5.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleStripeEvent } from '../_shared/stripeEvents.ts';

// verify_jwt = false (Stripe cannot send a Supabase JWT): authenticity is the Stripe-Signature check below.
const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, { apiVersion: '2023-10-16' });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  const signature = req.headers.get('stripe-signature');
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET');
  if (!signature || !secret) return new Response('Webhook signature invalid', { status: 400 });
  const body = await req.text();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature, secret);
  } catch {
    return new Response('Webhook signature invalid', { status: 400 });
  }

  const result = await handleStripeEvent(event, admin, {
    env: (n) => Deno.env.get(n),
    identity: {
      createSession: async () => { throw new Error('not used by the webhook'); },
      retrieveWithReport: (id) => stripe.identity.verificationSessions.retrieve(id, { expand: ['last_verification_report'] }) as any,
      redact: async (id) => { await stripe.identity.verificationSessions.redact(id); },
    },
  });
  return new Response(JSON.stringify(result.body), { status: result.status, headers: { 'Content-Type': 'application/json' } });
});
