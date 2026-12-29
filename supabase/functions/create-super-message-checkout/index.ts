// @ts-ignore -- Deno runtime dependency resolved by Supabase.
import Stripe from 'npm:stripe@17.5.0';
// @ts-ignore -- Deno runtime dependency resolved by Supabase.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { getSuperMessagePack } from '../_shared/superMessageCatalog.ts';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, { apiVersion: '2023-10-16' });
const ALLOWED_HOSTS = new Set(['rhomeapp.io', 'www.rhomeapp.io', 'localhost', '127.0.0.1']);
const ALLOWED_SUFFIXES = ['.rhomeapp.io', '.pages.dev'];

function corsOrigin(req: Request): string {
  const o = req.headers.get('Origin') || '';
  try {
    const h = new URL(o).hostname;
    if (ALLOWED_HOSTS.has(h) || ALLOWED_SUFFIXES.some((s) => h.endsWith(s))) return o;
  } catch { /* ignore */ }
  return 'https://rhomeapp.io';
}

function isAllowedUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    return ALLOWED_HOSTS.has(u.hostname) || ALLOWED_SUFFIXES.some((s) => u.hostname.endsWith(s));
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  const cors = {
    'Access-Control-Allow-Origin': corsOrigin(req),
    'Vary': 'Origin',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { ...cors, 'Content-Type': 'application/json' } });

  const authHeader = req.headers.get('Authorization') || '';
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: { user } } = await userClient.auth.getUser();
  if (!user) return new Response(JSON.stringify({ error: 'Authentication required' }), { status: 401, headers: { ...cors, 'Content-Type': 'application/json' } });

  // Feature flag gate: charging must be explicitly enabled
  const { data: flagRow } = await admin
    .from('app_feature_flags')
    .select('value')
    .eq('key', 'super_message_charging_enabled')
    .maybeSingle();

  if (flagRow?.value !== true) {
    return new Response(JSON.stringify({ error: 'Super message packs are not live during beta.' }), {
      status: 403,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const body = await req.json().catch(() => ({}));
  const pack = getSuperMessagePack(String(body.packId || ''));
  if (!pack) {
    return new Response(JSON.stringify({ error: 'Invalid packId' }), {
      status: 400,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const successUrl = isAllowedUrl(String(body.successUrl || '')) ? String(body.successUrl) : 'https://rhomeapp.io/messages?super_pack_success=1';
  const cancelUrl = isAllowedUrl(String(body.cancelUrl || '')) ? String(body.cancelUrl) : 'https://rhomeapp.io/messages?super_pack_cancelled=1';

  const envPriceId = Deno.env.get(pack.id === 'super_message_10' ? 'STRIPE_PRICE_SUPER_MESSAGE_10' : 'STRIPE_PRICE_SUPER_MESSAGE_3');

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: user.email || undefined,
    line_items: envPriceId
      ? [{ price: envPriceId, quantity: 1 }]
      : [{
          price_data: {
            currency: 'usd',
            unit_amount: pack.priceCents,
            product_data: {
              name: pack.title,
              description: "One-time purchase, not a subscription. Pack messages don't expire.",
            },
          },
          quantity: 1,
        }],
    metadata: {
      purchase_type: 'super_message_pack',
      pack_id: pack.id,
      quantity: String(pack.credits),
      amount_cents: String(pack.priceCents),
      user_id: user.id,
    },
    success_url: successUrl,
    cancel_url: cancelUrl,
  });

  return new Response(JSON.stringify({ url: session.url, sessionId: session.id }), {
    status: 200,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
});
