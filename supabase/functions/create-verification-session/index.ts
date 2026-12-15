// create-verification-session (verify_jwt = true). LOCAL DRAFT, not deployed.
// Starts a Stripe Identity session for the SIGNED-IN user only (id comes from the JWT; a userId in the body is ignored).
//   body { withSelfie?: boolean }
//   withSelfie false/absent -> ID document check only (no biometrics, no consent screen).
//   withSelfie true         -> ID + selfie match; refused unless SELFIE_CHECK_ENABLED=true AND the user accepted the current biometric consent (draft 51).
// Every session is written to private.identity_checks; the webhook finds the user from that ledger.
import Stripe from 'npm:stripe@17.5.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createIdentitySession } from '../_shared/identityChecks.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, { apiVersion: '2023-10-16' });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, reason: 'method_not_allowed' }, 405);
  try {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!token) return json({ ok: false, reason: 'unauthorized' }, 401);
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user) return json({ ok: false, reason: 'unauthorized' }, 401);
    let body: any = {};
    try { body = await req.json(); } catch { /* empty */ }

    const r = await createIdentitySession(
      {
        env: (n) => Deno.env.get(n),
        db: admin as any,
        stripe: {
          createSession: async ({ userId, withSelfie }) => {
            const s = await stripe.identity.verificationSessions.create({
              type: 'document',
              metadata: { user_id: userId },
              options: { document: { allowed_types: ['driving_license', 'passport', 'id_card'], require_live_capture: true, require_matching_selfie: withSelfie } },
            });
            return { id: s.id, url: s.url, client_secret: s.client_secret };
          },
          retrieveWithReport: async () => { throw new Error('not used here'); },
          redact: async () => { throw new Error('not used here'); },
        },
      },
      { userId: data.user.id, withSelfie: body?.withSelfie === true },
    );
    return json(r.body, r.status);
  } catch {
    return json({ ok: false, reason: 'server_error' }, 500);
  }
});
