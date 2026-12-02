import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleRevenueCatEvent, rcAuthOk } from '../_shared/revenuecatEvents.ts';

// verify_jwt = false: RevenueCat cannot send a Supabase JWT. It sends the Authorization header value we
// configured in the RevenueCat dashboard (Integrations > Webhooks > Authorization header value); it must
// equal REVENUECAT_WEBHOOK_SECRET (either "Bearer <secret>" or the bare secret). Fails CLOSED if unset.
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const json = (obj: unknown, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const expected = Deno.env.get('REVENUECAT_WEBHOOK_SECRET');
  if (!expected) { console.error('REVENUECAT_WEBHOOK_SECRET is not set; refusing all requests'); return json({ error: 'Webhook not configured' }, 503); }
  if (!rcAuthOk(req.headers.get('authorization'), expected)) return json({ error: 'Unauthorized' }, 401);

  const body = await req.json().catch(() => null);
  if (!body) return json({ error: 'bad payload' }, 400);
  const r = await handleRevenueCatEvent(body, admin);
  return json(r.body, r.status);
});
