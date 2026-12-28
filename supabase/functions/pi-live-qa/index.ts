// Pi Phase 2 (Dec 25 2026): live Pi Q&A + the 3 prompt chips.
// All guardrails live in ../_shared/piLiveCore.ts and ../_shared/piLiveHandler.ts. AI goes only through ../_shared/ai.ts
// v8: proximity guardrail (../_shared/piProximity.ts): <= 15 min walk in minutes, otherwise car or transit time.
// (xAI grok-4.3, store:false, $3/day cap + ai_set_enabled kill switch, fail closed). Default OFF until AI_PI_CHAT_ENABLED=true.
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { aiComplete, parseJsonObject, featureEnabled } from '../_shared/ai.ts';
import { CORS_HEADERS } from '../_shared/pi-utils.ts';
import { handlePiLiveQa } from '../_shared/piLiveHandler.ts';
import { createSupabasePiLiveStore, authenticatePiLive } from '../_shared/piLiveStore.ts';
import { nyDayStartIso } from '../_shared/piLiveCore.ts';

declare const Deno: any;

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const userId = await authenticatePiLive(supabase, req);
    if (!userId) return json({ error: 'Unauthorized' }, 401);
    let body: any = {};
    try { body = await req.json(); } catch { body = {}; }
    const result = await handlePiLiveQa(userId, body, {
      store: createSupabasePiLiveStore(supabase),
      ai: (r) => aiComplete(r as any) as any,
      parseJson: (r) => parseJsonObject(r as any),
      featureEnabled: (f) => featureEnabled(f),
      nyDayStartIso,
      // CTO-187: server-side Places key by name only; Overpass is used when absent or when Google fails.
      googlePlacesKey: (Deno.env.get('GOOGLE_PLACES_API_KEY') || Deno.env.get('GOOGLE_MAPS_API_KEY') || '').trim() || null,
    });
    return json(result.body, result.status);
  } catch (err) {
    console.error('pi-live-qa error:', err instanceof Error ? err.message : 'error');
    return json({ error: 'Something went wrong' }, 500);
  }
});
