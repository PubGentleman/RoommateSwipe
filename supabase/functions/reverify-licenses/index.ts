/**
 * Nightly re-verification (Supabase scheduled function; schedule is in migration 0700, commented).
 * Suspends access when a license is expired or gone from the state's active list and notifies
 * the user; restores when it's active again; never suspends on provider outage / stale data.
 */
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { verifyCronAuth } from '../_shared/pi-utils.ts';
import { reverifyAll } from '../_shared/license/index.ts';
import { supabaseLicenseStore } from '../_shared/license/supabaseStore.ts';

serve(async (req) => {
  if (!verifyCronAuth(req)) return new Response('Unauthorized', { status: 401 });
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const summary = await reverifyAll(supabaseLicenseStore(sb), { fetch: (u, i) => fetch(u, i) as any, now: new Date(), appToken: Deno.env.get('SOCRATA_APP_TOKEN') ?? undefined });
  return new Response(JSON.stringify(summary), { headers: { 'Content-Type': 'application/json' } });
});
