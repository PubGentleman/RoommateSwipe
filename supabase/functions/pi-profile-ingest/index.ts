import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { CORS_HEADERS, errorResponse, jsonResponse } from '../_shared/pi-utils.ts';
import { isPiProfileCollectionActive } from '../_shared/piProfileConfig.ts';
import { sanitizeClientEventPayload } from '../_shared/piProfileFilter.ts';

const ALLOWED_CLIENT_TYPES = new Set([
  'search', 'filter', 'area_browse', 'map_browse', 'map_place', 'matchmaker_answer',
]);

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);

  const authHeader = req.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) return errorResponse('Unauthorized', 401);

  if (!isPiProfileCollectionActive()) {
    return jsonResponse({ ok: true, accepted: 0, reason: 'before_effective_date' });
  }

  const url = Deno.env.get('SUPABASE_URL') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!url || !serviceKey) return errorResponse('Server not configured', 500);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: authData, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !authData?.user) return errorResponse('Unauthorized', 401);
  const userId = authData.user.id;

  let body: any;
  try { body = await req.json(); } catch { return errorResponse('Invalid JSON', 400); }
  const rawEvents = Array.isArray(body?.events) ? body.events.slice(0, 20) : [];
  if (!rawEvents.length) return jsonResponse({ ok: true, accepted: 0 });

  const cleanEvents: Array<{ type: string; payload: Record<string, unknown>; dedupe_key?: string }> = [];
  for (const item of rawEvents) {
    const type = typeof item?.type === 'string' ? item.type : '';
    if (!ALLOWED_CLIENT_TYPES.has(type)) continue;
    const payload = sanitizeClientEventPayload(type, item?.payload);
    if (!payload) continue;
    const dedupe = typeof item?.dedupe_key === 'string' ? item.dedupe_key.slice(0, 160) : undefined;
    cleanEvents.push({ type, payload, ...(dedupe ? { dedupe_key: dedupe } : {}) });
  }

  if (!cleanEvents.length) return jsonResponse({ ok: true, accepted: 0 });

  const { data: accepted, error } = await admin.rpc('pi_profile_enqueue', {
    p_user: userId,
    p_events: cleanEvents,
  });
  if (error) {
    console.warn(JSON.stringify({ piProfileIngest: true, ok: false, code: error.code ?? 'rpc_error' }));
    return errorResponse('Enqueue failed', 500);
  }
  console.info(JSON.stringify({ piProfileIngest: true, ok: true, received: rawEvents.length, accepted: accepted ?? 0 }));
  return jsonResponse({ ok: true, accepted: accepted ?? 0 });
});
