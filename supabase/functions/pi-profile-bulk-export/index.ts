import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { CORS_HEADERS } from '../_shared/pi-utils.ts';
import { buildPiProfilesExportZip, type BulkExportRow } from '../_shared/piProfileZip.ts';

const NO_STORE_HEADERS = {
  ...CORS_HEADERS,
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'Pragma': 'no-cache',
};

const respond = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: NO_STORE_HEADERS });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return respond({ error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) return respond({ error: 'Unauthorized' }, 401);

  const url = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!url || !anonKey || !serviceKey) return respond({ error: 'Server not configured' }, 500);

  let body: any;
  try { body = await req.json(); } catch { return respond({ error: 'Invalid JSON' }, 400); }
  const from = typeof body?.from === 'string' ? body.from.trim() : '';
  const to = typeof body?.to === 'string' ? body.to.trim() : '';
  const basis = body?.basis === 'last_updated' ? 'last_updated' : body?.basis === 'signup' ? 'signup' : '';
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';

  if (!from || !to || !basis) return respond({ error: 'from, to, and basis (signup | last_updated) are required' }, 400);
  if (reason.length < 10 || reason.length > 500) return respond({ error: 'reason must be 10-500 characters' }, 400);

  // Forward verified admin JWT so DB enforces super_admin + mandatory MFA (aal2) + recent reauth.
  const caller = createClient(url, anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: authHeader } },
  });

  // Legal (Dec 29, 2026): admin Pi profile access requires MFA. Verify the token with Supabase Auth,
  // then require aal2 on the verified token before any export work. The DB RPCs enforce the same rule.
  const token = authHeader.slice(7).trim();
  const { data: userData, error: userErr } = await caller.auth.getUser(token);
  if (userErr || !userData?.user) return respond({ error: 'Unauthorized' }, 401);
  let aal = '';
  try {
    const part = token.split('.')[1] || '';
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    aal = String(JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)))?.aal || '');
  } catch { aal = ''; }
  if (aal !== 'aal2') return respond({ error: 'mfa_required' }, 403);
  const service = createClient(url, serviceKey, { auth: { persistSession: false } });

  const { data: prep, error: prepErr } = await caller.rpc('pi_admin_prepare_bulk_export', {
    p_from: from,
    p_to: to,
    p_basis: basis,
    p_reason: reason,
  });
  if (prepErr) {
    const status = prepErr.code === '42501' ? 403 : 400;
    return respond({ error: prepErr.message }, status);
  }

  if (!prep || Number(prep.count) === 0) {
    return respond({ ok: true, count: 0, signedUrl: null, expiresInSeconds: 0 });
  }

  const rows = (Array.isArray(prep.rows) ? prep.rows : []) as BulkExportRow[];
  const zipBytes = buildPiProfilesExportZip(rows);
  const objectPath = String(prep.object_path);

  const { error: uploadErr } = await service.storage
    .from('pi-profile-exports')
    .upload(objectPath, zipBytes, { contentType: 'application/zip', upsert: false, cacheControl: '0' });
  if (uploadErr) {
    return respond({ error: 'Failed to store export archive' }, 500);
  }

  const { data: fin, error: finErr } = await caller.rpc('pi_admin_finalize_bulk_export', {
    p_export: prep.id,
  });
  if (finErr) {
    await service.storage.from('pi-profile-exports').remove([objectPath]).catch(() => {});
    return respond({ error: finErr.message }, 409);
  }

  const { data: signed, error: signErr } = await service.storage
    .from('pi-profile-exports')
    .createSignedUrl(objectPath, 60, { download: 'pi-profiles-' + from + '-' + to + '.zip' });
  if (signErr || !signed?.signedUrl) {
    await service.storage.from('pi-profile-exports').remove([objectPath]).catch(() => {});
    return respond({ error: 'Failed to create signed download URL' }, 500);
  }

  console.info(JSON.stringify({ piProfileBulkExport: true, ok: true, count: fin.count, basis }));
  return respond({
    ok: true,
    exportId: prep.id,
    count: fin.count,
    fileName: 'pi-profiles-' + from + '-' + to + '.zip',
    signedUrl: signed.signedUrl,
    expiresInSeconds: 60,
  });
});
