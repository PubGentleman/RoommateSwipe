/**
 * POST { state, licenseType, licenseNumber, legalName, sponsoringBrokerage?, representativeBroker? }
 * Called at agent/brokerage signup. Checks the issuing state's records (NY: DOS open data),
 * stores only number/status/expiry/checked-at, writes an audit entry, and queues anything
 * that isn't an exact automated match for manual review. Never auto-rejects except a
 * positively expired record.
 */
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { auditEntry, validateClaim, verifyClaim, type LicenseClaim } from '../_shared/license/index.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SOCRATA_APP_TOKEN = Deno.env.get('SOCRATA_APP_TOKEN') ?? undefined; // optional, free; never logged
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });

serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const sb = createClient(SUPABASE_URL, SERVICE_KEY);
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const { data: { user } } = await sb.auth.getUser(token);
  if (!user) return json({ error: 'Unauthorized' }, 401);

  const { data: acct } = await sb.from('users').select('host_type').eq('id', user.id).maybeSingle();
  if (!['agent', 'company'].includes(acct?.host_type ?? '')) return json({ error: 'Only agent and company accounts verify a license' }, 400);

  const body = await req.json().catch(() => ({}));
  const claim: LicenseClaim = {
    state: String(body.state ?? '').toUpperCase(), licenseType: body.licenseType, licenseNumber: String(body.licenseNumber ?? '').trim(),
    legalName: String(body.legalName ?? '').trim(), sponsoringBrokerage: body.sponsoringBrokerage?.trim(), representativeBroker: body.representativeBroker?.trim(),
  };
  const errs = validateClaim(claim);
  if (errs.length) return json({ error: 'invalid', fields: errs }, 422);
  if (acct!.host_type === 'company' && claim.licenseType !== 'brokerage') return json({ error: 'Company accounts verify the brokerage license' }, 422);

  const { result, status } = await verifyClaim(claim, { fetch: (u, i) => fetch(u, i) as any, now: new Date(), appToken: SOCRATA_APP_TOKEN });

  const { error: upErr } = await sb.from('license_records').upsert({
    user_id: user.id, state: claim.state, license_type: claim.licenseType, license_number: result.licenseNumber,
    status, expires_on: result.expiresOn, checked_at: new Date().toISOString(), provider: result.provider,
  }, { onConflict: 'user_id' });
  if (upErr) return json({ error: upErr.code === '23505' ? 'This license is already linked to another account' : 'save failed' }, upErr.code === '23505' ? 409 : 500);

  await sb.from('license_audit_log').insert(auditEntry(user.id, 'signup_check', result, { toStatus: status }));
  if (status === 'manual_review') {
    await sb.from('license_review_queue').insert({
      user_id: user.id, state: claim.state, license_type: claim.licenseType, license_number: result.licenseNumber,
      legal_name: claim.legalName, sponsoring_brokerage: claim.sponsoringBrokerage ?? null, representative_broker: claim.representativeBroker ?? null,
      reason: result.reason ?? result.outcome, failed_checks: result.checks.filter((c) => !c.ok).map((c) => c.field), lookup_url: result.sourceUrl,
    });
  }
  // Only the outcome and failed field names go back — never the state's raw row.
  return json({ status, outcome: result.outcome, expiresOn: result.expiresOn, failedChecks: result.checks.filter((c) => !c.ok).map((c) => c.field) });
});
