/**
 * Admin manual-review queue. GET → open cases; POST { id, decision: 'approve'|'reject', expiresOn?, note? }.
 * Admins = user ids in env LICENSE_ADMIN_USER_IDS (comma-separated). Every decision is audited,
 * and resolving a case wipes the legal name / sponsor / representative broker from the queue row.
 */
import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { auditEntry } from '../_shared/license/index.ts';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
const ADMINS = new Set((Deno.env.get('LICENSE_ADMIN_USER_IDS') ?? '').split(',').map((s: string) => s.trim()).filter(Boolean));

serve(async (req) => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { data: { user } } = await sb.auth.getUser((req.headers.get('Authorization') ?? '').replace('Bearer ', ''));
  if (!user || !ADMINS.has(user.id)) return json({ error: 'Forbidden' }, 403);

  if (req.method === 'GET') {
    const { data } = await sb.from('license_review_queue').select('id, user_id, state, license_type, license_number, legal_name, sponsoring_brokerage, representative_broker, reason, failed_checks, lookup_url, created_at').eq('status', 'open').order('created_at');
    return json({ cases: data ?? [] });
  }
  const { id, decision, expiresOn, note } = await req.json();
  if (!['approve', 'reject'].includes(decision)) return json({ error: 'decision' }, 422);
  if (decision === 'approve' && !/^\d{4}-\d{2}-\d{2}$/.test(expiresOn ?? '')) return json({ error: 'Approving needs the expiry date you saw on the state record' }, 422);
  const { data: c } = await sb.from('license_review_queue').select('user_id, status').eq('id', id).maybeSingle();
  if (!c || c.status !== 'open') return json({ error: 'not open' }, 409);
  const { data: rec } = await sb.from('license_records').select('status').eq('user_id', c.user_id).maybeSingle();
  const to = decision === 'approve' ? 'verified' : 'rejected';
  await sb.from('license_records').update({ status: to, expires_on: decision === 'approve' ? expiresOn : null, checked_at: new Date().toISOString(), provider: 'manual_review' }).eq('user_id', c.user_id);
  await sb.from('license_review_queue').update({ status: decision === 'approve' ? 'approved' : 'rejected', resolved_by: user.id }).eq('id', id);
  await sb.from('license_audit_log').insert(auditEntry(c.user_id, decision === 'approve' ? 'admin_approve' : 'admin_reject', null, { actorId: user.id, fromStatus: rec?.status, toStatus: to, note: note ?? null }));
  await sb.from('notifications').insert({ user_id: c.user_id, type: 'license_status', title: to === 'verified' ? 'License verified' : 'License not verified', body: to === 'verified' ? 'A reviewer matched your license with the state record.' : 'A reviewer could not match your license with the state record. Update your details or contact support.', read: false });
  return json({ ok: true, status: to });
});
