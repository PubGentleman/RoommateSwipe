// DRAFT (not deployed). Fix: deployed v9 (April) read/wrote profiles.stripe_customer_id, a column that does not exist, and its
// return-URL allow-list excluded the Cloudflare Pages host. Deploy with verify_jwt = true.
import Stripe from 'https://esm.sh/stripe@12.0.0?target=deno';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, { apiVersion: '2023-10-16' });

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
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
    // Cloudflare Pages: production alias and branch/preview deploys of the web app
    if (u.protocol === 'https:' && (u.hostname === 'rhome-web-preview.pages.dev' || u.hostname.endsWith('.rhome-web-preview.pages.dev'))) return true;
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

    const body = await req.json().catch(() => ({}));
    const returnUrl = String(body.returnUrl || '');
    if (!isAllowedReturnUrl(returnUrl)) {
      return jsonError('returnUrl must point to an approved Rhome domain');
    }

    // `profiles.stripe_customer_id` does not exist: the customer id lives on public.subscriptions (not client-writable),
    // so read and write it with the service role, scoped to the verified caller.
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: subRow } = await admin
      .from('subscriptions')
      .select('stripe_customer_id')
      .eq('user_id', user.id)
      .maybeSingle();

    let stripeCustomerId: string | undefined = subRow?.stripe_customer_id || undefined;

    if (!stripeCustomerId) {
      // Find a customer THIS user already has (matched by our metadata, never by e-mail alone), else create one.
      const found = await stripe.customers.search({ query: `metadata['supabase_user_id']:'${user.id}'`, limit: 1 });
      if (found.data.length > 0) {
        stripeCustomerId = found.data[0].id;
      } else {
        const customer = await stripe.customers.create({
          email: user.email,
          metadata: { supabase_user_id: user.id },
        });
        stripeCustomerId = customer.id;
      }
      if (subRow) {
        await admin.from('subscriptions').update({ stripe_customer_id: stripeCustomerId }).eq('user_id', user.id);
      }
    }

    const session = await stripe.billingPortal.sessions.create({
      customer: stripeCustomerId!,
      return_url: returnUrl,
    });

    return new Response(
      JSON.stringify({ url: session.url }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err: any) {
    console.error('create-billing-portal-session error:', err);
    return jsonError(err?.message || 'Failed to create billing portal session', 500);
  }
});
