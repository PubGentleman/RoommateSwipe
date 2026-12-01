import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
// No per-match fee (Errol, Nov 30 2026): flat subscription + fixed top-ups only. This function no longer
// creates Stripe PaymentIntents; any match the caller owns is unlocked for free. The app does not call it
// (unlocks go through the plan's monthly allowance). NOTE: the copy deployed on Supabase is still the old
// version until it is redeployed from this source.
const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);

function errorResponse(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
  });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return errorResponse('Unauthorized', 401);

  const { data: { user } } = await supabase.auth.getUser(
    authHeader.replace('Bearer ', '')
  );
  if (!user) return errorResponse('Unauthorized', 401);

  const { matchId } = await req.json();

  const { data: match } = await supabase
    .from('group_listing_matches')
    .select('*, listing:listings(host_id, title, bedrooms, neighborhood, price)')
    .eq('id', matchId)
    .single();

  if (!match) return errorResponse('Match not found', 404);
  if (match.listing.host_id !== user.id) return errorResponse('Unauthorized', 403);
  if (match.unlock_status === 'unlocked') return errorResponse('Already unlocked', 400);
  if (new Date(match.expires_at) < new Date()) return errorResponse('Match expired', 410);

  await supabase
    .from('group_listing_matches')
    .update({ unlock_status: 'unlocked', unlock_paid_at: new Date().toISOString(), unlock_fee_cents: 0 })
    .eq('id', matchId);
  return new Response(JSON.stringify({ unlocked: true, free: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
  });
});
