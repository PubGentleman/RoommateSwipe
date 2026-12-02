// DRAFT (not deployed). Replaces the deployed `verify-selfie` (v18), whose source is not in the repo and which
// answered {"match":true,"confidence":0.95} (HTTP 200) to an EMPTY request from the public anon key.
// Nothing in the app calls it. Selfie matching is not offered; ID verification is the single flow (Stripe Identity / Plaid).
// Deploy with verify_jwt = true. It never returns match:true and never writes to the database.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
};
const json = (b: unknown, status: number) => new Response(JSON.stringify(b), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Missing authorization' }, 401);
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!);
  const { data: { user }, error } = await sb.auth.getUser(token);
  if (error || !user) return json({ error: 'Unauthorized' }, 401);
  // Fail closed: selfie verification is retired. Never claim a match.
  return json({ match: false, verified: false, error: 'Selfie verification is not available. Use ID verification instead.' }, 410);
});
